import { apiRequest, requirePage } from '@/lib/auth';
import { driverListSchema, dueReviewsSchema, expiringSchema, notificationsSchema, readResponse } from '@/lib/api-schemas';
import { SafetyHome } from '@/features/safety/safety-home';
import type { DueList, ExpiringList } from '@/features/safety/expiring-documents';
import type { DriverRow } from '@/features/safety/types';
import type { Notifications } from '@/features/it/types';
export const metadata = { title: 'Safety' };
/** Safety's home (section 59, SafetyHomeScreen): what waits for the person today, from the lists they already have. */
export default async function SafetyHomePage() {
  const { user } = await requirePage('safetyhome');
  const [drivers, expiring, due, notices] = await Promise.all([apiRequest('safety/drivers'), apiRequest('safety/expiring'), apiRequest('safety/due'), apiRequest('notifications')]);
  if (!drivers.ok || !expiring.ok || !due.ok) throw new Error('Unable to load the Safety home');
  const [list, expiringList, dueList] = await Promise.all([readResponse<{ items: DriverRow[] }>(drivers, 'drivers', driverListSchema),
    readResponse<ExpiringList>(expiring, 'expiring documents', expiringSchema), readResponse<DueList>(due, 'due reviews', dueReviewsSchema)]);
  // An older API answers 403 for Safety roles: the page shows no Updates then.
  // A malformed answer leaves Updates out rather than failing the page.
  const parsed = notices.ok ? notificationsSchema.safeParse(await notices.json().catch(() => null)) : null;
  const updates = parsed?.success ? parsed.data as Notifications : null;
  return <SafetyHome role={user.role} meId={user.id} drivers={list.items} expiring={expiringList} due={dueList} updates={updates} />;
}
