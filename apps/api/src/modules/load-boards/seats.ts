import { EntityManager, IsNull } from 'typeorm';
import { ItRemovalActivity, ItRemovalRequest, ItRemovalTask, type RemovalSeat } from '../it/it.entity';
import { Role } from '../users/user.entity';
import { companyEmailSql } from '../dispatch/lead-sign-in';
import { LoadBoardSeat, Provider } from './load-boards.entity';

type Query = Pick<EntityManager, 'query'>;
/** A seat as people read it: the account, the sign-in, and who else uses the same sign-in. */
export interface SeatView {
 /** The MC (or other company) the account belongs to, and whether that MC is kept for accounts only (section 48). */
 mc: string | null; accountsOnly: boolean;
 id: string; accountId: string; account: string; provider: Provider; placeholder: boolean; signInEmail: string; status: 'ACTIVE' | 'SUSPENDED' | 'ENDED';
 startedAt: string; suspendedAt: string | null; endedAt: string | null; endedHow: string | null; version: number; sharedWith: { id: string; name: string }[];
}
/**
 * The emails Add seat offers as someone's sign-in, each once, with what it is: their company email, a company email they
 * use shared or were handed, their open accounts at other companies, then their personal email (the user's request,
 * 2026-11-18). d is the member row and e their existing_member_records row (may be empty). Never a password.
 */
export const seatEmailsSql = (d = 'd', e = 'e') => `(SELECT coalesce(json_agg(json_build_object('email', x.email, 'label', x.label) ORDER BY x.ord, x.label, x.email), '[]'::json) FROM (
  SELECT DISTINCT ON (lower(v.email)) lower(v.email) AS email, v.label, v.ord FROM (
   SELECT ${companyEmailSql(d, e)} AS email, 'Company email' AS label, 1 AS ord
   UNION ALL SELECT s.value, CASE WHEN s."handedOverAt" IS NULL THEN 'Shared company email' ELSE 'Company email' END, 2 FROM member_shared_accounts s
    WHERE s."memberId" = ${d}.id AND s.kind = 'EMAIL' AND s."endedAt" IS NULL
   UNION ALL SELECT a."companyEmail", 'Company email at ' || coalesce(m.name, a."companyName"), 3 FROM member_company_accounts a LEFT JOIN mcs m ON m.id = a."mcId"
    WHERE a."memberId" = ${d}.id AND a.status <> 'CLOSED' AND a."companyEmail" IS NOT NULL
   UNION ALL SELECT coalesce(CASE WHEN ${d}."correctedDetails" ? 'personalEmail' THEN ${d}."correctedDetails"->>'personalEmail'
     ELSE (SELECT i.email FROM dispatcher_applications ap JOIN invitations i ON i.id = ap."invitationId" WHERE ap.id = ${d}."applicationId") END, ${e}."personalEmail"), 'Personal email', 4
  ) v WHERE v.email IS NOT NULL AND v.email <> '' ORDER BY lower(v.email), v.ord) x)`;
/**
 * How many seats of an account are used (section 86): one per sign-in, ignoring capitals, on a seat that isn't ended, whoever
 * holds it (someone who left with a seat still open and a suspended one count). a is the account row. Not the same question as
 * IN_USE below, which is who staying still needs a sign-in, on any account.
 */
export const seatsUsedSql = (a = 'a') => `(SELECT count(DISTINCT lower(u."signInEmail"))::integer FROM member_load_board_seats u WHERE u."accountId" = ${a}.id AND u.status <> 'ENDED')`;
/** DAT sells a fixed number of seats; Truckstop bills per user, so its accounts have no number of seats (section 86). */
export const billingOf = (provider: Provider): 'FIXED' | 'PER_SEAT' => provider === 'TRUCKSTOP' ? 'PER_SEAT' : 'FIXED';
/** An account's number of seats, null for a Truckstop account even when one was recorded before section 86 (kept, ignored). */
export const seatCountSql = (a = 'a') => `CASE WHEN ${a}.provider = 'TRUCKSTOP' THEN NULL ELSE ${a}."paidSeats" END`;
/** Who is sent an account's number of seats and its pool. */
export const seesSeats = (user: { role: Role }) => user.role === Role.SYSTEM_ADMIN || user.role === Role.IT_SPECIALIST;
/**
 * What a seat dialog needs to say what a save does to an account's seats (section 86, slice 2): its billing, its number of seats,
 * how many are used, and the sign-ins on its open seats, one entry per seat, so two people sharing one is seen. The web words the
 * line (features/load-boards/seat-count.ts). For IT and administrators only, who already read these sign-ins in the register.
 */
