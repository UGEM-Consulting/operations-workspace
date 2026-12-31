import { z } from 'zod';
// Structural checks at the server-side API boundary. A response that does not match fails here with a clear
// error (caught by the nearest error.tsx) instead of crashing deep in render. Objects are loose, so fields not
// listed here still reach the page; the parsed value is returned, where only a `.catch()` fallback differs from
// the original. Only the shape is checked; no response value is ever included in the error.

const text = z.string();
const nullableText = z.string().nullable();
const fields = z.record(z.string(), z.unknown());

export class ApiResponseError extends Error {
  // A plain field (not a parameter property) so Node can load this file in tests.
  readonly resource: string;
  constructor(resource: string) { super(`Unexpected ${resource} response`); this.name = 'ApiResponseError'; this.resource = resource; }
}

// Returns the parsed value: loose objects keep every field, and a `.catch()` fallback (an optional field from a newer
// or older API that fails its check) replaces only that field.
export function parseResponse<T>(schema: z.ZodType, data: unknown, resource: string): T {
  const result = schema.safeParse(data);
  if (!result.success) throw new ApiResponseError(resource);
  return result.data as T;
}

/** GET /auth/me */
export const identitySchema = z.looseObject({
  user: z.looseObject({ id: text, firstName: text, lastName: text, email: text, role: text, status: text, mfaEnabled: z.boolean().optional() }),
  navigation: z.array(z.looseObject({ key: text, href: text.startsWith('/'), label: text, section: text.nullable().optional() })),
  landingPage: text.startsWith('/'),
  // Section 76: whether the Co-driver button shows; a bad value is dropped (no button).
  coDriver: z.boolean().optional().catch(undefined),
  // Section 80: whether the claims Co-driver button shows on Insurance pages; an older API sends none (no button).
  claimsCoDriver: z.boolean().optional().catch(undefined),
  // Section 81 slice 6: whether Co-driver for staff ("Ask IT how") shows; an older API sends none (no button).
  staffCoDriver: z.boolean().optional().catch(undefined),
});
/** GET /workspace/counts: sidebar counts and unread notifications (null when the role has none). */
// GET notifications: the bell's list (IT and, since section 59, Safety notices). Unknown kinds keep the neutral wording.
export const notificationsSchema = z.looseObject({ unread: z.number().int().nonnegative(), items: z.array(z.looseObject({ id: text, kind: text.optional(), requestId: nullableText.optional(),
  applicationId: nullableText.optional(), memberId: nullableText.optional(), driverId: nullableText.optional(), displayName: nullableText.optional(), createdAt: text, readAt: nullableText })) });
export const workspaceCountsSchema = z.looseObject({ navigation: z.record(z.string(), z.number().int().nonnegative()), unreadNotifications: z.number().int().nonnegative().nullable() });

/** GET /auth/mfa (account security). */
// Own saved countersigning signature (managers and administrators).
export const savedSignatureSchema = z.looseObject({ saved: z.looseObject({ typedName: text, signatureMethod: z.enum(['DRAWN', 'TYPED']), updatedAt: text, image: z.string().startsWith('data:image/png;base64,') }).nullable() });
export const mfaStatusSchema = z.looseObject({ enabled: z.boolean(), required: z.boolean(), policy: text, enabledAt: nullableText, recoveryCodesRemaining: z.number(),
  // Absent from an older API: treated as an authenticator app with email codes unavailable.
  method: z.enum(['TOTP', 'EMAIL']).nullable().optional(), emailCodesAvailable: z.boolean().optional(), email: text.optional() });

/** GET /staff/telegram: own Telegram alert connection. */
export const staffTelegramSchema = z.looseObject({ available: z.boolean(), connected: z.boolean(), username: nullableText, alerts: z.array(z.string()).transform(list => list.filter((kind): kind is StaffAlert => (STAFF_ALERTS as readonly string[]).includes(kind))) });
/** Staff alert kinds this page can describe; an unknown kind from a newer API is left out. */
// IT_LEAVE, IT_ACCOUNT_WAITING, IT_SIGN_IN_WAITING, IT_REMOVAL_OVERDUE and IT_OVERDUE_TO_GM: IT people (an IT specialist, else an administrator) and the GM's escalation, 2026-12-09.
export const STAFF_ALERTS = ['REVIEW_WAITING', 'IT_SETUP_WAITING', 'IT_REMOVAL_WAITING', 'IT_LEAVE', 'LB_SEAT_WAITING', 'IT_ACCOUNT_WAITING', 'IT_SIGN_IN_WAITING', 'IT_REMOVAL_OVERDUE', 'IT_HELP_WAITING', 'IT_HELP_URGENT', 'IT_HELP_POSSIBLE', 'IT_HELP_PASSWORD', 'IT_OVERDUE_TO_GM', 'EMERGENCY_SIGN_IN', 'ADMIN_CHANGED', 'LB_SEAT_ASKED', 'CLAIM_REPORT', 'INSURANCE_EXPIRING', 'CLAIM_DUE', 'ACCIDENT_REPORTED', 'INCIDENT_ASKED', 'SAFETY_REMINDER', 'SAFETY_WEEKLY', 'LOAD_RECOVERY'] as const;
export type StaffAlert = typeof STAFF_ALERTS[number];

/** GET /onboarding/applications/:id/returning (section 42) */
export const returningStatusSchema = z.looseObject({ applicationId: text, status: text, email: text, startedAt: nullableText, invitedBy: nullableText, catchUp: z.boolean(), revoked: z.boolean().optional(),
  accessUntil: text, ended: z.boolean(), codes: z.number(), limit: z.number(), limited: z.boolean(), countResetsAt: nullableText.optional(), nextCodeAt: nullableText, canGiveTime: z.boolean(), canReset: z.boolean(),
  admin: z.boolean().optional(), resetWhy: nullableText.optional(), returnLink: text.optional(), moreTimeDays: z.array(z.number()),
  activity: z.array(z.looseObject({ id: text, event: text, createdAt: text })).nullable() });

/** GET /onboarding/applications/:id */
export const reviewDetailSchema = z.looseObject({
  application: z.looseObject({ id: text, status: text, fields, version: z.number(), submittedAt: nullableText }),
  invitation: z.looseObject({ id: text, email: nullableText, mcName: nullableText, teamLead: nullableText, jobTitle: nullableText }),
  reviews: z.array(z.looseObject({ id: text, decisionType: text, createdAt: text, requestedFields: z.array(text) })),
  submissions: z.array(z.looseObject({ id: text, fields, createdAt: text })),
  activity: z.array(z.looseObject({ id: text, event: text, createdAt: text })),
  canReview: z.boolean(), canReject: z.boolean().optional(), readyForIt: z.boolean(), requiredFields: z.array(text),
  itOnboarding: z.looseObject({ id: text, status: text }).nullable(),
  documents: z.looseObject({ required: z.boolean(), items: z.array(z.looseObject({ kind: text })), photos: z.looseObject({}) }),
  itDetails: z.looseObject({ proposedDisplayName: nullableText }),
  // Only while a decision is possible, from an API with managed lists. A malformed value is dropped, so the review
  // falls back to text inputs instead of failing.
  employmentOptions: z.looseObject({
    mcs: z.array(z.looseObject({ id: text, name: text })), jobTitles: z.array(z.looseObject({ id: text, name: text })),
    teams: z.array(z.looseObject({ id: text, name: text, mcId: text, lead: nullableText })),
  }).nullable().optional().catch(undefined),
  // A support application: the dispatcher they will assist (from an API with supports).
  supports: z.looseObject({ supportsMemberId: nullableText, options: z.array(z.looseObject({ id: text, name: text, status: text, mc: nullableText, team: nullableText })) }).nullable().optional(),
  // Already here (section 37): from an API with the check; dropped when it doesn't read.
  alreadyHere: z.array(z.looseObject({ on: z.enum(['EMAIL', 'PHONE', 'NAME']), kind: z.enum(['MEMBER', 'APPLICATION']), memberId: nullableText, name: nullableText, status: text, leftAt: nullableText, manager: nullableText })).nullable().optional().catch(undefined),
});

/** GET /onboarding/invitations */
export const invitationListSchema = z.array(z.looseObject({ id: text, status: text, email: nullableText, expectedEmail: nullableText, expiresAt: text, createdAt: text, position: text.optional(),
  applicationReference: nullableText.optional().catch(undefined),
  // Already here (section 37): the first person whose email this is, from an API with the check.
  alreadyHere: z.looseObject({ name: nullableText, status: text, leftAt: nullableText }).nullable().optional().catch(undefined),
  // Section 82: why a link was stopped, from an API with the refusal; dropped when it doesn't read.
  stops: z.array(z.looseObject({ on: z.enum(['EMAIL', 'PHONE']), at: text, member: z.looseObject({ id: text, name: text, position: text, supportType: text, state: text }).nullable() })).optional().catch(undefined),
  phone: z.looseObject({ numbers: z.number(), latestAt: text, open: z.boolean(), locked: z.boolean(), number: nullableText }).nullable().optional().catch(undefined),
  letThrough: z.looseObject({ at: text, by: nullableText, byYou: z.boolean(), undoable: z.boolean(), member: z.looseObject({ id: text, name: text, position: text, supportType: text, state: text }).nullable() }).nullable().optional().catch(undefined) }));

/** GET /lists/mcs and /lists/job-titles (Admin › Lists, and choices in dispatch forms). */
export const managedListSchema = z.looseObject({
  items: z.array(z.looseObject({ id: text, name: text, archived: z.boolean(), version: z.number(), usage: z.number().optional() })),
  counts: z.looseObject({ active: z.number(), archived: z.number() }),
});
/** GET /lists/load-board-accounts: the company's DAT and Truckstop accounts (section 33). */
const provider = z.enum(['DAT', 'TRUCKSTOP']);
// Section 86: an account's seats, for the line a seat dialog shows; none from an older API, and a bad one only hides the line.
const seatPool = z.looseObject({ billing: z.enum(['FIXED', 'PER_SEAT']), seats: z.number().nullable(), used: z.number(), signIns: z.array(z.string()) });
// Section 48: a seat request as staff pages read it, a team lead's asks (never a sign-in), and the accounts a lead may ask for.
const seatRequest = z.looseObject({ id: text, memberId: text, kind: z.enum(['ADD', 'MOVE', 'END']), source: text, status: text, version: z.number(), createdAt: text,
  signInEmail: nullableText, note: nullableText, decisionNote: nullableText, account: nullableText, provider: nullableText, mc: nullableText, accountsOnly: z.boolean().catch(false), askedBy: text });
export const seatRequestDetailSchema = z.looseObject({ request: seatRequest, person: z.looseObject({ id: text, name: text, status: text }).nullable(), sharedWith: z.array(z.string()),
  pools: z.looseObject({ from: seatPool.nullable(), to: seatPool.nullable() }).optional().catch(undefined) });
export const leadSeatAsksSchema = z.array(seatRequest);
export const leadSeatAccountsSchema = z.array(z.looseObject({ id: text, name: text, provider, mc: nullableText, accountsOnly: z.boolean().catch(false) }));
export const loadBoardAccountsSchema = z.looseObject({
  items: z.array(z.looseObject({ id: text, name: text, provider, placeholder: z.boolean(), archived: z.boolean(), version: z.number(), people: z.number(), mcId: nullableText, mc: nullableText, companyName: nullableText, pool: seatPool.optional().catch(undefined) })),
  counts: z.looseObject({ active: z.number(), archived: z.number() }), mcs: z.array(z.looseObject({ id: text, name: text, archived: z.boolean() })),
});
const accountSeat = z.looseObject({ id: text, memberId: text, name: text, signInEmail: nullableText, status: z.enum(['ACTIVE', 'SUSPENDED', 'ENDED']), startedAt: text, endedAt: nullableText, version: z.number(), sharedWith: z.array(z.string()) });
/** GET /lists/load-board-accounts/:id: who uses one account now, and its earlier seats. */
export const loadBoardAccountSchema = z.looseObject({
  // Section 86: a DAT account's number of seats and its changes, sent to IT and administrators only.
  seatCount: z.looseObject({ seats: z.number().nullable(), used: z.number(), changes: z.array(z.looseObject({ id: text, at: text, by: nullableText, known: z.boolean(), from: z.number().nullable(), to: z.number().nullable() })) }).optional().catch(undefined),
  account: z.looseObject({ id: text, name: text, provider, placeholder: z.boolean(), archived: z.boolean() }), using: z.array(accountSeat), history: z.array(accountSeat) });
/** GET /load-board-seats/people: who IT can give a seat. */
export const seatPeopleSchema = z.array(z.looseObject({ id: text, name: text, companyEmail: nullableText, seatEmails: z.array(z.looseObject({ email: text, label: text })).optional().catch(undefined) }));
/** GET /lists/... when only the choices are used (id, name, archived). */
export const choiceListSchema = z.looseObject({ items: z.array(z.looseObject({ id: text, name: text, archived: z.boolean() })) });

/** GET /dispatch/teams */
export const teamListSchema = z.looseObject({
  items: z.array(z.looseObject({ id: text, name: text, version: z.number(), archived: z.boolean(), mc: z.looseObject({ id: text, name: text }), lead: z.looseObject({ id: text, name: text }).nullable(), members: z.number() })),
  counts: z.looseObject({ active: z.number(), archived: z.number() }),
});

