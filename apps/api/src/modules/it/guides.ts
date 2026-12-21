import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { DataSource, type EntityManager } from 'typeorm';
import { updatedRows } from '../../common/changed-rows';
import { onboardingLimit } from '../onboarding/rate-limit';
import { ClaudeClient, itAdminState, STAFF_GUIDES_NEEDED, itAdminUsed, releaseGuide, reserveGuide } from '../updates/claude';
import { Role, UserStatus, type User } from '../users/user.entity';
import { HELP_KINDS, KIND_LABEL, secretIn, STAFF_TOPIC_LABEL } from '../updates/help-words';
import { EMAIL_ACTIONS, IT_CHECKLIST, REMOVAL_CHECKLIST, type EmailAction } from './it.entity';

/**
 * IT guides (section 68 part 3, approved Dec 9, 2026; built as section 76 slice 1, approved Dec 15). One guide per checklist
 * step and, where the manager makes a choice for it, per choice: how to do it in Google Admin, RingCentral or a load board.
 * Claude may draft one from the step's own words and the choice only (company text; never a person or a record), and a draft
 * is never shown on a checklist until someone edits it as needed and marks it checked. Editing a checked guide unchecks it.
 */
export const GUIDE_CHECKLISTS = ['SETUP', 'REMOVAL', 'HELP', 'STAFF'] as const;
export type GuideChecklist = typeof GUIDE_CHECKLISTS[number];
export const GUIDE_MAX = 4000, STAFF_TITLE_MAX = 120;
/** Section 81 slice 6: a staff guide's step is a short slug of its title, made when it is first saved. */
const STAFF_SLUG = /^[a-z0-9][a-z0-9-]{0,39}$/;
function slugOf(title: string) {
 return title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32).replace(/-+$/, '') || 'guide';
}
const CHOICE_WORDS: Record<EmailAction, string> = { ARCHIVE: 'Archive the account', SUSPEND: 'Suspend the account', DELETE: 'Delete the account' };
/** Every step a guide can be written for: setup's and removal's checklists, and removal's email step once per manager's choice. */
export function guideSteps() {
 return [
  ...IT_CHECKLIST.map(step => ({ checklist: 'SETUP' as const, stepKey: step.key, choice: '', label: step.label, description: step.description, choiceLabel: null as string | null })),
  ...REMOVAL_CHECKLIST.flatMap(step => step.key === 'GOOGLE_WORKSPACE'
   ? EMAIL_ACTIONS.map(action => ({ checklist: 'REMOVAL' as const, stepKey: step.key, choice: action as string, label: step.label, description: step.description, choiceLabel: CHOICE_WORDS[action] as string | null }))
   : [{ checklist: 'REMOVAL' as const, stepKey: step.key, choice: '', label: step.label, description: step.description, choiceLabel: null as string | null }]),
 ];
}
/**
 * Section 81 slice 2 (approved Dec 17, 2026): one guide for each kind of help request, in the workspace's own words, beside the
 * checklist steps. Kept as checklist HELP with the kind as its step; Draft with Claude is for checklist steps only.
 */
export function helpGuideSteps() {
 return HELP_KINDS.map(kind => ({ checklist: 'HELP' as const, stepKey: kind as string, choice: '', label: KIND_LABEL[kind], description: `How IT handles a help request about ${KIND_LABEL[kind].toLowerCase()}.`, choiceLabel: null as string | null }));
}
const findStep = (checklist: string, stepKey: string, choice: string) => checklist === 'STAFF'
 // Section 81 slice 6: guides for staff aren't fixed steps; IT adds them, each under its own slug (a new one has none yet).
 ? (choice === '' && (stepKey === '' || STAFF_SLUG.test(stepKey)) ? { checklist: 'STAFF' as const, stepKey, choice: '', label: '', description: '', choiceLabel: null as string | null } : undefined)
 : [...guideSteps(), ...helpGuideSteps()].find(step => step.checklist === checklist && step.stepKey === stepKey && step.choice === choice);
/** A mark left from Co-driver's answer ([the person], [name 2]): a guide is never checked with one in it. */
export const GUIDE_MARK = /\[(?:name|the person|group|email|code|number)(?: \d+)?\]/i;

export class GuideStepDto {
 @IsIn(GUIDE_CHECKLISTS) checklist!: GuideChecklist;
 @IsString() @MaxLength(40) stepKey!: string;
 @IsOptional() @IsString() @MaxLength(20) choice?: string;
}
export class GuideSaveDto extends GuideStepDto {
 /** The guide's version when it was opened; left out for a step that has none yet. */
 @IsOptional() @IsInt() @Min(1) version?: number;
 /** Empty removes the guide. */
 @IsString() @MaxLength(GUIDE_MAX) body!: string;
 /** The words kept are Claude's draft, maybe edited (shown as Drafted by Claude until checked). */
 @IsBoolean() fromClaude!: boolean;
 /** Section 81 slice 6: a staff guide's title ("Reset my Google password"); needed for a staff guide, ignored for the others. */
 @IsOptional() @IsString() @MaxLength(STAFF_TITLE_MAX) title?: string;
}
export class GuideCheckDto extends GuideStepDto {
 @IsInt() @Min(1) version!: number;
}

