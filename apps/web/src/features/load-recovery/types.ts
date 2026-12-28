import type { StatusTone } from '@/components/ui/status-badge';
import { US_STATES } from '../../lib/us-states.ts';

// Load recovery (section 98, slice 1a): a load whose driver can't deliver it. The API owns every rule; the checks here only save a trip.
export type RecoveryStatus = 'NEW' | 'FINDING' | 'ON_THE_WAY' | 'AMOUNTS' | 'FINISHED' | 'NOT_NEEDED';
export interface RecoveryRow {
  id: string; number: number; numberLabel: string; status: RecoveryStatus; problem: string; problemReason: string | null; note: string | null; stoppedAt: string; exactPlace: string | null;
  origin: string | null; deliversTo: string | null; loadNumber: string | null; broker: string | null; /** The receiver's local time as typed, "2026-12-29T16:00". */ deliveryDue: string | null; claimNumber: string | null;
  mcId: string; mc: string; dispatcherId: string | null; dispatcherRemoved: boolean; dispatcher: string | null; managerId: string | null; manager: string | null; createdBy: string | null; version: number; createdAt: string;
  driverName: string | null; phone: string | null; truckNumber: string | null; truckType: string | null; trailerNumber: string | null;
}
export interface RecoveryEvent { id: string; kind: string; body: string | null; shared: boolean; metadata: Record<string, unknown>; by: string | null; createdAt: string; clearedAt: string | null; clearedBy: string | null; clearReason: string | null }
export interface RecoveryWarnings {
  reported: { id: string; numberLabel: string }[];
  busy: { id: string; numberLabel: string; name: string; truckNumber?: string | null; sameName: boolean; samePhone: boolean; sameTruck: boolean }[];
}
export interface RecoveryDetail { recovery: RecoveryRow; events: RecoveryEvent[]; warnings: RecoveryWarnings; /** The person reading is its recovery manager. */ mine: boolean }
export interface RecoveryList { items: RecoveryRow[]; counts: Record<string, number>; page: number; pageCount: number; pageSize: number; total: number }
export interface Choice { id: string; name: string }
export interface RecoveryOptions { mcs: Choice[]; dispatchers: Choice[] }

export const STEPS = ['New', 'Finding a driver', 'On the way', 'Amounts to approve', 'Finished'] as const;
const STEP: Partial<Record<string, number>> = { NEW: 0, FINDING: 1, ON_THE_WAY: 2, AMOUNTS: 3, FINISHED: 4 };
export const stepOf = (status: string) => STEP[status] ?? 0;
const STATUSES: Record<string, [string, StatusTone]> = { NEW: ['New', 'danger'], FINDING: ['Finding a driver', 'warning'], ON_THE_WAY: ['On the way', 'info'], AMOUNTS: ['Amounts to approve', 'warning'],
  FINISHED: ['Finished', 'success'], NOT_NEEDED: ['Not needed', 'neutral'] };
export const statusOf = (status: string): [string, StatusTone] => STATUSES[status] ?? ['Unknown status', 'neutral'];
/** Nothing about the load changes any more; notes still can. */
export const isOver = (status: string) => status === 'FINISHED' || status === 'NOT_NEEDED';

export const PROBLEMS = [{ value: 'TRUCK', label: 'Truck or trailer problem' }, { value: 'ACCIDENT', label: 'Accident', description: 'If anyone is hurt, call 911 first.' },
  { value: 'DRIVER', label: 'Driver can’t continue', description: 'You choose the reason from a short list. No medical details.' }, { value: 'POLICE', label: 'Stopped by police or inspection' }, { value: 'OTHER', label: 'Something else' }];
export const REASONS = [{ value: 'HEALTH', label: 'Health or family' }, { value: 'HOURS', label: 'Out of driving hours' }, { value: 'UNSAFE', label: 'Says it isn’t safe to drive' }, { value: 'DOCUMENT', label: 'A document problem' },
  { value: 'QUIT', label: 'Quit' }, { value: 'OTHER', label: 'Other' }];
const labelOf = (list: { value: string; label: string }[], value: string) => list.find(item => item.value === value)?.label;
export const problemWords = (row: Pick<RecoveryRow, 'problem' | 'problemReason'>) => {
  const problem = labelOf(PROBLEMS, row.problem) ?? 'Something else', reason = row.problemReason && labelOf(REASONS, row.problemReason);
  return reason ? `${problem}: ${reason.charAt(0).toLowerCase()}${reason.slice(1)}` : problem;
};
/** "112 (semi truck) · T-14" */
export const truckWords = (row: Pick<RecoveryRow, 'truckNumber' | 'truckType' | 'trailerNumber'>) => [row.truckNumber && `${row.truckNumber}${row.truckType ? ` (${row.truckType === 'PICKUP' ? 'pickup' : 'semi truck'})` : ''}`, row.trailerNumber].filter(Boolean).join(' · ');
/** "Dec 29, 4:00 PM": the time as it was typed, never moved to the viewer's time zone; the year when it isn't this one. */
export function dueWords(due: string | null, now = new Date()): string | null {
  const time = due && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(due) ? new Date(`${due}:00Z`) : null;
  if (!time || Number.isNaN(time.getTime())) return null;
  const year = time.getUTCFullYear() === now.getUTCFullYear() ? {} : { year: 'numeric' as const };
  return time.toLocaleString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', ...year, hour: 'numeric', minute: '2-digit' });
}
export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;
export const firstName = (name: string) => name.split(' ')[0];