const teamPerson = z.looseObject({ id: text, firstName: text, lastName: text, status: text, position: text, version: z.number(), photo: z.boolean(), lastDay: nullableText });
/** GET /dispatch/teams/:id */
export const teamDetailSchema = z.looseObject({ id: text, name: text, version: z.number(), archived: z.boolean(), leadId: nullableText, mc: z.looseObject({ id: text, name: text }),
  dispatchers: z.array(teamPerson.extend({ jobTitle: nullableText, drivers: z.number(), companyEmail: nullableText, accountStatus: nullableText })),
  helpers: z.array(teamPerson.extend({ dispatcherId: nullableText, teamId: nullableText })) });

// Announcements to team groups (section 37).
const announcementRow = z.looseObject({ id: text, text, authorName: text, authorRole: text, createdAt: text, takenBackAt: nullableText, teams: z.array(text), delivered: z.number(), groups: z.number(), sending: z.number() });
export const announcementListSchema = z.looseObject({ items: z.array(announcementRow) });
export const announcementOptionsSchema = z.looseObject({ available: z.boolean(), maxLength: z.number(), from: text, teams: z.array(z.looseObject({ id: text, name: text, mcId: text, mc: text, linked: z.boolean(), groupTitle: nullableText })) });
export const announcementDetailSchema = z.looseObject({ id: text, text, authorName: text, authorRole: text, createdAt: text, takenBackAt: nullableText, takenBackBy: nullableText, takeBackReason: nullableText, canTakeBack: z.boolean(),
  deliveries: z.array(z.looseObject({ id: text, team: text, teamId: text, groupTitle: nullableText, status: text, sentAt: nullableText, takenBackAt: nullableText, failureCode: nullableText, retrying: z.boolean().optional().catch(undefined) })) });

const memberRow = z.looseObject({ id: text, firstName: text, lastName: text, position: text, status: text, version: z.number(), mc: nullableText, team: nullableText, since: nullableText,
  // Leave (section 35): the open leave, upcoming or started.
  leave: z.looseObject({ firstDay: text, backOn: text, started: z.boolean(), it: text }).nullable().optional().catch(undefined),
  // At a glance (section 36): dropped when malformed, so the row still shows.
  shared: z.array(z.looseObject({ kind: text, value: text, owner: nullableText })).nullable().optional().catch(undefined),
  helpers: z.array(z.looseObject({ id: text, name: text, wholeTeam: z.boolean() })).nullable().optional().catch(undefined),
  loadBoards: z.array(text).nullable().optional().catch(undefined) });
/** GET /dispatch/members */
export const memberListSchema = z.looseObject({ items: z.array(memberRow), total: z.number().optional().catch(undefined), page: z.number().optional().catch(undefined), pageSize: z.number().optional().catch(undefined),
  options: z.looseObject({ mcs: z.array(z.looseObject({ id: text, name: text })), teams: z.array(z.looseObject({ id: text, name: text })), leads: z.array(z.looseObject({ id: text, name: text })), jobTitles: z.array(z.looseObject({ id: text, name: text })) }).optional().catch(undefined),
  leadOf: z.looseObject({ id: text, name: text, teamId: text, team: text, count: z.number() }).nullable().optional().catch(undefined) });
const assignment = z.looseObject({ id: text, startedAt: text, endedAt: nullableText, mcId: nullableText, mc: nullableText, teamId: nullableText, team: nullableText });
const supportLink = z.looseObject({ id: text, startedAt: text, endedAt: nullableText, dispatcherId: nullableText, dispatcher: nullableText });
/** GET /dispatch/existing/options */
export const existingOptionsSchema = z.looseObject({ loadBoardAccounts: z.array(z.looseObject({ id: text, name: text, provider: z.enum(['DAT', 'TRUCKSTOP']), placeholder: z.boolean() })).optional().catch(undefined), mcs: z.array(z.looseObject({ id: text, name: text })), teams: z.array(z.looseObject({ id: text, name: text, mcId: text })), jobTitles: z.array(z.looseObject({ id: text, name: text })), dispatchers: z.array(z.looseObject({ id: text, name: text })) });
/** GET /dispatch/paperwork */
export const paperworkSchema = z.looseObject({ items: z.array(z.looseObject({ id: text, firstName: text, lastName: text, state: text, nda: z.looseObject({ state: text }), sop: z.looseObject({ state: text }) })), counts: z.looseObject({ toCreate: z.number(), sent: z.number(), waiting: z.number(), finished: z.number() }) });
/** GET /dispatch/members/:id */
// The complete History (section 38): every entry worded by the API, with its filter.
const historyEntry = z.looseObject({ id: text, at: text, category: z.enum(['WORK', 'ACCOUNTS', 'AWAY', 'DETAILS', 'IT', 'VIEWS']).catch('DETAILS'), icon: text, title: text, by: nullableText, body: nullableText });
export const memberProfileSchema = z.looseObject({ timeline: z.looseObject({ entries: z.array(historyEntry), counts: z.record(z.string(), z.number()) }).optional().catch(undefined),
  id: text, firstName: text, lastName: text, position: text, status: text, version: z.number(), joinedAt: text, leftAt: nullableText,
  jobTitle: z.looseObject({ id: text, name: text }).nullable(), current: assignment.nullable(), history: z.array(assignment), leadOf: z.looseObject({ id: text, name: text }).nullable(),
  accounts: z.looseObject({}).nullable(),
  // From an API with full dispatcher details and supports; absent on an older one.
  details: z.looseObject({}).nullable().optional(), contacts: z.array(z.looseObject({ id: text, kind: text, value: text, createdAt: text })).optional(),
  documents: z.array(z.looseObject({ id: text, kind: text, title: text, signedAt: text })).optional(), activity: z.array(z.looseObject({ id: text, event: text, createdAt: text })).optional(),
  supportOf: supportLink.nullable().optional(), supportHistory: z.array(supportLink).optional(), supports: z.array(z.looseObject({ id: text, name: text, status: text, since: text })).optional(),
});

/** GET /team: a team lead's own team. */
export const teamViewSchema = z.looseObject({
  teams: z.array(z.looseObject({ id: text, name: text, mc: text })),
  dispatchers: z.array(z.looseObject({ id: text, name: text, status: text, teamId: text, lead: z.boolean(), lastDay: nullableText.optional().catch(undefined), lastDayPassed: z.boolean().optional().catch(undefined) })),
  supports: z.array(z.looseObject({ id: text, name: text, status: text, dispatcherId: nullableText, since: text, pending: z.looseObject({ id: text, createdAt: text }).nullable(),
    lastDay: nullableText.optional().catch(undefined), lastDayPassed: z.boolean().optional().catch(undefined), hasApplication: z.boolean().optional().catch(undefined) })),
  requests: z.array(z.looseObject({ id: text, status: text, reason: text, note: nullableText, createdAt: text, support: text })),
});
/** GET /dispatch/promotions */
export const promotionListSchema = z.looseObject({ items: z.array(z.looseObject({ id: text, status: text, version: z.number(), createdAt: text })) });

const safetyPerson = z.looseObject({ id: text, name: text }).nullable();
// Renewing a license or medical card: an open link (never its token) and a scan the driver sent.
const renewalLink = z.looseObject({ createdAt: text, expiresAt: text, openedAt: nullableText, expired: z.boolean(), fromReminder: z.boolean().optional().catch(undefined) });
const renewalScan = z.looseObject({ id: text, version: z.number(), pageCount: z.number(), createdAt: text, unreadable: z.boolean() });
const renewalRow = z.looseObject({ kind: z.enum(['LICENSE', 'MEDICAL_CARD']), checked: z.looseObject({ id: text, expiresOn: nullableText, current: z.boolean() }).nullable(), link: renewalLink.nullable(), scan: renewalScan.nullable() });
const driverRow = z.looseObject({ id: text, firstName: text, lastName: text, phone: text, email: nullableText, driverType: text, status: text, version: z.number(), createdAt: text,
  closedAt: nullableText, safetyLead: safetyPerson, owner: safetyPerson,
  readySummary: z.looseObject({ done: z.number(), total: z.number(), next: nullableText, unit: nullableText }).optional().catch(undefined),
  waiting: z.boolean().optional().catch(undefined),
  existing: z.looseObject({ addedAt: text, paperDone: z.number(), paperOpen: z.number(), paperTotal: z.number(), paperOnly: z.number(), toCheck: z.number(), reviewed: z.boolean(), linkSentAt: nullableText, catchUpSentAt: nullableText }).nullable().optional().catch(undefined) });
/** GET /safety/people: who can be a driver's Safety lead or owner. */
export const safetyPeopleSchema = z.looseObject({ leads: z.array(z.looseObject({ id: text, name: text, role: text })), staff: z.array(z.looseObject({ id: text, name: text, role: text })) });
/** GET /safety/drivers */
export const driverListSchema = z.looseObject({ items: z.array(driverRow) });
/** GET /safety/drivers/:id */
export const driverProfileSchema = driverRow.extend({
  owners: z.array(z.looseObject({ id: text, startedAt: text, endedAt: nullableText, owner: safetyPerson })),
  activity: z.array(z.looseObject({ id: text, event: text, createdAt: text, metadata: z.looseObject({}) })),
  // From an API with driver applications and document scans; absent on an older one.
  link: z.looseObject({ email: text, createdAt: text, expiresAt: text, openedAt: nullableText, expired: z.boolean() }).nullable().optional(),
  application: z.looseObject({ status: text, fields, ssnLast4: nullableText, version: z.number(), submittedAt: nullableText,
    // From an API with address and work history; a malformed value is dropped.
    history: z.looseObject({ jobs: z.array(z.looseObject({ id: text, company: text, fromMonth: text })).optional() }).nullable().optional().catch(undefined) }).nullable().optional(),
  documents: z.array(z.looseObject({ id: text, kind: text, pageCount: z.number(), createdAt: text, verifiedAt: nullableText })).optional(),
  // From an API with Ready for the road (section 39); a malformed value is dropped.
  roadReady: z.looseObject({ steps: z.array(z.looseObject({ key: text, status: text })), done: z.number(), total: z.number(), ready: z.boolean(), groupChanges: z.array(z.looseObject({ id: text, reason: text })),
    sharing: z.array(z.string()), choices: z.array(z.looseObject({ id: text, number: text })) }).nullable().optional().catch(undefined),
  contracts: z.array(z.looseObject({ id: text, unitId: text, unit: text, owner: text })).optional().catch(undefined),
  // From an API with existing drivers (section 34); a malformed value is dropped.
  paperFile: z.looseObject({ createdAt: text, keys: z.array(z.string()), paper: z.array(z.looseObject({ key: text })),
    catchUp: z.looseObject({ link: z.looseObject({ createdAt: text, expiresAt: text, expired: z.boolean() }).nullable(), sentAt: nullableText }) }).nullable().optional().catch(undefined),
  // From an API with renewals; a malformed value is dropped, so the profile still loads without the Renew buttons.
  renewals: z.array(renewalRow).optional().catch(undefined),
  // From an API with screening and decisions. A malformed value is dropped, so the profile still loads without it.
  screening: z.looseObject({
    checks: z.array(z.looseObject({ key: text, result: z.enum(['PASS', 'CONCERN']), note: nullableText, checkedAt: text, checkedBy: nullableText })),
    mvr: z.looseObject({ id: text, pulledOn: text, pageCount: z.number(), createdAt: text }).nullable(),
    reviews: z.array(z.looseObject({ id: text, action: text, note: nullableText, conditions: nullableText, noticeSentOn: nullableText, createdAt: text, actor: nullableText })),
    missing: z.array(text), finalRejectionFrom: nullableText,
  }).optional().catch(undefined),
  // From an API with consent forms.
  consents: z.looseObject({ signatures: z.array(z.looseObject({ documentId: text, kind: text, title: text, version: z.number(), signedAt: text, hasSignature: z.boolean().optional().catch(undefined) })), missing: z.array(text), authorizationSigned: z.boolean() })
    .optional().catch(undefined),
  // From an API with clearance and dispatch assignments.
  clearedAt: nullableText.optional().catch(undefined), clearedBy: safetyPerson.optional().catch(undefined),
  // A drug test or Clearinghouse item comes as { key, hidden } to someone who may not see results (section 33).
  clearance: z.looseObject({ items: z.array(z.union([z.looseObject({ key: text, hidden: z.literal(true) }), z.looseObject({ key: text, status: text, result: nullableText, doneOn: nullableText, note: nullableText })])),
    employers: z.array(z.looseObject({ id: text, name: text, fromMonth: text, toMonth: text, requestedOn: nullableText, answeredOn: nullableText, goodFaithOn: nullableText.optional().catch(undefined), goodFaithNote: nullableText.optional().catch(undefined) })), missing: z.array(text) }).optional().catch(undefined),
  assignments: z.array(z.looseObject({ id: text, startedAt: text, endedAt: nullableText, truck: nullableText, mc: text, team: nullableText, dispatcher: text })).optional().catch(undefined),
  // From an API with yearly reviews, testing, incidents and trucks. A malformed value is dropped and its card isn't shown.
  annualReviews: z.looseObject({ items: z.array(z.looseObject({ id: text, reviewedOn: text, outcome: text, note: nullableText, reviewer: nullableText,
    mvr: z.looseObject({ id: text, pulledOn: text, pageCount: z.number() }).nullable() })), dueOn: nullableText, notQualified: z.boolean(), storageEnabled: z.boolean().optional().catch(undefined) }).optional().catch(undefined),
  // hidden: the results aren't shown to this viewer, so there are no items.
  testing: z.looseObject({ items: z.array(z.looseObject({ id: text, kind: text, reason: text, testedOn: text, result: text, note: nullableText, voidedAt: nullableText })).optional(),
    hidden: z.boolean().optional() }).optional().catch(undefined),
  incidents: z.looseObject({ items: z.array(z.looseObject({ id: text, kind: text, occurredOn: text, summary: text, note: nullableText, voidedAt: nullableText })) }).optional().catch(undefined),
  hold: z.looseObject({ onHold: z.boolean(), test: z.boolean().nullable(), review: z.boolean(), documents: z.boolean().optional() }).optional().catch(undefined),
  // From an API with expiration reminders; a malformed value is dropped and the Reminders card isn't shown.
  reminders: z.looseObject({ telegramAvailable: z.boolean(), emailAvailable: z.boolean(), telegramConnected: z.boolean(), telegramLinkedAt: nullableText,
    items: z.array(z.looseObject({ kind: text, step: z.number(), dueOn: text, createdAt: text, channel: z.enum(['EMAIL', 'TELEGRAM']), status: text, failureCode: nullableText, sentAt: nullableText })) }).optional().catch(undefined),
  noticeLetters: z.looseObject({ PRE_ADVERSE: z.looseObject({ version: z.number(), pageCount: z.number() }).nullable(), FINAL: z.looseObject({ version: z.number(), pageCount: z.number() }).nullable() }).optional().catch(undefined),
  trucks: z.looseObject({ items: z.array(z.looseObject({ id: text, unit: text, vin: text, year: z.number(), make: text, archivedAt: nullableText,
    documents: z.array(z.looseObject({ id: text, kind: text, expiresOn: nullableText, pageCount: z.number() })).default([]) })) }).optional().catch(undefined),
});

