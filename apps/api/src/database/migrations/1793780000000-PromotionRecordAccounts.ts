import { MigrationInterface, QueryRunner } from 'typeorm';

const phone = (expr: string) => `nullif(regexp_replace(regexp_replace(coalesce(${expr}, ''), '\\D', '', 'g'), '^1(?=\\d{10}$)', ''), '')`;
/** Someone else here now owns this company email or number (as accountOwners reads it): a record, a setup, an open account at another company, or one handed over. */
const ownedByOthers = (email: boolean, value: string) => {
 const match = (expr: string) => email ? `lower(trim(${expr})) = lower(trim(${value}))` : `${phone(expr)} = ${phone(value)}`;
 const [recorded, setup, account] = email ? ['e2."companyEmail"', 'r2."companyEmail"', 'x."companyEmail"'] : ['e2."ringCentralNumber"', 'r2."assignedRingCentralPhoneNumber"', 'x."ringCentralNumber"'];
 return `EXISTS (SELECT 1 FROM (
   SELECT e2."memberId" AS m FROM existing_member_records e2 WHERE ${match(recorded)}
   UNION ALL SELECT r2."memberId" FROM it_onboarding_requests r2 WHERE r2."memberId" IS NOT NULL AND r2."cancelledAt" IS NULL AND ${match(setup)}
   UNION ALL SELECT d2.id FROM it_onboarding_requests r2 JOIN dispatch_members d2 ON d2."applicationId" = r2."applicationId" WHERE r2."cancelledAt" IS NULL AND ${match(setup)}
   UNION ALL SELECT x."memberId" FROM member_company_accounts x WHERE x.status <> 'CLOSED' AND ${match(account)}
   UNION ALL SELECT s."memberId" FROM member_shared_accounts s WHERE s.kind = '${email ? 'EMAIL' : 'RINGCENTRAL'}' AND s."handedOverAt" IS NOT NULL AND s."endedAt" IS NULL AND ${match('s.value')}
  ) o JOIN dispatch_members d ON d.id = o.m WHERE d.status <> 'LEFT' AND d.id <> t.member)`;
};

/**
 * A one-off data fix for promotions made before carrySupportSetups read the manager's record (2026-12-17): an open dispatcher
 * setup a promotion started gets, in each account field still empty, what the person's manager recorded by hand, by the same
 * rule (the extension only with its own number, by digits; a company email or number someone else here owns stays behind,
 * with that number's extension). Prefilled only: no task changes, and what IT already typed is kept. The version moves on so
 * an open checklist reloads. An automatic data fix with no activity row, like the promotion's own prefill.
 */
export class PromotionRecordAccounts1793780000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`WITH t AS (
    SELECT r.id, p."supportId" AS member, r."assignedRingCentralPhoneNumber" AS had, e."companyEmail" AS email, e."ringCentralNumber" AS number,
     e."ringCentralExtension" AS ext, e."datEmail" AS dat, e."truckstopEmail" AS ts
    FROM it_onboarding_requests r
    JOIN promotion_requests p ON p."itRequestId" = r.id AND p.status = 'APPROVED'
    JOIN existing_member_records e ON e."memberId" = p."supportId"
    WHERE r.purpose = 'DISPATCHER' AND r."completedAt" IS NULL AND r."cancelledAt" IS NULL
   ), free AS (
    SELECT t.*, CASE WHEN t.email IS NOT NULL AND NOT ${ownedByOthers(true, 't.email')} THEN t.email END AS "freeEmail",
     CASE WHEN t.number IS NOT NULL AND NOT ${ownedByOthers(false, 't.number')} THEN t.number END AS "freeNumber"
    FROM t
   ), next AS (
    SELECT f.id, f."freeEmail", f.dat, f.ts, coalesce(f.had, f."freeNumber") AS number,
     CASE WHEN f.number IS NOT NULL AND f."freeNumber" IS NULL THEN NULL
      WHEN coalesce(f.had, f."freeNumber") IS NULL THEN f.ext
      WHEN ${phone('f."freeNumber"')} = ${phone('coalesce(f.had, f."freeNumber")')} THEN f.ext END AS ext
    FROM free f
   )
   UPDATE it_onboarding_requests r SET
    "companyEmail" = coalesce(r."companyEmail", n."freeEmail"), "assignedRingCentralPhoneNumber" = n.number,
    "ringCentralExtension" = coalesce(r."ringCentralExtension", n.ext), "datEmail" = coalesce(r."datEmail", n.dat),
    "truckstopEmail" = coalesce(r."truckstopEmail", n.ts), version = r.version + 1, "updatedAt" = now()
   FROM next n WHERE n.id = r.id AND (
    (r."companyEmail" IS NULL AND n."freeEmail" IS NOT NULL) OR (r."assignedRingCentralPhoneNumber" IS NULL AND n.number IS NOT NULL)
    OR (r."ringCentralExtension" IS NULL AND n.ext IS NOT NULL) OR (r."datEmail" IS NULL AND n.dat IS NOT NULL) OR (r."truckstopEmail" IS NULL AND n.ts IS NOT NULL))`);
 }
 async down(): Promise<void> {
  // Nothing to undo: the values filled in are the person's own, and which were filled here isn't kept.
 }
}
