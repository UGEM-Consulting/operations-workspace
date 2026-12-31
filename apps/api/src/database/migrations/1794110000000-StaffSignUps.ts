import { MigrationInterface, QueryRunner } from 'typeorm';
// Sign-up links for new staff (section 104, approved Dec 31, 2026; docs/workflow/sheets/section-104-sign-up-links.md).
// - staff_sign_ups: one row for each link an administrator shared: the link's SHA-256 hash, the role and an optional note. Once someone
//   signed up with it: their name, email, and the hashes of their password and code. Those and the note go when the link ends; the rest
//   of the row 14 days later.
// Additive: an older API never reads it. The rollback refuses while any link is kept, or the people who signed up would be lost.
export class StaffSignUps1794110000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`CREATE TABLE staff_sign_ups (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "tokenHash" varchar(64) NOT NULL, role user_role NOT NULL, note varchar(200) NULL,
   "createdBy" uuid NOT NULL REFERENCES users(id), "createdAt" timestamptz NOT NULL DEFAULT now(), "expiresAt" timestamptz NOT NULL,
   "usedAt" timestamptz NULL, "firstName" varchar(100) NULL, "lastName" varchar(100) NULL, email varchar(254) NULL, "passwordHash" text NULL, "codeHash" text NULL,
   "wrongCodes" integer NOT NULL DEFAULT 0 CHECK ("wrongCodes" BETWEEN 0 AND 5),
   ended varchar(20) NULL CHECK (ended IN ('APPROVED','DECLINED','CANCELLED','EXPIRED')), "endedAt" timestamptz NULL, "endedBy" uuid NULL REFERENCES users(id),
   CONSTRAINT "UQ_staff_sign_ups_token" UNIQUE ("tokenHash"),
   CONSTRAINT staff_sign_ups_end_check CHECK ((ended IS NULL) = ("endedAt" IS NULL) AND (ended IS NULL OR note IS NULL)),
   CONSTRAINT staff_sign_ups_typed_check CHECK (num_nonnulls("firstName", "lastName", email, "passwordHash", "codeHash") = CASE WHEN "usedAt" IS NOT NULL AND ended IS NULL THEN 5 ELSE 0 END))`);
 }
 async down(q: QueryRunner): Promise<void> {
  await q.query(`LOCK TABLE staff_sign_ups IN ACCESS EXCLUSIVE MODE`);
  const [found] = await q.query(`SELECT EXISTS(SELECT 1 FROM staff_sign_ups) AS found`);
  if (found.found) throw new Error('Refusing to roll back while sign-up links are kept. Decide the ones waiting and cancel the rest; they are deleted 14 days later.');
  await q.query(`DROP TABLE staff_sign_ups`);
 }
}
