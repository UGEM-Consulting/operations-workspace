import { MigrationInterface, QueryRunner } from 'typeorm';
// Section 71 part 1, Sign in with Google for staff (designed Dec 9, 2026; decisions Dec 10; the user asked to build it
// after the read-only checks, Dec 10, 2026):
// - google_settings."signInOn": the Sign in with Google switch, off until an administrator turns it on;
// - staff_google_links: one Google account per staff account, matched by Google's issuer and subject (never by email),
//   with the email it had when linked and the last sign-in through it. A user's row goes with the user.
// The rollback refuses while sign-in was ever turned on or anyone is linked.
export class GoogleSignIn1793620000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE google_settings ADD "signInOn" boolean NOT NULL DEFAULT false`);
  await q.query(`CREATE TABLE staff_google_links ("userId" uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
   issuer varchar(100) NOT NULL, subject varchar(255) NOT NULL, email varchar(254) NOT NULL,
   "linkedAt" timestamptz NOT NULL DEFAULT now(), "lastSignInAt" timestamptz,
   CONSTRAINT "UQ_staff_google_links_subject" UNIQUE (issuer, subject))`);
 }
 async down(q: QueryRunner): Promise<void> {
  const [row] = await q.query(`SELECT "signInOn" OR EXISTS(SELECT 1 FROM staff_google_links) AS used FROM google_settings WHERE id = 1`);
  if (row?.used) throw new Error('Refusing to roll back: Sign in with Google was turned on or a Google account is linked');
  await q.query(`DROP TABLE staff_google_links`);
  await q.query(`ALTER TABLE google_settings DROP COLUMN "signInOn"`);
 }
}
