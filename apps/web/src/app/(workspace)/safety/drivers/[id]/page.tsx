import { notFound } from 'next/navigation';
import { apiRequest, requirePage } from '@/lib/auth';
import { driverProfileSchema, readResponse, safetyPeopleSchema } from '@/lib/api-schemas';
import { DriverProfileView } from '@/features/safety/driver-profile';
import { DECIDER_ROLES, SCREENER_ROLES, type DriverProfile, type SafetyPeople } from '@/features/safety/types';
export const metadata = { title: 'Driver' };
export default async function DriverPage({ params }: { params: Promise<{ id: string }> }) {
  const identity = await requirePage('drivers');
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [driver, people] = await Promise.all([apiRequest(`safety/drivers/${id}`), apiRequest('safety/people')]);
  if (driver.status === 404) notFound();
  if (!driver.ok || !people.ok) throw new Error('Unable to load the driver');
  const [profile, peopleList] = await Promise.all([readResponse<DriverProfile>(driver, 'driver', driverProfileSchema), readResponse<SafetyPeople>(people, 'Safety people', safetyPeopleSchema)]);
  // The API decides; these only choose which actions to offer.
  const owns = profile.owners.some(row => row.endedAt === null && row.owner?.id === identity.user.id);
  // After a driver leaves, their last Safety Manager still marks the truck's group updated (as the API allows).
  const lastOwner = profile.status === 'LEFT' && profile.owners[0]?.owner?.id === identity.user.id;
  return <DriverProfileView driver={profile} people={peopleList} screener={SCREENER_ROLES.includes(identity.user.role)} decider={DECIDER_ROLES.includes(identity.user.role)} owns={owns} lastOwner={lastOwner} />;
}
