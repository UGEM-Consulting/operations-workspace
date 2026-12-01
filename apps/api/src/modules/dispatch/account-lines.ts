import type { EntityManager } from 'typeorm';

/**
 * Section 47 (One Accounts card for everyone, approved 2026-11-30): where someone's company email and RingCentral number came
 * from, so every dispatcher, support and updater gets the same Accounts card whether IT set them up, a manager recorded them,
 * IT made new ones for a move or IT is setting them up again. Reads only; nothing here changes where accounts are kept.
 */
export type AccountSource =
 | { from: 'IT' | 'RESTORED'; at: Date | null }
 | { from: 'MOVE'; at: Date | null; mc: string | null }
 | { from: 'MANAGER'; at: Date | null; by: string | null; file: boolean }
 | { from: 'WORKING'; action: 'RESTORE' | 'NEW' | 'SETUP'; at: Date; purpose: string };
export interface AccountLine { value: string | null; extension?: string | null; source: AccountSource | null }
export interface AccountsCard {
 email: AccountLine; number: AccountLine;
 /** The setup IT is working on now, with who asked; never IT notes. */
 setup: { purpose: string; done: number; total: number; createdAt: Date; requestedBy: string | null } | null;
 /** Whether a manager's record holds either account, so Edit has something to change. */
 recorded: boolean; fromIt: boolean;
}
interface SetupRow { id: string; purpose: string; companyEmail: string | null; number: string | null; completedAt: Date | null; createdAt: Date; restoreKeys: string[]; keys: string[]; done: number; total: number; requestedBy: string | null }

