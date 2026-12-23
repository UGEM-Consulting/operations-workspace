import { noteJobFailure, skipJobRun, trackJob, unfinishedJobRun } from '../src/modules/health/job-runs';

// Section 67 part 2: a run counts as failed when its work throws, notes a failure it caught itself, or says so in its result;
// a run with nothing to do finished without doing either (section 90).
describe('trackJob', () => {
  const recorded = () => { const calls: unknown[][] = []; return { calls, db: { query: async <T>(_sql: string, params?: unknown[]) => { calls.push(params ?? []); return [] as T; } } }; };
  it('records a clean run as working', async () => {
    const { calls, db } = recorded();
    await trackJob(db, 'LEAVING', async () => ({ failed: 0 }), { failed: result => result.failed > 0 });
    expect(calls).toEqual([['LEAVING', true, null]]);
  });
  it('records a run that caught its own error, or reported failures, as failed', async () => {
    const { calls, db } = recorded();
    await trackJob(db, 'SAFETY_REMINDERS', async () => { noteJobFailure({ code: '57014' }); });
    await trackJob(db, 'LEAVING', async () => ({ failed: 2 }), { failed: result => result.failed > 0 });
    expect(calls).toEqual([['SAFETY_REMINDERS', false, '57014'], ['LEAVING', false, 'FAILED']]);
  });
  it('keeps overlapping runs’ failures apart, and ignores failures outside a run', async () => {
    const { calls, db } = recorded();
    noteJobFailure({ code: 'OUTSIDE' });
    let release!: () => void;
    const slow = trackJob(db, 'CLAIM_VIDEOS', async () => { await new Promise<void>(resolve => { release = resolve; }); noteJobFailure({ code: 'SLOW' }); });
    await trackJob(db, 'CLAIM_VIDEOS', async () => undefined);
    release(); await slow;
    expect(calls).toEqual([['CLAIM_VIDEOS', true, null], ['CLAIM_VIDEOS', false, 'SLOW']]);
  });
  it('records a run with nothing to do as skipped, and passes on an error the work throws', async () => {
    const { calls, db } = recorded();
    await trackJob(db, 'RETENTION', async () => null, { skipped: result => result === null });
    await trackJob(db, 'SCAN_SWEEPER', async () => { skipJobRun(); });
    await expect(trackJob(db, 'RETENTION', async () => { throw Object.assign(new Error('x'), { code: '08006' }); })).rejects.toThrow('x');
    expect(calls).toEqual([['RETENTION', true], ['SCAN_SWEEPER', true], ['RETENTION', false, '08006']]);
  });
  it('records a run stopped by another one as not finished, and a failure in it as a failure (section 90)', async () => {
    const { calls, db } = recorded();
    await trackJob(db, 'LEAVING', async () => { unfinishedJobRun(); });
    await trackJob(db, 'RETENTION', async () => { unfinishedJobRun(); return null; }, { skipped: result => result === null });
    await trackJob(db, 'LEAVING', async () => { unfinishedJobRun(); noteJobFailure({ code: '57014' }); });
    expect(calls).toEqual([['LEAVING', false], ['RETENTION', false], ['LEAVING', false, '57014']]);
  });
});