interface GuideRow { checklist: GuideChecklist; stepKey: string; choice: string; title: string | null; body: string; fromClaude: boolean; checkedAt: Date | null; checkedByName: string | null; updatedAt: Date; updatedByName: string | null; version: number }
const GUIDE_SELECT = `SELECT g.checklist, g."stepKey", g.choice, g.title, g.body, g."fromClaude", g."checkedAt", g."updatedAt", g.version,
 (SELECT "firstName" || ' ' || "lastName" FROM users WHERE id = g."checkedBy") AS "checkedByName", (SELECT "firstName" || ' ' || "lastName" FROM users WHERE id = g."updatedBy") AS "updatedByName"
 FROM it_guides g`;

/** The checked guides of one checklist, keyed by step and choice, for IT's checklist pages (only checked ones ever show there). */
export async function checkedGuides(q: Pick<EntityManager, 'query'>, checklist: GuideChecklist) {
 const rows: { stepKey: string; choice: string; body: string; checkedAt: Date; checkedByName: string | null }[] = await q.query(`SELECT g."stepKey", g.choice, g.body, g."checkedAt",
  (SELECT "firstName" || ' ' || "lastName" FROM users WHERE id = g."checkedBy") AS "checkedByName" FROM it_guides g WHERE g.checklist = $1 AND g."checkedAt" IS NOT NULL`, [checklist]);
 return (stepKey: string, choice = '') => { const row = rows.find(item => item.stepKey === stepKey && item.choice === choice);
  return row ? { body: row.body, checkedAt: row.checkedAt, checkedByName: row.checkedByName } : null; };
}

@Injectable()
export class ItGuidesService {
 constructor(private readonly db: DataSource, private readonly claude: ClaudeClient) {}
 private allowRead(user: User) { if (user.status !== UserStatus.ACTIVE || ![Role.SYSTEM_ADMIN, Role.IT_SPECIALIST, Role.GENERAL_MANAGER].includes(user.role)) throw new ForbiddenException(); }
 // The emergency administrator never writes, checks or drafts a guide (section 76's rules sheet). The guard refuses it
 // first (emergencyMay); this refuses it here too, so the rule holds whatever the guard's lists become.
 private allowWrite(user: User) { if (user.status !== UserStatus.ACTIVE || user.emergency || ![Role.SYSTEM_ADMIN, Role.IT_SPECIALIST].includes(user.role)) throw new ForbiddenException(); }
 private step(dto: GuideStepDto) {
  const step = findStep(dto.checklist, dto.stepKey, dto.choice ?? '');
  if (!step) throw new NotFoundException('That checklist step has no guide.');
  return step;
 }

 /** Every step with its guide (if any), and whether Draft with Claude is offered now. The GM reads; IT and administrators write. */
 async list(user: User) {
  this.allowRead(user);
  const rows: GuideRow[] = await this.db.query(GUIDE_SELECT);
  const admin = await itAdminState(this.db);
  return {
   canEdit: user.role !== Role.GENERAL_MANAGER,
   // Offered only while a draft could be made: on, connected and with uses left this month.
   draftOn: admin.guidesOn && this.claude.connected && itAdminUsed(admin) < admin.limit,
   items: guideSteps().map(step => withGuide(step)),
   // Section 81 slice 2: the kinds of help request apart, so an older page (which reads only Setup and Removal) is unchanged.
   help: helpGuideSteps().map(step => withGuide(step)),
   // Section 81 slice 6: guides IT writes for everyone, the only thing Co-driver for staff reads; newest change first.
   staff: rows.filter(row => row.checklist === 'STAFF').sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .map(row => withGuide({ checklist: 'STAFF' as const, stepKey: row.stepKey, choice: '', label: row.title ?? row.stepKey, description: '', choiceLabel: null as string | null })),
   staffChecked: rows.filter(row => row.checklist === 'STAFF' && row.checkedAt).length, staffNeeded: STAFF_GUIDES_NEEDED,
   // What staff asked this month that no guide covered, as counts per topic (never the words), so IT knows what to write next.
   staffGaps: (await this.db.query(`SELECT topic, count FROM co_driver_staff_gaps WHERE month = date_trunc('month', now() AT TIME ZONE 'America/New_York')::date ORDER BY count DESC, topic`) as { topic: string; count: number }[])
    .map(row => ({ topic: row.topic, label: STAFF_TOPIC_LABEL[row.topic] ?? 'Something else', count: row.count })),
  };
  function withGuide<T extends { checklist: string; stepKey: string; choice: string }>(step: T) {
   const row = rows.find(item => item.checklist === step.checklist && item.stepKey === step.stepKey && item.choice === step.choice);
   return { ...step, guide: row ? { body: row.body, fromClaude: row.fromClaude, checked: !!row.checkedAt, checkedAt: row.checkedAt, checkedByName: row.checkedByName, updatedAt: row.updatedAt, updatedByName: row.updatedByName, version: row.version } : null };
  }
 }