const digits = (value: string | null | undefined) => (value ?? '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
const same = (kind: 'email' | 'number', a: string | null | undefined, b: string | null | undefined) => !!a && !!b && (kind === 'email' ? a.trim().toLowerCase() === b.trim().toLowerCase() : digits(a) === digits(b));

/**
 * shown is what the page shows today (IT's newest setup value, else the manager's record); applicationId finds a new dispatcher's
 * setup. A support's, rehire's or restore's setup names the member. Cancelled setups never count.
 */
export async function accountsCard(em: EntityManager, memberId: string, applicationId: string | null, shown: { email: string | null; number: string | null; extension: string | null }): Promise<AccountsCard> {
 const setups: SetupRow[] = await em.query(`SELECT r.id, r.purpose, r."companyEmail", r."assignedRingCentralPhoneNumber" AS number, r."completedAt", r."createdAt", r."restoreKeys",
   coalesce(array_agg(t.key) FILTER (WHERE t.id IS NOT NULL), '{}') AS keys,
   count(t.id) FILTER (WHERE t.status IN ('COMPLETED','NOT_NEEDED'))::integer AS done, count(t.id)::integer AS total,
   CASE WHEN u.id IS NULL THEN NULL ELSE u."firstName" || ' ' || u."lastName" END AS "requestedBy"
  FROM it_onboarding_requests r JOIN (SELECT id FROM it_onboarding_requests WHERE "applicationId" = $2 AND purpose = 'DISPATCHER' UNION SELECT id FROM it_onboarding_requests WHERE "memberId" = $1) mine ON mine.id = r.id
  LEFT JOIN it_onboarding_tasks t ON t."requestId" = r.id LEFT JOIN users u ON u.id = coalesce(r."requestedBy", CASE WHEN r.purpose = 'DISPATCHER' THEN NULL ELSE r."managerId" END)
  WHERE r."cancelledAt" IS NULL GROUP BY r.id, r.purpose, r."companyEmail", r."assignedRingCentralPhoneNumber", r."completedAt", r."createdAt", r."restoreKeys", u.id ORDER BY r."createdAt" DESC`, [memberId, applicationId]);
 // A move's new accounts, once IT finished them (section 33): they replace the main accounts wherever those are kept.
 const moves: { email: string | null; number: string | null; completedAt: Date; mc: string | null }[] = await em.query(`SELECT "newCompanyEmail" AS email, "newRingCentralNumber" AS number, "completedAt", profile->>'toMc' AS mc
  FROM it_account_requests WHERE "memberId" = $1 AND kind = 'MOVE' AND "completedAt" IS NOT NULL ORDER BY "completedAt" DESC`, [memberId]);
 const [record]: { companyEmail: string | null; ringCentralNumber: string | null; createdAt: Date; addedBy: string | null; file: boolean }[] = await em.query(`SELECT r."companyEmail", r."ringCentralNumber", r."createdAt",
   u."firstName" || ' ' || u."lastName" AS "addedBy", r."sourceName" IS NOT NULL AS file FROM existing_member_records r LEFT JOIN users u ON u.id = r."addedBy" WHERE r."memberId" = $1`, [memberId]);
 // Who last changed each recorded account by hand or from a file (EXISTING_UPDATED lists field names, never values). An event
 // naming an accountId is about an account at another company (IT confirming a previous owner there), never the main record.
 const edits: { fields: string[]; from: string | null; createdAt: Date; by: string | null }[] = record ? await em.query(`SELECT coalesce(ARRAY(SELECT jsonb_array_elements_text(CASE WHEN jsonb_typeof(e.metadata->'fields') = 'array' THEN e.metadata->'fields' ELSE '[]' END)), '{}') AS fields,
   e.metadata->>'from' AS "from", e."createdAt", CASE WHEN u.id IS NULL THEN NULL ELSE u."firstName" || ' ' || u."lastName" END AS by
  FROM dispatch_events e LEFT JOIN users u ON u.id = e."actorId" WHERE e."memberId" = $1 AND e.event = 'EXISTING_UPDATED' AND NOT e.metadata ? 'accountId' ORDER BY e."createdAt" DESC`, [memberId]) : [];
 const open = setups.find(row => !row.completedAt) ?? null;

 const source = (kind: 'email' | 'number', value: string | null): AccountSource | null => {
  const task = kind === 'email' ? 'GOOGLE_WORKSPACE' : 'RINGCENTRAL', field = kind === 'email' ? 'companyEmail' : 'number';
  const working = (row: SetupRow): AccountSource => ({ from: 'WORKING', at: row.createdAt, purpose: row.purpose,
   action: row.restoreKeys.includes(task) ? 'RESTORE' : row.purpose === 'REHIRE' || row.purpose === 'RESTORE' ? 'NEW' : 'SETUP' });
  if (!value) return open?.keys.includes(task) ? working(open) : null;
  // The newest of a finished move and a setup holding the same value: a rehire may restore an account a move once made.
  const move = moves.find(row => same(kind, row[kind], value)), setup = setups.find(row => same(kind, row[field], value));
  if (move && (!setup || (setup.completedAt ?? setup.createdAt).getTime() < move.completedAt.getTime())) return { from: 'MOVE', at: move.completedAt, mc: move.mc };
  if (setup) return setup.completedAt ? { from: setup.restoreKeys.includes(task) ? 'RESTORED' : 'IT', at: setup.completedAt } : working(setup);
  if (record && same(kind, kind === 'email' ? record.companyEmail : record.ringCentralNumber, value)) {
   const edit = edits.find(row => row.fields.includes(kind === 'email' ? 'companyEmail' : 'ringCentralNumber'));
   return edit ? { from: 'MANAGER', at: edit.createdAt, by: edit.by, file: edit.from === 'file' } : { from: 'MANAGER', at: record.createdAt, by: record.addedBy, file: record.file };
  }
  return null;
 };
 const email = source('email', shown.email), number = source('number', shown.number);
 return {
  email: { value: shown.email, source: email }, number: { value: shown.number, extension: shown.number ? shown.extension : null, source: number },
  setup: open ? { purpose: open.purpose, done: open.done, total: open.total, createdAt: open.createdAt, requestedBy: open.requestedBy } : null,
  recorded: !!record, fromIt: [email, number].some(item => !!item && item.from !== 'MANAGER'),
 };
}
