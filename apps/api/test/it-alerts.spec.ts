import { ALERT_ROUTES, alertTargets, groupButton, groupLine, IT_PEOPLE } from '../src/modules/updates/groups';
import { alertsFor } from '../src/modules/updates/notifications.service';
import { overdueMessage, staffAlertMessage } from '../src/modules/updates/notification-messages';
import { businessMorning } from '../src/modules/updates/overdue';
import { Role } from '../src/modules/users/user.entity';

// IT alerts for a one-person IT department (the user's decision 2026-12-09).
describe('IT alerts reach IT people', () => {
  it('names IT people on every IT route, and the GM on the escalation only', () => {
    const people = Object.fromEntries(ALERT_ROUTES.map(route => [route.alert, route.people]));
    for (const alert of ['IT_SETUP', 'IT_REMOVAL', 'IT_LEAVE', 'IT_SIGN_IN', 'IT_SEAT', 'IT_ACCOUNT', 'IT_OVERDUE']) expect([alert, people[alert]]).toEqual([alert, IT_PEOPLE]);
    expect(people.IT_OVERDUE_GM).toBe('Every GM');
    expect(ALERT_ROUTES.find(route => route.alert === 'IT_OVERDUE_GM')!.choices).toEqual(['PEOPLE']);
  });

  /** A fake EntityManager: the administrator's choice for the alert (or none) and whether IT's group is linked. */
  const em = (sendTo: string | null, groupLinked: boolean) => ({ query: async <T>(sql: string): Promise<T> => (sql.includes('telegram_alert_routes') ? (sendTo ? [{ sendTo }] : []) : (groupLinked ? [{ id: 'group-1' }] : [])) as T });
  it('falls back from a group-only IT alert to IT people when the group isn’t linked or was lost', async () => {
    expect(await alertTargets(em(null, true), 'IT_SIGN_IN_WAITING')).toEqual({ people: false, groupId: 'group-1' });
    expect(await alertTargets(em(null, false), 'IT_SIGN_IN_WAITING')).toEqual({ people: true, groupId: null });
    expect(await alertTargets(em('GROUP', false), 'IT_ACCOUNT_WAITING')).toEqual({ people: true, groupId: null });
    expect(await alertTargets(em(null, true), 'IT_ACCOUNT_WAITING')).toEqual({ people: true, groupId: 'group-1' });
    // Section 98: the Load recovery group, else every recovery manager.
    expect(await alertTargets(em(null, true), 'LR_NEW')).toEqual({ people: false, groupId: 'group-1' });
    expect(await alertTargets(em(null, false), 'LR_NEW')).toEqual({ people: true, groupId: null });
    // Onboarding updates name people, so they have nobody else to go to.
    expect(await alertTargets(em(null, false), 'ONB_REVIEW')).toEqual({ people: false, groupId: null });
  });

  it('lists IT’s alerts in Account security for an administrator only while they are IT people', () => {
    const it = ['IT_SETUP_WAITING', 'IT_REMOVAL_WAITING', 'IT_LEAVE', 'LB_SEAT_WAITING', 'IT_ACCOUNT_WAITING', 'IT_SIGN_IN_WAITING', 'IT_REMOVAL_OVERDUE', 'IT_HELP_WAITING', 'IT_HELP_URGENT', 'IT_HELP_POSSIBLE', 'IT_HELP_PASSWORD'];
    expect(alertsFor(Role.IT_SPECIALIST, false)).toEqual(it);
    expect(alertsFor(Role.SYSTEM_ADMIN, false, true)).toEqual(['REVIEW_WAITING', ...it, 'EMERGENCY_SIGN_IN', 'ADMIN_CHANGED', 'LB_SEAT_ASKED']);
    expect(alertsFor(Role.SYSTEM_ADMIN, false, false)).toEqual(['REVIEW_WAITING', 'EMERGENCY_SIGN_IN', 'ADMIN_CHANGED', 'LB_SEAT_ASKED']);
    expect(alertsFor(Role.GENERAL_MANAGER, false)).toContain('IT_OVERDUE_TO_GM');
    // The emergency account is never told about its own sign-ins, nor about a changed administrator (section 92).
    expect(alertsFor(Role.SYSTEM_ADMIN, false, false, true)).toEqual([]);
    expect(alertsFor(Role.DISPATCHER_MANAGER, false)).not.toContain('IT_OVERDUE_TO_GM');
    // Section 98: load recoveries are told to recovery managers only, never the GM.
    expect(alertsFor(Role.RECOVERY_MANAGER, false)).toEqual(['LOAD_RECOVERY']);
    expect(alertsFor(Role.GENERAL_MANAGER, false)).not.toContain('LOAD_RECOVERY');
    // Section 102: and to whoever can also run them.
    expect([alertsFor(Role.TEAM_LEAD, false, false, false, true), alertsFor(Role.TEAM_LEAD, false)].map(all => all.includes('LOAD_RECOVERY'))).toEqual([true, false]);
  });

  it('words the new alerts without names, with a link to the work', () => {
    expect(staffAlertMessage('IT_ACCOUNT_WAITING', 'https://example.test/it/tasks/accounts/1')).toBe('A company account is waiting to be closed, or a move’s new accounts to be set up, in UGEM Workspace.\n\nhttps://example.test/it/tasks/accounts/1');
    expect(groupLine('IT_ACCOUNT_WAITING', 2)).toBe('2 company account requests waiting.');
    expect(groupButton('IT_ACCOUNT_WAITING')).toEqual({ text: 'Open IT tasks', path: '/it/tasks?view=accounts' });
    expect(groupButton('IT_REMOVAL_OVERDUE')).toEqual({ text: 'Open IT tasks', path: '/it/tasks?view=removal' });
    expect(overdueMessage('IT_REMOVAL_OVERDUE', { count: 3, oldest: '2026-12-01' }, 'https://example.test/it/tasks?view=removal'))
      .toBe('3 removals of leaving people’s access are past their day in UGEM Workspace. The oldest was due Dec 1.\n\nhttps://example.test/it/tasks?view=removal');
    expect(overdueMessage('IT_OVERDUE_TO_GM', { count: 1, oldest: '2026-12-07' }, 'https://example.test/x'))
      .toBe('1 removal of a leaving person’s access is more than a day overdue in UGEM Workspace. The oldest was due Dec 7. IT may be away: check with them, or ask an administrator to cover.\n\nhttps://example.test/x');
  });

  it('sends the overdue count on US Eastern business mornings only', () => {
    expect(businessMorning(new Date('2026-12-07T12:59:00Z'))).toBe(false); // Monday 7:59 AM Eastern
    expect(businessMorning(new Date('2026-12-07T13:00:00Z'))).toBe(true); // Monday 8:00 AM
    expect(businessMorning(new Date('2026-12-11T22:00:00Z'))).toBe(true); // Friday 5 PM
    expect(businessMorning(new Date('2026-12-12T15:00:00Z'))).toBe(false); // Saturday
    expect(businessMorning(new Date('2026-12-14T04:30:00Z'))).toBe(false); // Sunday 11:30 PM Eastern, Monday in UTC
  });
});
