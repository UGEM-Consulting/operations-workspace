import { Role } from '../src/modules/users/user.entity';
import { grantCounts, ownsDepartment, type ViewDepartment, viewGrants } from '../src/modules/users/view-access';

// Section 102: a grant a newer release gave, read by this one while it still answers or after it was put back.
describe('view-only access from a newer release', () => {
  const NEWER = 'SOMETHING_NEWER' as ViewDepartment;
  it('gives nothing and stops nothing', async () => {
    const q = { query: async () => [{ department: 'SAFETY', withFiles: false }, { department: NEWER, withFiles: false }] } as unknown as Parameters<typeof viewGrants>[0];
    expect(await viewGrants(q, { id: 'x', role: Role.IT_SPECIALIST })).toEqual([{ department: 'SAFETY', withFiles: false }]);
    expect(await viewGrants(q, { id: 'x', role: Role.SAFETY_STAFF })).toEqual([]);
    expect([ownsDepartment(Role.IT_SPECIALIST, NEWER), grantCounts(Role.IT_SPECIALIST, NEWER), grantCounts(Role.IT_SPECIALIST, 'SAFETY'), grantCounts(Role.SAFETY_STAFF, 'SAFETY')]).toEqual([false, false, true, false]);
  });
});
