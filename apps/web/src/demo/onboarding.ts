// Onboarding answers: invitations, the review queue and one application's review page, from fictional applicants.
import type { ApplicationList, ApplicationStatus, Fields, Invitation, ReviewDetail, ReviewSummary, StaffDocuments } from '@/features/onboarding/types';
import type { ReturningStatus } from '@/features/onboarding/returning-words';
import { JOB_TITLES, MCS, PEOPLE, STAFF, TEAMS, at, byId, fullName, placeOf, staffName, uid, type StaffKey } from './world.ts';

interface Applicant { id: string; invitationId: string; status: ApplicationStatus; fields: Fields; email: string; submitted: number | null; manager: StaffKey; position?: 'DISPATCHER' | 'SUPPORT'; supportsMemberId?: string; memberId?: string }
const fieldsFor = (first: string, last: string, legal: [string, string], phone: string, mc: string, lead: string, title: string, telegram: string): Fields => ({
  firstName: legal[0], lastName: legal[1], preferredAmericanFirstName: first, preferredAmericanLastName: last, personalPhoneNumber: phone, telegram, mcName: mc, teamLead: lead, jobTitle: title });
/** Applicants still in review, then everyone here who came through onboarding (their approved applications). */
const APPLICANTS: Applicant[] = [
  { id: uid(7, 101), invitationId: uid(11, 101), status: 'SUBMITTED', submitted: -1, manager: 'manager', email: 'elena.v@example.test',
    fields: fieldsFor('Elena', 'Vargas', ['Elena', 'Vargas'], '+12025550151', 'Northwind Freight', 'Sam Rivera', 'Dispatcher', 'elenavargas') },
  { id: uid(7, 102), invitationId: uid(11, 102), status: 'RESUBMITTED', submitted: 0, manager: 'manager', email: 'marco.s@example.test',
    fields: fieldsFor('Marco', 'Silva', ['Marcos', 'Silveira'], '+12025550152', 'Bluebird Logistics', 'Diego Alvarez', 'Night dispatcher', 'marcosilva') },
  { id: uid(7, 103), invitationId: uid(11, 103), status: 'CHANGES_REQUESTED', submitted: -3, manager: 'manager', email: 'ana.l@example.test',
    fields: fieldsFor('Ana', 'Lima', ['Ana', 'Lima'], '+12025550153', 'Cedar Line Carriers', 'Not listed', 'Dispatcher', '') },
  { id: uid(7, 104), invitationId: uid(11, 104), status: 'REJECTED', submitted: -12, manager: 'manager2', email: 'victor.h@example.test',
    fields: fieldsFor('Victor', 'Huang', ['Victor', 'Huang'], '+12025550154', 'Northwind Freight', 'Priya Shah', 'Dispatcher', 'victorh') },
  { id: uid(7, 105), invitationId: uid(11, 105), status: 'SUBMITTED', submitted: -2, manager: 'manager2', email: 'lena.f@example.test', position: 'SUPPORT', supportsMemberId: uid(5, 4),
    fields: { firstName: 'Lena', lastName: 'Fischer', preferredAmericanFirstName: 'Lena', preferredAmericanLastName: 'Fischer', personalPhoneNumber: '+12025550155', telegram: 'lenaf' } },
  // Opened, not submitted (its invitation is below): its row on Applications opens nothing, and its page answers 409.
  { id: uid(7, 106), invitationId: uid(11, 203), status: 'DRAFT', submitted: null, manager: 'manager', email: 'ruth.a@example.test', fields: {} },
  ...PEOPLE.filter(item => item.applicationId).map(item => {
    const { mc, team } = placeOf(item), lead = team?.leadId ? byId(team.leadId) : undefined;
    return { id: item.applicationId!, invitationId: uid(11, Number(item.applicationId!.slice(-3))), status: 'APPROVED' as const, submitted: item.joined - 2, manager: item.managerKey ?? 'manager', email: item.personalEmail, position: item.position, memberId: item.id,
      supportsMemberId: item.assists?.dispatcherId, fields: fieldsFor(item.firstName, item.lastName, [item.legalFirstName ?? item.firstName, item.legalLastName ?? item.lastName], item.personalPhone, mc?.name ?? '', lead ? fullName(lead) : 'Independent', item.jobTitle?.name ?? '', item.telegram ?? '') };
  }),
];
const awaiting = (status: string) => status === 'SUBMITTED' || status === 'RESUBMITTED';
const nameOf = (fields: Fields) => `${fields.preferredAmericanFirstName ?? fields.firstName} ${fields.preferredAmericanLastName ?? fields.lastName}`;
const managed = (applicant: Applicant, role: string, userId: string) => role !== 'DISPATCHER_MANAGER' || STAFF[applicant.manager].id === userId;
const application = (applicant: Applicant) => ({ id: applicant.id, invitationId: applicant.invitationId, status: applicant.status, fields: applicant.fields, version: applicant.status === 'RESUBMITTED' ? 5 : 3,
  updatedAt: at(applicant.submitted ?? -1), submittedAt: applicant.submitted === null ? null : at(applicant.submitted, -2) });

