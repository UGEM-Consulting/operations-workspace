import { MigrationInterface, QueryRunner } from 'typeorm';
// Section 83, slice 2 (approved Dec 18, 2026, docs/workflow/sheets/section-83-dispatch-group-buttons.md): Add and Remove on
// Accounts register › Compared with Google are recorded in the dispatcher's History as GOOGLE_ACTION (who, when, add or
// remove, the group, the domain and MC, Google's request number; never anything else Google holds). Additive: the event
// list only grows, so an older API writes what it always did. The rollback refuses once such an event is recorded.
const DISPATCH_EVENTS = `'MEMBER_MOVED','MEMBER_LEFT','MEMBER_UPDATED','TEAM_CREATED','TEAM_UPDATED','TEAM_ARCHIVED','TEAM_RESTORED','CONTACT_ADDED','CONTACT_REMOVED','SUPPORT_REASSIGNED','PROMOTION_REQUESTED','PROMOTION_APPROVED','PROMOTION_DECLINED','PROMOTION_CANCELLED','NOTICE_RECORDED','NOTICE_CHANGED','NOTICE_CANCELLED','ACCESS_REMOVAL_REQUESTED','EXISTING_ADDED','EXISTING_UPDATED','CATCH_UP_LINK_CREATED','PAPERWORK_ACCEPTED','MEMBER_PLACED','START_DATE_RECORDED','SUPPORT_TYPE_CHANGED','DETAILS_CORRECTED','LEAVE_RECORDED','LEAVE_CHANGED','LEAVE_ENDED','PAPER_SCAN_ADDED','PAPER_SCAN_VIEWED','MEMBERS_EXPORTED','NAMES_CHANGED','LEFT_DAY_RECORDED','CLOSE_ACCOUNTS_ASKED','SEAT_ADDED','SEAT_CHANGED','COMPANY_ACCOUNT_ADDED','COMPANY_ACCOUNT_CHANGED','PHOTO_ADDED','ID_PHOTO_VIEWED','ACCOUNT_SHARED','SHARING_ENDED','ACCOUNT_MOVED','ACCOUNTS_HANDED_OVER','TEAM_LEAD_SET','TEAM_LEAD_CLEARED','SHARED_OWNER_CHANGED','SIGNED_COPY_VIEWED','LEAVING_UNDONE','REHIRED'`;
const SEAT_EVENTS = `'SEAT_REQUESTED','SEAT_REQUEST_SENT','SEAT_REQUEST_DECLINED','SEAT_REQUEST_CANCELLED','SEAT_REQUEST_CANT'`;
export class DispatchGroupHistory1793870000000 implements MigrationInterface {
 name = 'DispatchGroupHistory1793870000000';

 async up(q: QueryRunner): Promise<void> {
  await q.query(`ALTER TABLE dispatch_events DROP CONSTRAINT dispatch_events_event_check, ADD CONSTRAINT dispatch_events_event_check CHECK (event IN (${DISPATCH_EVENTS},${SEAT_EVENTS},'LEAVING_REASON_SET','GOOGLE_ACTION'))`);
 }

 async down(q: QueryRunner): Promise<void> {
  const [row] = await q.query(`SELECT EXISTS(SELECT 1 FROM dispatch_events WHERE event = 'GOOGLE_ACTION') AS found`) as { found: boolean }[];
  if (row.found) throw new Error('Refusing to roll back: a Dispatch group change from Compared with Google is recorded in a History.');
  await q.query(`ALTER TABLE dispatch_events DROP CONSTRAINT dispatch_events_event_check, ADD CONSTRAINT dispatch_events_event_check CHECK (event IN (${DISPATCH_EVENTS},${SEAT_EVENTS},'LEAVING_REASON_SET'))`);
 }
}
