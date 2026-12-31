import { createHash } from 'node:crypto';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { IsIn, IsString, Matches, MaxLength } from 'class-validator';
import { NoSsn } from '../safety/pii';
import type { AccountKind } from './account-closures';
import type { Aside, Said } from './last-read';

/**
 * Section 99, slice 9: Keep it on. IT says why a replaced account of someone working here stays on; it leaves Needs attention until what
 * Google or RingCentral says, or the record, changes. Kept in the compare pages' own tables (google_known, rc_known) under this kind,
 * which their requests refuse. A mark that no longer holds is deleted at the next good read, never only hidden.
 */
export const KEPT_ON = 'REPLACED';
export class NotKeptDto {
  @IsIn(['EMAIL', 'NUMBER']) kind!: AccountKind;
  @IsString() @MaxLength(254) value!: string;
}
export class KeepOnDto extends NotKeptDto {
  @IsString() @MaxLength(500) @NoSsn() note!: string;
  /** What the row showed (Said.keep), so an answer never covers an account that changed since. */
  @Matches(/^[0-9a-f]{64}$/) seen!: string;
}
export type KnownMark = { note: string; by: string | null; at: Date };
const hash = (parts: unknown[]) => createHash('sha256').update(JSON.stringify(parts)).digest('hex');
/**
 * What a mark holds to: what the service says of the account (service: its state and whose user it is), the main one each of its people has
 * now, and everyone who holds it. A hash, so it keeps no name, email or number.
 */
export const keptSeen = (service: unknown[], aside: Aside, holders: { memberId: string; status: string }[]) =>
  hash([service, aside.people.map(person => [person.memberId, person.main]).sort(), holders.map(holder => [holder.memberId, holder.status === 'LEFT']).sort()]);
/** The row of the register, from its row in each account that has it on: kept only while every one is, and one hash for them all. */
export function keptIn(rows: { account: string | null; seen: string; known: KnownMark | null }[]): Pick<Said, 'known' | 'keep'> {
  return { known: rows.every(row => row.known) ? rows[0].known : null, keep: hash(rows.map(row => [row.account, row.seen]).sort()) };
}
export const keptNote = (note: string) => { const text = note.trim(); if (!text) throw new BadRequestException('Say why it stays on.'); return text; };
export const keptChanged = () => new ConflictException('This account changed meanwhile. Close this and check the row again.');
