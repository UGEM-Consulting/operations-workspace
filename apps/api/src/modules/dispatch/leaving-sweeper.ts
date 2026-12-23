import { DataSource } from 'typeorm';
import { BeforeApplicationShutdown, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { JOB_RULES, trackJob } from '../health/job-runs';
import { DispatchService } from './dispatch.service';
import { LeaveService } from './leave.service';
import { BringBackService } from './bring-back';

const EVERY_MS = JOB_RULES.LEAVING.everyMs, FIRST_AFTER_MS = 60_000;

/**
 * Notice periods: on a timer, alerts IT when a scheduled removal falls due, and marks dispatchers as left once their last
 * day has passed and everyone is reassigned (so within minutes of the last reassignment). One instance runs at a time
 * (an advisory lock in DispatchService.sweepLeaving); a missed run is simply picked up by the next.
 */
@Injectable()
export class LeavingSweeper implements OnApplicationBootstrap, BeforeApplicationShutdown {
 private timers: NodeJS.Timeout[] = [];
 constructor(private readonly db: DataSource, private readonly dispatch: DispatchService, private readonly leaves: LeaveService, private readonly bringBack: BringBackService) {}
 onApplicationBootstrap() {
  const run = () => void trackJob(this.db, 'LEAVING', () => this.run(), { failed: result => result.failed > 0 }).catch(() => undefined);
  const first = setTimeout(run, FIRST_AFTER_MS); first.unref();
  const every = setInterval(run, EVERY_MS); every.unref();
  this.timers = [first, every];
 }
 beforeApplicationShutdown() { for (const timer of this.timers) clearTimeout(timer); this.timers = []; }
 /** Never throws: the next run tries again. */
 // Leave (section 35) starts and ends on the same timer, after the last-day job.
 async run() {
  const leaving = await this.dispatch.sweepLeaving().catch(() => ({ alerted: 0, left: 0, failed: 1 }));
  // Removals past their day: a count each business morning (once a day, whichever instance gets there first).
  const overdue = await this.dispatch.sweepOverdue().then(() => 0, () => 1);
  const leave = await this.leaves.sweep().catch(() => ({ started: 0, returned: 0, failed: 1 }));
  // Someone rehired with nothing asked of IT becomes Active on their first day back (section 41).
  const rehired = await this.bringBack.sweep().catch(() => -1);
  return { ...leaving, ...leave, rehired: Math.max(rehired, 0), failed: leaving.failed + overdue + leave.failed + (rehired < 0 ? 1 : 0) };
 }
}