/** GET /safety/consents: the consent forms drivers sign. */
export const consentListSchema = z.looseObject({ storageEnabled: z.boolean(), canPublish: z.boolean(),
  kinds: z.array(z.looseObject({ kind: text, label: text, signature: z.boolean(), versions: z.array(z.looseObject({ id: text, version: z.number(), title: text, createdAt: text })) })),
  // The notice letters, from an API with them; a malformed value is dropped and the page shows the consent forms only.
  letters: z.array(z.looseObject({ kind: z.enum(['PRE_ADVERSE', 'FINAL']), label: text, versions: z.array(z.looseObject({ id: text, version: z.number(), title: text, createdAt: text })) })).optional().catch(undefined) });

// Units (section 34). The pages read what they show; unknown fields are kept.
export const unitListSchema = z.looseObject({ today: text, items: z.array(z.looseObject({ id: text, number: text, kind: text, permits: z.array(z.looseObject({ kind: text, expiresOn: text })) })),
  next: z.looseObject({ truck: text, trailer: text }), permitsFor: z.record(z.string(), z.array(z.string())), choices: z.looseObject({ owners: z.array(z.looseObject({ id: text, name: text })), operators: z.array(z.looseObject({ id: text, name: text })), staff: z.array(z.looseObject({ id: text, name: text })) }) });
export const unitDetailSchema = z.looseObject({ id: text, number: text, kind: text, version: z.number(), today: text, permitsNeeded: z.array(z.string()), permits: z.array(z.looseObject({ kind: text, expiresOn: text })),
  files: z.array(z.looseObject({ id: text, kind: text })), drivers: z.array(z.looseObject({ id: text })), trailerNow: z.array(z.looseObject({ id: text })), events: z.array(z.looseObject({ id: text, event: text })), ownerDocuments: z.array(z.looseObject({ id: text })) });
export const ownerListSchema = z.looseObject({ items: z.array(z.looseObject({ id: text, name: text, kind: text })) });
export const ownerDetailSchema = z.looseObject({ id: text, name: text, version: z.number(), trucks: z.array(z.looseObject({ id: text, number: text })), events: z.array(z.looseObject({ id: text, event: text })) });
export const permitsYearSchema = z.looseObject({ today: text, yearEnd: text, permitsFor: z.record(z.string(), z.array(z.string())), items: z.array(z.looseObject({ id: text, number: text, kind: text, permits: z.array(z.looseObject({ kind: text, expiresOn: text })) })) });
export const trucksSchema = z.looseObject({ today: text, items: z.array(z.looseObject({ id: text, driverId: text, firstName: text, lastName: text, unit: text, vin: text, year: z.number(), make: text, plate: nullableText, plateState: nullableText,
  archivedAt: nullableText, insuranceExpiresOn: nullableText, registrationExpiresOn: nullableText, hasLease: z.boolean() })) });
export const dueReviewsSchema = z.looseObject({ today: text, warningDays: z.number(), items: z.array(z.looseObject({ driverId: text, firstName: text, lastName: text, owner: nullableText, lastReviewedOn: nullableText, dueOn: text, notQualified: z.boolean(), overdue: z.boolean() })),
  tests: z.array(z.looseObject({ driverId: text, firstName: text, lastName: text, kind: z.enum(['DRUG', 'ALCOHOL']), result: text, testedOn: text, owner: nullableText })).optional().catch(undefined),
  incidents: z.array(z.looseObject({ incidentId: text, driverId: text, firstName: text, lastName: text, kind: z.enum(['ACCIDENT', 'VIOLATION', 'INSPECTION']), occurredOn: text, owner: nullableText })).optional().catch(undefined) });
export const expiringSchema = z.looseObject({ today: text, warningDays: z.number(), items: z.array(z.looseObject({ documentId: text, driverId: text, kind: text, expiresOn: text, firstName: text, lastName: text, status: text, owner: z.looseObject({ name: text }).nullable().catch(null), expired: z.boolean(),
  // From an API with renewals: the driver's version and where a license or medical card renewal stands.
  version: z.number().optional().catch(undefined), email: nullableText.optional().catch(undefined),
  // From an API with expiration reminders: how the driver was last reminded about this document.
  reminded: z.looseObject({ channel: z.enum(['EMAIL', 'TELEGRAM']), status: text, failureCode: nullableText.optional().catch(undefined), at: text }).nullable().optional().catch(undefined),
  renewal: z.looseObject({ link: renewalLink.nullable(), scan: renewalScan.nullable() }).nullable().optional().catch(undefined) })),
  // From an API with section 33: renewal scans drivers sent that wait for a check.
  scans: z.array(z.looseObject({ id: text, kind: z.enum(['LICENSE', 'MEDICAL_CARD']), version: z.number(), pageCount: z.number(), createdAt: text, driverId: text, firstName: text, lastName: text, driverVersion: z.number(),
    email: nullableText, owner: z.looseObject({ name: text }).nullable().catch(null), replacesExpiresOn: nullableText,
    link: renewalLink.nullable().optional().catch(undefined) })).optional().catch(undefined),
  // From an API with units (section 34): unit registrations, yearly inspections and permits due, and the Dec 31 permits.
  units: z.looseObject({ items: z.array(z.looseObject({ unitId: text, number: text, kind: text, document: text, dueOn: text, expired: z.boolean(), responsibleId: nullableText, responsible: nullableText, owner: nullableText, driverNow: nullableText })),
    yearEnd: z.looseObject({ on: text, due: z.number(), units: z.number() }) }).optional().catch(undefined) });

/** GET /it/tasks: setups and removals together, with the counts for each view. */
export const itTasksSchema = z.looseObject({ items: z.array(z.looseObject({ kind: z.enum(['SETUP', 'REMOVAL', 'SIGN_IN', 'SUSPEND', 'RESTORE', 'CLOSE_ACCOUNT', 'MOVE_ACCOUNTS', 'SEAT', 'HELP']), id: text,
  // A team lead's sign-in: what IT is asked to do, whose record and their team.
  // A load board seat request (section 48) uses it for its change: ADD, MOVE or END.
  // A help request (section 69) uses it for what it's about (EMAIL, RINGCENTRAL…).
  signIn: z.enum(['CREATE', 'TURN_ON', 'TURN_OFF', 'ADD', 'MOVE', 'END', 'EMAIL', 'RINGCENTRAL', 'LOAD_BOARD', 'DEVICE', 'SIGN_IN', 'OTHER']).nullable().optional().catch(null), memberId: nullableText.optional(), team: nullableText.optional(), assists: nullableText.optional().catch(undefined),
  // A setup for someone coming back (section 41): RESTORE after an undone leaving, REHIRE for a rehire.
  // RUNS_RECOVERIES: a sign-in to turn off whose owner can also run load recoveries (section 102).
  purpose: z.enum(['DISPATCHER', 'SUPPORT', 'REHIRE', 'RESTORE', 'DEPARTMENT', 'TEAM', 'PRIVATE', 'NONE', 'RUNS_RECOVERIES']).nullable().optional().catch(undefined), name: nullableText, email: nullableText, mc: nullableText, status: text, done: z.number(), total: z.number(),
  // The board's column (section 73); only the board view sends it.
  column: z.enum(['TODO', 'IN_PROGRESS', 'WAITING', 'DONE']).optional().catch(undefined),
  // A help request's card (section 73): where it came from, how they asked, how it closed, and one line of what it's about.
  help: z.looseObject({ source: nullableText, askedHow: nullableText, closedHow: nullableText, startedAt: nullableText, summary: nullableText }).nullable().optional().catch(undefined),
  dueOn: nullableText, scheduled: z.boolean(), updatedAt: text, createdAt: nullableText.optional().catch(undefined), outcome: nullableText.optional().catch(undefined),
  // Whole US Eastern days an unfinished task has waited (2026-12-09); an older API sends none and the row says Updated.
  waitingDays: z.number().nullable().optional().catch(undefined),
  // The due day (it/due.ts, section 67) and how late; an older API sends neither and the row shows as before.
  dueDay: nullableText.optional().catch(undefined), overdue: z.boolean().nullable().optional().catch(undefined), overdueDays: z.number().nullable().optional().catch(undefined), completedAt: nullableText })), total: z.number(), page: z.number(), pageCount: z.number(), pageSize: z.number(),
  stats: z.looseObject({ open: z.number(), setup: z.number(), removal: z.number(), scheduled: z.number(), nextScheduled: nullableText, finished: z.number(), all: z.number(), removalsDue: z.number(), setupsWaiting: z.number(), blocked: z.number(), finishedThisMonth: z.number(), signIns: z.number().optional(), leave: z.number().optional(),
    // Section 67: due dates. An older API sends none.
    overdue: z.number().optional().catch(undefined), dueToday: z.number().optional().catch(undefined), oldestOverdue: nullableText.optional().catch(undefined) }) });
/** GET /it/accounts/:id (section 33): closing an account at another company, or a move's new accounts. */
export const itAccountRequestSchema = z.looseObject({
  request: z.looseObject({ id: text, memberId: text, kind: z.enum(['CLOSE', 'MOVE']), version: z.number(), status: text, completedAt: nullableText, cancelledAt: nullableText, managerName: nullableText,
    profile: z.looseObject({ displayName: text, fromMc: nullableText, toMc: nullableText, close: z.array(z.looseObject({ label: text, value: text })), keep: z.array(z.looseObject({ value: text, reason: text })) }) }),
  tasks: z.array(z.looseObject({ id: text, key: text, label: text, status: text })),
  activity: z.array(z.looseObject({ id: text, event: text, createdAt: text, metadata: z.record(z.string(), z.unknown()) })),
});
/** GET /it/leave/:id (section 35) */
export const itLeaveSchema = z.looseObject({
  request: z.looseObject({ id: text, memberId: text, kind: z.enum(['SUSPEND', 'RESTORE']), version: z.number(), status: text, scheduled: z.boolean(), dueOn: text, completedAt: nullableText, cancelledAt: nullableText, managerName: nullableText,
    profile: z.looseObject({ displayName: text, position: text, companyEmail: nullableText, ringCentralNumber: nullableText, firstDay: text, backOn: text }) }),
  tasks: z.array(z.looseObject({ id: text, key: text, label: text, status: text, optional: z.boolean() })),
  activity: z.array(z.looseObject({ id: text, event: text, createdAt: text, metadata: z.record(z.string(), z.unknown()) })),
});
/** Section 68 part 3: the checked IT guide for a checklist step; an older API sends none, and a bad one is left out. */
const taskGuideSchema = z.looseObject({ body: text, checkedAt: text, checkedByName: nullableText.catch(null) }).nullable().optional().catch(undefined);
/** GET /it/guides (section 68 part 3): every step with its guide, whether Claude drafts are offered and whether this person edits. */
const guideItemFields = { stepKey: text, choice: z.string(), label: text, description: z.string().catch(''), choiceLabel: nullableText.catch(null),
    guide: z.looseObject({ body: text, fromClaude: z.boolean(), checked: z.boolean(), checkedAt: nullableText.catch(null), checkedByName: nullableText.catch(null), updatedAt: text, updatedByName: nullableText.catch(null), version: z.number() }).nullable() };
