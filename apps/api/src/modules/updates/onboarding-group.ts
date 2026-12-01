import type { EntityManager } from 'typeorm';
import { queueGroupOnly, type OnboardingKind } from './groups';

/**
 * The onboarding and offboarding group (section 48, approved 2026-11-30, with names by the user's decision). It gets an
 * update when an application is sent for review, someone is approved, IT finishes their setup, someone is marked as leaving,
 * their last day comes and IT removes their access. The outbox keeps only the kind and the record it points to; the name,
 * position, MC and team (and a last day) are read when the message is sent. Never phone numbers, emails, reasons for
 * leaving, documents or anything else from the application.
 */
export async function queueOnboarding(em: Pick<EntityManager, 'query'>, kind: OnboardingKind, referenceId: string) {
 await queueGroupOnly(em, kind, referenceId);
}

const day = (value: string | Date) => new Date(typeof value === 'string' ? `${value.slice(0, 10)}T12:00:00Z` : value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const WORDS: Record<OnboardingKind, string> = { ONB_REVIEW: 'Sent for review', ONB_APPROVED: 'Approved', ONB_SETUP_DONE: 'IT setup done', ONB_LEAVING: 'Leaving', ONB_LAST_DAY: 'Last day today', ONB_REMOVED: 'Access removed' };

/** One line per update, naming the person as they are recorded now; null when the record can't be read any more. */
export async function onboardingLines(em: Pick<EntityManager, 'query'>, kind: OnboardingKind, ids: string[]): Promise<(string | null)[]> {
 if (kind === 'ONB_REVIEW') {
  // An application: the name from its latest submitted revision, the American name when both parts are there.
  const rows: { id: string; name: string | null }[] = await em.query(`SELECT a.id, (SELECT CASE WHEN nullif(trim(s.fields->>'preferredAmericanFirstName'), '') IS NOT NULL AND nullif(trim(s.fields->>'preferredAmericanLastName'), '') IS NOT NULL
     THEN trim(s.fields->>'preferredAmericanFirstName') || ' ' || trim(s.fields->>'preferredAmericanLastName') ELSE nullif(trim(concat(s.fields->>'firstName', ' ', s.fields->>'lastName')), '') END
    FROM application_submissions s WHERE s."applicationId" = a.id ORDER BY s."createdAt" DESC LIMIT 1) AS name FROM dispatcher_applications a WHERE a.id = ANY($1)`, [ids]);
  return ids.map(id => { const name = rows.find(row => row.id === id)?.name; return name ? `${WORDS[kind]}: ${name}.` : null; });
 }
 const rows: { id: string; name: string; position: string; supportType: string; mc: string | null; team: string | null; lastDay: string | null }[] = await em.query(`SELECT d.id, d."firstName" || ' ' || d."lastName" AS name, d.position, d."supportType",
   coalesce(m.name, sm.name, (SELECT lm.name FROM member_assignments la JOIN mcs lm ON lm.id = la."mcId" WHERE la."memberId" = d.id ORDER BY la."startedAt" DESC LIMIT 1)) AS mc, coalesce(t.name, st.name) AS team,
   (SELECT n."lastDay"::text FROM member_notices n WHERE n."memberId" = d.id AND n."cancelledAt" IS NULL AND n."finishedAt" IS NULL ORDER BY n."createdAt" DESC LIMIT 1) AS "lastDay"
  FROM dispatch_members d
  LEFT JOIN member_assignments a ON a."memberId" = d.id AND a."endedAt" IS NULL LEFT JOIN mcs m ON m.id = a."mcId" LEFT JOIN teams t ON t.id = a."teamId"
  LEFT JOIN member_support_links l ON l."supportId" = d.id AND l."endedAt" IS NULL
  LEFT JOIN member_assignments sa ON sa."memberId" = l."dispatcherId" AND sa."endedAt" IS NULL LEFT JOIN teams st ON st.id = coalesce(l."teamId", sa."teamId") LEFT JOIN mcs sm ON sm.id = coalesce(st."mcId", sa."mcId")
  WHERE d.id = ANY($1)`, [ids]);
 return ids.map(id => {
  const row = rows.find(item => item.id === id);
  if (!row) return null;
  const position = row.position === 'DISPATCHER' ? 'Dispatcher' : row.supportType === 'UPDATER' ? 'Updater' : 'Support';
  const place = row.mc ? `${row.mc}${row.team ? ` (${row.team})` : ''}` : null;
  if (kind === 'ONB_APPROVED') return `${WORDS[kind]}: ${row.name}, ${position}${place ? ` at ${place}` : ''}.`;
  if (kind === 'ONB_LEAVING') return `${WORDS[kind]}: ${row.name}${row.mc ? `, ${row.mc}` : ''}${row.lastDay ? `, last day ${day(row.lastDay)}` : ''}.`;
  return `${WORDS[kind]}: ${row.name}.`;
 });
}