export interface SeatPool { billing: 'FIXED' | 'PER_SEAT'; seats: number | null; used: number; signIns: string[] }
/** Each account's pool (every account, or those named), never the placeholders. emails keeps only those sign-ins, for one change. */
export async function seatPools(em: Query, accountIds: string[] | null = null, emails: string[] | null = null): Promise<Map<string, SeatPool>> {
 const rows: { id: string; provider: Provider; seats: number | null; used: number; signIns: string[] }[] = await em.query(`SELECT a.id, a.provider, ${seatCountSql()} AS seats, ${seatsUsedSql()} AS used,
   (SELECT coalesce(json_agg(lower(o."signInEmail") ORDER BY lower(o."signInEmail")), '[]'::json) FROM member_load_board_seats o WHERE o."accountId" = a.id AND o.status <> 'ENDED' AND ($2::text[] IS NULL OR lower(o."signInEmail") = ANY($2))) AS "signIns"
  FROM load_board_accounts a WHERE NOT a.placeholder AND ($1::uuid[] IS NULL OR a.id = ANY($1))`, [accountIds, emails?.map(email => email.toLowerCase()) ?? null]);
 return new Map(rows.map(({ id, provider, ...row }) => [id, { billing: billingOf(provider), ...row }]));
}
/** The one place an account's number of seats changes: the row is locked by the caller, and Lists' history keeps it before and after. */
export async function changeSeatCount(em: EntityManager, account: { id: string; paidSeats: number | null }, to: number | null, actorId: string): Promise<{ id: string; paidSeats: number | null; version: number }> {
 const [[saved]] = await em.query(`UPDATE load_board_accounts SET "paidSeats" = $2, version = version + 1 WHERE id = $1 RETURNING id, "paidSeats", version`, [account.id, to]);
 await em.query(`INSERT INTO list_events (list, "itemId", "actorId", event, metadata) VALUES ('LOAD_BOARD_ACCOUNT', $1, $2, 'UPDATED', $3)`, [account.id, actorId, JSON.stringify({ fields: ['paidSeats'], from: account.paidSeats, to })]);
 return saved;
}
export interface SeatCountChange { id: string; at: Date; by: string | null; known: boolean; from: number | null; to: number | null }
/** Those changes, newest first. One saved before section 86 has no numbers (known is false). */
export function seatCountChanges(em: Query, accountId: string): Promise<SeatCountChange[]> {
 return em.query(`SELECT e.id, e."createdAt" AS at, u."firstName" || ' ' || u."lastName" AS by, e.metadata ? 'to' AS known, (e.metadata->>'from')::integer AS "from", (e.metadata->>'to')::integer AS "to"
  FROM list_events e LEFT JOIN users u ON u.id = e."actorId" WHERE e.list = 'LOAD_BOARD_ACCOUNT' AND e."itemId" = $1 AND e.metadata->'fields' ? 'paidSeats' ORDER BY e."createdAt" DESC, e.id LIMIT 50`, [accountId]);
}
// Open seats of people who haven't left: the one rule for who uses a sign-in.
const IN_USE = `member_load_board_seats s JOIN dispatch_members d ON d.id = s."memberId" WHERE s.status <> 'ENDED' AND d.status <> 'LEFT'`;
/** Every load board sign-in someone here uses, for checking a file against. */
export async function signInsInUse(em: Query): Promise<Set<string>> {
 const rows: { email: string }[] = await em.query(`SELECT DISTINCT s."signInEmail" AS email FROM ${IN_USE}`);
 return new Set(rows.map(row => row.email));
}
export interface SignInUser { email: string; memberId: string; name: string }
/** Who still uses these sign-ins. Sign-ins may be shared, so this is how anyone closing one knows who else needs it. */
export function signInUsers(em: Query, emails: string[]): Promise<SignInUser[]> {
 if (!emails.length) return Promise.resolve([]);
 return em.query(`SELECT DISTINCT s."signInEmail" AS email, d.id AS "memberId", d."firstName" || ' ' || d."lastName" AS name FROM ${IN_USE} AND s."signInEmail" = ANY($1)`, [emails]);
}
/** Someone's seats, newest first (open ones only unless all), each with the others using the same sign-in. */
export async function memberSeats(em: Query, memberId: string, all = false): Promise<SeatView[]> {
 const rows: Omit<SeatView, 'sharedWith'>[] = await em.query(`SELECT s.id, s."accountId", a.name AS account, a.provider, a.placeholder, s."signInEmail", s.status, s."startedAt", s."suspendedAt", s."endedAt", s."endedHow", s.version,
   coalesce(m.name, a."companyName") AS mc, coalesce(m."accountsOnly", false) AS "accountsOnly"
  FROM member_load_board_seats s JOIN load_board_accounts a ON a.id = s."accountId" LEFT JOIN mcs m ON m.id = a."mcId" WHERE s."memberId" = $1 ${all ? '' : `AND s.status <> 'ENDED'`}
  ORDER BY (s.status = 'ENDED'), s."startedAt" DESC, s."createdAt" DESC`, [memberId]);
 const users = await signInUsers(em, [...new Set(rows.filter(row => row.status !== 'ENDED').map(row => row.signInEmail))]);
 return rows.map(row => ({ ...row, sharedWith: row.status === 'ENDED' ? [] : users.filter(user => user.email === row.signInEmail && user.memberId !== memberId).map(({ memberId: id, name }) => ({ id, name })) }));
}

