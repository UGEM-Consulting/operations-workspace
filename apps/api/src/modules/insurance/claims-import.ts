import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { looksLikeSsn } from '../safety/pii';
import { usDay } from '../safety/screening-rules';
import type { User } from '../users/user.entity';
import { claimEvent, claimNumber } from './claims';
import { requireClaims } from './company-docs';
import type { ClaimImportDto, ClaimImportRowDto, ClaimKind } from './insurance.dto';

type Q = Pick<EntityManager, 'query'>;
const IMPORT_LOCK = 42002043;

/** A date as a spreadsheet saves it: 2026-03-14, 3/14/2026 or 3/14/26. */
export function readDate(value: string | undefined): string | null | 'BAD' {
 const text = value?.trim();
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
const STATUS: Record<string, string> = { open: 'OPEN', pending: 'OPEN', filed: 'FILED', 'in progress': 'FILED', settled: 'SETTLED', paid: 'SETTLED', closed: 'CLOSED', denied: 'DISMISSED', dismissed: 'DISMISSED', 'no claim': 'DISMISSED' };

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
   if (mcText && !mc) problems.push(`MC “${mcText}” isn’t on the list.`);
   const occurredOn = readDate(row.occurredOn);
   if (occurredOn === 'BAD') problems.push('The date can’t be read.');
   else if (occurredOn && occurredOn > today) problems.push('The date is in the future.');
   else if (!occurredOn) check.push('No date');
   const { driverName, truckNumber } = splitDriver(row.driver);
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
   if (status === 'FILED') check.push('The sheet says filed: file it here with the insurer’s number and adjuster');
   if (!status) problems.push(`Status “${row.status}” isn’t one we know: use Open, Filed, Settled, Closed or Dismissed.`);
   const payments = (['INSURANCE', 'DRIVER', 'BROKER', 'COMPANY'] as const).map(payer => ({ payer, amount: money[payer] })).filter((payment): payment is { payer: typeof payment.payer; amount: number } => typeof payment.amount === 'number' && payment.amount > 0);
   return { row: row.row, kind: row.kind, mcId: mc?.id ?? null, mc: mc?.name ?? null, occurredOn: typeof occurredOn === 'string' && occurredOn !== 'BAD' ? occurredOn : null, driverName, truckNumber,
    ...broker, loadNumber, description: description.slice(0, 2000), amountClaimed: typeof money.amountClaimed === 'number' ? money.amountClaimed : null,
    status: !status || status === 'FILED' ? 'OPEN' : status, payments, problems, check, already: null };
  });
  // Already here: the same kind, MC, day, driver and load as a claim on file (or an earlier row of this file).
  const existing: { number: number; kind: string; mcId: string | null; occurredOn: string | null; driverName: string | null; loadNumber: string | null }[] = await q.query(`SELECT number, kind, "mcId",
   to_char("occurredOn", 'YYYY-MM-DD') AS "occurredOn", "driverName", "loadNumber" FROM claims`);
  const same = (a: { kind: string; mcId: string | null; occurredOn: string | null; driverName: string | null; loadNumber: string | null }, b: typeof a) => a.kind === b.kind && a.mcId === b.mcId
   && a.occurredOn === b.occurredOn && (a.driverName ?? '').toLowerCase() === (b.driverName ?? '').toLowerCase() && (a.loadNumber ?? '') === (b.loadNumber ?? '') && !!(a.occurredOn || a.loadNumber);
  parsed.forEach((row, index) => {
   const found = existing.find(claim => same(claim, row));
   if (found) row.already = claimNumber(found.number);
   else { const earlier = parsed.slice(0, index).find(other => !other.problems.length && !other.already && same(other, row)); if (earlier) row.already = `row ${earlier.row}`; }
  });
  return parsed;
 }
}
