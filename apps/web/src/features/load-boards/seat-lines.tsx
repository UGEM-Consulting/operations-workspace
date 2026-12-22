import { cn } from '@/lib/utils';
import type { SeatLine } from './seat-count';

/**
 * What a save does to an account's seats, under a form's last field (section 86: SeatCountAddSeatScreen, SeatCountMoveScreen,
 * SeatCountSetupScreen). It follows the account and sign-in chosen, so its place stays on the page and a change is read out.
 */
export function SeatLines({ lines }: { lines: (SeatLine | null)[] }) {
  return <div aria-live="polite">{lines.map((line, index) => line && <div key={index} className={cn('mt-4 grid gap-1 rounded-md border p-4 text-sm', line.warn ? 'border-warning-border bg-warning-background' : 'border-border bg-muted')}>
    <p className="flex flex-wrap items-baseline justify-between gap-x-3"><span className="font-semibold">Seats · {line.account}</span> <span className="text-muted-foreground">{line.numbers}</span></p>
    <p className="wrap-anywhere">{line.text}</p></div>)}</div>;
}