/**
 * Keeps the seats in step with the sign-ins recorded the older way (a manager's record, or IT's setup, newest first): a
 * recorded sign-in nobody holds a seat for becomes a seat on "<provider> account not recorded", and a changed one moves that
 * seat's email. Seats on real accounts are never touched. Called wherever those sign-ins are written; writes no events.
 */
export async function syncRecordedSeats(em: EntityManager, memberId: string, actorId: string | null) {
 const [member] = await em.query(`SELECT d.status, d."leftAt", (SELECT row_to_json(x) FROM (SELECT
   coalesce((SELECT r."datEmail" FROM it_onboarding_requests r WHERE r."datEmail" IS NOT NULL AND r."cancelledAt" IS NULL AND (r."memberId" = d.id OR r."applicationId" = d."applicationId") ORDER BY r."createdAt" DESC LIMIT 1), e."datEmail") AS "DAT",
   coalesce((SELECT r."truckstopEmail" FROM it_onboarding_requests r WHERE r."truckstopEmail" IS NOT NULL AND r."cancelledAt" IS NULL AND (r."memberId" = d.id OR r."applicationId" = d."applicationId") ORDER BY r."createdAt" DESC LIMIT 1), e."truckstopEmail") AS "TRUCKSTOP") x) AS recorded
  FROM dispatch_members d LEFT JOIN existing_member_records e ON e."memberId" = d.id WHERE d.id = $1`, [memberId]);
 if (!member) return;
 const repo = em.getRepository(LoadBoardSeat);
 for (const provider of ['DAT', 'TRUCKSTOP'] as Provider[]) {
  const email = (member.recorded?.[provider] as string | null)?.toLowerCase() ?? null;
  const seats: (LoadBoardSeat & { placeholder: boolean })[] = await em.query(`SELECT s.*, a.placeholder FROM member_load_board_seats s JOIN load_board_accounts a ON a.id = s."accountId" WHERE s."memberId" = $1 AND a.provider = $2`, [memberId, provider]);
  const placeholder = seats.find(seat => seat.placeholder && seat.status !== 'ENDED');
  if (!email) {
   // Cleared: the seat that only held it ends; a seat on a real account stays.
   if (placeholder) await repo.update(placeholder.id, { status: 'ENDED', endedAt: new Date(), endedHow: 'ENDED', endedBy: actorId, suspendedAt: null, version: placeholder.version + 1 });
   continue;
  }
  if (seats.some(seat => seat.signInEmail === email && (seat.status !== 'ENDED' || member.status === 'LEFT'))) continue;
  if (placeholder) { await repo.update(placeholder.id, { signInEmail: email, version: placeholder.version + 1 }); continue; }
  const account = await placeholderAccount(em, provider);
  const left = member.status === 'LEFT';
  await repo.save({ memberId, accountId: account.id, signInEmail: email, status: left ? 'ENDED' : 'ACTIVE', startedAt: new Date(), createdBy: actorId,
   endedAt: left ? (member.leftAt ?? new Date()) : null, endedHow: left ? 'LEFT' : null, endedBy: left ? actorId : null });
 }
}

/** "<provider> account not recorded", made again if it's missing (the migration adds both). */
export async function placeholderAccount(em: Query, provider: Provider): Promise<{ id: string }> {
 await em.query(`INSERT INTO load_board_accounts (provider, name, "nameKey", placeholder) VALUES ($1, $2::varchar, lower($2::varchar), true) ON CONFLICT DO NOTHING`, [provider, `${provider === 'DAT' ? 'DAT' : 'Truckstop'} account not recorded`]);
 const [account] = await em.query(`SELECT id FROM load_board_accounts WHERE provider = $1 AND placeholder`, [provider]);
 return account;
}
/**
 * An open removal lists the seats IT must end. A seat change while it's open updates that list, and Business software
 * reopens (or is added) when the change brings a seat IT must record (section 84), whatever its sign-in. Any other seat
 * not yet recorded holds back Completed and the removal's finish instead (removalTask).
 */