export function reviewSummary(role: string, userId: string): ReviewSummary {
  const mine = APPLICANTS.filter(item => managed(item, role, userId));
  return { awaitingReview: mine.filter(item => awaiting(item.status)).length, changesRequested: mine.filter(item => item.status === 'CHANGES_REQUESTED').length,
    resubmitted: mine.filter(item => item.status === 'RESUBMITTED').length, approved: mine.filter(item => item.status === 'APPROVED').length, rejected: mine.filter(item => item.status === 'REJECTED').length };
}
/** GET onboarding/review-queue: status tab, search, sort and page, within the manager's scope. */
export function reviewQueue(query: URLSearchParams, role: string, userId: string): ApplicationList {
  const status = query.get('status') ?? 'AWAITING_REVIEW', search = (query.get('search') ?? '').trim().toLowerCase();
  const rows = APPLICANTS.filter(item => managed(item, role, userId)).filter(item => status === 'ALL' || (status === 'AWAITING_REVIEW' ? awaiting(item.status) : item.status === status))
    .filter(item => !search || [nameOf(item.fields), item.email, item.fields.mcName ?? '', item.id].some(value => value.toLowerCase().includes(search)));
  const direction = query.get('direction') === 'DESC' ? -1 : 1, sort = query.get('sort') ?? 'submittedAt';
  rows.sort((a, b) => (sort === 'name' ? nameOf(a.fields).localeCompare(nameOf(b.fields)) : (a.submitted ?? 0) - (b.submitted ?? 0)) * direction);
  const pageSize = Number(query.get('pageSize')) || 20, page = Math.max(1, Number(query.get('page')) || 1);
  return { items: rows.slice((page - 1) * pageSize, page * pageSize).map(item => ({ ...application(item), email: item.email, mcName: item.fields.mcName ?? '', teamLead: item.fields.teamLead ?? '' })),
    total: rows.length, page, pageSize, pageCount: Math.max(1, Math.ceil(rows.length / pageSize)) };
}

const documents = (applicant: Applicant): StaffDocuments => {
  const signed = (title: string, version: number) => ({ documentId: `${applicant.id}-${title}`, version, title, typedName: `${applicant.fields.firstName} ${applicant.fields.lastName}`, signedAt: at((applicant.submitted ?? -1) - 0.1),
    signatureMethod: 'DRAWN', signerTitle: null, ipAddress: '192.0.2.10', userAgent: 'Chrome on Android', documentSha256: 'b5d4…e1' });
  const decided = applicant.status === 'APPROVED';
  return { required: true, photos: { selfie: true, idSelfie: true }, items: [
    { kind: 'NDA', label: 'Non-disclosure agreement', requiresSignature: true, current: { id: uid(12, 1), title: 'Non-disclosure agreement', version: 2 }, applicant: signed('Non-disclosure agreement', 2),
      company: decided ? { ...signed('Non-disclosure agreement', 2), typedName: fullName(STAFF[applicant.manager]), signerTitle: 'Dispatch manager' } : null },
    { kind: 'SOP', label: 'Standard operating procedures', requiresSignature: true, current: { id: uid(12, 2), title: 'Standard operating procedures', version: 3 }, applicant: signed('Standard operating procedures', 3), company: null },
    { kind: 'CONTACT_LIST', label: 'Contact list', requiresSignature: false, current: { id: uid(12, 3), title: 'Company contact list', version: 5 }, applicant: { ...signed('Company contact list', 5), signatureMethod: null }, company: null },
  ], countersign: awaiting(applicant.status) ? { documentId: uid(12, 1), title: 'Non-disclosure agreement', version: 2, statement: 'I countersign this agreement for the company.', fields: [], lastTitle: 'Dispatch manager',
    signerName: fullName(STAFF[applicant.manager]), signerRole: 'Dispatch manager' } : null };
};

