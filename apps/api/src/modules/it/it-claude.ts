import { Body, ConflictException, Controller, HttpCode, Injectable, NotFoundException, Post, Req, ServiceUnavailableException } from '@nestjs/common';
import { IsIn, IsString, MaxLength, MinLength } from 'class-validator';
import { DataSource } from 'typeorm';
import { Roles } from '../auth/policy';
import { AuthRequest } from '../auth/session';
import { codeKeys } from '../auth/mfa.service';
import { onboardingLimit } from '../onboarding/rate-limit';
import { CLAUDE_COST_PER_NOTE, CLAUDE_COST_PER_PLAN, ClaudeClient, itAdminState, releaseItAdmin, reserveItAdmin } from '../updates/claude';
import type { MaskKind } from '../updates/keywords';
import { Role, type User } from '../users/user.entity';
import { knownNames, maskForCoDriver } from './co-driver';
import { IT_CHECKLIST, REMOVAL_CHECKLIST } from './it.entity';
import { ItService } from './it.service';

/**
 * Section 68 parts 1 and 2 (approved Dec 9, 2026), built as section 76 slice 5: the morning plan on the IT and admin home, and
 * Draft the note and Draft a message to the vendor on a setup or removal step. Each has its own switch in Settings › Claude, off
 * to start, and counts toward the IT and admin limit. Nothing Claude wrote is kept here: the plan and the drafts go back to the
 * page, and a draft becomes a note only when IT saves the step.
 */

const TASK: Record<string, string> = { HELP: 'Help request', SETUP: 'Setup', REMOVAL: 'Removal', SIGN_IN: 'Team lead sign-in', SUSPEND: 'Suspend for leave', RESTORE: 'Restore after leave',
  CLOSE_ACCOUNT: 'Close account', MOVE_ACCOUNTS: 'New accounts', SEAT: 'Load board seat' };
const OUTBOX: Record<string, string> = { STAFF: 'Staff alerts', APPLICANT: 'Applicant updates', GROUPS: 'Telegram groups', SAFETY: 'Safety reminders', ANNOUNCEMENTS: 'Announcements' };
/** At most this many rows go to Claude; the home shows any row the plan doesn't order (two-step verification, past the 40th) after it, in Needs you's order. */
export const PLAN_ROWS = 40;

type NeedsYou = Awaited<ReturnType<ItService['needsYou']>>;
/** A row of the plan as the workspace keeps it: the key Needs you uses for it, the line sent and the person it is about (never sent). */
export interface PlanRow { key: string; line: string; person: string | null }

const eastern = (at: Date, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', ...options }).format(at);
const day = (value: string) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(`${value.slice(0, 10)}T12:00:00Z`));

/**
 * Needs you's rows in its own order (overdue, possible requests, lockouts, follow-ups, due today, blocked, messages, Google keys), each as a line with no name, email or number: a person is Person 1, Person 2…, the same person the same number.
 * Keys match the home page's rows, so the page can put its own rows in the plan's order.
 */
