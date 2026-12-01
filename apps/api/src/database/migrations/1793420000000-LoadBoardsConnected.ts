import { MigrationInterface, QueryRunner } from 'typeorm';

const DELIVERY_KINDS = `'SETUP_COMPLETE','REVIEW_WAITING','IT_SETUP_WAITING','IT_REMOVAL_WAITING','IT_REMOVAL_SCHEDULED','IT_REMOVAL_DUE','IT_REMOVAL_NOW','IT_LEAVE_SUSPEND','IT_LEAVE_RESTORE','TRUCK_GROUP_CHANGE'`;
const PORTAL_KINDS = `'IT_ONBOARDING_COMPLETED','IT_REMOVAL_COMPLETED','IT_SUSPEND_COMPLETED','IT_RESTORE_COMPLETED','IT_ACCOUNT_COMPLETED'`;
const PURPOSES = `'IT','SAFETY','DISPATCH_MANAGERS','TEAM'`;
const DISPATCH_EVENTS = `'MEMBER_MOVED','MEMBER_LEFT','MEMBER_UPDATED','TEAM_CREATED','TEAM_UPDATED','TEAM_ARCHIVED','TEAM_RESTORED','CONTACT_ADDED','CONTACT_REMOVED','SUPPORT_REASSIGNED','PROMOTION_REQUESTED','PROMOTION_APPROVED','PROMOTION_DECLINED','PROMOTION_CANCELLED','NOTICE_RECORDED','NOTICE_CHANGED','NOTICE_CANCELLED','ACCESS_REMOVAL_REQUESTED','EXISTING_ADDED','EXISTING_UPDATED','CATCH_UP_LINK_CREATED','PAPERWORK_ACCEPTED','MEMBER_PLACED','START_DATE_RECORDED','SUPPORT_TYPE_CHANGED','DETAILS_CORRECTED','LEAVE_RECORDED','LEAVE_CHANGED','LEAVE_ENDED','PAPER_SCAN_ADDED','PAPER_SCAN_VIEWED','MEMBERS_EXPORTED','NAMES_CHANGED','LEFT_DAY_RECORDED','CLOSE_ACCOUNTS_ASKED','SEAT_ADDED','SEAT_CHANGED','COMPANY_ACCOUNT_ADDED','COMPANY_ACCOUNT_CHANGED','PHOTO_ADDED','ID_PHOTO_VIEWED','ACCOUNT_SHARED','SHARING_ENDED','ACCOUNT_MOVED','ACCOUNTS_HANDED_OVER','TEAM_LEAD_SET','TEAM_LEAD_CLEARED','SHARED_OWNER_CHANGED','SIGNED_COPY_VIEWED','LEAVING_UNDONE','REHIRED'`;
const SEAT_EVENTS = `'SEAT_REQUESTED','SEAT_REQUEST_SENT','SEAT_REQUEST_DECLINED','SEAT_REQUEST_CANCELLED','SEAT_REQUEST_CANT'`;

/**
 * Section 48 (approved by the user 2026-11-30): load boards connected everywhere, and an onboarding and offboarding group.
 * - load_board_seat_requests: a seat to ADD (asked by a dispatch manager or administrator, by a team lead through their
 *   manager, or with a rehire), or a seat to MOVE or END with a move to another MC. One open ADD per person and account.
 * - member_load_board_seats."suspendedByLeaveId": seats IT suspended for a leave, so the restore resumes only those.
 * - mcs."accountsOnly": an MC kept only for load board accounts and accounts at other companies.
 * - portal_notifications."seatRequestId" (IT_SEAT_DONE), the alert kinds LB_SEAT_WAITING and LB_SEAT_ASKED, and the
 *   telegram group purpose ONBOARDING.
 * The rollback refuses while any of these is in use.
 */