export const itGuidesSchema = z.looseObject({ canEdit: z.boolean(), draftOn: z.boolean().catch(false),
  items: z.array(z.looseObject({ checklist: z.enum(['SETUP', 'REMOVAL']), ...guideItemFields })),
  // Section 81 slice 2: a guide for each kind of help request; an older API sends none.
  help: z.array(z.looseObject({ checklist: z.literal('HELP'), ...guideItemFields })).optional().catch(undefined),
  // Section 81 slice 6: guides for staff (stepKey a slug, label the title), this month's questions asked with no guide (a topic and a
  // count, never the words) and how many are checked; an older API sends none and the tab doesn't show.
  staff: z.array(z.looseObject({ checklist: z.literal('STAFF'), ...guideItemFields })).optional().catch(undefined),
  staffGaps: z.array(z.looseObject({ topic: text, label: text, count: z.number() })).optional().catch(undefined),
  staffChecked: z.number().optional().catch(undefined), staffNeeded: z.number().optional().catch(undefined) });
export type ItGuides = z.infer<typeof itGuidesSchema>;
/** GET /it/removals/:id */
const followUpSchema = z.looseObject({ id: text, kind: text, email: text, dueOn: text, due: z.boolean().optional().catch(undefined),
  transferStatus: z.enum(['RUNNING', 'DONE', 'FAILED']).nullable().optional().catch(undefined), transferStarted: z.boolean().optional().catch(undefined), transferDoneAt: nullableText.optional().catch(undefined), transferToName: nullableText.optional().catch(undefined), returnedAt: nullableText, handedOverAt: nullableText, forwardToName: nullableText, doneAt: nullableText, doneByName: nullableText, cancelledAt: nullableText, version: z.number() });
export const itRemovalSchema = z.looseObject({
  request: z.looseObject({ id: text, memberId: text, version: z.number(), status: text, scheduled: z.boolean(), dueOn: text, dueDay: text.optional().catch(undefined), emailAfter: text, numberOutcome: nullableText, completedAt: nullableText, cancelledAt: nullableText, removeNowAt: nullableText,
    profile: z.looseObject({ displayName: text, companyEmail: nullableText, ringCentralNumber: nullableText, mcName: nullableText, teamName: nullableText, setUpAt: nullableText }) }),
  tasks: z.array(z.looseObject({ id: text, key: text, label: text, status: text, optional: z.boolean(), guide: taskGuideSchema })),
  activity: z.array(z.looseObject({ id: text, event: text, createdAt: text, metadata: z.record(z.string(), z.unknown()) })),
  // Section 71 part B: follow-ups after the removal; an older API sends none, and a bad answer hides the card.
  followUps: z.array(followUpSchema).optional().catch(undefined),
  // Section 68 part 2: the step dialogs offer Draft the note; an older API sends none and they offer nothing.
  drafts: z.boolean().optional().catch(undefined),
  // Section 84: the seats in Business software, what IT records and how many are left; an older API sends no record or count.
  seats: z.array(z.looseObject({ id: text, account: text, provider: z.enum(['DAT', 'TRUCKSTOP']), signInEmail: text, status: text, sharedWith: z.array(text),
    record: z.enum(['ENDED', 'NONE']).optional().catch(undefined), done: z.looseObject({ byName: nullableText, at: text }).nullable().optional().catch(undefined), pool: seatPool.optional().catch(undefined) })).optional().catch(undefined),
  seatsLeft: z.number().optional().catch(undefined),
  // Section 88: their emails at other companies, what is recorded and what is left; an older API sends none.
  otherEmails: z.array(z.looseObject({ id: text, company: text, nameUsed: nullableText, email: text, mayClose: z.boolean().catch(false), ownSeats: z.array(text).catch([]),
    keepers: z.array(z.looseObject({ id: text, name: text, why: z.enum(['HANDED_OVER', 'SHARED', 'SEAT', 'OWN']), seats: z.array(text).catch([]) })),
    done: z.looseObject({ did: z.enum(['ARCHIVED', 'SUSPENDED', 'DELETED', 'NOTHING', 'PASSWORD_CHANGED']), by: z.enum(['GOOGLE', 'HAND']), byName: nullableText, at: text }).nullable(),
    partly: z.looseObject({ parts: z.array(text), failed: z.string(), code: nullableText, reason: nullableText, at: text }).nullable().catch(null) })).optional().catch(undefined),
  emailsLeft: z.looseObject({ count: z.number(), main: nullableText, others: z.array(text) }).optional().catch(undefined), emailAsked: z.boolean().optional().catch(undefined),
  // Section 95: the same for their numbers at other companies.
  otherNumbers: z.array(z.looseObject({ id: text, company: text, nameUsed: nullableText, number: text, extension: nullableText, kept: z.boolean(), usedBy: z.array(text).catch([]), off: z.array(z.enum(['USER', 'SMS', 'INBOUND_RECORDING', 'OUTBOUND_RECORDING'])),
    done: z.looseObject({ byName: nullableText, at: text }).nullable(), before: z.boolean().catch(false) })).optional().catch(undefined),
  numbersLeft: z.looseObject({ main: z.boolean(), others: z.array(text) }).optional().catch(undefined),
});
/** GET /it/onboarding/:id */
export const itDetailSchema = z.looseObject({
  request: z.looseObject({ id: text, version: z.number(), status: text, profile: z.looseObject({ mcName: text, teamLead: text, jobTitle: text }), completedAt: nullableText }),
  // Section 71 part B: a forwarding rule from the removal their return reversed; an older API sends none.
  drafts: z.boolean().optional().catch(undefined),
  removalFollowUps: z.looseObject({ removalId: text, items: z.array(followUpSchema), moved: z.looseObject({ to: nullableText, on: text, running: z.boolean() }).nullable().optional().catch(undefined) }).nullable().optional().catch(undefined),
  tasks: z.array(z.looseObject({ id: text, key: text, label: text, status: text, optional: z.boolean(), guide: taskGuideSchema })),
  activity: z.array(z.looseObject({ id: text, event: text, createdAt: text, metadata: z.record(z.string(), z.unknown()) })),
});

/** Reads a server-side API response body as JSON and checks its shape; neither failure exposes the body. */
export async function readResponse<T>(response: Response, resource: string, schema?: z.ZodType): Promise<T> {
  let data: unknown;
  try { data = await response.json(); } catch { throw new ApiResponseError(resource); }
  return schema ? parseResponse<T>(schema, data, resource) : data as T;
}

/** GET /dispatch/drivers and /team/drivers: cleared drivers and where they work. */
export const dispatchDriverListSchema = z.looseObject({ items: z.array(z.looseObject({ id: text, firstName: text, lastName: text, phone: text, driverType: text, version: z.number(), clearedAt: text, onHold: z.boolean().optional().catch(undefined),
  assignment: z.looseObject({ mcId: text, mc: text, memberId: text, dispatcher: text }).nullable() })) });
/** GET /dispatch/drivers/options and /team/drivers/options: MCs and the dispatchers in teams under each. */
export const dispatchDriverOptionsSchema = z.looseObject({ mcs: z.array(z.looseObject({ id: text, name: text, archived: z.boolean().optional().catch(undefined), dispatchers: z.array(z.looseObject({ id: text, name: text, team: nullableText })) })),
  units: z.array(z.looseObject({ id: text, number: text, kind: z.enum(['SEMI', 'PICKUP', 'TRAILER']), trailerType: nullableText, driverId: nullableText, withDrivers: z.array(z.string()) })).optional().catch(undefined) });
/** GET /safety/drivers/existing/options: what Add one existing driver picks from. */
export const existingDriverOptionsSchema = z.looseObject({ staff: z.array(z.looseObject({ id: text, name: text })), units: z.array(z.looseObject({ id: text, number: text, kind: text, ownerOperator: z.boolean(), owner: text })),
  mcs: z.array(z.looseObject({ id: text, name: text, dispatchers: z.array(z.looseObject({ id: text, name: text, team: nullableText })) })) });

// Section 98: load recovery. Only the fields the pages rely on are checked.
const loadRecoveryRow = z.looseObject({ id: text, numberLabel: text, status: text, problem: text, stoppedAt: text, mcId: text, mc: text, version: z.number(), createdAt: text, driverName: nullableText, truckNumber: nullableText,
  loadNumber: nullableText, deliveryDue: nullableText, managerId: nullableText, manager: nullableText, priceCents: z.number().nullable(), wholeMiles: z.number().nullable(), milesDriven: z.number().nullable(), deliveredAt: nullableText, late: z.boolean(), asked: z.number() });
const recoveryDriver = z.looseObject({ id: text, name: nullableText, phone: nullableText, truckNumber: nullableText, mcId: nullableText, emptyMiles: z.number().nullable(), answer: nullableText, wantsCents: z.number().nullable(), agreedCents: z.number().nullable(), expectedAt: nullableText, miles: z.number().nullable(), payCents: z.number().nullable() });
// Slice 4: what Dispatch, team leads and Safety get, told apart by `reader`.
const readerRow = z.looseObject({ id: text, numberLabel: text, status: text, problem: text, stoppedAt: text, mc: text, createdAt: text, driverName: nullableText, truckNumber: nullableText, loadNumber: nullableText, broker: nullableText, deliveryDue: nullableText, expectedAt: nullableText, manager: nullableText, createdBy: nullableText, deliveredAt: nullableText, givenTo: nullableText, firstDrives: z.boolean(), late: z.boolean(), /** Not in a view-only answer. */ asked: z.number().optional() });
/** GET /load-recoveries */
export const loadRecoveryListSchema = z.looseObject({ items: z.array(loadRecoveryRow), counts: z.record(z.string(), z.number()), page: z.number(), pageCount: z.number(), pageSize: z.number(), total: z.number() });
export const loadRecoveryReaderListSchema = loadRecoveryListSchema.extend({ reader: z.literal(true), items: z.array(readerRow) });
export const loadRecoveryListsSchema = z.union([loadRecoveryReaderListSchema, loadRecoveryListSchema]);
/** GET /load-recoveries/options */
const choice = z.looseObject({ id: text, name: text });
export const loadRecoveryOptionsSchema = z.looseObject({ mcs: z.array(choice), dispatchers: z.array(choice) });
// Slice 3a: the amounts.
const person = z.looseObject({ id: text, miles: z.number(), byMilesCents: z.number(), payCents: z.number(), keptCents: z.number(), emptyCents: z.number(), extraCents: z.number(), costsCents: z.number(), savedCents: z.number(), brokerCents: z.number(), nobodyDroveCents: z.number(), getsCents: z.number() });
const amounts = z.looseObject({ people: z.array(person).min(1), carriers: z.array(z.looseObject({ id: text, miles: z.number(), byMilesCents: z.number(), priceCents: z.number(), extraCents: z.number() })), billsCents: z.number(), cutCents: z.number(), cuts: z.array(z.looseObject({ id: text, paidCents: z.number() })), companyPaysCents: z.number(), companyGetsCents: z.number(), companyKeepsCents: z.number(), ownerPaysCents: z.number(),
  broker: z.looseObject({ addedCents: z.number(), coversCents: z.number(), leftCents: z.number() }), nobodyDrove: z.looseObject({ miles: z.number(), payCents: z.number(), offCents: z.number(), leftCents: z.number() }).nullable(), notYet: z.looseObject({ miles: z.number(), payCents: z.number() }).nullable(),
  undecidedCents: z.number(), driversGetCents: z.number(), driversOweCents: z.number(), outCents: z.number(), inCents: z.number() });
const recoveryMoney = z.looseObject({ amounts: amounts.nullable(), milesOff: z.number().nullable(), costs: z.array(z.looseObject({ id: text, kind: text, name: nullableText, amountCents: z.number(), who: text, reason: nullableText })), choices: z.array(z.looseObject({ about: text, driverId: nullableText, who: text, reason: nullableText })),
  broker: z.looseObject({ answer: text, askedCents: z.number().nullable(), askedAt: nullableText, agreedCents: z.number().nullable(), agreedBy: nullableText, answeredAt: nullableText }) });
