import { BadRequestException, Body, ConflictException, Controller, HttpCode, Injectable, NotFoundException, Post, Req, ServiceUnavailableException } from '@nestjs/common';
import { IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { DataSource } from 'typeorm';
import { Roles } from '../auth/policy';
import type { AuthRequest } from '../auth/session';
import { NoSsn } from '../safety/pii';
import { ClaudeClient, CO_DRIVER_COST_PER_QUESTION, CO_DRIVER_REPLY_MAX_CHARS, roundCost } from '../updates/claude';
import { ANSWERS_ARE_NOTES_SQL, helpLanguage, secretIn } from '../updates/help-words';
import type { User } from '../users/user.entity';
import { ASKERS, CoDriverService, escapeRegExp } from './co-driver';
import { GUIDE_MARK } from './guides';
import { maskNumbered, putBack } from './it-claude';

export const REPLY_LANGUAGES = ['en', 'ru', 'ky'] as const;
export type ReplyLanguage = typeof REPLY_LANGUAGES[number];
/** The person's last messages a draft reads, and IT's own messages and notes (the newest). */
const ASKER_MESSAGES = 3, IT_MESSAGES = 10;
const WHO: Record<string, string> = { ASKER: 'The person who asked', IT: 'IT', NOTE: 'IT note' };
/** Account details a group must never read unless the person wrote them first (the sheet's I-1). */
/**
 * Account details a group must never read unless the person wrote that same detail first (the sheet's I-1), each on its own: their
 * writing "blocked" never lets a draft say "suspended". "Blocked" and "sign in again" are the general words the prompt asks for, so
 * they pass. English and Russian; the prompt asks the same in Kyrgyz.
 */
const ACCOUNT_DETAILS = [/\bsuspen(?:d|ded|sion)\b/i, /\b(?:2|two)[- ]?(?:step|factor)\b/i, /\bverification\b/i, /\blast (?:sign(?:ed)?[- ]?in|log(?:ged)?[- ]?in)\b/i,
  /приостанов/i, /двух(?:этап|фактор)/i, /верификац/i, /последн\S* вход/i];
function namesDetailTheyDidNotWrite(draft: string, asked: { text: string }[]): boolean {
  return ACCOUNT_DETAILS.some(detail => detail.test(draft) && !asked.some(message => detail.test(message.text)));
}

/** Section 81 slice 5: Draft a reply, from one of your own Co-driver answers about the ticket on the page, into its Answer box. */
export class CoDriverReplyDto {
  @IsUUID() ticketId!: string;
  /** Co-driver's answer as the chat shows it (IT's answers never have names put back); masked again here, never trusted. */
  @IsString() @Matches(/\S/) @MaxLength(6000) @NoSsn() answer!: string;
  /** Rewrite in another language; left out, the language of the person's last message. */
  @IsOptional() @IsIn(REPLY_LANGUAGES) language?: ReplyLanguage;
}

/**
 * Section 81 slice 5 (part 6, approved Dec 17, 2026): a reply IT could send the person who asked, in their language. Sent to Claude:
 * Co-driver's answer, the person's last 3 messages and IT's own messages and notes on the ticket, masked and numbered, whether it is
 * a group or a private chat, and the language; never a hidden message. The marks are put back in the draft here, and the draft goes
 * into the reply box only: it is never sent by itself and never kept. It counts as a Co-driver question.
 */
@Injectable()
export class CoDriverReplyService {
  constructor(private readonly db: DataSource, private readonly claude: ClaudeClient, private readonly coDriver: CoDriverService) {}

  async draft(user: User, dto: CoDriverReplyDto) {
    const settings = await this.coDriver.allowReply(user);
    if (secretIn(dto.answer) === 'PASSWORD') throw new BadRequestException('This looks like a password. Nothing was sent.');
    const [ticket]: { id: string; status: string; chatKind: string; notes: boolean }[] = await this.db.query(`SELECT id, status, "chatKind", ${ANSWERS_ARE_NOTES_SQL} AS notes
      FROM help_tickets WHERE id = $1 AND status <> 'ASKING'`, [dto.ticketId]);
    if (!ticket) throw new NotFoundException();
    if (ticket.status === 'DONE' || ticket.status === 'CLOSED') throw new ConflictException('This request is closed: there is no reply to draft.');
    // Answers on a request IT added, forwarded or found by a word are notes: nobody is messaged, so there is nothing to draft.
    if (ticket.notes) throw new ConflictException('Answers on this request are notes: nobody is messaged, so there is no reply to draft.');
    const messages: { author: string; text: string; createdAt: Date }[] = await this.db.query(`SELECT author, text, "createdAt" FROM help_messages
      WHERE "ticketId" = $1 AND author IN ('ASKER','IT','NOTE') AND text IS NOT NULL AND hidden IS NULL AND NOT deleted ORDER BY "createdAt"`, [ticket.id]);
    const asked = messages.filter(message => message.author === 'ASKER').slice(-ASKER_MESSAGES);
    if (!asked.length) throw new ConflictException('They haven’t written anything here yet, so there is nothing to reply to.');
    const language: ReplyLanguage = dto.language ?? helpLanguage(asked[asked.length - 1].text);
    const group = ticket.chatKind === 'TEAM' || ticket.chatKind === 'DEPARTMENT';
    // One masking for everything sent, so the same name or number has the same mark throughout and comes back as itself.
    const { staff, groups, asker } = await this.coDriver.namesFor(ticket.id);
    const ours = messages.filter(message => message.author !== 'ASKER').slice(-IT_MESSAGES);
    const raw = [
      `Reply in: ${language === 'en' ? 'English' : language === 'ru' ? 'Russian' : 'Kyrgyz'}`,
      `Where: ${group ? 'a group chat, where others can read it' : 'a private chat with the person'}`,
      'The person’s last messages:', ...asked.map(message => `${WHO.ASKER}: ${message.text}`),
      ours.length ? 'IT’s own messages and notes on this request:' : 'IT hasn’t written anything on this request yet.', ...ours.map(message => `${WHO[message.author]}: ${message.text}`),
      'Co-driver’s answer to IT:', dto.answer.trim(),
    ].join('\n');
    const { masked, values } = maskNumbered(raw, staff, groups, { names: asker, own: [] });
    // Masking can lengthen it: past the budget it is refused before anything counts, never cut.
    if (masked.length > CO_DRIVER_REPLY_MAX_CHARS) throw new BadRequestException('This request is too long to draft from. Write the reply yourself; nothing was sent.');
    await this.coDriver.paceReply(user);
    const { useId, month } = await this.coDriver.reserveReply(user, settings, ticket.id);
    const { result, cost } = await this.claude.coDriverReply(masked, language);
    const failed = 'fallback' in result ? result.fallback : null;
    // Checked before it is settled, so a draft that isn't shown counts as refused, never as a reply drafted.
    const draft = failed ? '' : putBack((result as { text: string }).text.trim(), values).slice(0, 2000);
    const refusal = failed ? (failed === 'TIMEOUT' ? 'Claude didn’t answer in time. Your Answer box is as you left it. Try again.' : 'Co-driver couldn’t draft this. Your Answer box is as you left it. Try again, or write it yourself.')
      // A mark left over (one with no number, or one Claude changed) would be sent to the person as it is.
      : GUIDE_MARK.test(draft) ? 'Co-driver’s draft still held a hidden name, so it isn’t shown. Try again, or write it yourself.'
      : secretIn(draft) ? 'Co-driver’s draft looked like it held a password or code, so it isn’t shown. Write it yourself.'
      // In a group, nothing only IT's internal notes hold, and no account detail the person didn't write themselves.
      : group && noteOnly(result as { text: string }, values, asked, ours) ? 'Co-driver’s draft used a detail the group hasn’t seen, so it isn’t shown. Write it yourself.'
      : group && namesDetailTheyDidNotWrite(draft, asked) ? 'Co-driver’s draft named account details the group mustn’t read, so it isn’t shown. Try again, or write it yourself.'
      : null;
    await this.coDriver.settleReply(useId, month, failed ?? (refusal ? 'REFUSED' : 'ANSWERED'), roundCost(cost ?? (failed ? 0 : CO_DRIVER_COST_PER_QUESTION)));
    if (refusal) throw new ServiceUnavailableException(refusal);
    return { useId, draft, language, group, sent: masked, usedToday: await this.coDriver.askedToday(this.db, user.id), daily: settings.daily };
  }
}

/**
 * Whether Claude's draft uses a numbered mark whose value only IT's internal notes held (never the person's messages nor what IT
 * sent them): in a group that value would reach people who never saw it.
 */
function noteOnly(result: { text: string }, values: Map<string, string>, asked: { text: string }[], ours: { author: string; text: string }[]): boolean {
  const seen = [...asked.map(message => message.text), ...ours.filter(message => message.author === 'IT').map(message => message.text)].join('\n').toLowerCase();
  // A whole word or number only: "12" inside "2012", or "Ali" inside "invalid", was never seen.
  for (const [mark, value] of values) if (result.text.includes(mark) && !new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(value.toLowerCase())}(?![\\p{L}\\p{N}])`, 'iu').test(seen)) return true;
  return false;
}

@Controller()
export class CoDriverReplyController {
  constructor(private readonly replies: CoDriverReplyService) {}
  @Roles(...ASKERS) @Post('co-driver/reply') @HttpCode(200) draft(@Req() req: AuthRequest, @Body() dto: CoDriverReplyDto) { return this.replies.draft(req.currentUser, dto); }
}