export async function refreshRemovalSeats(em: EntityManager, memberId: string, actorId: string) {
 const removal = await em.getRepository(ItRemovalRequest).findOne({ where: { memberId, cancelledAt: IsNull(), completedAt: IsNull() }, lock: { mode: 'pessimistic_write' } });
 if (!removal) return;
 const views = await removalSeatViews(em, memberId);
 const seats = views.map(removalSeat), earlier = removal.profile.seats ?? [];
 if (JSON.stringify(earlier) === JSON.stringify(seats)) return;
 removal.profile = { ...removal.profile, seats };
 removal.version += 1; await em.save(removal);
 // A seat already listed, or holding a sign-in the removal already showed (recorded the older way), doesn't reopen the step.
 const shown = [removal.profile.datEmail, removal.profile.truckstopEmail];
 if (!views.some(seat => seatToRecord(seat) && !earlier.some(item => item.id === seat.id) && !shown.includes(seat.signInEmail))) return;
 const task = await em.getRepository(ItRemovalTask).findOneBy({ requestId: removal.id, key: 'BUSINESS_SOFTWARE' });
 const added = !task, reopened = task?.status === 'COMPLETED';
 if (!added && !reopened) return;
 if (!task) await em.getRepository(ItRemovalTask).save({ requestId: removal.id, key: 'BUSINESS_SOFTWARE', status: 'PENDING', notes: '' });
 else { task.status = 'PENDING'; task.updatedBy = actorId; await em.save(task); }
 await em.getRepository(ItRemovalActivity).save({ requestId: removal.id, actorId, event: 'ACCOUNTS_CORRECTED', metadata: { reopened, added, seats: true } });
}
/** How long around a last day counts as "with the leaving" (36 hours). */
export const WITH_LEAVING_MS = 36 * 3600_000;
/**
 * When their current leaving began: the newest notice of this period of work that wasn't cancelled, if it came before their
 * last day; else a day and a half before the day they left; null when they have neither (still working, no notice). A period
 * of work starts at their newest return (Rehire or Undo, member_returns), as Rehire's endedSeats counts it, so nothing from
 * an earlier leaving counts. One rule for the seats a removal lists and the seats Rehire names (section 84).
 */
export async function leavingSince(em: Query, memberId: string): Promise<Date | null> {
 const [row]: { notice: Date | null; leftAt: Date | null; back: Date | null }[] = await em.query(`SELECT r.back, d."leftAt",
   (SELECT n."createdAt" FROM member_notices n WHERE n."memberId" = d.id AND n."cancelledAt" IS NULL AND n."createdAt" > coalesce(r.back, '-infinity') ORDER BY n."createdAt" DESC LIMIT 1) AS notice
  FROM dispatch_members d CROSS JOIN LATERAL (SELECT max(m."createdAt") AS back FROM member_returns m WHERE m."memberId" = d.id) r WHERE d.id = $1`, [memberId]);
 if (!row) return null;
 const since = row.notice && (!row.leftAt || row.notice.getTime() < row.leftAt.getTime()) ? row.notice : row.leftAt ? new Date(row.leftAt.getTime() - WITH_LEAVING_MS) : null;
 return since && row.back && since.getTime() < row.back.getTime() ? row.back : since;
}
/**
 * The seats a removal lists, as people read them: open ones, and the seats that ended with this leaving (their access may
 * still be open, which is why IT is asked), never a seat from an earlier leaving. sharedWith is who staying uses the same
 * sign-in now, for ended seats too.
 */
