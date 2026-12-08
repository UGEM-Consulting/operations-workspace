/**
 * How a driver's Activity names each driver_events kind and who did it. Metadata holds kinds and flags only (never notes,
 * results, names or dates), so every title is worded from those. driver-events.test.ts checks that every kind the API
 * writes (DRIVER_EVENTS in the API's safety.entity.ts) has a title here, so a new kind never shows as a bare fallback.
 */
export interface DriverEventLike { event: string; actor: string | null; metadata: Record<string, unknown> }

export const DRIVER_EVENT_TITLES: Record<string, string> = {
  CREATED: 'Added as a lead', UPDATED: 'Details updated', WITHDRAWN: 'Withdrawn', LEFT: 'Marked as left', REOPENED: 'Reopened as a lead',
  SAFETY_LEAD_CHANGED: 'Safety lead changed', OWNER_ASSIGNED: 'Safety Manager assigned', LINK_SENT: 'Application link created', LINK_CANCELLED: 'Application link cancelled',
  APPLICATION_VERIFIED: 'Driver opened their application', APPLICATION_SUBMITTED: 'Driver submitted their application', SSN_REVEALED: 'Full SSN viewed',
  DOCUMENT_UPLOADED: 'Driver scanned a document', DOCUMENT_VERIFIED: 'Document verified', DOCUMENT_VIEWED: 'Document opened', CONSENT_VIEWED: 'Signed consent form opened (view only)',
  SCREENING_CHECKED: 'Screening check recorded', MVR_UPLOADED: 'MVR uploaded', MVR_VIEWED: 'MVR opened', CORRECTIONS_REQUESTED: 'Sent back to the driver for corrections',
  SENT_FOR_DECISION: 'Sent to the Safety Director', APPROVED: 'Approved', MORE_INFO_REQUESTED: 'Sent back to screening', PRE_ADVERSE_RECORDED: 'Pre-adverse notice recorded', REJECTED: 'Rejected',
  CONSENT_SIGNED: 'Driver signed a consent form', CLEARANCE_RECORDED: 'Clearance item recorded', EMPLOYER_RECORDED: 'Previous employer recorded', CLEARED: 'Cleared',
  DISPATCH_ASSIGNED: 'Assigned to a dispatcher', ANNUAL_REVIEW_RECORDED: 'Yearly review recorded', TEST_RECORDED: 'Test result recorded', TEST_VOIDED: 'Test result voided',
  INCIDENT_RECORDED: 'Incident recorded', INCIDENT_UPDATED: 'Incident settled', INCIDENT_VOIDED: 'Incident voided', TRUCK_SAVED: 'Truck saved',
  OWNER_DOCUMENT_UPLOADED: 'Truck document uploaded', OWNER_DOCUMENT_VIEWED: 'Truck document opened',
  RENEWAL_LINK_SENT: 'Renewal link created', RENEWAL_LINK_CANCELLED: 'Renewal link cancelled', RENEWAL_OPENED: 'Driver opened a renewal link', DOCUMENT_RENEWED: 'Document renewed',
  DOCUMENT_UNREADABLE: 'Scan marked as not readable', NOTICE_LETTER_DOWNLOADED: 'Notice letter downloaded',
  TELEGRAM_LINK_CREATED: 'Telegram link for reminders created', TELEGRAM_CONNECTED: 'Driver connected Telegram for reminders', TELEGRAM_STOPPED: 'Driver turned off Telegram reminders',
  PSP_UPLOADED: 'PSP report uploaded', PSP_VIEWED: 'PSP report opened', ROAD_TEST_RECORDED: 'Road test recorded',
  EXISTING_ADDED: 'Added from a paper file', PAPER_ITEM_RECORDED: 'Paper file item confirmed',
  CATCH_UP_LINK_SENT: 'Catch-up link created', CATCH_UP_LINK_CANCELLED: 'Catch-up link cancelled', CATCH_UP_OPENED: 'Driver opened the catch-up link', CATCH_UP_SENT: 'Driver sent their catch-up photos and forms',
  CONTRACT_LINK_SENT: 'Acknowledgement link created for the driver', CONTRACT_OPENED: 'Driver opened the acknowledgement', CONTRACT_SIGNED: 'Driver signed the acknowledgement',
  OWNER_LINK_SENT: 'Acknowledgement link created for the truck owner', OWNER_SIGNED: 'Truck owner signed the acknowledgement', CONTRACT_CANCELLED: 'Acknowledgement cancelled',
  ROAD_READY_RECORDED: 'Ready for the road step updated', GROUP_UPDATED: 'Truck’s Telegram group updated',
};