// Slice 5a: the last stretch and the map's miles behind it.
const mapEstimate = z.looseObject({ id: text, from: text, stop: nullableText, to: text, found: z.array(text), drivenMiles: z.number(), leftMiles: z.number() });
/** GET /load-recoveries/:id */
// Slice 5b: the route to draw. One that can't be read leaves the page without its map.
const linePoints = z.array(z.tuple([z.number(), z.number()])).min(2);
const recoveryRoute = z.looseObject({ legs: z.array(z.looseObject({ driverId: text, kind: text, name: nullableText, from: text, stop: text, inAll: z.boolean(), miles: z.number().nullable(), milesFrom: nullableText, line: linePoints })).min(1), left: z.looseObject({ to: text, miles: z.number().nullable(), line: linePoints }) });
export const loadRecoveryDetailSchema = z.looseObject({ recovery: loadRecoveryRow, route: recoveryRoute.nullish().catch(null), stretch: z.looseObject({ driverId: text, from: nullableText, stop: nullableText, to: nullableText, estimate: mapEstimate.nullable() }).nullable(), mine: z.boolean(), asked: z.array(recoveryDriver), given: recoveryDriver.nullable(),
  // Slice 2b.
  driving: recoveryDriver.nullable(), earlier: z.array(recoveryDriver), firstPayCents: z.number().nullable(), money: recoveryMoney, stopped: z.looseObject({ id: text, name: nullableText, carrier: z.boolean(), truckNumber: nullableText, truckType: nullableText, mcId: nullableText, mc: nullableText }),
  can: z.looseObject({ notNeeded: z.boolean(), putBack: z.looseObject({ to: text, blockedBy: z.looseObject({ id: text, numberLabel: text, name: text }).nullable() }).nullable(), editAmounts: z.boolean(), approve: z.boolean(), reopen: z.boolean() }),
  // Slice 6: from an older API, or one that can’t be read, the page has no receipts.
  receipts: z.looseObject({ most: z.number(), storage: z.boolean(), takes: z.boolean(), items: z.array(z.looseObject({ id: text, costId: text, cost: text, number: z.number(), pages: z.number().nullable(), by: nullableText, createdAt: text, clearedAt: nullableText, clearedBy: nullableText, someoneElse: z.boolean() })) }).nullish().catch(null),
  // Slice 3b.
  approvals: z.array(recoveryMoney.omit({ milesOff: true }).extend({ id: text, number: z.number(), by: nullableText, approvedAt: text, priceCents: z.number(), wholeMiles: z.number(), milesDriven: z.number(), amounts, drivers: z.array(z.looseObject({ id: text })), tell: z.array(z.looseObject({ id: text, driverId: text, told: z.looseObject({ toldAt: text, how: text, disputed: z.boolean(), said: nullableText, version: z.number(), by: nullableText }).nullable() })) })),
  changes: z.looseObject({ since: z.number(), items: z.array(z.looseObject({ id: text, wasCents: z.number(), nowCents: z.number(), byCents: z.number() })) }).nullable(), missing: z.array(z.looseObject({ what: text })), clearNames: z.array(text), clearAgreedBy: z.boolean(),
  offer: z.looseObject({ milesLeft: z.number(), payCents: z.number(), perMileCents: z.number() }).nullable(),
  events: z.array(z.looseObject({ id: text, kind: text, body: nullableText, shared: z.boolean(), metadata: fields, by: nullableText, createdAt: text, clearedAt: nullableText, clearable: z.boolean() })),
  warnings: z.looseObject({ reported: z.array(z.looseObject({ id: text, numberLabel: text })), busy: z.array(z.looseObject({ id: text, numberLabel: text, name: text })) }) });
/** GET /load-recoveries/:id for those who only read it. */
export const loadRecoveryReaderDetailSchema = z.looseObject({ reader: z.literal(true), recovery: readerRow, events: z.array(z.looseObject({ id: text, kind: text, createdAt: text, own: z.boolean(), metadata: z.record(z.string(), z.unknown()) })) });
export const loadRecoveryDetailsSchema = z.union([loadRecoveryReaderDetailSchema, loadRecoveryDetailSchema]);
// Section 50: insurance, claims and company documents. Only the fields the pages rely on are checked.
const mcDocument = z.looseObject({ id: text, kind: text, createdAt: text, replacedAt: nullableText, pageCount: z.number() });
const mcDocumentSlot = z.looseObject({ kind: text, state: text, current: mcDocument.nullable(), earlier: z.array(mcDocument).optional() });
/** GET /company-documents: each MC with its four documents. */
export const companyDocsListSchema = z.looseObject({ canChange: z.boolean(), storageEnabled: z.boolean(), expiringDays: z.number(),
  items: z.array(z.looseObject({ id: text, name: text, mcNumber: nullableText, documents: z.array(mcDocumentSlot) })) });
/** GET /company-documents/mcs/:id: one MC's documents and who opened what. */
export const mcDocumentsSchema = z.looseObject({ mc: z.looseObject({ id: text, name: text, mcNumber: nullableText, dotNumber: nullableText, archivedAt: nullableText }),
  canChange: z.boolean(), storageEnabled: z.boolean(), documents: z.array(mcDocumentSlot),
  history: z.array(z.looseObject({ id: text, event: text, metadata: fields, createdAt: text, by: nullableText })) });
/** GET /insurance/policies */
export const policyListSchema = z.looseObject({ storageEnabled: z.boolean(), mcs: z.array(z.looseObject({ id: text, name: text })),
  items: z.array(z.looseObject({ id: text, mcId: text, kind: text, insurer: text, policyNumber: text, effectiveOn: text, expiresOn: text, hasFile: z.boolean(), version: z.number(), state: text })) });
const claimRow = z.looseObject({ id: text, number: z.number(), kind: text, mcId: nullableText, occurredOn: nullableText, description: text, status: text, chargeDecision: text,
  version: z.number(), stale: z.boolean() });
/** GET /claims */
export const claimListSchema = z.looseObject({ items: z.array(claimRow), counts: z.record(z.string(), z.number()) });
/** GET /claims/:id */
export const claimDetailSchema = z.looseObject({
  claim: claimRow.extend({ numberLabel: text }),
  payments: z.array(z.looseObject({ id: text, payer: text, amount: z.number() })),
  files: z.array(z.looseObject({ id: text, contentType: text, createdAt: text })),
  events: z.array(z.looseObject({ id: text, event: text, metadata: fields, createdAt: text })),
  policies: z.array(z.looseObject({ id: text, mcId: text })),
  suggestions: z.looseObject({ drivers: z.array(z.looseObject({ id: text, name: text })), units: z.array(z.looseObject({ id: text, number: text })) }),
  evidence: z.array(z.looseObject({ item: text, state: text, files: z.number() })),
  storageEnabled: z.boolean(), mcs: z.array(z.looseObject({ id: text, name: text })),
  // Section 72: dropped when malformed, so the page only hides Add video.
  videoUpload: z.looseObject({ maxBytes: z.number(), maxVideos: z.number(), added: z.number() }).optional().catch(undefined),
});
/** GET /reports/insurance/loss-run (section 56): what the loss run page reads. */
export const lossRunSchema = z.looseObject({ mcs: z.array(z.looseObject({ id: text, name: text })), mcId: nullableText, periods: z.array(z.looseObject({ from: text, to: text })),
  period: z.looseObject({ from: text, to: text }).nullable(), kind: nullableText,
  items: z.array(z.looseObject({ id: text, number: text, kind: text, occurredOn: nullableText, status: text, open: z.boolean(), reserve: z.number().nullable(), paid: z.record(z.string(), z.number()) })),
  totals: z.looseObject({ claims: z.number(), open: z.number(), closed: z.number(), paid: z.record(z.string(), z.number()), openReserves: z.number() }).nullable() });
/** GET /claims/charges */
export const chargeListSchema = z.looseObject({ items: z.array(z.looseObject({ id: text, number: z.number(), kind: text, chargeDecision: text })),
  year: text, chargedThisYear: z.number(), chargedCount: z.number(), undecided: z.number() });
/** GET /claim-reports */
export const claimReportListSchema = z.looseObject({ counts: z.looseObject({ waiting: z.number(), possible: z.number(), done: z.number() }), telegramEnabled: z.boolean(),
  items: z.array(z.looseObject({ id: text, numberLabel: text, how: text, status: text, version: z.number(), lastMessageAt: text,
    messages: z.array(z.looseObject({ id: text, text: nullableText,
      // Section 66: Claude's English for a message; an older API sends none, and a bad value is dropped.
      english: nullableText.optional().catch(undefined), englishSent: nullableText.optional().catch(undefined), englishFallback: nullableText.optional().catch(undefined) })), photos: z.array(z.string()),
    language: nullableText.optional().catch(undefined),
    // Sections 60 and 61: what found a possible claim and what Claude answered; an older API sends none, and a bad value is dropped.
    foundKeyword: nullableText.optional().catch(undefined), foundWord: nullableText.optional().catch(undefined), aiVerdict: nullableText.optional().catch(undefined),
    aiKind: nullableText.optional().catch(undefined), aiSure: nullableText.optional().catch(undefined), aiSummary: nullableText.optional().catch(undefined),
    aiLanguage: nullableText.optional().catch(undefined), aiSentText: nullableText.optional().catch(undefined), aiAskedAt: nullableText.optional().catch(undefined),
    aiAt: nullableText.optional().catch(undefined), aiFallback: nullableText.optional().catch(undefined) })) });
/** GET /claim-reports/groups: the settings and, from section 61, whether Claude is on (an older API sends none). */
export const claimGroupsSchema = z.looseObject({ chats: z.array(z.looseObject({ id: text, enabled: z.boolean(), version: z.number(),
  // Section 65: an older API sends none, and a bad value only drops the fold or the chip.
  leftAt: nullableText.optional().catch(null), continuedAt: nullableText.optional().catch(null), earlierLeftAt: nullableText.optional().catch(null), looksLikeLeftAt: nullableText.optional().catch(null),
  // Section 66: the language learned from the driver; an older API sends none (no column).
  language: z.enum(['en', 'ru', 'ky']).nullable().optional().catch(null), languageAt: nullableText.optional().catch(null) })), telegramEnabled: z.boolean(),
  settings: z.looseObject({ keywords: z.array(z.string()), keywordsOn: z.boolean(), version: z.number() }), mcs: z.array(z.looseObject({ id: text, name: text })),
  claude: z.looseObject({ on: z.boolean(), connected: z.boolean(), askOnlyClaims: z.boolean(), translateOn: z.boolean().optional().catch(undefined) }).optional().catch(undefined) });
/** GET /claude-settings (administrators; section 61). */
export const claudeSettingsSchema = z.looseObject({ on: z.boolean(), askOnlyClaims: z.boolean(), monthlyLimit: z.number(), version: z.number(), used: z.number(), fellBack: z.number(), ignored: z.number().optional().catch(undefined),
  connected: z.boolean(), model: nullableText.catch(null), costPerMessage: z.number().nullable().catch(null),
  // Section 66: translations and drafts; an older API sends none and the card doesn't show.
  translate: z.looseObject({ on: z.boolean(), limit: z.number(), version: z.number(), translated: z.number(), drafted: z.number(), costPerTranslation: z.number(), costPerDraft: z.number() }).optional().catch(undefined),
  // Section 68 (IT guide drafts and the IT and admin limit) and section 76 (Co-driver); an older API sends neither and their cards don't show.
  itAdmin: z.looseObject({ guidesOn: z.boolean(), limit: z.number(), version: z.number(), guidesDrafted: z.number(), costPerGuide: z.number(),
    // Section 76 slice 5: the morning plan and the drafts; an older API sends none and the card leaves them out.
    planOn: z.boolean().optional().catch(undefined), draftsOn: z.boolean().optional().catch(undefined), plansWritten: z.number().catch(0).optional(), notesDrafted: z.number().catch(0).optional(),
    costPerPlan: z.number().optional().catch(undefined), costPerNote: z.number().optional().catch(undefined) }).optional().catch(undefined),
  coDriver: z.looseObject({ on: z.boolean(), images: z.boolean(), limit: z.number(), daily: z.number(), version: z.number(), used: z.number().catch(0),
    failed: z.number().catch(0), useful: z.number().catch(0), notUseful: z.number().catch(0), costPerQuestion: z.number(),
    cost: z.number().optional().catch(undefined), results: z.boolean().optional().catch(undefined),
    // Section 81 slice 3: Thinking, and whether How Co-driver did has the Thinking test.
    effort: z.enum(['LOW', 'MEDIUM']).optional().catch(undefined), thinking: z.boolean().optional().catch(undefined),
    // Section 81 slice 5: Reply drafts, and how many this month.
    replies: z.boolean().optional().catch(undefined), repliesDrafted: z.number().optional().catch(undefined) }).optional().catch(undefined),
  // Section 80: Co-driver for claims, its own switch and limits; an older API sends none and the row doesn't show.
  claimsCoDriver: z.looseObject({ on: z.boolean(), limit: z.number(), daily: z.number(), version: z.number(), used: z.number().catch(0),
    failed: z.number().catch(0), useful: z.number().catch(0), notUseful: z.number().catch(0), costPerQuestion: z.number(), cost: z.number().optional().catch(undefined) }).optional().catch(undefined),
  // Section 81 slice 6: Co-driver for staff, its own switch and limits, and how many checked guides for staff it needs; an older API sends none.
  staffCoDriver: z.looseObject({ on: z.boolean(), limit: z.number(), daily: z.number(), version: z.number(), checkedGuides: z.number().catch(0), needed: z.number().catch(5), used: z.number().catch(0),
    failed: z.number().catch(0), useful: z.number().catch(0), notUseful: z.number().catch(0), costPerQuestion: z.number(), cost: z.number().optional().catch(undefined) }).optional().catch(undefined) });
/** GET /claude-settings/results (administrators; section 64). A value an older or newer API words differently is dropped. */
/** GET /claude-settings/co-driver-results (administrators; section 81 slice 1): How Co-driver did, this month. */
export const coDriverResultsSchema = z.looseObject({ month: z.string().catch(''), questions: z.number().catch(0), partial: z.number().catch(0), useful: z.number().catch(0), notUseful: z.number().catch(0), notesCount: z.number().optional().catch(undefined),
  reasons: z.record(z.string(), z.number()).catch({}),
  pages: z.array(z.looseObject({ page: z.string(), questions: z.number().catch(0), useful: z.number().catch(0), marked: z.number().catch(0) })).catch([]),
  notes: z.array(z.looseObject({ at: text, page: z.string().catch(''), reason: nullableText.catch(null), note: z.string().catch('') })).catch([]),
  // Section 81 slice 3: first answers by Thinking, and Ask again, more carefully apart; an older API sends none.
  thinking: z.array(z.looseObject({ effort: z.string(), again: z.boolean(), questions: z.number().catch(0), useful: z.number().catch(0), marked: z.number().catch(0), cost: z.number().nullable().catch(null),
    first: nullableText.catch(null), last: nullableText.catch(null) })).optional().catch(undefined) });