export function planRows(needs: NeedsYou, extra: { locks: { id: string; name: string; until: Date }[] }, steps: Map<string, string[]>): PlanRow[] {
  const people = new Map<string, number>();
  const who = (name: string | null) => {
    if (!name?.trim()) return 'someone';
    const key = name.trim().toLowerCase();
    if (!people.has(key)) people.set(key, people.size + 1);
    return `Person ${people.get(key)}`;
  };
  const rows: PlanRow[] = [];
  const task = (item: NeedsYou['tasks'][number], when: string) => {
    const left = steps.get(item.id as string);
    rows.push({ key: item.id as string, person: (item.name as string | null) ?? null,
      line: [TASK[item.kind as string] ?? 'IT task', who(item.name as string | null), when, ...(item.status === 'BLOCKED' && !when.startsWith('blocked') ? ['blocked'] : []), ...(left?.length ? [`steps left: ${left.join(', ')}`] : [])].join(' · ') });
  };
  const tasks = needs.tasks as { kind: string; id: string; name: string | null; status: string; dueDay: string | null; overdue: boolean; overdueDays: number | null }[];
  for (const item of tasks.filter(item => item.overdue)) task(item, `${item.overdueDays ?? 1} day${item.overdueDays === 1 ? '' : 's'} overdue`);
  const possible = needs.possible as { count: number; urgent: number; overdue: number } | undefined;
  if (possible?.count) rows.push({ key: 'possible', person: null, line: `Possible requests from group messages · ${possible.count} to decide${possible.overdue ? ` · ${possible.overdue} urgent and overdue` : possible.urgent ? ` · ${possible.urgent} urgent` : ''}` });
  for (const lock of extra.locks) rows.push({ key: `lock-${lock.id}`, person: lock.name, line: `Locked out after wrong codes · ${who(lock.name)} · lock ends ${eastern(lock.until, { hour: 'numeric', minute: '2-digit' })}` });
  for (const followUp of needs.followUps ?? []) {
    const item = followUp as unknown as { id: string; kind: string; name: string | null; dueOn: string | null; transferStatus: string | null; returnedAt: string | null };
    const what = item.kind === 'DELETE_NOW' ? (item.transferStatus === 'FAILED' ? 'the Drive transfer failed, nothing was deleted' : 'Drive files moved: delete the account now')
      : item.returnedAt ? 'they came back: remove the mail rule' : `${item.kind.toLowerCase().replace(/_/g, ' ')}${item.dueOn ? ` · due ${day(String(item.dueOn))}` : ''}`;
    rows.push({ key: `fu-${item.id}`, person: item.name, line: `Follow-up after a removal · ${who(item.name)} · ${what}` });
  }
  for (const item of tasks.filter(item => !item.overdue && item.dueDay && item.status !== 'BLOCKED')) task(item, 'due today');
  for (const item of tasks.filter(item => !item.overdue && item.status === 'BLOCKED')) task(item, `blocked${item.dueDay ? ` · due ${day(item.dueDay)}` : ''}`);
  for (const box of (needs.messages ?? []) as { outbox: string; failed: number; stuck: number }[]) if (box.failed || box.stuck)
    rows.push({ key: `out-${box.outbox}`, person: null, line: `Messages not delivered · ${OUTBOX[box.outbox] ?? 'Other alerts'} · ${[box.failed ? `${box.failed} failed in the last 7 days` : '', box.stuck ? `${box.stuck} stuck sending` : ''].filter(Boolean).join(', ')}` });
  for (const key of ((needs as { googleKeys?: { id: string; keyRefusedAt: Date | null; replaceBy: Date | string }[] }).googleKeys ?? []))
    rows.push({ key: `gkey-${key.id}`, person: null, line: `Google key of one MC · ${key.keyRefusedAt ? 'Google refused it: that domain is checked by hand' : `its 90 days end ${day(new Date(key.replaceBy).toISOString())}`}` });
  return rows.slice(0, PLAN_ROWS);
}
/** "Person 2" in Claude's reasons becomes the name it stands for, here, after the answer: the name was never sent. */
export function namesBack(reason: string, rows: PlanRow[]): string {
  const people: string[] = [];
  for (const row of rows) { const match = /· Person (\d+)/.exec(row.line); if (match && row.person) people[Number(match[1])] = row.person; }
  return reason.replace(/\bPerson (\d+)\b/g, (whole, n: string) => people[Number(n)] ?? whole);
}

