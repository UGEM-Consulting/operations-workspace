import { BadRequestException, Body, ConflictException, Controller, HttpCode, Injectable, NotFoundException, Post, Req, ServiceUnavailableException } from '@nestjs/common';
import { IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { DataSource } from 'typeorm';
import { Roles } from '../auth/policy';
import type { AuthRequest } from '../auth/session';
import { NoSsn } from '../safety/pii';
import { ClaudeClient, CO_DRIVER_COST_PER_QUESTION, CO_DRIVER_REPLY_MAX_CHARS, roundCost } from '../updates/claude';
import { helpLanguage, secretIn } from '../updates/help-words';
import type { User } from '../users/user.entity';
import { ASKERS, CoDriverService } from './co-driver';
import { maskNumbered, putBack } from './it-claude';

export const REPLY_LANGUAGES = ['en', 'ru', 'ky'] as const;
export type ReplyLanguage = typeof REPLY_LANGUAGES[number];
/** The person's last messages a draft reads, and IT's own messages and notes (the newest). */
const ASKER_MESSAGES = 3, IT_MESSAGES = 10;
const WHO: Record<string, string> = { ASKER: 'The person', IT: 'IT', NOTE: 'IT note' };

/** Section 81 slice 5: Draft a reply, from one of your own Co-driver answers about the ticket on the page. */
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
    const [ticket]: { id: string; status: string; chatKind: string; quiet: boolean; source: string }[] = await this.db.query(`SELECT id, status, "chatKind", quiet, source
      FROM help_tickets WHERE id = $1 AND status <> 'ASKING'`, [dto.ticketId]);
    if (!ticket) throw new NotFoundException();
    if (ticket.status === 'DONE' || ticket.status === 'CLOSED') throw new ConflictException('This request is closed: there is no reply to draft.');
    // Answers on a request IT added, forwarded or found by a word are notes: nobody is messaged, so there is nothing to draft.
    if (ticket.quiet || ticket.chatKind === 'NONE') throw new ConflictException('Answers on this request are notes: nobody is messaged, so there is no reply to draft.');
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
    const { useId, month } = await this.coDriver.reserveReply(user, settings, ticket.id);
    const { result, cost } = await this.claude.coDriverReply(masked, language);
    const outcome = 'fallback' in result ? result.fallback : 'ANSWERED';
    await this.coDriver.settleReply(useId, month, outcome, roundCost(cost ?? (outcome === 'ANSWERED' ? CO_DRIVER_COST_PER_QUESTION : 0)));
    if ('fallback' in result) throw new ServiceUnavailableException(result.fallback === 'TIMEOUT' ? 'Claude didn’t answer in time. Try again.' : 'Co-driver couldn’t draft this. Try again, or write it yourself.');
    // A draft that would send a password or code is never offered.
    const draft = putBack(result.text.trim(), values).slice(0, 2000);
    if (secretIn(draft)) throw new ServiceUnavailableException('Co-driver’s draft looked like it held a password or code, so it isn’t shown. Write it yourself.');
    return { useId, draft, language, group, sent: masked, usedToday: await this.coDriver.askedToday(this.db, user.id), daily: settings.daily };
  }
}

@Controller()
export class CoDriverReplyController {
  constructor(private readonly replies: CoDriverReplyService) {}
  @Roles(...ASKERS) @Post('co-driver/reply') @HttpCode(200) draft(@Req() req: AuthRequest, @Body() dto: CoDriverReplyDto) { return this.replies.draft(req.currentUser, dto); }
}
