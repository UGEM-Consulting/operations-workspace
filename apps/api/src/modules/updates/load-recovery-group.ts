import type { EntityManager } from 'typeorm';
import { loadRecoveryNumber } from '../load-recovery/number';
import type { LoadRecoveryKind } from './groups';
import type { GroupMessage } from './onboarding-group';

type Q = Pick<EntityManager, 'query'>;
/**
 * Section 98: the Load recovery group's messages, and the recovery managers' own while the group can't get them. Read when sent;
 * the outboxes hold only the recovery's id and the kind. The number, the city and state, and when it is due (the receiver's time as
 * typed): never a name, the truck, the exact place, the reason, an amount or a phone.
 */
async function recoveryUpdate(q: Q, kind: LoadRecoveryKind, id: string): Promise<{ number: string; text: string } | null> {
  const [row]: { number: number; stoppedAt: string; due: string | null }[] = await q.query(`SELECT number, "stoppedAt", to_char("deliveryDue", 'Mon FMDD, FMHH12:MI AM') AS due FROM load_recoveries WHERE id = $1`, [id]);
  if (!row) return null;
  const number = loadRecoveryNumber(row.number);
  return { number, text: kind === 'LR_NEW' ? `New load recovery ${number}. ${row.stoppedAt}. ${row.due ? `Delivery due ${row.due}, receiver’s time.` : 'Delivery due: not given.'}`
    : `${number}: the load was ${kind === 'LR_DELIVERED' ? '' : 'not '}delivered.` };
}
export async function recoveryPersonMessage(q: Q, kind: LoadRecoveryKind, id: string, origin: string): Promise<string | null> {
  const update = await recoveryUpdate(q, kind, id);
  return update && `${update.text}\n\n${origin}/load-recovery/${id}`;
}
/** One message for what arrived together: a line for each, once, and a button to the recovery, or to the list when there are several. */
export async function recoveryGroupMessage(q: Q, rows: { kind: LoadRecoveryKind; referenceId: string }[], origin: string): Promise<GroupMessage | null> {
  const lines: { id: string; number: string; text: string }[] = [];
  // A recovery's start comes before how it ended, however the rows were claimed.
  for (const row of [...rows].sort((a, b) => Number(b.kind === 'LR_NEW') - Number(a.kind === 'LR_NEW'))) {
    const update = await recoveryUpdate(q, row.kind, row.referenceId);
    if (update && !lines.some(line => line.text === update.text)) lines.push({ id: row.referenceId, ...update });
  }
  if (!lines.length) return null;
  const one = lines.every(line => line.id === lines[0].id);
  return { text: `UGEM Workspace\n\n${lines.map(line => line.text).join('\n')}`, html: false,
    keyboard: [[one ? { text: `Open ${lines[0].number}`, url: `${origin}/load-recovery/${lines[0].id}` } : { text: 'Open Load recovery', url: `${origin}/load-recovery` }]] };
}
