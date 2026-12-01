'use client';
import { RadioGroup, Select } from '@/components/ui/field';
import { accountLabel } from './requests';
import { PROVIDER, type LoadBoardAccount, type Seat } from './seats';

/** What happens to one seat with a move: kept, moved to an account at the new MC, or ended. */
export type SeatChoice = { action: 'KEEP' | 'MOVE' | 'END'; accountId?: string };

/**
 * A move's load board seats (section 48: LbMoveSeatsScreen): each seat on the old MC's accounts asks keep, move or end. Seats
 * on an accounts-only MC or another company stay as they are. IT gets a task for each change.
 */
export function MoveSeats({ seats, accounts, toMc, value, onChange }: { seats: Seat[]; accounts: LoadBoardAccount[]; toMc: string; value: Record<string, SeatChoice>; onChange: (next: Record<string, SeatChoice>) => void }) {
  if (!seats.length) return null;
  const atNew = accounts.filter(account => !account.placeholder && !account.archived && account.mc === toMc);
  return <fieldset className="grid gap-4 rounded-md border border-border p-4">
    <legend className="px-1 text-sm font-medium">Their load board seats</legend>
    <p className="text-[13px] leading-5 text-muted-foreground">Seats on their current MC’s accounts. IT gets a task for anything that changes.</p>
    {seats.map(seat => {
      const choice = value[seat.id] ?? { action: 'KEEP' }, targets = atNew.filter(account => account.provider === seat.provider && account.id !== seat.accountId);
      return <div key={seat.id} className="grid gap-2">
        <RadioGroup name={`seat-${seat.id}`} label={`${seat.account} · ${PROVIDER[seat.provider]} · ${seat.signInEmail}`} value={choice.action} onChange={action => onChange({ ...value, [seat.id]: { action: action as SeatChoice['action'], accountId: action === 'MOVE' ? choice.accountId ?? targets[0]?.id : undefined } })}
          options={[{ value: 'KEEP', label: 'Keep it' }, ...(targets.length ? [{ value: 'MOVE', label: `Move it to an account at ${toMc}`, description: 'IT ends this seat and adds one there with the same sign-in.' }] : []), { value: 'END', label: 'End it' }]} />
        {choice.action === 'MOVE' && <Select label="Account" name={`seat-target-${seat.id}`} width="full" value={choice.accountId ?? ''} onChange={event => onChange({ ...value, [seat.id]: { action: 'MOVE', accountId: event.target.value } })}
          options={targets.map(account => ({ value: account.id, label: accountLabel(account) }))} />}
      </div>;
    })}
  </fieldset>;
}
/** What the move sends: only the seats that change. */
export const seatChanges = (value: Record<string, SeatChoice>) => Object.entries(value).filter(([, choice]) => choice.action !== 'KEEP').map(([seatId, choice]) => ({ seatId, action: choice.action, ...(choice.action === 'MOVE' ? { accountId: choice.accountId } : {}) }));
