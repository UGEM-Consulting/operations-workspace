import { MigrationInterface, QueryRunner } from 'typeorm';
// Section 62 (approved by the user Dec 9, 2026): a leaving reason for Reports. Marking someone as leaving or as left asks whose
// decision it was (THEM, COMPANY, UNKNOWN) and the main reason (JOB, PAY, PERSONAL, MOVED, ROLE, OTHER, UNKNOWN), beside the
// free-text reason. A notice keeps them until the last day, when they move to the member. People who left before show as Not
// categorised. A rehire or an undone leaving copies them onto member_returns first, so the reason stays with that leaving.
// The event LEAVING_REASON_SET (flags only) records a reason set later. Additive: an older API writes NULL, which
// reads as Not categorised. The rollback refuses while any reason or the event exists.
const DISPATCH_EVENTS = `'MEMBER_MOVED','MEMBER_LEFT','MEMBER_UPDATED','TEAM_CREATED','TEAM_UPDATED','TEAM_ARCHIVED','TEAM_RESTORED','CONTACT_ADDED','CONTACT_REMOVED','SUPPORT_REASSIGNED','PROMOTION_REQUESTED','PROMOTION_APPROVED','PROMOTION_DECLINED','PROMOTION_CANCELLED','NOTICE_RECORDED','NOTICE_CHANGED','NOTICE_CANCELLED','ACCESS_REMOVAL_REQUESTED','EXISTING_ADDED','EXISTING_UPDATED','CATCH_UP_LINK_CREATED','PAPERWORK_ACCEPTED','MEMBER_PLACED','START_DATE_RECORDED','SUPPORT_TYPE_CHANGED','DETAILS_CORRECTED','LEAVE_RECORDED','LEAVE_CHANGED','LEAVE_ENDED','PAPER_SCAN_ADDED','PAPER_SCAN_VIEWED','MEMBERS_EXPORTED','NAMES_CHANGED','LEFT_DAY_RECORDED','CLOSE_ACCOUNTS_ASKED','SEAT_ADDED','SEAT_CHANGED','COMPANY_ACCOUNT_ADDED','COMPANY_ACCOUNT_CHANGED','PHOTO_ADDED','ID_PHOTO_VIEWED','ACCOUNT_SHARED','SHARING_ENDED','ACCOUNT_MOVED','ACCOUNTS_HANDED_OVER','TEAM_LEAD_SET','TEAM_LEAD_CLEARED','SHARED_OWNER_CHANGED','SIGNED_COPY_VIEWED','LEAVING_UNDONE','REHIRED'`;
const SEAT_EVENTS = `'SEAT_REQUESTED','SEAT_REQUEST_SENT','SEAT_REQUEST_DECLINED','SEAT_REQUEST_CANCELLED','SEAT_REQUEST_CANT'`;
const DECISIONS = `'THEM','COMPANY','UNKNOWN'`;
const CATEGORIES = `'JOB','PAY','PERSONAL','MOVED','ROLE','OTHER','UNKNOWN'`;
export class LeavingReasons1793540000000 implements MigrationInterface {
 name = 'LeavingReasons1793540000000';

 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE dispatch_members ADD COLUMN "leftDecision" varchar(8) NULL CONSTRAINT "CHK_dispatch_members_left_decision" CHECK ("leftDecision" IN (${DECISIONS})),
   ADD COLUMN "leftCategory" varchar(8) NULL CONSTRAINT "CHK_dispatch_members_left_category" CHECK ("leftCategory" IN (${CATEGORIES}))`);
  await q.query(`ALTER TABLE member_returns ADD COLUMN "leftDecision" varchar(8) NULL CONSTRAINT "CHK_member_returns_left_decision" CHECK ("leftDecision" IN (${DECISIONS})),
   ADD COLUMN "leftCategory" varchar(8) NULL CONSTRAINT "CHK_member_returns_left_category" CHECK ("leftCategory" IN (${CATEGORIES}))`);
  await q.query(`ALTER TABLE member_notices ADD COLUMN decision varchar(8) NULL CONSTRAINT "CHK_member_notices_decision" CHECK (decision IN (${DECISIONS})),
   ADD COLUMN category varchar(8) NULL CONSTRAINT "CHK_member_notices_category" CHECK (category IN (${CATEGORIES}))`);
  await q.query(`ALTER TABLE dispatch_events DROP CONSTRAINT dispatch_events_event_check, ADD CONSTRAINT dispatch_events_event_check CHECK (event IN (${DISPATCH_EVENTS},${SEAT_EVENTS},'LEAVING_REASON_SET'))`);
 }

 async down(q: QueryRunner): Promise<void> {
  const [row] = await q.query(`SELECT EXISTS(SELECT 1 FROM dispatch_members WHERE "leftDecision" IS NOT NULL OR "leftCategory" IS NOT NULL)
   OR EXISTS(SELECT 1 FROM member_notices WHERE decision IS NOT NULL OR category IS NOT NULL)
   OR EXISTS(SELECT 1 FROM member_returns WHERE "leftDecision" IS NOT NULL OR "leftCategory" IS NOT NULL)
   OR EXISTS(SELECT 1 FROM dispatch_events WHERE event = 'LEAVING_REASON_SET') AS found`) as { found: boolean }[];
  if (row.found) throw new Error('Refusing to roll back: leaving reasons are recorded.');
  await q.query(`ALTER TABLE dispatch_events DROP CONSTRAINT dispatch_events_event_check, ADD CONSTRAINT dispatch_events_event_check CHECK (event IN (${DISPATCH_EVENTS},${SEAT_EVENTS}))`);
  await q.query(`ALTER TABLE member_notices DROP COLUMN category, DROP COLUMN decision`);
  await q.query(`ALTER TABLE member_returns DROP COLUMN "leftCategory", DROP COLUMN "leftDecision"`);
  await q.query(`ALTER TABLE dispatch_members DROP COLUMN "leftCategory", DROP COLUMN "leftDecision"`);
 }
}