export const claudeResultsSchema = z.looseObject({ period: text,
  matrix: z.looseObject({ claimClaim: z.number(), claimNot: z.number(), notClaim: z.number(), notNot: z.number(), unsureClaim: z.number(), unsureNot: z.number() }),
  decided: z.number(), agreed: z.number(), missed: z.number(), notAsked: z.number(), ignored: z.number().optional().catch(undefined), waiting: z.number().catch(0), keywordsDecided: z.number().catch(0), asked: z.number().catch(0), cost: z.number().catch(0),
  missedList: z.array(z.looseObject({ id: text, text: z.string().catch(''), sure: nullableText.catch(null), claimId: nullableText.catch(null), claimNumber: z.number().nullable().catch(null), reportNumber: z.number().nullable().catch(null), reportStatus: nullableText.catch(null),
    claimKind: nullableText.catch(null) })).catch([]) });
/** GET /claim-reports/keyword-results (claims roles and administrators; section 64). */
export const keywordResultsSchema = z.looseObject({ days: z.number().catch(90),
  items: z.array(z.looseObject({ keyword: text, claims: z.number(), nots: z.number(), waiting: z.number().catch(0), found: z.number(), inList: z.boolean().catch(true), mostlyNot: z.boolean().catch(false) })) });

// Section 62: Reports. Counts and totals only; each tab checks the parts its page reads.
const reportPair = z.looseObject({ value: z.number().nullable(), previous: z.number().nullable() });
const reportPeriod = z.looseObject({ from: text, to: text, compareFrom: nullableText, compareTo: nullableText });
const starting = z.looseObject({ total: z.number(), newHires: z.number(), rehires: z.number(), promoted: z.number(), firstDayAhead: z.number() });
export const dispatchReportSchema = z.looseObject({ period: reportPeriod, scope: z.enum(['ALL', 'TEAMS']),
  people: z.looseObject({ hires: reportPair.optional(), left: reportPair, working: reportPair, turnover: reportPair, unit: z.enum(['week', 'month']), monthly: z.array(z.looseObject({ key: text })) }),
  drivers: z.looseObject({ histogram: z.array(z.looseObject({ drivers: text, count: z.number() })), teams: z.array(z.looseObject({ name: text })), leaves: z.array(z.looseObject({ band: text, count: z.number() })) }),
  hiring: z.looseObject({ approved: reportPair, funnel: z.looseObject({ created: z.number() }), weekly: z.array(z.looseObject({ key: text })), toWorkingKinds: z.array(z.looseObject({ kind: text })) }).optional(),
  starting: starting.optional() });
export const safetyReportSchema = z.looseObject({ period: reportPeriod, scope: z.enum(['ALL', 'OWN', 'LEAD']), cleared: reportPair, clearDays: reportPair,
  pipeline: z.array(z.looseObject({ step: text, count: z.number() })), monthly: z.array(z.looseObject({ key: text })), incidents: z.array(z.looseObject({ key: text })),
  documents: z.looseObject({ upToDate: z.number(), byKind: z.array(z.looseObject({ kind: text })) }), tests: z.looseObject({ recorded: z.number() }).nullable(), lead: z.looseObject({ newLeads: reportPair }).nullable() });
export const itReportSchema = z.looseObject({ period: reportPeriod, weekly: z.array(z.looseObject({ key: text })), days: z.array(z.looseObject({ kind: text })), finished: reportPair,
  onTime: z.looseObject({ total: z.number() }), blocked: z.looseObject({ tasks: z.number() }) });
export const insuranceReportSchema = z.looseObject({ period: reportPeriod, open: reportPair, ages: z.array(z.looseObject({ band: text })), byMc: z.array(z.looseObject({ total: z.number() })),
  byKind: z.array(z.looseObject({ total: z.number() })), totals: z.looseObject({ claimed: z.number(), paid: z.number() }), charges: z.looseObject({ amount: z.number() }), expiring: z.looseObject({ coi: z.looseObject({ expiring: z.number() }) }) });
export const overviewReportSchema = z.looseObject({ period: reportPeriod, starting, dispatch: z.looseObject({ approved: reportPair, working: reportPair }), safety: z.looseObject({ cleared: reportPair }),
  it: z.looseObject({ finished: reportPair }), insurance: z.looseObject({ open: reportPair, totals: z.looseObject({ paid: z.number() }) }) });

/** GET /security (section 67, administrators): people with their second step, devices and last sign-in; the security history. */
/** administratorsTold: whether any administrator gets the Telegram message about a changed one (section 92 slice 4); an older API sends none and asks no code. */
export const staffSecuritySchema = z.looseObject({ policy: text, administratorsTold: z.boolean().optional().catch(undefined),
  people: z.array(z.looseObject({ id: text, firstName: text, lastName: text, email: text, role: text, status: text, emergency: z.boolean().catch(false), lastLoginAt: nullableText,
    method: nullableText, devices: z.number(), required: z.boolean(), lockedUntil: nullableText,
    // Section 92 slice 3: 10 or more wrong passwords in 15 minutes. This and canUseGoogle: an API from before section 92 sends neither, and the page must still open.
    passwords: z.looseObject({ count: z.number(), since: text, until: text, locked: z.boolean() }).nullable().catch(null),
    // Whether Sign in with Google works for them now: linked, the same email, and on for their domain.
    canUseGoogle: z.boolean().catch(false),
    // Whether a Google account is linked (section 94 slice 2); an older API sends nothing, and the page then has no Google column.
    googleLinked: z.boolean().optional().catch(undefined) })),
  // The latest 100 events, for a web from before section 94; the API stops sending them later. Nothing here reads them.
  events: z.array(z.unknown()).optional().catch(undefined) });
export type StaffSecurity = z.infer<typeof staffSecuritySchema>;
/** GET security/history (section 94): every event, 50 to a page; person when it is one person's. self: the person did it to their own account. */
export const securityHistorySchema = z.looseObject({ total: z.number(), page: z.number(), pageCount: z.number(), pageSize: z.number(),
  // workedAs: SYSTEM_ADMIN or IT_SPECIALIST when they are or have been one; an older API sends none.
  person: z.looseObject({ id: text, firstName: text, lastName: text, role: text, workedAs: nullableText.optional().catch(undefined) }).nullable(),
  events: z.array(z.looseObject({ id: text, type: text, createdAt: text, account: nullableText, actor: nullableText, self: z.boolean().catch(false),
    metadata: z.record(z.string(), z.unknown()).optional().catch(undefined) })) });
export type SecurityHistory = z.infer<typeof securityHistorySchema>;
/** GET users/:id/ways-in (section 92): what is connected to someone's account, each with when it last changed, and this week's changes. */
export const waysInSchema = z.looseObject({ status: text, google: nullableText, telegram: nullableText, twoStep: nullableText, twoStepRecent: z.boolean(), signature: z.boolean(), changes: z.array(z.looseObject({ type: text, at: text })) });
export type WaysIn = z.infer<typeof waysInSchema>;

/** GET it/tasks/needs-you (section 67): IT work overdue, due today or blocked; for administrators, failed or stuck messages per outbox. */
export const needsYouSchema = z.looseObject({
  tasks: z.array(z.looseObject({ kind: text, id: text, name: nullableText, purpose: nullableText.optional(), status: text, dueDay: nullableText, overdue: z.boolean().nullable(), overdueDays: z.number().nullable() })),
  messages: z.array(z.looseObject({ outbox: text, failed: z.number(), stuck: z.number() })).nullable(),
  // Section 74: possible requests from group messages waiting for IT; an older API sends none.
  possible: z.looseObject({ count: z.number(), urgent: z.number(), overdue: z.number() }).optional().catch(undefined),
  // Section 71 part B: follow-ups after removals, from their day; an older API sends none.
  followUps: z.array(followUpSchema.extend({ removalId: text, name: nullableText })).optional().catch(undefined),
  // Section 75: MC Google keys to replace (administrators); an older API sends none.
  googleKeys: z.array(z.looseObject({ id: text, mcName: text, domain: text, keyRefusedAt: nullableText, replaceBy: text })).optional().catch(undefined),
  // Section 68 part 1: the home offers the morning plan; an older API sends none.
  planOn: z.boolean().optional().catch(undefined) });
export type NeedsYou = z.infer<typeof needsYouSchema>;

/** One background job on System health and in Needs you. */
// Section 75: an MC connection's read has its domain and MC name.
const healthJobSchema = z.looseObject({ job: text, lastRunAt: nullableText, lastOkAt: nullableText, lastFailedAt: nullableText, failureCode: nullableText, domain: text.optional(), mcName: text.optional(),
  // Section 90: the API's own verdict and what the line under it says; an older API sends none of these.
  state: text.optional().catch(undefined), needsLook: z.boolean().optional().catch(undefined), lastFinishedAt: nullableText.optional().catch(undefined), off: nullableText.optional().catch(undefined), reason: nullableText.optional().catch(undefined),
  dueAt: nullableText.optional().catch(undefined), restartedAt: nullableText.optional().catch(undefined), mondayOn: nullableText.optional().catch(undefined), runsAgainOn: nullableText.optional().catch(undefined), connectionId: text.optional().catch(undefined) });
/** GET system-health/needs-you (section 90 slice 2): the jobs for the administrators' Needs you; an older API answers 404. */
export const needsYouJobsSchema = z.looseObject({ jobs: z.array(healthJobSchema),
  // Section 93: messages waiting over an hour, by outbox; inJobs: the job that sends them is in jobs. An older API sends none.
  waiting: z.array(z.looseObject({ outbox: text, waiting: z.number(), inJobs: z.boolean() })).optional().catch(undefined) });
export type NeedsYouJobs = z.infer<typeof needsYouJobsSchema>;
/** GET system-health (section 67 part 2): undelivered messages, background jobs and what is set up. Administrators only. */
export const systemHealthSchema = z.looseObject({
  messages: z.array(z.looseObject({ outbox: text, id: text, kind: text, to: text, channel: text, status: text, failureCode: nullableText, attempts: z.number(),
    createdAt: text, claimedAt: nullableText, retriedAt: nullableText, canRetry: z.boolean(),
    // Section 93: it is for an account that is turned off now. An older API sends none, and the failure code says it.
    turnedOff: z.boolean().optional().catch(undefined) })),
  // Section 93: one line for each kind of message waiting over an hour, and the last 7 days' counts. An older API sends neither.
  waiting: z.array(z.looseObject({ outbox: text, kind: text, to: text, channel: text, count: z.number(), since: text })).optional().catch(undefined),
  // Section 93 slice 4: alerts that reached nobody in the last 7 days, one line for each kind, who it was for and why. An older API sends none.
  reachedNobody: z.array(z.looseObject({ kind: text, to: z.array(text), reasons: z.array(text), count: z.number(), latest: text })).optional().catch(undefined),
  counts: z.looseObject({ failed: z.number(), stuck: z.number(), recent: z.looseObject({ failed: z.number(), turnedOff: z.number(), stuck: z.number(), waiting: z.number() }).optional().catch(undefined) }),
  jobs: z.array(healthJobSchema),
  setup: z.looseObject({ storage: text, email: z.boolean(), emailStaffCodes: z.boolean().optional().catch(undefined), telegram: z.boolean(), claude: z.boolean(), google: z.boolean().optional().catch(undefined), googleChecks: z.boolean().optional().catch(undefined) }),
  database: z.looseObject({ version: text, migration: nullableText }),
  claude: z.looseObject({ on: z.boolean(), asked: z.number(), monthlyLimit: z.number() }).nullable() });
export type SystemHealth = z.infer<typeof systemHealthSchema>;

/** GET accounts-register (section 67 part 2): company emails, RingCentral numbers and load board seats with their holders. IT and administrators. */
export const accountsRegisterSchema = z.looseObject({
  accounts: z.array(z.looseObject({ kind: text, value: text, state: text,
    // Section 87: why it is flagged and the open removal to go to; an older API sends neither.
    reason: nullableText.optional().catch(undefined), removalId: nullableText.optional().catch(undefined), canRecordMailbox: z.boolean().optional().catch(undefined), mailbox: z.looseObject({ id: text, note: nullableText, without: nullableText.optional().catch(undefined) }).nullable(),
    // Slice 2: what Confirm it’s off asks IT to check (null: not offered) and who recorded it; an older API sends neither.
    closing: z.looseObject({ seen: text, note: z.boolean(), values: z.array(z.looseObject({ kind: text, value: text, covered: z.boolean().optional(), here: z.array(text), seats: z.array(text), closes: z.boolean(), read: nullableText.optional(), state: nullableText.optional() })), companies: z.array(z.looseObject({ name: text, company: text })) }).nullable().optional().catch(undefined),
    closure: z.looseObject({ id: nullableText, version: z.number().nullable(), note: nullableText, by: nullableText, on: nullableText }).nullable().optional().catch(undefined),
    // Slice 3: two people here who both have it on their own records; counted: in Needs attention. An older API sends none.
    heldBy: z.looseObject({ count: z.number(), fix: text, counted: z.boolean(), people: z.array(z.looseObject({ memberId: text, name: text, company: nullableText, setupId: nullableText })) }).nullable().optional().catch(undefined),
    holders: z.array(z.looseObject({ memberId: text, name: text, status: text, sources: z.array(text), closed: z.boolean(), leftOn: nullableText.optional().catch(undefined) })),
    users: z.array(z.looseObject({ memberId: text, name: text })),
    // Section 88: who an email at another company is kept open for; an older API sends none.
    keptFor: z.array(z.looseObject({ memberId: text, name: text })).optional().catch(undefined),
    // Section 99, slice 8: of someone here, and not theirs to use now: turned off by a finished removal before their last day, or replaced (main: their main one's key). An older API sends none.
    aside: z.looseObject({ why: z.enum(['TURNED_OFF', 'REPLACED']), people: z.array(z.looseObject({ name: text, main: nullableText, lastDay: nullableText })) }).nullable().optional().catch(undefined) })),
  boards: z.array(z.looseObject({ id: text, provider: text, name: text, placeholder: z.boolean(), paidSeats: z.number().nullable(), billing: z.enum(['FIXED', 'PER_SEAT']).optional().catch(undefined), version: z.number(), company: nullableText, archived: z.boolean(), used: z.number() })),
  seats: z.array(z.looseObject({ id: text, accountId: text, signInEmail: text, status: text, memberId: text, name: text, memberStatus: text, removalId: nullableText.optional().catch(undefined) })),
  counts: z.looseObject({ leftOpen: z.number(), noOwner: z.number(), overPaid: z.number(), seatsLeft: z.number() }),
  canChange: z.boolean().optional().catch(undefined), canOpenMember: z.boolean().optional().catch(undefined) });