/** What IT typed, masked with numbered marks ([number 1], [email 1], [name 1]): the same value has the same mark, and each is remembered to put back. */
export function maskNumbered(text: string, people: string[], groups: string[]) {
  const values = new Map<string, string>(), marks = new Map<string, string>(), counts = new Map<MaskKind, number>();
  const mark = (kind: MaskKind, value: string) => {
    const label = kind === 'group' || kind === 'the person' ? 'name' : kind;
    const key = `${label}\u0000${value.toLowerCase()}`;
    let token = marks.get(key);
    if (!token) {
      const n = (counts.get(label as MaskKind) ?? 0) + 1;
      counts.set(label as MaskKind, n);
      token = `[${label} ${n}]`;
      marks.set(key, token); values.set(token, value);
    }
    return token;
  };
  return { masked: maskForCoDriver(text, [], people, groups, mark), values };
}
/** The draft with each mark put back as what it stood for; a mark Claude changed stays as it wrote it. */
export function putBack(draft: string, values: Map<string, string>): string {
  let text = draft;
  for (const [token, value] of values) text = text.split(token).join(value);
  return text;
}

export class ItDraftDto {
  @IsIn(['NOTE', 'VENDOR']) kind!: 'NOTE' | 'VENDOR';
  @IsIn(['SETUP', 'REMOVAL']) checklist!: 'SETUP' | 'REMOVAL';
  @IsString() @MaxLength(40) stepKey!: string;
  @IsString() @MinLength(3) @MaxLength(1000) text!: string;
}

@Injectable()
export class ItClaudeService {
  constructor(private readonly db: DataSource, private readonly claude: ClaudeClient, private readonly it: ItService) {}

  private allow(user: User) { if (user.role !== Role.SYSTEM_ADMIN && user.role !== Role.IT_SPECIALIST) throw new NotFoundException(); }

  /** The morning plan: Needs you's rows, numbered, without names; the page shows its own rows in Claude's order with the reasons. */
  async plan(user: User) {
    this.allow(user);
    const admin = await itAdminState(this.db);
    if (!admin.planOn) throw new ConflictException('The morning plan is off. An administrator turns it on in Settings › Claude.');
    if (!this.claude.connected) throw new ServiceUnavailableException('Claude isn’t connected, so it can’t write a plan. Needs you is already in order.');
    await onboardingLimit(this.db, 'it-plan:' + user.id, 20, 3600);
    const needs = await this.it.needsYou(user);
    const extra = { locks: [] as { id: string; name: string; until: Date }[] };
    if (user.role === Role.SYSTEM_ADMIN) {
      const people: { id: string; name: string }[] = await this.db.query(`SELECT id, "firstName" || ' ' || "lastName" AS name FROM users WHERE status = 'ACTIVE'`);
      const locks: { key: string; expiresAt: Date }[] = people.length ? await this.db.query(`SELECT key, "expiresAt" FROM login_attempts WHERE key = ANY($1::text[]) AND "expiresAt" > now()`, [people.map(person => codeKeys(person.id).lock)]) : [];
      for (const person of people) { const lock = locks.find(item => item.key === codeKeys(person.id).lock); if (lock) extra.locks.push({ id: person.id, name: person.name, until: lock.expiresAt }); }
    }
    // Steps left on the setups and removals in the list, by their checklist's words.
    const ids = (kind: string) => (needs.tasks as { kind: string; id: string }[]).filter(item => item.kind === kind).map(item => item.id);
    const steps = new Map<string, string[]>();
    for (const [kind, table, list] of [['SETUP', 'it_onboarding_tasks', IT_CHECKLIST], ['REMOVAL', 'it_removal_tasks', REMOVAL_CHECKLIST]] as const) {
      const wanted = ids(kind);
      if (!wanted.length) continue;
      const open: { requestId: string; key: string }[] = await this.db.query(`SELECT "requestId", key FROM ${table} WHERE "requestId" = ANY($1) AND status NOT IN ('COMPLETED', 'NOT_NEEDED')`, [wanted]);
      for (const row of open) steps.set(row.requestId, [...steps.get(row.requestId) ?? [], list.find(item => item.key === row.key)?.label ?? 'a step'].sort((a, b) => list.findIndex(i => i.label === a) - list.findIndex(i => i.label === b)));
    }
    const rows = planRows(needs, extra, steps);
    if (!rows.length) throw new ConflictException('Nothing needs you right now, so there is nothing to plan.');
    const now = new Date();
    const sent = [`Today is ${eastern(now, { weekday: 'long', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}, US Eastern. Order these rows for one person doing IT:`,
      ...rows.map((row, i) => `${i + 1}. ${row.line}`)].join('\n');
    const month = await reserveItAdmin(this.db, 'plansWritten', admin.limit);
    if (!month) throw new ConflictException(`This month’s ${admin.limit.toLocaleString('en-US')} IT and admin uses of Claude are used. An administrator can raise the limit in Settings › Claude.`);
    const answer = await this.claude.morningPlan(sent, rows.length);
    if ('fallback' in answer) {
      await releaseItAdmin(this.db, 'plansWritten', month);
      throw new ServiceUnavailableException(answer.fallback === 'TIMEOUT' ? 'Claude didn’t answer in time. Needs you is already in order.' : 'Claude’s plan didn’t fit the list, so none is shown. Needs you is already in order.');
    }
    return { plan: answer.order.map(item => ({ key: rows[item.row - 1].key, reason: namesBack(item.reason, rows) })), sent, writtenAt: now, cost: CLAUDE_COST_PER_PLAN };
  }