/** GET onboarding/applications/:id */
export function reviewDetail(id: string, role: string, userId: string): ReviewDetail | null {
  const applicant = APPLICANTS.find(item => item.id === id);
  if (!applicant || applicant.submitted === null || !managed(applicant, role, userId)) return null;
  const decidable = awaiting(applicant.status), manager = STAFF[applicant.manager], submittedAt = at(applicant.submitted ?? -1, -2);
  const support = applicant.position === 'SUPPORT', dispatcher = byId(applicant.supportsMemberId ?? '');
  const previous = applicant.status === 'RESUBMITTED' ? { ...applicant.fields, preferredAmericanLastName: 'Silveira' } : null;
  const reviews: ReviewDetail['reviews'] = [
    ...(['RESUBMITTED', 'CHANGES_REQUESTED'].includes(applicant.status) ? [{ id: `${id}-r1`, reviewer: { id: manager.id, firstName: manager.firstName, lastName: manager.lastName }, decisionType: 'REQUEST_CHANGES' as const,
      reason: applicant.status === 'CHANGES_REQUESTED' ? 'Please choose your team lead from the list and add your Telegram username.' : 'Please use the American last name you want on your company email.',
      requestedFields: applicant.status === 'CHANGES_REQUESTED' ? ['teamLead' as const, 'telegram' as const] : ['preferredAmericanLastName' as const], previousStatus: 'SUBMITTED' as const, newStatus: 'CHANGES_REQUESTED' as const, createdAt: at((applicant.submitted ?? -1) - 1), employment: null, previousEmployment: null }] : []),
    ...(applicant.status === 'APPROVED' || applicant.status === 'REJECTED' ? [{ id: `${id}-r2`, reviewer: { id: manager.id, firstName: manager.firstName, lastName: manager.lastName }, decisionType: applicant.status === 'APPROVED' ? 'APPROVE' as const : 'REJECT' as const,
      reason: applicant.status === 'REJECTED' ? 'Took a position with another company before starting.' : null, requestedFields: [], previousStatus: 'SUBMITTED' as const, newStatus: applicant.status, createdAt: at((applicant.submitted ?? -1) + 1),
      employment: applicant.status === 'APPROVED' ? { mcName: applicant.fields.mcName ?? '', teamLead: applicant.fields.teamLead ?? '', jobTitle: applicant.fields.jobTitle ?? '' } : null, previousEmployment: null }] : []),
  ];
  return {
    application: application(applicant),
    invitation: { id: applicant.invitationId, email: applicant.email, expectedEmail: null, consumedAt: at((applicant.submitted ?? -1) - 2), mcName: applicant.status === 'APPROVED' ? applicant.fields.mcName ?? null : null,
      teamLead: applicant.status === 'APPROVED' ? applicant.fields.teamLead ?? null : null, jobTitle: applicant.status === 'APPROVED' ? applicant.fields.jobTitle ?? null : null, telegramRequired: false, status: 'COMPLETED', expiresAt: at(5), createdAt: at((applicant.submitted ?? -1) - 4),
      position: applicant.position ?? 'DISPATCHER', supportsMemberId: applicant.supportsMemberId ?? null, supports: dispatcher ? { id: dispatcher.id, name: fullName(dispatcher) } : null },
    member: applicant.memberId ? { position: applicant.position ?? 'DISPATCHER' } : null,
    reviews,
    submissions: [...(previous ? [{ id: `${id}-s0`, version: 2, fields: previous, createdAt: at((applicant.submitted ?? -1) - 2) }] : []), { id: `${id}-s1`, version: 3, fields: applicant.fields, createdAt: submittedAt }],
    activity: [
      { id: `${id}-a1`, event: 'INVITATION_CREATED', createdAt: at((applicant.submitted ?? -1) - 4) }, { id: `${id}-a2`, event: 'INVITATION_CLAIMED', createdAt: at((applicant.submitted ?? -1) - 2) },
      { id: `${id}-a3`, event: 'APPLICATION_SUBMITTED', createdAt: submittedAt }
    ],
    canReview: decidable, canReject: decidable || applicant.status === 'CHANGES_REQUESTED', readyForIt: applicant.status === 'APPROVED',
    itOnboarding: applicant.status === 'APPROVED' ? { id: `${id}-it`, status: byId(applicant.memberId ?? '')?.status === 'ONBOARDING' ? 'IN_PROGRESS' : 'COMPLETED', completedAt: byId(applicant.memberId ?? '')?.status === 'ONBOARDING' ? null : at((applicant.submitted ?? -1) + 4),
      companyEmail: byId(applicant.memberId ?? '')?.companyEmail ?? null, workPhoneNumber: byId(applicant.memberId ?? '')?.ringCentral ?? null } : null,
    requiredFields: [], documents: documents(applicant),
    employmentOptions: decidable && !support ? { mcs: MCS.map(mc => ({ id: mc.id, name: mc.name })), teams: TEAMS.map(team => ({ id: team.id, name: team.name, mcId: team.mc.id, lead: team.leadId ? fullName(byId(team.leadId)!) : null })), jobTitles: JOB_TITLES } : null,
    supports: support ? { supportsMemberId: applicant.supportsMemberId ?? null, supportsTeamId: null, supportType: 'SUPPORT', itSetupItems: ['GOOGLE_WORKSPACE', 'RINGCENTRAL', 'BUSINESS_SOFTWARE', 'EQUIPMENT'],
      options: PEOPLE.filter(item => item.position === 'DISPATCHER' && item.status === 'ACTIVE').map(item => ({ id: item.id, name: fullName(item), status: item.status, mc: placeOf(item).mc?.name ?? null, team: placeOf(item).team?.name ?? null, leaving: item.lastDay !== undefined })),
      teamOptions: TEAMS.map(team => ({ id: team.id, name: team.name, mc: team.mc.name })) } : null,
    itDetails: { legalFirstName: applicant.fields.firstName ?? null, legalLastName: applicant.fields.lastName ?? null, preferredAmericanFirstName: applicant.fields.preferredAmericanFirstName ?? null,
      preferredAmericanLastName: applicant.fields.preferredAmericanLastName ?? null, proposedDisplayName: nameOf(applicant.fields), personalPhoneNumber: applicant.fields.personalPhoneNumber ?? null, workPhoneNumber: null },
    responsibleManager: { id: manager.id, firstName: manager.firstName, lastName: manager.lastName },
    alreadyHere: decidable ? [] : null, managerChanges: [],
    managerOptions: [STAFF.manager, STAFF.manager2, STAFF.admin].map(user => ({ id: user.id, firstName: user.firstName, lastName: user.lastName, role: user.role })),
  };
}