export type AccountsRegister = z.infer<typeof accountsRegisterSchema>;
/** GET accounts-register/says (section 99, slice 2): the same register, with what the last read of Google and RingCentral says of leavers' accounts. */
const markSchema = z.looseObject({ note: text, by: nullableText, /** Since slice 9. */ at: text.optional().catch(undefined) }).nullable();
const registerSaysOnly = z.looseObject({
  lists: z.array(z.looseObject({ key: text, rows: z.array(z.looseObject({ type: text, id: text })) })),
  lines: z.array(z.looseObject({ id: text, list: nullableText, state: nullableText,
    read: z.looseObject({ service: text, state: text, main: nullableText, signedIn: nullableText, signedInAfter: z.boolean(), since: nullableText, at: text, ownUser: z.looseObject({ extension: nullableText }).nullable(), now: z.looseObject({ name: text, by: text }).nullable() }).nullable(),
    unread: z.looseObject({ service: text, why: text, mcName: nullableText, since: nullableText }).nullable(), known: markSchema, /** Slice 9: what Keep it on sends back, only when it is offered. */ keep: nullableText.optional().catch(undefined), ownSeen: z.boolean().optional(), usedOff: z.boolean(), signsIn: z.array(z.looseObject({ name: text, board: text })), half: nullableText, other: z.looseObject({ kind: text, on: z.boolean(), ownUser: z.boolean() }).nullable().optional(), openAt: nullableText,
    button: nullableText, menu: z.array(text), account: nullableText })),
  extras: z.array(z.looseObject({ id: text, memberId: text.optional().catch(undefined), number: text, extension: nullableText, name: text, leftOn: nullableText, removalId: nullableText, state: text, since: nullableText, known: markSchema, account: nullableText, why: text, names: z.array(text), unread: z.looseObject({ service: text, why: text, mcName: nullableText, since: nullableText }).nullable().optional() })),
  // Slice 8: seats of someone here that sign in with an email only people who left have. An older API sends none.
  signIns: z.array(z.looseObject({ id: text, left: z.array(z.looseObject({ name: text, leftOn: nullableText })) })).optional().catch(undefined),
  // leaving: how many of stillOn are of someone who hasn't left yet (slice 8).
  counts: z.looseObject({ stillOn: z.number(), leaving: z.number().optional().catch(undefined), marked: z.number(), numbersOpen: z.number(), byHand: z.number(), fix: z.number() }),
  reads: z.array(z.looseObject({ service: text, at: text, several: z.boolean() })),
  exceptions: z.array(z.looseObject({ service: text, mcName: nullableText, why: text, since: nullableText })),
  oldReads: z.array(z.looseObject({ service: text, mcName: nullableText, since: text })),
  // Slice 5: the companies, whose each row is with its extension, and what Google or RingCentral has and the workspace doesn't. An older API sends none.
  companies: z.array(z.looseObject({ key: text, name: text })).optional().catch(undefined),
  places: z.array(z.looseObject({ id: text, extension: nullableText, companies: z.array(text) })).optional().catch(undefined),
  outside: z.array(z.looseObject({ service: text, value: text, state: text, account: text, company: text, known: z.boolean(), former: nullableText, moved: nullableText })).optional().catch(undefined),
  // Slice 6: everyone the register names, for the window with one person's accounts. An older API sends none.
  // Slice 7: also everyone working here, with their company's key, the rows of their main email and number, and what their manager should record. An API from before it sends none of these.
  people: z.array(z.looseObject({ memberId: text, name: text, position: text, company: nullableText, status: text, leftOn: nullableText, setupId: nullableText, removalId: nullableText,
    companyKey: nullableText.optional().catch(undefined), email: nullableText.optional().catch(undefined), number: nullableText.optional().catch(undefined), missing: z.array(z.string()).optional().catch(undefined),
    // Slice 8: missing, and IT is making it for their open move.
    coming: z.array(z.string()).optional().catch(undefined) })).optional().catch(undefined) });
export const registerSaysSchema = accountsRegisterSchema.extend({ says: registerSaysOnly });
export type RegisterSays = z.infer<typeof registerSaysOnly>;
export type AccountsRegisterSays = z.infer<typeof registerSaysSchema>;
/** GET accounts-register/needs-you (section 99, slice 4): accounts of people who left, for Needs you on IT's home. */
export const accountsNeedYouSchema = z.looseObject({ google: z.number(), ringcentral: z.number(), byHand: z.number(),
  // Slice 8: how many of them are of someone who hasn't left yet.
  leaving: z.looseObject({ google: z.number(), ringcentral: z.number() }).optional().catch(undefined) });
export type AccountsNeedYou = z.infer<typeof accountsNeedYouSchema>;
/** GET accounts-register/turning-off/:service/:connection/:how (section 99, slice 3): whose accounts the workspace stops seeing when checks go off or a connection is removed. */
export const turningOffSchema = z.looseObject({ stillOn: z.array(z.looseObject({ kind: text, value: text, people: z.array(z.looseObject({ name: text, leftOn: nullableText })), users: z.array(text), signsIn: z.array(z.looseObject({ name: text, board: text })), ownUser: z.boolean(), known: z.boolean(), after: text, why: nullableText })),
  counts: z.looseObject({ stillOn: z.number(), leaving: z.number().optional().catch(undefined), off: z.number(), someoneElse: z.number(), byHand: z.number(), untilRead: z.number().catch(0) }), since: nullableText });
export type TurningOff = z.infer<typeof turningOffSchema>;

/** GET settings/it-targets and settings/it-cover (section 67 part 2). */
export const itTargetsSchema = z.looseObject({ setupDays: z.number(), accountDays: z.number(), signInDays: z.number(), seatDays: z.number(), version: z.number(), updatedAt: nullableText, updatedBy: nullableText });
export type ItTargets = z.infer<typeof itTargetsSchema>;
const coverPerson = z.looseObject({ id: text, name: text, role: text, telegram: z.boolean() });
export const itCoverSchema = z.looseObject({ itPeople: z.array(coverPerson), itSpecialists: z.number(), itConnected: z.number().optional(), gms: z.array(coverPerson),
  emergency: z.array(z.looseObject({ id: text, name: text, status: text, lastLoginAt: nullableText })) });
export type ItCover = z.infer<typeof itCoverSchema>;

/** GET it/help/:id (section 69): one help request from Telegram with its conversation. IT, administrators and the GM. */
export const helpTicketSchema = z.looseObject({
  ticket: z.looseObject({ id: text, number: text, status: text, kind: nullableText, suggestedKind: nullableText, language: nullableText, urgent: z.boolean(), mentioned: z.boolean(),
    sortedBy: nullableText, chatKind: text, groupPurpose: nullableText, groupTitle: nullableText, teamName: nullableText, askerUsername: nullableText, askerName: nullableText,
    matchedBy: text, staffName: nullableText, staffRole: nullableText, memberName: nullableText, askerMemberId: nullableText, dueAt: nullableText, waitingSince: nullableText,
    closedAt: nullableText, closedHow: nullableText, closedByName: nullableText, linkedKind: nullableText, linkedId: nullableText, version: z.number(), createdAt: text, privateChat: z.boolean(),
    // Section 73: where it came from and who asked; an older API sends none of these.
    source: nullableText.optional().catch(undefined), quiet: z.boolean().optional().catch(undefined), forwardedByName: nullableText.optional().catch(undefined),
    forwardedByRole: nullableText.optional().catch(undefined), flaggedByName: nullableText.optional().catch(undefined), askedHow: nullableText.optional().catch(undefined),
    askedAt: nullableText.optional().catch(undefined), startedAt: nullableText.optional().catch(undefined), addedFixed: z.boolean().optional().catch(undefined),
    confirmedByName: nullableText.optional().catch(undefined), confirmedAt: nullableText.optional().catch(undefined), canRemember: z.boolean().optional().catch(undefined),
    remembered: z.boolean().optional().catch(undefined), reopenable: z.boolean().optional().catch(undefined), hiddenAccount: z.boolean().optional().catch(undefined), askerUserId: nullableText.optional().catch(undefined),
    memberPosition: nullableText.optional().catch(undefined), memberSupportType: nullableText.optional().catch(undefined),
    // Section 81 slice 6: a staff asker's work email and phone, for a request from Co-driver for staff without Telegram; an older API sends none.
    staffEmail: nullableText.optional().catch(undefined) }),
  messages: z.array(z.looseObject({ id: text, author: text, text: nullableText, hidden: nullableText, delivery: nullableText, createdAt: text, byName: nullableText, direct: z.boolean().optional().catch(undefined),
    // Section 76: a note saved from a Co-driver answer, checked by the person who saved it.
    fromCoDriver: z.boolean().optional().catch(undefined),
    files: z.array(z.looseObject({ id: text, contentType: text, fileName: nullableText })) })),
  canWrite: z.boolean(), canOpenMember: z.boolean().optional().catch(undefined) });
export type HelpTicket = z.infer<typeof helpTicketSchema>;

/** GET settings/help (section 69): help request settings and each linked group's switch. Administrators. */
export const helpSettingsSchema = z.looseObject({
  settings: z.looseObject({ answerHours: z.number(), privateOn: z.boolean(), perHour: z.number(), mentionsOn: z.boolean(), claudeSorts: z.boolean(), version: z.number(), updatedAt: nullableText,
    claudeLimit: z.number().optional().catch(undefined), claudeUsed: z.number().optional().catch(undefined),
    // Section 74: an older API sends none, and the page leaves out IT words in group messages.
    keywordsOn: z.boolean().optional().catch(undefined), problemWords: z.array(z.string()).optional().catch(undefined), keywordLimit: z.number().optional().catch(undefined) }),
  claudeConnected: z.boolean().optional().catch(undefined),
  keywords: z.looseObject({ checked: z.number(), ignored: z.number(), dropped: z.number(), created: z.number(), added: z.number(), notIt: z.number(), forgotten: z.number(), waiting: z.number() }).optional().catch(undefined),
  groups: z.array(z.looseObject({ id: text, purpose: text, title: nullableText, helpOn: z.boolean(), team: nullableText })) });
/** Section 74: possible requests from group messages (GET it/help-possible). */
export const helpPossibleSchema = z.looseObject({
  possible: z.array(z.looseObject({ id: text, version: z.number(), text, aiSentText: nullableText, foundWord: text, aiVerdict: nullableText, aiSure: nullableText, aiKind: nullableText,
    aiSummary: nullableText, aiFallback: nullableText, decidedBy: nullableText, urgent: z.boolean(), messageAt: text, dueAt: nullableText, overdue: z.boolean().nullable(),
    matchedBy: text, name: text, role: nullableText, group: nullableText.optional().catch(null), addTo: z.looseObject({ id: text, number: text, version: z.number() }).nullable() })),
  canWrite: z.boolean(), total: z.number().optional().catch(undefined) });
export type HelpPossible = z.infer<typeof helpPossibleSchema>;
export type HelpSettings = z.infer<typeof helpSettingsSchema>;
/** Section 71 part 2: what Google says on a checklist (GET google/checks/:kind/:id). Unknown verdicts or states drop the line. */
const googleState = z.enum(['ACTIVE', 'SUSPENDED', 'ARCHIVED', 'NOT_FOUND']);
const googleLineSchema = z.looseObject({ verdict: z.enum(['MATCHES', 'DIFFERS', 'INFO']), state: z.enum(['ACTIVE', 'SUSPENDED', 'ARCHIVED', 'NOT_FOUND', 'MEMBER', 'NOT_MEMBER']),
  expected: z.enum(['ACTIVE', 'SUSPENDED', 'ARCHIVED', 'NOT_FOUND', 'MEMBER', 'NOT_MEMBER']).nullable() });