  /** Draft the note, or a message to the vendor, from what IT typed on a step: masked and numbered, then put back. Never saved here. */
  async draft(user: User, dto: ItDraftDto) {
    this.allow(user);
    const step = (dto.checklist === 'SETUP' ? IT_CHECKLIST : REMOVAL_CHECKLIST).find(item => item.key === dto.stepKey);
    if (!step) throw new NotFoundException();
    const admin = await itAdminState(this.db);
    if (!admin.draftsOn) throw new ConflictException('Drafting notes is off. An administrator turns it on in Settings › Claude.');
    if (!this.claude.connected) throw new ServiceUnavailableException('Claude isn’t connected, so it can’t draft. Write it yourself.');
    await onboardingLimit(this.db, 'it-draft:' + user.id, 30, 900);
    const known = await knownNames(this.db);
    const { masked, values } = maskNumbered(dto.text, known.people, known.groups);
    const sent = [`Step: ${step.label} (${dto.checklist === 'SETUP' ? 'setting up a new staff member' : 'removing someone who left'})`, `What IT typed: ${masked}`].join('\n');
    const month = await reserveItAdmin(this.db, 'notesDrafted', admin.limit);
    if (!month) throw new ConflictException(`This month’s ${admin.limit.toLocaleString('en-US')} IT and admin uses of Claude are used. An administrator can raise the limit in Settings › Claude.`);
    const answer = await this.claude.itDraft(dto.kind, sent);
    if ('fallback' in answer) {
      await releaseItAdmin(this.db, 'notesDrafted', month);
      throw new ServiceUnavailableException(answer.fallback === 'TIMEOUT' ? 'Claude didn’t answer in time. Try again.' : 'Claude couldn’t draft this. Try again, or write it yourself.');
    }
    // A note fits the step's notes (1,000 characters); a vendor message is copied, so it may be longer.
    const draft = putBack(answer.text.trim(), values).slice(0, dto.kind === 'NOTE' ? 1000 : 2000);
    return { draft, sent, cost: CLAUDE_COST_PER_NOTE };
  }
}

@Controller('it')
@Roles(Role.SYSTEM_ADMIN, Role.IT_SPECIALIST)
export class ItClaudeController {
  constructor(private readonly service: ItClaudeService) {}
  @Post('morning-plan') @HttpCode(200) plan(@Req() req: AuthRequest) { return this.service.plan(req.currentUser); }
  @Post('drafts') @HttpCode(200) draft(@Req() req: AuthRequest, @Body() dto: ItDraftDto) { return this.service.draft(req.currentUser, dto); }
}