export async function removalSeatViews(em: Query, memberId: string): Promise<SeatView[]> {
 const since = await leavingSince(em, memberId);
 const seats = (await memberSeats(em, memberId, true)).filter(seat => seat.status !== 'ENDED' || (seat.endedHow === 'LEFT' && !!since && !!seat.endedAt && new Date(seat.endedAt).getTime() >= since.getTime()));
 const users = await signInUsers(em, [...new Set(seats.map(seat => seat.signInEmail))]);
 return seats.map(seat => ({ ...seat, sharedWith: users.filter(user => user.email === seat.signInEmail && user.memberId !== memberId).map(({ memberId: id, name }) => ({ id, name })) }));
}
export async function removalSeats(em: Query, memberId: string) {
 return (await removalSeatViews(em, memberId)).map(removalSeat);
}
/** Who recorded each seat on this removal, and when (section 84): one row per seat, from the removal's activity. */
export async function recordedSeats(em: Query, removalId: string): Promise<Map<string, { by: string | null; at: Date }>> {
 const rows: { seatId: string; by: string | null; at: Date }[] = await em.query(`SELECT DISTINCT ON (a.metadata->>'seatId') a.metadata->>'seatId' AS "seatId", u."firstName" || ' ' || u."lastName" AS by, a."createdAt" AS at
  FROM it_removal_activity a LEFT JOIN users u ON u.id = a."actorId" WHERE a."requestId" = $1 AND a.event = 'SEAT_RECORDED' ORDER BY a.metadata->>'seatId', a."createdAt"`, [removalId]);
 return new Map(rows.map(row => [row.seatId, { by: row.by, at: row.at }]));
}
/** A seat someone staying shares needs nothing from IT (the user, Dec 18: no password change); every other one is recorded. */
export const seatToRecord = (seat: { sharedWith: readonly unknown[] }) => seat.sharedWith.length === 0;
/** How many listed seats IT still has to record on this removal. */
export async function seatsLeftToRecord(em: Query, removalId: string, views: SeatView[]) {
 const recorded = await recordedSeats(em, removalId);
 return views.filter(seat => seatToRecord(seat) && !recorded.has(seat.id)).length;
}
export const RECORD_SEATS_FIRST = 'Record each load board seat first, with its button in the Business software step. Reload if you don’t see the buttons.';
/** One seat ends as having left, with its event in their history (section 84); false when it had already ended. */
export async function endSeatAsLeft(em: EntityManager, seatId: string, actorId: string) {
 const [rows]: [{ memberId: string }[], number] = await em.query(`UPDATE member_load_board_seats SET status = 'ENDED', "endedAt" = now(), "endedHow" = 'LEFT', "endedBy" = $2, "suspendedAt" = NULL, version = version + 1, "updatedAt" = now()
  WHERE id = $1 AND status <> 'ENDED' RETURNING "memberId"`, [seatId, actorId]);
 if (!rows.length) return false;
 await em.query(`INSERT INTO dispatch_events ("memberId", event, "actorId", metadata) VALUES ($1, 'SEAT_CHANGED', $2, $3)`, [rows[0].memberId, actorId, { action: 'END', left: true, seatId }]);
 return true;
}
/** What a removal keeps of a seat: no ids beyond the seat's, and who else shares the sign-in when it was taken. */
export const removalSeat = (seat: SeatView) => ({ id: seat.id, account: seat.account, provider: seat.provider, signInEmail: seat.signInEmail, status: seat.status, sharedWith: seat.sharedWith.map(user => user.name) }) satisfies RemovalSeat;
/** IT finished someone's removal: their open seats end on that day, as having left. */
export async function endSeatsOnLeaving(em: EntityManager, memberId: string, actorId: string) {
 await em.query(`UPDATE member_load_board_seats SET status = 'ENDED', "endedAt" = now(), "endedHow" = 'LEFT', "endedBy" = $2, "suspendedAt" = NULL, version = version + 1, "updatedAt" = now()
  WHERE "memberId" = $1 AND status <> 'ENDED'`, [memberId, actorId]);
}

/**
 * Seats a leave suspended come back (section 48): with its restore checklist, when IT undoes the suspend, or when someone on
 * leave who was marked as leaving comes back (undo or rehire). A seat suspended or resumed by hand isn't the leave's. Each is
 * in their history as a resume.
 */
export async function resumeLeaveSeats(em: EntityManager, memberId: string, actorId: string, leaveId: string | null = null) {
 const [rows]: [{ id: string }[], number] = await em.query(`UPDATE member_load_board_seats SET status = 'ACTIVE', "suspendedAt" = NULL, "suspendedByLeaveId" = NULL, version = version + 1, "updatedAt" = now()
  WHERE "memberId" = $1 AND status = 'SUSPENDED' AND "suspendedByLeaveId" IS NOT NULL AND ($2::uuid IS NULL OR "suspendedByLeaveId" = $2) RETURNING id`, [memberId, leaveId]);
 for (const seat of rows) await em.query(`INSERT INTO dispatch_events ("memberId", event, "actorId", metadata) VALUES ($1, 'SEAT_CHANGED', $2, $3)`, [memberId, actorId, { action: 'RESUME', seatId: seat.id, leave: true }]);
 return rows.length;
}
