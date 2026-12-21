import type { EntityManager } from 'typeorm';
import { datedDueSql } from '../it/due';
import { usDay } from '../safety/screening-rules';

/**
 * Removals still open after their day (the user's decision 2026-12-09). A removal is due on its dueOn (the last day, or the
 * day a manager asked to remove access now), never before the day IT was asked (datedDueSql); it is overdue from the next
 * US Eastern day, and a full day overdue once that next day has passed too. fullDays 0 counts every overdue removal, 1 those a full day overdue (escalated to the GM).
 */
export async function overdueRemovals(db: Pick<EntityManager, 'query'>, fullDays: 0 | 1, now = new Date()): Promise<{ count: number; oldest: string | null }> {
 const [row]: { count: number; oldest: string | null }[] = await db.query(`SELECT count(*)::integer AS count, min(${datedDueSql()})::text AS oldest FROM it_removal_requests
  WHERE "completedAt" IS NULL AND "cancelledAt" IS NULL AND ${datedDueSql()} < $1::date - $2::integer`, [usDay('latest', now), fullDays]);
 return row;
}
/** US Eastern business mornings (Monday to Friday, from 8 AM), when the overdue count is sent. Holidays aren't known. */
export const OVERDUE_HOUR = 8;
export function businessMorning(now = new Date()): boolean {
 const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', hourCycle: 'h23' }).formatToParts(now);
 const weekday = parts.find(part => part.type === 'weekday')?.value, hour = Number(parts.find(part => part.type === 'hour')?.value);
 return weekday !== 'Sat' && weekday !== 'Sun' && hour >= OVERDUE_HOUR;
}