const STEPS: Record<string, string> = { UNIT: 'Unit', ACKNOWLEDGEMENT: 'Acknowledgement', BINDER: 'Truck binder and accident kit', PERMITS: 'Permits', SAMSARA: 'Samsara camera',
  DECALS: 'Decals and signs', ORIENTATION: 'Orientation', TELEGRAM_GROUP: 'Telegram group' };
const STEP_STATUS: Record<string, string> = { PENDING: 'not started', IN_PROGRESS: 'in progress', COMPLETED: 'done', NOT_NEEDED: 'not needed' };
const TRUCK_ACTIONS: Record<string, string> = { added: 'Truck added', updated: 'Truck updated', archived: 'Truck archived' };
const LETTERS: Record<string, string> = { PRE_ADVERSE: 'Pre-adverse notice letter downloaded', FINAL: 'Final notice letter downloaded' };

/** Which parts of an assignment changed, from the flags the API records since the Safety review (older rows have none). */
function assignmentTitle(metadata: Record<string, unknown>) {
  if (metadata.first !== false) return 'Assigned to a dispatcher';
  if (metadata.cover) return metadata.back ? 'Back with their dispatcher after leave' : 'Moved to a dispatcher covering a leave';
  const parts = [metadata.mcChanged && 'MC', metadata.dispatcherChanged && 'dispatcher', metadata.truckChanged && 'truck', metadata.trailerChanged && 'trailer'].filter(Boolean) as string[];
  if (!parts.length) return 'Changed dispatcher or truck';
  return `Changed ${parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`}`;
}

export function driverEventTitle(row: DriverEventLike): string {
  const m = row.metadata;
  switch (row.event) {
    case 'TRUCK_SAVED': return TRUCK_ACTIONS[String(m.action ?? '')] ?? 'Truck saved';
    case 'DOCUMENT_UPLOADED': return m.renewal ? 'Driver sent a renewed document' : m.catchUp ? 'Driver sent a document with the catch-up link' : DRIVER_EVENT_TITLES.DOCUMENT_UPLOADED;
    case 'RENEWAL_LINK_SENT': return m.reminder ? 'Renewal link sent with a reminder' : DRIVER_EVENT_TITLES.RENEWAL_LINK_SENT;
    case 'DISPATCH_ASSIGNED': return assignmentTitle(m);
    case 'CONTRACT_OPENED': return m.owner ? 'Truck owner opened the acknowledgement' : DRIVER_EVENT_TITLES.CONTRACT_OPENED;
    case 'CONTRACT_CANCELLED': return m.driverSigned ? 'Acknowledgement cancelled after the driver signed' : DRIVER_EVENT_TITLES.CONTRACT_CANCELLED;
    case 'CONTRACT_LINK_SENT': case 'OWNER_LINK_SENT': return m.resent ? `${DRIVER_EVENT_TITLES[row.event].replace(' created ', ' sent again ')}` : DRIVER_EVENT_TITLES[row.event];
    case 'NOTICE_LETTER_DOWNLOADED': return LETTERS[String(m.kind ?? '')] ?? DRIVER_EVENT_TITLES.NOTICE_LETTER_DOWNLOADED;
    case 'ROAD_READY_RECORDED': { const step = STEPS[String(m.step ?? '')], status = STEP_STATUS[String(m.status ?? '')];
      return step ? `Ready for the road: ${step}${status ? ` ${status}` : ''}` : DRIVER_EVENT_TITLES.ROAD_READY_RECORDED; }
    case 'ROAD_TEST_RECORDED': return m.certificate ? 'Road test recorded with its certificate' : DRIVER_EVENT_TITLES.ROAD_TEST_RECORDED;
    case 'TELEGRAM_STOPPED': return m.blocked ? 'Driver blocked the bot, so reminders went back to email' : DRIVER_EVENT_TITLES.TELEGRAM_STOPPED;
    default: return DRIVER_EVENT_TITLES[row.event] ?? 'Change recorded';
  }
}

// Steps the driver (or a truck owner's signer) takes from their own link have no staff actor.
const BY_DRIVER = new Set(['APPLICATION_VERIFIED', 'APPLICATION_SUBMITTED', 'DOCUMENT_UPLOADED', 'CONSENT_SIGNED', 'RENEWAL_OPENED', 'TELEGRAM_CONNECTED', 'TELEGRAM_STOPPED',
  'CATCH_UP_OPENED', 'CATCH_UP_SENT', 'CONTRACT_SIGNED']);

/** Who did it: the staff member recorded, else the driver, the truck owner or the workspace itself (reminders, the leave job). */
export function driverEventActor(row: DriverEventLike): string {
  if (row.actor) return row.actor;
  if (row.event === 'OWNER_SIGNED' || (row.event === 'CONTRACT_OPENED' && row.metadata.owner)) return 'Truck owner';
  if (row.event === 'CONTRACT_OPENED' || BY_DRIVER.has(row.event)) return 'Driver';
  return 'The workspace';
}
