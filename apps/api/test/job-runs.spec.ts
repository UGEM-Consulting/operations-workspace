import { noteJobFailure, trackJob } from '../src/modules/health/job-runs';

// Section 67 part 2: a run counts as failed when its work throws, notes a failure it caught itself, or says so in its result.
describe('trackJob', () => {
  const recorded = () => { const calls: unknown[][] = []; return { calls, db: { query: async <T>(_sql: string, params?: unknown[]) => { calls.push(params ?? []); return [] as T; } } }; };
  it('records a clean run as working', async () => {
    const { calls, db } = recorded();
    await trackJob(db, 'LEAVING', async () => ({ failed: 0 }), result => result.failed > 0);
    expect(calls).toEqual([['LEAVING', true, null]]);
  });
  it('records a run that caught its own error, or reported failures, as failed', async () => {
    const { calls, db } = recorded();
    await trackJob(db, 'SAFETY_REMINDERS', async () => { noteJobFailure('SAFETY_REMINDERS', { code: '57014' }); });
    await trackJob(db, 'LEAVING', async () => ({ failed: 2 }), result => result.failed > 0);
    expect(calls).toEqual([['SAFETY_REMINDERS', false, '57014'], ['LEAVING', false, 'FAILED']]);
    // The note belongs to that run only.
    await trackJob(db, 'SAFETY_REMINDERS', async () => undefined);
    expect(calls[2]).toEqual(['SAFETY_REMINDERS', true, null]);
  });
  it('passes on an error the work throws, recording it', async () => {
    const { calls, db } = recorded();
    await expect(trackJob(db, 'RETENTION', async () => { throw Object.assign(new Error('x'), { code: '08006' }); })).rejects.toThrow('x');
    expect(calls).toEqual([['RETENTION', false, '08006']]);
  });
});