 /** Saves a guide as written (empty removes it). A saved guide is never checked: someone presses Mark as checked after reading it. */
 async save(user: User, dto: GuideSaveDto) {
  this.allowWrite(user);
  await onboardingLimit(this.db, 'it-guide:' + user.id, 120, 60);
  const step = this.step(dto), body = dto.body.trim(), choice = step.choice;
  if (body.length > GUIDE_MAX) throw new BadRequestException(`Keep the guide under ${GUIDE_MAX.toLocaleString('en-US')} characters.`);
  if (step.checklist === 'STAFF') return this.saveStaff(user, dto, body);
  return this.db.transaction(async em => {
   const [current]: { version: number }[] = await em.query(`SELECT version FROM it_guides WHERE checklist = $1 AND "stepKey" = $2 AND choice = $3 FOR UPDATE`, [step.checklist, step.stepKey, choice]);
   // Someone else saved or wrote one meanwhile: the page reloads rather than overwrite it.
   if ((current?.version ?? null) !== (dto.version ?? null)) throw new ConflictException('This guide changed since you opened it. Reload the page and try again.');
   if (!body) {
    if (current) await em.query(`DELETE FROM it_guides WHERE checklist = $1 AND "stepKey" = $2 AND choice = $3`, [step.checklist, step.stepKey, choice]);
    return { removed: true };
   }
   // A step's first guide: two people saving it at once can't both pass the check above (no row to lock yet), so the second
   // insert finds the first one's row and is refused rather than overwrite it.
   const [row]: { version: number }[] = current
    ? await updatedRows<{ version: number }>(em, `UPDATE it_guides SET body = $4, "fromClaude" = $5, "updatedBy" = $6, "updatedAt" = now(), "checkedBy" = NULL, "checkedAt" = NULL, version = version + 1
      WHERE checklist = $1 AND "stepKey" = $2 AND choice = $3 AND version = $7 RETURNING version`, [step.checklist, step.stepKey, choice, body, dto.fromClaude, user.id, current.version])
    : await em.query(`INSERT INTO it_guides (checklist, "stepKey", choice, body, "fromClaude", "updatedBy") VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (checklist, "stepKey", choice) DO NOTHING RETURNING version`, [step.checklist, step.stepKey, choice, body, dto.fromClaude, user.id]);
   if (!row) throw new ConflictException('This guide changed since you opened it. Reload the page and try again.');
   return { removed: false, version: row.version };
  });
 }

 /**
  * Section 81 slice 6: a guide for staff. A new one (no step yet) needs a title and words and gets a slug of its title; an existing
  * one is changed under its version (unchecked again, as any guide), or removed with empty words. Written by IT, never by Claude.
  */
 private async saveStaff(user: User, dto: GuideSaveDto, body: string) {
  const title = dto.title?.trim().replace(/\s+/g, ' ') ?? '';
  if (dto.fromClaude) throw new BadRequestException('A guide for staff is written by IT.');
  if (secretIn(title) || secretIn(body)) throw new BadRequestException('This looks like a password or code. Never write those in a guide.');
  return this.db.transaction(async em => {
   if (!dto.stepKey) {
    if (dto.version) throw new BadRequestException('A new guide has no version yet.');
    if (!title || !body) throw new BadRequestException('Write a title and the guide.');
    // A slug of the title, with a number when another guide has it ("reset-google-password-2").
    const base = slugOf(title), taken: { stepKey: string }[] = await em.query(`SELECT "stepKey" FROM it_guides WHERE checklist = 'STAFF' AND ("stepKey" = $1 OR "stepKey" LIKE $1 || '-%')`, [base]);
    let stepKey = base;
    for (let n = 2; taken.some(row => row.stepKey === stepKey); n++) stepKey = `${base}-${n}`;
    const [row]: { version: number }[] = await em.query(`INSERT INTO it_guides (checklist, "stepKey", choice, title, body, "fromClaude", "updatedBy") VALUES ('STAFF', $1, '', $2, $3, false, $4)
     ON CONFLICT (checklist, "stepKey", choice) DO NOTHING RETURNING version`, [stepKey, title, body, user.id]);
    if (!row) throw new ConflictException('Another guide was just saved with this title. Reload the page and try again.');
    return { removed: false, version: row.version, stepKey };
   }
   const [current]: { version: number }[] = await em.query(`SELECT version FROM it_guides WHERE checklist = 'STAFF' AND "stepKey" = $1 AND choice = '' FOR UPDATE`, [dto.stepKey]);
   if (!current) throw new NotFoundException('That guide was removed. Reload the page.');
   if (current.version !== dto.version) throw new ConflictException('This guide changed since you opened it. Reload the page and try again.');
   if (!body) { await em.query(`DELETE FROM it_guides WHERE checklist = 'STAFF' AND "stepKey" = $1 AND choice = ''`, [dto.stepKey]); return { removed: true, stepKey: dto.stepKey }; }
   const [row] = await updatedRows<{ version: number }>(em, `UPDATE it_guides SET body = $2, title = coalesce(nullif($3, ''), title), "fromClaude" = false, "updatedBy" = $4, "updatedAt" = now(), "checkedBy" = NULL, "checkedAt" = NULL,
    version = version + 1 WHERE checklist = 'STAFF' AND "stepKey" = $1 AND choice = '' AND version = $5 RETURNING version`, [dto.stepKey, body, title, user.id, current.version]);
   if (!row) throw new ConflictException('This guide changed since you opened it. Reload the page and try again.');
   return { removed: false, version: row.version, stepKey: dto.stepKey };
  });
 }

