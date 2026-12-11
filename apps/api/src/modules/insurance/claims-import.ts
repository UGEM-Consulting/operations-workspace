import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { looksLikeSsn } from '../safety/pii';
import { usDay } from '../safety/screening-rules';
import type { User } from '../users/user.entity';
import { claimEvent, claimNumber } from './claims';
import { requireClaims } from './company-docs';
import type { ChargeImportDto, ChargeImportRowDto, ClaimImportDto, ClaimImportRowDto, ClaimKind } from './insurance.dto';

type Q = Pick<EntityManager, 'query'>;
const IMPORT_LOCK = 42002043;

/** A date as a spreadsheet saves it: 2026-03-14, 3/14/2026 or 3/14/26, also with a time after it (3/14/2026 0:00, 2026-03-14T00:00:00Z or …+00:00), which is ignored. */
export function readDate(value: string | undefined): string | null | 'BAD' {
 const text = value?.trim().replace(/(?:[ T]+\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:\s*[AaPp][Mm])?(?:\s*Z|[+-]\d{2}:?\d{2})?)$/, '');
 if (!text) return null;
 let y: number, m: number, d: number;
 const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text), us = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(text);
 if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
 else if (us) [m, d, y] = [Number(us[1]), Number(us[2]), us[3].length === 2 ? 2000 + Number(us[3]) : Number(us[3])];
 else return 'BAD';
 const date = new Date(Date.UTC(y, m - 1, d));
 if (date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d || y < 2000) return 'BAD';
 return date.toISOString().slice(0, 10);
}
/** "Sam 112" or "112 Sam" as a driver and a truck: the part with digits is the truck. */
export function splitDriver(value: string | undefined): { driverName: string | null; truckNumber: string | null } {
 const words = (value ?? '').trim().split(/\s+/).filter(Boolean);
 const truck = words.find(word => /\d/.test(word)) ?? null;
 const name = words.filter(word => word !== truck).join(' ') || null;
 return { driverName: name, truckNumber: truck?.replace(/^#/, '') ?? null };
}
/**
 * The driver and truck of a row in either import: a Truck column of its own says the truck and leaves the driver cell as the
 * whole name; without one, "Sam 112" says both. A truck never keeps a leading #.
 */
export function driverAndTruck(driver: string | undefined, truck: string | undefined): { driverName: string | null; truckNumber: string | null } {
 const truckColumn = truck?.trim().replace(/^#\s*/, '') || null;
 if (!truckColumn) return splitDriver(driver);
 return { driverName: driver?.trim().replace(/\s+/g, ' ') || null, truckNumber: truckColumn };
}
/** A broker cell with a phone number or an email in it: the name, and the phone or email kept as the contact. */
export function splitBroker(value: string | undefined): { broker: string | null; brokerContact: string | null } {
 let text = (value ?? '').trim();
 const contacts: string[] = [];
 for (const pattern of [/[\w.+-]+@[\w-]+\.[\w.-]+/g, /\+?1?[\s.(-]*\d{3}[\s.)-]*\d{3}[\s.-]*\d{4}(\s*(x|ext\.?)\s*\d+)?/gi]) {
  text = text.replace(pattern, found => { contacts.push(found.trim()); return ' '; });
 }
 const broker = text.replace(/[\s,;/-]+$/g, '').replace(/^[\s,;/-]+/g, '').replace(/\s+/g, ' ').trim() || null;
 return { broker, brokerContact: contacts.join(', ') || null };
}
/** "$1,250.00" as 1250. Text such as "rate cut" without an amount reads as nothing. */
export function readMoney(value: string | undefined): number | null | 'BAD' {
 const text = value?.trim();
 if (!text) return null;
 // "(1,250.00)" is a credit back in accounting, never a payment: reported as a problem on its row.
 if (/^\(.*\)$/.test(text)) return 'BAD';
 const number = text.replace(/[$,\s]/g, '');
 if (!/^\d+(\.\d{1,2})?$/.test(number)) return /\d/.test(text) ? 'BAD' : null;
 // Larger than any claim (a phone number typed in Amount, say): a problem, never a failed import.
 return Number(number) > 99_999_999 ? 'BAD' : Number(number);
}
const STATUS: Record<string, string> = { open: 'OPEN', pending: 'OPEN', filed: 'FILED', 'in progress': 'FILED', settled: 'SETTLED', paid: 'SETTLED', closed: 'CLOSED', denied: 'DENIED', dismissed: 'DISMISSED', 'no claim': 'DISMISSED',
 // Section 56: the outcomes added then.
 'in suit': 'IN_SUIT', lawsuit: 'IN_SUIT', litigation: 'IN_SUIT', recovering: 'RECOVERING', subrogation: 'RECOVERING', reopened: 'REOPENED' };

interface Parsed {
 row: number; kind: ClaimKind; mcId: string | null; mc: string | null; occurredOn: string | null; driverName: string | null; truckNumber: string | null; broker: string | null; brokerContact: string | null;
 loadNumber: string | null; description: string; amountClaimed: number | null; status: string; payments: { payer: 'INSURANCE' | 'DRIVER' | 'BROKER' | 'COMPANY'; amount: number }[];
 problems: string[]; check: string[]; already: string | null;
}

/**
 * Add claims from a spreadsheet, once (section 50 part 4, point 9): each tab, saved as CSV, is read in the browser with the
 * MC and kind chosen for it. "Sam 112" becomes a driver and a truck, a broker cell's phone or email the contact, the
 * broker's column the rate cut; rows missing a date or driver are added but shown to check. check writes nothing; add
 * checks again under a lock and adds only rows with no problem that aren't already here.
 */
@Injectable()
export class ClaimsImportService {
 constructor(private readonly db: DataSource) {}

 /** The MCs a tab can be imported under: every MC on the list, archived ones too (the sheet holds old claims), marked. */
 async options(user: User) {
  requireClaims(user);
  return { mcs: await this.db.query(`SELECT id, name, "archivedAt" IS NOT NULL AS archived FROM mcs ORDER BY ("archivedAt" IS NOT NULL), lower(name)`) };
 }
 async check(user: User, dto: ClaimImportDto) {
  requireClaims(user);
  const rows = await this.parse(this.db, dto.rows);
  return { rows, ready: rows.filter(row => !row.problems.length && !row.already).length };
 }

 async add(user: User, dto: ClaimImportDto) {
  requireClaims(user);
  return this.db.transaction(async em => {
   await em.query(`SELECT pg_advisory_xact_lock($1)`, [IMPORT_LOCK]);
   const rows = await this.parse(em, dto.rows), added: string[] = [];
   for (const row of rows.filter(row => !row.problems.length && !row.already)) {
    const [claim] = await em.query(`INSERT INTO claims (kind, "mcId", "occurredOn", description, "driverName", "truckNumber", "loadNumber", broker, "brokerContact", "amountClaimed",
     status, source, "createdBy") VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'IMPORT', $12) RETURNING id, number`,
     [row.kind, row.mcId, row.occurredOn, row.description, row.driverName, row.truckNumber, row.loadNumber, row.broker, row.brokerContact, row.amountClaimed, row.status, user.id]);
    for (const payment of row.payments) await em.query(`INSERT INTO claim_payments ("claimId", payer, amount, "createdBy", note) VALUES ($1, $2, $3, $4, 'From the spreadsheet')`,
     [claim.id, payment.payer, payment.amount, user.id]);
    await claimEvent(em, user, claim.id, 'IMPORTED', null, { source: dto.source?.slice(0, 120) ?? null, row: row.row, check: row.check });
    added.push(claimNumber(claim.number));
   }
   return { added: added.length, numbers: added };
  });
 }

 /** The driver charge list: each charge matched to the claim it belongs to (check writes nothing). */
 async checkCharges(user: User, dto: ChargeImportDto) {
  requireClaims(user);
  const rows = await this.matchCharges(this.db, dto.rows, dto.source);
  return { rows, ready: rows.filter(row => row.claimId && !row.problems.length && !row.leftOut && !row.already).length };
 }
 /** Records each matched charge as the claim's decision (charged, that amount), under the import lock. */
 async addCharges(user: User, dto: ChargeImportDto) {
  requireClaims(user);
  return this.db.transaction(async em => {
   await em.query(`SELECT pg_advisory_xact_lock($1)`, [IMPORT_LOCK]);
   const rows = await this.matchCharges(em, dto.rows, dto.source);
   let added = 0;
   for (const row of rows.filter(row => row.claimId && !row.problems.length && !row.leftOut && !row.already)) {
    const [changed] = await em.query(`UPDATE claims SET "chargeDecision" = 'CHARGE', "chargeAmount" = $2, "chargeReason" = NULL, "chargeDecidedAt" = COALESCE($4::timestamptz, now()), "chargeDecidedBy" = $3,
     version = version + 1, "lastChangeAt" = now(), "updatedAt" = now() WHERE id = $1 AND "chargeDecision" = 'UNDECIDED' RETURNING id`,
     // Dated from its row (midday UTC, the same day across US time zones), so an old sheet never counts toward this year; today only without a date.
     [row.claimId, row.amount, user.id, row.date ? `${row.date}T12:00:00Z` : null]).then(result => result[0]);
    if (!changed) continue;
    await claimEvent(em, user, row.claimId!, 'CHARGE', null, { decision: 'CHARGE', amount: row.amount, date: row.date, fromSheet: true, row: row.row, source: dto.source?.slice(0, 120) ?? null });
    added += 1;
   }
   return { added };
  });
 }
 /**
  * A charge belongs to the undecided claim of the same driver (and truck, when both say one) that happened on or before the
  * charge's date, the nearest first; each claim takes one charge. Fines (wrong signs, tickets) aren't claim charges and are
  * left out; money matters outside claims wait for their own department.
  */
 private async matchCharges(q: Q, input: ChargeImportRowDto[], source?: string) {
  const claims: { id: string; number: number; driverName: string | null; truckNumber: string | null; occurredOn: string | null }[] = await q.query(`SELECT id, number, "driverName", "truckNumber",
   to_char("occurredOn", 'YYYY-MM-DD') AS "occurredOn" FROM claims WHERE "chargeDecision" = 'UNDECIDED' AND status <> 'DISMISSED' AND "driverName" IS NOT NULL`);
  // Charges recorded from a sheet before (the driver on the claim, the amount and the charge's date), so the same list added again records nothing.
  const recorded: { number: number; driverName: string | null; amount: string | null; date: string | null; source: string | null; row: string | null }[] = await q.query(`SELECT c.number, c."driverName", e.metadata->>'amount' AS amount,
   e.metadata->>'date' AS date, e.metadata->>'source' AS source, e.metadata->>'row' AS row FROM claim_events e JOIN claims c ON c.id = e."claimId" WHERE e.event = 'CHARGE' AND e.metadata->>'fromSheet' = 'true'`);
  const usedBefore = new Set<number>();
  const taken = new Set<string>(), words = (value: string) => value.toLowerCase().split(/\s+/).filter(Boolean);
  // The same name, ignoring capitals and spaces; overlaps is only for saying which claims are near (one name the start of the other).
  const sameName = (typed: string, onClaim: string) => { const a = words(typed).join(' '); return a.length > 0 && a === words(onClaim).join(' '); };
  const overlaps = (typed: string, onClaim: string) => { const a = words(typed), b = words(onClaim); return a.length > 0 && b.length > 0 && (a.every((word, i) => b[i] === word) || b.every((word, i) => a[i] === word)); };
  // A truck typed "#112" on a claim is truck 112, as the sheet's is.
  const truckKey = (value: string) => value.trim().replace(/^#\s*/, '').toLowerCase();
  const today = usDay('latest');
  return input.map(row => {
   const problems: string[] = [];
   if (Object.values(row).some(value => typeof value === 'string' && looksLikeSsn(value))) problems.push('A cell looks like an SSN. Take it out of the spreadsheet.');
   const leftOut = /\b(fines?|tickets?|signs?|violations?)\b/i.test(`${row.note ?? ''} ${row.driver ?? ''}`) ? 'A fine, not a claim charge: left out.' : null;
   // A Truck column, when there is one, says the truck; otherwise "Sam 112" in the driver column does.
   const { driverName, truckNumber } = driverAndTruck(row.driver, row.truck);
   const amount = readMoney(row.amount), date = readDate(row.date);
   if (!driverName) problems.push('No driver.');
   if (amount === 'BAD' || amount === null || amount === 0) problems.push('The amount can’t be read.');
   if (date === 'BAD') problems.push('The date can’t be read.');
   else if (date && date > today) problems.push('The date is in the future.');
   for (const [label, value, max] of [['The driver', row.driver, 160], ['The truck', truckNumber, 40], ['The amount', row.amount, 40], ['The date', row.date, 40], ['The note', row.note, 2000]] as const)
    if (value && value.trim().length > max) problems.push(`${label} is longer than ${max.toLocaleString('en-US')} characters.`);
   const day = typeof date === 'string' && date !== 'BAD' ? date : null;
   const earlier = leftOut || problems.length ? undefined : recorded.find((charge, at) => !usedBefore.has(at) && charge.driverName && sameName(driverName!, charge.driverName)
    && Number(charge.amount) === amount && (day ? charge.date === day : !charge.date && !!source && charge.source === source.slice(0, 120) && Number(charge.row) === row.row));
   if (earlier) { usedBefore.add(recorded.indexOf(earlier)); return { row: row.row, driverName, truckNumber, amount: amount as number, date: day, note: row.note?.trim().slice(0, 300) || null,
    claimId: null, claimNumber: null, already: claimNumber(earlier.number), leftOut, problems }; }
   const fits = (claim: typeof claims[number]) => (!truckNumber || !claim.truckNumber || truckKey(claim.truckNumber) === truckKey(truckNumber)) && (!day || !claim.occurredOn || claim.occurredOn <= day);
   // One firm rule (the claims review, Dec 7, 2026): a charge goes only to a claim whose driver is the same name, ignoring capitals
   // and spaces. Anything else ("Sam" against Sam Jones and Sam Lee, or "Sam Jones" against a claim that says only "Sam") is
   // a problem on the row for a person to settle; whose money it is is never guessed.
   const named = leftOut || problems.length ? [] : claims.filter(claim => sameName(driverName!, claim.driverName!) && fits(claim));
   // The driver is named exactly but the date or truck doesn't fit: say which, not that no claim names them.
   const unfit = !leftOut && !problems.length && !named.length ? claims.filter(claim => sameName(driverName!, claim.driverName!)) : [];
   if (unfit.length) {
    const truckOff = !!truckNumber && unfit.every(claim => !!claim.truckNumber && truckKey(claim.truckNumber) !== truckKey(truckNumber));
    const dateOff = !!day && unfit.every(claim => !!claim.occurredOn && claim.occurredOn > day);
    problems.push(truckOff ? `${driverName}’s claims are for another truck, not ${truckNumber}. Check the truck on this row or on the claim.`
     : dateOff ? `${driverName}’s claims happened after ${day}. Check the date on this row or on the claim.`
     : `${driverName}’s claims don’t match this row’s truck and date together. Check them on this row or on the claim.`);
   }
   const near = !leftOut && !problems.length && !named.length ? [...new Set(claims.filter(claim => fits(claim) && overlaps(driverName!, claim.driverName!)).map(claim => claim.driverName!.trim().replace(/\s+/g, ' ')))].sort((x, y) => x.localeCompare(y)) : [];
   if (near.length) problems.push(`No claim names the driver exactly “${driverName}”. Claims name ${near.map(name => `“${name}”`).join(', ')}: write the name as it is on the claim, or correct the claim.`);
   const match = problems.length ? undefined : named.filter(claim => !taken.has(claim.id)).sort((x, y) => (y.occurredOn ?? '').localeCompare(x.occurredOn ?? ''))[0];
   if (!leftOut && !problems.length && !match) problems.push('No undecided claim of this driver to charge.');
   if (match) taken.add(match.id);
   return { row: row.row, driverName, truckNumber, amount: typeof amount === 'number' ? amount : null, date: day, note: row.note?.trim().slice(0, 300) || null,
    claimId: match?.id ?? null, claimNumber: match ? claimNumber(match.number) : null, already: null as string | null, leftOut, problems };
  });
 }
 private async parse(q: Q, input: ClaimImportRowDto[]): Promise<Parsed[]> {
  const mcs: { id: string; name: string; nameKey: string; mcNumber: string | null }[] = await q.query(`SELECT id, name, "nameKey", "mcNumber" FROM mcs`);
  const key = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ');
  const today = usDay('latest');
  const parsed = input.map((row): Parsed => {
   const problems: string[] = [], check: string[] = [];
   // Never echoes the value: a cell that looks like an SSN is named only by its row.
   if (Object.values(row).some(value => typeof value === 'string' && looksLikeSsn(value))) problems.push('A cell looks like an SSN. Take it out of the spreadsheet; SSNs are never kept with claims.');
   if ((row.description ?? '').trim().length > 2000) problems.push('What happened is longer than 2,000 characters.');
   const mcText = row.mc?.trim() || null;
   const mc = mcText ? mcs.find(item => item.nameKey === key(mcText) || item.mcNumber === mcText.replace(/\D/g, '')) : null;
   // Any MC on the list matches: an archived one on purpose (the sheet holds old claims), an accounts-only one as New claim allows.
   if (mcText && !mc) problems.push(`MC “${mcText}” isn’t on the list.`);
   const occurredOn = readDate(row.occurredOn);
   if (occurredOn === 'BAD') problems.push('The date can’t be read.');
   else if (occurredOn && occurredOn > today) problems.push('The date is in the future.');
   else if (!occurredOn) check.push('No date');
   // A Truck column, when the tab has one, says the truck and leaves the driver cell as the name; otherwise "Sam 112" says both.
   const { driverName, truckNumber } = driverAndTruck(row.driver, row.truck);
   if (!driverName) check.push('No driver');
   const broker = splitBroker(row.broker), loadNumber = row.loadNumber?.trim() || null;
   for (const [label, value, max] of [['The driver', driverName, 120], ['The truck number', truckNumber, 40], ['The broker', broker.broker, 160], ['The broker’s contact', broker.brokerContact, 200], ['The load number', loadNumber, 60]] as const)
    if (value && value.length > max) problems.push(`${label} is longer than ${max} characters.`);
   const money: Record<string, number | null | 'BAD'> = { amountClaimed: readMoney(row.amountClaimed), INSURANCE: readMoney(row.insurancePaid), DRIVER: readMoney(row.driverPaid),
    BROKER: readMoney(row.brokerPaid), COMPANY: readMoney(row.companyPaid) };
   for (const [field, value] of Object.entries(money)) if (value === 'BAD') problems.push(`${field === 'amountClaimed' ? 'The amount claimed' : 'An amount paid'} can’t be read.`);
   const description = row.description?.trim() || [driverName, truckNumber ? `Truck ${truckNumber}` : null, broker.broker].filter(Boolean).join(' · ') || '';
   if (!description) problems.push('The row has nothing to say what happened.');
   const statusText = row.status?.trim().toLowerCase() ?? '';
   const status = !statusText ? 'OPEN' : Object.hasOwn(STATUS, statusText) ? STATUS[statusText] : undefined;
   // Filed, in suit and recovering need what filing needs, which a sheet rarely holds: they come in Open, marked to check.
   const filedWords: Record<string, string> = { FILED: 'filed: file it here', IN_SUIT: 'in suit: file it here, then mark it in suit,', RECOVERING: 'recovering: file it here, then mark it recovering,' };
   if (status && filedWords[status]) check.push(`The sheet says ${filedWords[status]} with the insurer’s number and adjuster`);
   if (!status) problems.push(`Status “${row.status}” isn’t one we know: use Open, Filed, In suit, Recovering, Settled, Closed, Denied, Reopened or Dismissed.`);
   const payments = (['INSURANCE', 'DRIVER', 'BROKER', 'COMPANY'] as const).map(payer => ({ payer, amount: money[payer] })).filter((payment): payment is { payer: typeof payment.payer; amount: number } => typeof payment.amount === 'number' && payment.amount > 0);
   return { row: row.row, kind: row.kind, mcId: mc?.id ?? null, mc: mc?.name ?? null, occurredOn: typeof occurredOn === 'string' && occurredOn !== 'BAD' ? occurredOn : null, driverName, truckNumber,
    ...broker, loadNumber, description: description.slice(0, 2000), amountClaimed: typeof money.amountClaimed === 'number' ? money.amountClaimed : null,
    status: !status || filedWords[status] ? 'OPEN' : status, payments, problems, check, already: null };
  });
  // Already here: the same kind, MC, day, driver and load as a claim on file (or an earlier row of this file). A row with
  // neither a day nor a load also needs the same description, so adding the same sheet again never adds it twice while
  // unrelated undated claims still don't match each other.
  const existing: { number: number; kind: string; mcId: string | null; occurredOn: string | null; driverName: string | null; loadNumber: string | null; description: string }[] = await q.query(`SELECT number, kind, "mcId",
   to_char("occurredOn", 'YYYY-MM-DD') AS "occurredOn", "driverName", "loadNumber", description FROM claims`);
  const text = (value: string | null) => (value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  const same = (a: { kind: string; mcId: string | null; occurredOn: string | null; driverName: string | null; loadNumber: string | null; description: string }, b: typeof a) => a.kind === b.kind && a.mcId === b.mcId
   && a.occurredOn === b.occurredOn && text(a.driverName) === text(b.driverName) && (a.loadNumber ?? '') === (b.loadNumber ?? '')
   && (!!(a.occurredOn || a.loadNumber) || (!!text(a.description) && text(a.description) === text(b.description)));
  parsed.forEach((row, index) => {
   const found = existing.find(claim => same(claim, row));
   if (found) row.already = claimNumber(found.number);
   else { const earlier = parsed.slice(0, index).find(other => !other.problems.length && !other.already && same(other, row)); if (earlier) row.already = `row ${earlier.row}`; }
  });
  return parsed;
 }
}