/** GET onboarding/invitations */
export function invitations(role: string, userId: string): Invitation[] {
  const base = { telegramRequired: false, mcName: null, teamLead: null, jobTitle: null, expectedEmail: null };
  const open: Invitation[] = [
    { ...base, id: uid(11, 201), email: null, consumedAt: null, status: 'PENDING', expiresAt: at(6), createdAt: at(-1), position: 'DISPATCHER', applicationReference: null },
    { ...base, id: uid(11, 202), email: null, expectedEmail: 'omar.k@example.test', consumedAt: null, status: 'PENDING', expiresAt: at(4), createdAt: at(-3), position: 'SUPPORT', supportsMemberId: uid(5, 7), supports: { id: uid(5, 7), name: 'Diego Alvarez' } },
    { ...base, id: uid(11, 203), email: 'ruth.a@example.test', consumedAt: at(-1), status: 'OPENED', expiresAt: at(6), createdAt: at(-2), position: 'DISPATCHER', applicationReference: uid(7, 106), sent: null },
    { ...base, id: uid(11, 204), email: null, consumedAt: null, status: 'EXPIRED', expiresAt: at(-2), createdAt: at(-9), position: 'DISPATCHER' },
    // Section 82: a link stopped at the code on an Active updater's email, and one claimed later with another email.
    { ...base, id: uid(11, 205), email: null, consumedAt: null, status: 'STOPPED', expiresAt: at(5), createdAt: at(-2), position: 'DISPATCHER', applicationReference: null,
      stops: [{ on: 'EMAIL', at: at(-1), member: { id: uid(5, 11), name: 'Mia Torres', position: 'SUPPORT', supportType: 'UPDATER', state: 'ACTIVE' } }] },
    { ...base, id: uid(11, 206), email: 'lee.park@example.test', consumedAt: at(-2), status: 'OPENED', expiresAt: at(4), createdAt: at(-4), position: 'DISPATCHER', applicationReference: null, sent: null,
      stops: [{ on: 'EMAIL', at: at(-3), member: { id: uid(5, 1), name: 'Sam Rivera', position: 'DISPATCHER', supportType: 'SUPPORT', state: 'ACTIVE' } }] },
    // Slice 2: stopped at Submit on a phone, let through by you (Undo until they submit), and locked after three numbers.
    { ...base, id: uid(11, 207), email: 'sam.vega@example.test', consumedAt: at(-2), status: 'STOPPED', expiresAt: at(5), createdAt: at(-3), position: 'DISPATCHER', applicationReference: uid(7, 107), sent: null,
      stops: [{ on: 'PHONE', at: at(-1), member: { id: uid(5, 2), name: 'Jordan Lee', position: 'DISPATCHER', supportType: 'SUPPORT', state: 'ACTIVE' } }],
      phone: { numbers: 1, latestAt: at(-1), open: true, locked: false, number: '+1 202 555 0147' }, letThrough: null },
    { ...base, id: uid(11, 208), email: 'drew.park@example.test', consumedAt: at(-3), status: 'OPENED', expiresAt: at(4), createdAt: at(-4), position: 'DISPATCHER', applicationReference: uid(7, 108), sent: null,
      stops: [{ on: 'PHONE', at: at(-2), member: { id: uid(5, 3), name: 'Avery Chen', position: 'DISPATCHER', supportType: 'SUPPORT', state: 'ACTIVE' } }],
      phone: { numbers: 1, latestAt: at(-2), open: false, locked: false, number: null },
      letThrough: { at: at(-1), by: 'Alex Morgan', byYou: true, undoable: true, member: { id: uid(5, 3), name: 'Avery Chen', position: 'DISPATCHER', supportType: 'SUPPORT', state: 'ACTIVE' } } },
    { ...base, id: uid(11, 209), email: 'kim.osei@example.test', consumedAt: at(-2), status: 'STOPPED', expiresAt: at(6), createdAt: at(-2), position: 'DISPATCHER', applicationReference: uid(7, 109), sent: null,
      stops: [{ on: 'PHONE', at: at(0), member: { id: uid(5, 5), name: 'Marcus Bell', position: 'DISPATCHER', supportType: 'SUPPORT', state: 'ACTIVE' } }],
      phone: { numbers: 3, latestAt: at(0), open: true, locked: true, number: '+1 202 555 0149' }, letThrough: null },
  ];
  const sent = APPLICANTS.filter(item => item.submitted !== null && item.submitted > -60 && managed(item, role, userId)).map((item): Invitation => ({ ...base, id: item.invitationId, email: item.email, consumedAt: at((item.submitted ?? 0) - 2), status: 'COMPLETED',
    expiresAt: at((item.submitted ?? 0) + 5), createdAt: at((item.submitted ?? 0) - 4), position: item.position ?? 'DISPATCHER', applicationReference: item.id,
    sent: { status: awaiting(item.status) ? 'WAITING' : item.status as 'CHANGES_REQUESTED' | 'APPROVED' | 'REJECTED', name: nameOf(item.fields), at: at(item.submitted ?? 0) } }));
  return [...open, ...sent];
}
/** An application someone started and hasn't sent: the review page shows only whether they can return (the API answers 409). */
export const unsentInvitation = (id: string, role: string, userId: string) => invitations(role, userId).find(item => item.applicationReference === id && item.status !== 'COMPLETED');
/** GET onboarding/applications/:id/returning (section 42), for one not sent yet or already sent. */
export function returning(id: string, role: string, userId: string): ReturningStatus | null {
  const unsent = unsentInvitation(id, role, userId), sent = APPLICANTS.find(item => item.id === id && item.submitted !== null && managed(item, role, userId));
  if (!unsent && !sent) return null;
  const startedAt = unsent ? unsent.consumedAt : at((sent!.submitted ?? -1) - 2);
  return { applicationId: id, status: sent?.status ?? 'DRAFT', email: (unsent?.email ?? sent?.email)!, startedAt, invitedBy: staffName('manager'), catchUp: false, revoked: false, accessUntil: at(12), ended: false, codes: 1, limit: 5, limited: false,
    countResetsAt: at(1), nextCodeAt: null, canGiveTime: !sent || sent.status === 'CHANGES_REQUESTED', canReset: role === 'SYSTEM_ADMIN' && !sent, admin: role === 'SYSTEM_ADMIN', resetWhy: null, returnLink: 'http://localhost:3100/apply/resume', moreTimeDays: [7, 14, 30],
    activity: unsent ? [{ id: `${id}-a1`, event: 'INVITATION_CREATED', createdAt: unsent.createdAt }, { id: `${id}-a2`, event: 'INVITATION_CLAIMED', createdAt: startedAt ?? unsent.createdAt }] : null };
}