export class LoadBoardsConnected1793420000000 implements MigrationInterface {
 async up(q: QueryRunner): Promise<void> {
  await q.query(`CREATE TABLE load_board_seat_requests (
   id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
   "memberId" uuid NOT NULL REFERENCES dispatch_members(id) ON DELETE CASCADE,
   kind varchar(6) NOT NULL CHECK (kind IN ('ADD','MOVE','END')),
   "accountId" uuid NULL REFERENCES load_board_accounts(id),
   "seatId" uuid NULL REFERENCES member_load_board_seats(id),
   "signInEmail" varchar(254) NULL,
   note varchar(500) NULL,
   source varchar(8) NOT NULL CHECK (source IN ('MANAGER','LEAD','MOVE','REHIRE')),
   status varchar(9) NOT NULL CHECK (status IN ('ASKED','WAITING','DONE','DECLINED','CANT','CANCELLED')),
   "askedBy" uuid NOT NULL REFERENCES users(id),
   "sentBy" uuid NULL REFERENCES users(id), "sentAt" timestamptz NULL,
   "decisionNote" varchar(500) NULL,
   "doneBy" uuid NULL REFERENCES users(id), "doneAt" timestamptz NULL,
   "resultSeatId" uuid NULL REFERENCES member_load_board_seats(id),
   version integer NOT NULL DEFAULT 1,
   "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now(),
   CONSTRAINT "CHK_seat_requests_target" CHECK ((kind = 'ADD' AND "accountId" IS NOT NULL AND "seatId" IS NULL) OR (kind = 'MOVE' AND "accountId" IS NOT NULL AND "seatId" IS NOT NULL) OR (kind = 'END' AND "accountId" IS NULL AND "seatId" IS NOT NULL)),
   CONSTRAINT "CHK_seat_requests_sign_in" CHECK (status = 'ASKED' OR kind = 'END' OR status IN ('DECLINED','CANCELLED') OR "signInEmail" IS NOT NULL))`);
  await q.query(`CREATE UNIQUE INDEX "UQ_seat_requests_open_add" ON load_board_seat_requests ("memberId", "accountId") WHERE kind = 'ADD' AND status IN ('ASKED','WAITING')`);
  await q.query(`CREATE UNIQUE INDEX "UQ_seat_requests_open_seat" ON load_board_seat_requests ("seatId") WHERE status IN ('ASKED','WAITING')`);
  await q.query(`CREATE INDEX "IDX_seat_requests_open" ON load_board_seat_requests (status) WHERE status IN ('ASKED','WAITING')`);
  await q.query(`CREATE INDEX "IDX_seat_requests_member" ON load_board_seat_requests ("memberId")`);
  await q.query(`ALTER TABLE member_load_board_seats ADD COLUMN "suspendedByLeaveId" uuid NULL REFERENCES member_leaves(id)`);
  await q.query(`ALTER TABLE mcs ADD COLUMN "accountsOnly" boolean NOT NULL DEFAULT false`);
  await q.query(`ALTER TABLE portal_notifications ADD COLUMN "seatRequestId" uuid NULL REFERENCES load_board_seat_requests(id) ON DELETE CASCADE,
   DROP CONSTRAINT portal_notifications_subject_check, ADD CONSTRAINT portal_notifications_subject_check CHECK (num_nonnulls("requestId", "removalId", "leaveRequestId", "accountRequestId", "seatRequestId") = 1),
   DROP CONSTRAINT portal_notifications_kind_check, ADD CONSTRAINT portal_notifications_kind_check CHECK (kind IN (${PORTAL_KINDS},'IT_SEAT_DONE'))`);
  await q.query(`ALTER TABLE notification_deliveries DROP CONSTRAINT notification_deliveries_kind_check,
   ADD CONSTRAINT notification_deliveries_kind_check CHECK (kind IN (${DELIVERY_KINDS},'LB_SEAT_WAITING','LB_SEAT_ASKED'))`);
  await q.query(`ALTER TABLE dispatch_events DROP CONSTRAINT dispatch_events_event_check, ADD CONSTRAINT dispatch_events_event_check CHECK (event IN (${DISPATCH_EVENTS},${SEAT_EVENTS}))`);
  for (const table of ['telegram_groups', 'telegram_group_link_codes']) {
   const [check] = await q.query(`SELECT conname FROM pg_constraint WHERE conrelid = $1::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%DISPATCH_MANAGERS%'`, [table]);
   await q.query(`ALTER TABLE ${table} DROP CONSTRAINT "${check.conname}", ADD CONSTRAINT "CHK_${table}_purpose" CHECK (purpose IN (${PURPOSES},'ONBOARDING'))`);
  }
 }
 async down(q: QueryRunner): Promise<void> {
  const [found] = await q.query(`SELECT EXISTS(SELECT 1 FROM load_board_seat_requests) OR EXISTS(SELECT 1 FROM member_load_board_seats WHERE "suspendedByLeaveId" IS NOT NULL)
   OR EXISTS(SELECT 1 FROM mcs WHERE "accountsOnly") OR EXISTS(SELECT 1 FROM telegram_groups WHERE purpose = 'ONBOARDING') OR EXISTS(SELECT 1 FROM telegram_group_link_codes WHERE purpose = 'ONBOARDING')
   OR EXISTS(SELECT 1 FROM notification_deliveries WHERE kind IN ('LB_SEAT_WAITING','LB_SEAT_ASKED')) OR EXISTS(SELECT 1 FROM telegram_group_deliveries WHERE kind LIKE 'ONB_%' OR kind LIKE 'LB_SEAT_%')
   OR EXISTS(SELECT 1 FROM dispatch_events WHERE event IN (${SEAT_EVENTS})) AS found`);
  if (found.found) throw new Error('Refusing to roll back while seat requests, leave-suspended seats, accounts-only MCs, an onboarding group or their alerts exist.');
  await q.query(`ALTER TABLE dispatch_events DROP CONSTRAINT dispatch_events_event_check, ADD CONSTRAINT dispatch_events_event_check CHECK (event IN (${DISPATCH_EVENTS}))`);
  for (const table of ['telegram_groups', 'telegram_group_link_codes']) await q.query(`ALTER TABLE ${table} DROP CONSTRAINT "CHK_${table}_purpose", ADD CONSTRAINT "CHK_${table}_purpose" CHECK (purpose IN (${PURPOSES}))`);
  await q.query(`ALTER TABLE notification_deliveries DROP CONSTRAINT notification_deliveries_kind_check, ADD CONSTRAINT notification_deliveries_kind_check CHECK (kind IN (${DELIVERY_KINDS}))`);
  await q.query(`ALTER TABLE portal_notifications DROP CONSTRAINT portal_notifications_kind_check, DROP CONSTRAINT portal_notifications_subject_check, DROP COLUMN "seatRequestId",
   ADD CONSTRAINT portal_notifications_subject_check CHECK (num_nonnulls("requestId", "removalId", "leaveRequestId", "accountRequestId") = 1),
   ADD CONSTRAINT portal_notifications_kind_check CHECK (kind IN (${PORTAL_KINDS}))`);
  await q.query(`ALTER TABLE mcs DROP COLUMN "accountsOnly"`);
  await q.query(`ALTER TABLE member_load_board_seats DROP COLUMN "suspendedByLeaveId"`);
  await q.query(`DROP TABLE load_board_seat_requests`);
 }
}