 /** Mark as checked: the guide as it is now shows on checklists for that step and choice. */
 async check(user: User, dto: GuideCheckDto) {
  this.allowWrite(user);
  await onboardingLimit(this.db, 'it-guide:' + user.id, 120, 60);
  const step = this.step(dto);
  // Section 81 slice 2: a guide kept from Co-driver may still hold a mark ([the person]): it is replaced before anyone checks it.
  const [saved]: { body: string }[] = await this.db.query(`SELECT body FROM it_guides WHERE checklist = $1 AND "stepKey" = $2 AND choice = $3`, [step.checklist, step.stepKey, step.choice]);
  const mark = saved?.body.match(GUIDE_MARK)?.[0];
  if (mark) throw new BadRequestException(`Replace ${mark} first: a guide is never checked with a mark in it.`);
  const [row] = await updatedRows<{ version: number }>(this.db, `UPDATE it_guides SET "checkedBy" = $5, "checkedAt" = now(), version = version + 1
   WHERE checklist = $1 AND "stepKey" = $2 AND choice = $3 AND version = $4 RETURNING version`, [step.checklist, step.stepKey, step.choice, dto.version, user.id]);
  if (!row) throw new ConflictException('This guide changed since you opened it. Reload the page and try again.');
  return { version: row.version };
 }

 /**
  * Draft with Claude: the step's own words and the manager's choice, never anything about a person. Returned for the page to put in
  * the box, never saved here. It counts toward the IT and admin limit; a draft Claude couldn't make gives its use back.
  */
 async draft(user: User, dto: GuideStepDto) {
  this.allowWrite(user);
  const step = this.step(dto);
  // Claude drafts a checklist step from its own words only; a kind of help request is written by IT (or kept from Co-driver).
  if (step.checklist === 'HELP' || step.checklist === 'STAFF') throw new BadRequestException('Draft with Claude is for checklist steps. Write this guide, or keep one from a Co-driver answer.');
  const admin = await itAdminState(this.db);
  if (!admin.guidesOn) throw new ConflictException('Draft with Claude is off. An administrator turns it on in Settings › Claude.');
  if (!this.claude.connected) throw new ServiceUnavailableException('Claude isn’t connected, so it can’t draft a guide. Write it yourself.');
  await onboardingLimit(this.db, 'it-guide-draft:' + user.id, 30, 900);
  const month = await reserveGuide(this.db, admin.limit);
  if (!month) throw new ConflictException(`This month’s ${admin.limit.toLocaleString('en-US')} IT and admin uses of Claude are used. An administrator can raise the limit in Settings › Claude.`);
  const words = [`Checklist: ${step.checklist === 'SETUP' ? 'setting up a new staff member' : 'removing someone who left'}`, `Step: ${step.label}`, `What the step asks: ${step.description}`,
   ...(step.choiceLabel ? [`The manager's choice: ${step.choiceLabel}`] : [])].join('\n');
  const answer = await this.claude.guide(words);
  if ('fallback' in answer) {
   await releaseGuide(this.db, month);
   throw new ServiceUnavailableException(answer.fallback === 'TIMEOUT' ? 'Claude didn’t answer in time. Try again.' : 'Claude couldn’t draft this guide. Try again, or write it yourself.');
  }
  const text = answer.text.slice(0, GUIDE_MAX);
  // What Claude read is exactly the step's words: shown with the draft, never stored.
  return { text, sent: words, shortened: answer.text.length > GUIDE_MAX };
 }
}