const FIELD_WORDS: Record<string, string> = { problem: 'what happened', problemReason: 'the reason', note: 'the note', exactPlace: 'the exact place', loadNumber: 'the load number', broker: 'the broker', deliveryDue: 'when it’s due',
  claimNumber: 'the claim number', mcId: 'the MC', dispatcherId: 'the dispatcher', driverName: 'the driver’s name', phone: 'the phone', truckNumber: 'the truck number', truckType: 'the truck type', trailerNumber: 'the trailer' };
export function eventTitle(event: RecoveryEvent): string {
  if (event.kind === 'DETAILS_CHANGED') {
    const fields = Array.isArray(event.metadata.fields) ? event.metadata.fields.map(field => FIELD_WORDS[String(field)]).filter(Boolean) : [];
    return fields.length ? `Details changed: ${fields.join(', ')}` : 'Details changed';
  }
  return { REPORTED: 'Reported', STARTED: 'Started', STARTED_DIRECT: 'Started without a report', MANAGER_CHANGED: `${event.by ?? 'Someone'} became its recovery manager`, NOT_NEEDED: 'Marked as not needed', NOTE: 'Note',
    NOTE_CLEARED: 'Note under What happened cleared' }[event.kind] ?? 'Changed';
}
/** What someone typed and may be cleared, with the event kept. */
export const isClearable = (event: RecoveryEvent) => (event.kind === 'NOTE' || event.kind === 'NOT_NEEDED') && event.body !== null;

/** Why a possibly busy driver is named: "Truck 112" or the driver, whichever is the same. */
export function busyWords(busy: RecoveryWarnings['busy'][number]): string {
  if (busy.sameName) return `${busy.name} is already on ${busy.numberLabel}`;
  if (busy.samePhone) return `This phone number is already on ${busy.numberLabel}, for ${busy.name}`;
  return busy.truckNumber ? `A Truck ${busy.truckNumber} is already on ${busy.numberLabel}` : `This truck number is already on ${busy.numberLabel}`;
}

// The API's own patterns (load-recovery.dto.ts), so what it refuses is said beside its field.
const NAME = /^\p{L}[\p{L}'’.-]*(?:\s+\p{L}[\p{L}'’.-]*){1,4}$/u, UNIT = /^(?=.*[A-Za-z0-9])[A-Za-z0-9-]{1,10}$/;
const isPlace = (value: string) => { const [, state] = value.match(/^\p{L}[\p{L} .'’‘-]{0,39}?\s*,\s*([A-Za-z]{2})$/u) ?? []; return /^\d{5}$/.test(value) || (US_STATES as readonly string[]).includes((state ?? '').toUpperCase()); };
const bare = (value: string, word: string) => value.replace(new RegExp(`^(?:${word}\\b)?\\s*#?\\s*`, 'i'), '');
/** The form's fields in reading order, for the first one to fix. */
export const FORM_ORDER = ['driverName', 'truckNumber', 'mcId', 'phone', 'trailerNumber', 'problemReason', 'claimNumber', 'stoppedAt', 'loadNumber', 'origin', 'deliversTo', 'deliveryDue'];
/** What the form says beside a field before anything is sent; the API checks again. */
export function formProblems(value: Record<string, string>, isNew: boolean): Record<string, string> {
  const wrong: Record<string, string> = {}, place = 'Type a city and state, or a ZIP. Like Lincoln, NE. Leave out streets and names of places.';
  if (!NAME.test(value.driverName)) wrong.driverName = 'Type the driver’s first and last name.';
  if (!UNIT.test(bare(value.truckNumber, 'truck'))) wrong.truckNumber = 'Type the truck number: up to 10 letters, digits and hyphens.';
  if (!value.mcId) wrong.mcId = 'Choose the MC.';
  if (value.phone && !/^\+?[\d\s().-]*$/.test(value.phone) || value.phone && ![7, 8, 9, 10, 11, 12, 13, 14, 15].includes(value.phone.replace(/\D/g, '').length)) wrong.phone = 'Enter a phone number with 7 to 15 digits.';
  if (value.trailerNumber && !UNIT.test(bare(value.trailerNumber, 'trailer'))) wrong.trailerNumber = 'A trailer number has up to 10 letters, digits and hyphens.';
  if (value.problem === 'DRIVER' && !value.problemReason) wrong.problemReason = 'Choose why the driver can’t continue.';
  if (value.problem === 'ACCIDENT' && value.claimNumber && !/^C-\d{4,8}$/i.test(value.claimNumber)) wrong.claimNumber = 'A claim number looks like C-0013.';
  if (!isNew) return wrong;
  if (!isPlace(value.stoppedAt)) wrong.stoppedAt = place;
  if (!value.loadNumber) wrong.loadNumber = 'Type the load number.';
  if (value.origin && !isPlace(value.origin)) wrong.origin = place;
  if (value.deliversTo && !isPlace(value.deliversTo)) wrong.deliversTo = place;
  return wrong;
}