export const googleCheckSchema = z.looseObject({ on: z.boolean(), domain: nullableText, email: nullableText, otherDomain: z.boolean(), reachable: z.boolean(), checkedAt: nullableText,
  user: z.looseObject({ primaryEmail: text, orgUnitPath: text, lastLoginDay: nullableText, state: googleState }).nullable().catch(null), member: z.boolean().nullable(),
  lines: z.record(z.string(), googleLineSchema.optional().catch(undefined)),
  // Part 3: what the Google Workspace step offers; a bad value is dropped, never failing the checklist.
  actions: z.looseObject({}).optional().catch(undefined),
  // Section 75: the Google account the email was read from.
  account: z.looseObject({ connectionId: nullableText, mcName: nullableText }).nullable().optional().catch(undefined),
  // Section 88: a leaver's emails at other companies.
  others: z.array(z.looseObject({ accountId: text, mcName: nullableText, main: z.boolean().catch(false), why: nullableText.catch(null), reachable: z.boolean(), checkedAt: nullableText, alias: z.boolean().catch(false), orgUnitPath: nullableText.catch(null),
    line: googleLineSchema.nullable().catch(null), action: z.enum(['ARCHIVE', 'SUSPEND']).optional().catch(undefined),
    // Slice 2: in that company's Dispatch group, and the tick that also takes them out of it.
    member: z.boolean().nullable().optional().catch(undefined), groupAlso: z.looseObject({ group: text }).optional().catch(undefined) })).optional().catch(undefined) });
/** GET google/compare (IT and administrators). */
export const googleCompareSchema = z.looseObject({ on: z.boolean(), domain: nullableText, lastReadAt: nullableText, lastGoodReadAt: nullableText, failureCode: nullableText,
  users: z.number().nullable(), readMs: z.number().nullable(), hasGroup: z.boolean(), groupFailureCode: nullableText.optional(), dispatchGroup: nullableText.optional().catch(undefined),
  rows: z.array(z.looseObject({ account: text.optional(), kind: text, email: text, here: z.looseObject({ name: text, status: text }).nullable(),
    google: z.looseObject({ state: googleState, orgUnitPath: nullableText, lastLoginDay: nullableText, member: z.boolean().nullable(),
      // Section 81 slice 4: 2-step and the last sign-in time from the same read; an older API sends neither.
      twoStepOn: z.boolean().nullable().optional().catch(undefined), lastLoginAt: nullableText.optional().catch(undefined), main: nullableText.optional().catch(undefined) }).nullable(),
    known: z.looseObject({ note: text, by: nullableText, at: text }).nullable(),
    // Section 83 slice 2: the Dispatch group button a row offers; an older API sends none, and an unknown value offers none.
    group: z.enum(['ADD', 'REMOVE']).optional().catch(undefined),
    // Section 99, slice 8: on, and not its holder's to use now; they work here.
    aside: z.enum(['TURNED_OFF', 'REPLACED']).optional().catch(undefined) })),
  counts: z.looseObject({ needsLook: z.number(), known: z.number(), matching: z.number(), otherDomain: z.number() }),
  // Section 75: one per Google account whose checks are on, and MC connections not read; an older API sends none.
  accounts: z.array(z.looseObject({ key: text, connectionId: nullableText, mcName: nullableText, domain: text, lastReadAt: nullableText, lastGoodReadAt: nullableText, failureCode: nullableText,
    users: z.number().nullable(), readMs: z.number().nullable(), groupFailureCode: nullableText, hasGroup: z.boolean(), dispatchGroup: nullableText.optional().catch(undefined), paused: nullableText.optional().catch(undefined),
    counts: z.looseObject({ needsLook: z.number(), known: z.number(), matching: z.number(), otherDomain: z.number() }) })).optional().catch(undefined),
  notChecked: z.array(z.looseObject({ connectionId: text, mcName: text, domain: text, reason: text })).optional().catch(undefined) });
/** GET google/settings (administrators). */
/** Staff accounts' warning: active staff suspended in Google (section 71). */
export const googleStaffSchema = z.looseObject({ on: z.boolean(), suspended: z.array(text) });
export const googleSettingsSchema = z.looseObject({ version: z.number(), checksOn: z.boolean(), dispatchGroup: nullableText, connected: z.boolean(), domain: nullableText,
  serviceAccount: nullableText, lastReadAt: nullableText, lastGoodReadAt: nullableText, lastFailureCode: nullableText, lastReadUsers: z.number().nullable(), lastReadMs: z.number().nullable(), groupFailureCode: nullableText.optional(),
  users: z.number(), lastTestAt: nullableText, lastTest: z.looseObject({ at: text, steps: z.array(z.looseObject({ key: text, ok: z.boolean(), count: z.number().optional(), code: text.optional() })) }).nullable().catch(null),
  updatedAt: nullableText, updatedBy: nullableText,
  // Section 71 part 1: Sign in with Google (an older API sends none).
  signIn: z.looseObject({ on: z.boolean(), configured: z.boolean(), redirectUris: z.array(text), linked: z.number() }).optional().catch(undefined) });
/** Section 89: GET ringcentral/connections (an older API, and the emergency administrator, get 404). */
export const rcConnectionSchema = z.looseObject({ id: text, mc: z.looseObject({ id: text, name: text, mcNumber: nullableText, accountsOnly: z.boolean() }), version: z.number(),
  state: z.enum(['NOT_TESTED', 'CONNECTED', 'REFUSED', 'REMOVED']).catch('NOT_TESTED'), clientId: text, jwtExpiresAt: nullableText, credentialsAddedAt: text, credentialsAddedBy: nullableText, onlyTestUsers: z.number().catch(0), checksOn: z.boolean(),
  lastTestAt: nullableText, lastTest: z.looseObject({ at: text, passed: z.boolean(), steps: z.array(z.looseObject({ key: text, ok: z.boolean(), count: z.number().optional(), companyCount: z.number().optional(),
    extension: nullableText.optional(), code: text.optional(), warning: z.boolean().optional(), mcName: text.optional() })) }).nullable().catch(null),
  testPassedAt: nullableText, refusedAt: nullableText, refusedCode: nullableText, createdAt: text,
  // Slice 2a: its own checks (an older API sends none).
  lastReadAt: nullableText.optional().catch(undefined), lastGoodReadAt: nullableText.optional().catch(undefined), lastFailureCode: nullableText.optional().catch(undefined), lastReadUsers: z.number().nullable().optional().catch(undefined),
  lastReadNumbers: z.number().nullable().optional().catch(undefined), emptiesAt: nullableText.optional().catch(undefined), marks: z.number().optional().catch(undefined) });
export const rcConnectionsSchema = z.looseObject({ encryptionReady: z.boolean(), needsTestUsers: z.boolean().catch(false), connections: z.array(rcConnectionSchema),
  mcs: z.array(z.looseObject({ id: text, name: text, mcNumber: nullableText, accountsOnly: z.boolean() })) });
/** Section 85, slice 2: what RingCentral says on a checklist (GET ringcentral/checks/:kind/:id). An unknown verdict or state drops the line. */
export const rcCheckSchema = z.looseObject({ on: z.boolean(), refused: z.boolean().catch(false), byHand: z.boolean().catch(false), reachable: z.boolean(), waiting: z.boolean().catch(false), checkedAt: nullableText, number: nullableText,
  // Section 89: whose account, and why it is checked by hand (an older API sends none).
  mcName: nullableText.optional().catch(undefined), why: z.enum(['CHECKS_OFF', 'UNREADABLE', 'REFUSED', 'NOT_TESTED', 'NOT_CONNECTED', 'NO_ACCOUNT', 'NOT_LISTED']).nullable().optional().catch(undefined),
  refusedAt: nullableText.optional().catch(undefined), refusedCode: nullableText.optional().catch(undefined),
  lines: z.looseObject({ RINGCENTRAL: z.looseObject({ verdict: z.enum(['MATCHES', 'DIFFERS', 'INFO']), state: z.enum(['ENABLED', 'DISABLED', 'NOT_ACTIVATED', 'OTHER_EXTENSION', 'NOT_FOUND', 'UNKNOWN']),
    expected: text.nullable(), extension: nullableText, byEmail: z.boolean().optional(), companyLine: z.boolean().optional(), theirs: z.boolean().optional(), keptFor: text.optional(),
    // Slice 3: what Use these fills in on a setup.
    fill: z.looseObject({ number: text, extension: nullableText, others: z.array(text) }).optional().catch(undefined) }).optional().catch(undefined) }) });
/** Section 85, slice 3: Compared with RingCentral, and whether to offer it (the register's link, Needs you). */
export const rcCompareSchema = z.looseObject({ on: z.boolean(),
  canChange: z.boolean(), canOpenMember: z.boolean(), rows: z.array(z.looseObject({ kind: text, key: text, number: text, extension: nullableText,
    here: z.looseObject({ memberId: text.optional(), userId: text.optional(), name: text, status: text, leftOn: nullableText, removalId: nullableText, setupId: nullableText }).nullable(),
    rc: z.looseObject({ state: text, extension: nullableText, name: nullableText, email: nullableText }).nullable(), extensionHas: nullableText, reason: nullableText, companyLine: z.boolean(), usedBy: z.array(text), seen: text,
    known: z.looseObject({ note: text, by: nullableText, at: text }).nullable(), account: nullableText.optional(), mcName: text.optional().catch(undefined), ownUser: z.boolean().optional().catch(undefined), aside: z.enum(['TURNED_OFF', 'REPLACED']).optional().catch(undefined),
    sides: z.array(z.looseObject({ account: text, rc: z.looseObject({ state: text, extension: nullableText, name: nullableText, email: nullableText }).nullable() })).optional().catch(undefined) })),
  // Section 89 slice 2b: each account compared.
  accounts: z.array(z.looseObject({ key: text, mcName: text.catch('Another account'), paused: nullableText, refusedCode: nullableText, lastReadAt: nullableText, lastGoodReadAt: nullableText, failureCode: nullableText, users: z.number().nullable(), numbers: z.number().nullable(), onlyTestUsers: z.number() })).optional(),
  checksOff: z.array(text).optional().catch(undefined) });
export const rcStatusSchema = z.looseObject({ on: z.boolean(), leftEnabled: z.number() });
/** Section 75: one MC's Google connection (administrators). The API never sends a key or secret, only whether one is stored. */
const googleParts = z.looseObject({ checks: z.boolean(), actions: z.boolean(), signIn: z.boolean() });
export const googleConnectionSchema = z.looseObject({ id: text, domain: text, mc: z.looseObject({ id: text, name: text, mcNumber: nullableText, accountsOnly: z.boolean() }),
  state: z.enum(['NOT_TESTED', 'CONNECTED', 'NEEDS_KEY', 'REMOVED']).catch('NOT_TESTED'), version: z.number(), serviceAccount: text, keyId: nullableText, keyAddedAt: text, keyAddedBy: nullableText,
  replaceBy: nullableText, signInClient: z.looseObject({ clientId: text, secretStored: z.boolean() }).nullable(), parts: googleParts,
  lastTestAt: nullableText, lastTest: z.looseObject({ at: text, steps: z.array(z.looseObject({ key: text, ok: z.boolean(), count: z.number().optional(), inUnits: z.number().optional(), code: text.optional() })) }).nullable().catch(null),
  keyRefusedAt: nullableText, keyRefusedCode: nullableText, createdAt: text, removedAt: nullableText,
  // Slice 2: the read-only checks for this MC; an older API sends none.
  checks: z.looseObject({ dispatchGroup: nullableText, lastReadAt: nullableText, lastGoodReadAt: nullableText, failureCode: nullableText, users: z.number().nullable(), groupFailureCode: nullableText }).optional().catch(undefined),
  // Slice 3: the change role's last pass and the two Admin console ticks; an older API sends none.
  actions: z.looseObject({ changeRolePassedAt: nullableText, licensesConfirmedAt: nullableText, licensesConfirmedBy: nullableText, forwardingOffConfirmedAt: nullableText,
    forwardingOffConfirmedBy: nullableText, groupManagePassedAt: nullableText.optional().catch(undefined) }).optional().catch(undefined),
  // Slice 4: how many staff linked their Google account at this MC; an older API sends none.
  signIn: z.looseObject({ linked: z.number() }).optional().catch(undefined) });
/** GET google/connections: the main connection and every MC connection (section 75; an older API answers 404). */
export const googleConnectionsSchema = z.looseObject({ encryptionReady: z.boolean(), mainDomain: nullableText, redirectUris: z.array(text).optional().catch(undefined),
  main: z.looseObject({ connected: z.boolean(), domain: nullableText, serviceAccount: nullableText, parts: googleParts, lastReadAt: nullableText }),
  connections: z.array(googleConnectionSchema), mcs: z.array(z.looseObject({ id: text, name: text, mcNumber: nullableText, accountsOnly: z.boolean() })) });
/** Section 71 part 1: whether the login page offers Sign in with Google, and the company domain for its hint. */
export const googleAvailableSchema = z.looseObject({ available: z.boolean(), domain: nullableText.catch(null),
  // Section 75, slice 4: more than one company's sign-in is on, so the button asks for the work email first; an older API sends none.
  emailFirst: z.boolean().optional().catch(undefined) });
/** The last step of setting up an account: whether linking Google is offered (section 71, GoogleSetupOfferScreen). */
export const googleSetupSchema = z.looseObject({ state: z.enum(['OFFER', 'LATE', 'LINKED', 'NONE']).catch('NONE'), email: text, twoStep: z.boolean(), viaEmail: z.boolean(), landingPage: text });
/** Account security: Sign in with Google, and their own link. */
export const googleStatusSchema = z.looseObject({ available: z.boolean(),
  linked: z.looseObject({ email: text, emailDiffers: z.boolean(), linkedAt: text, lastSignInAt: nullableText }).nullable() });
