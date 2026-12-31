import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { allowedEndpoint, bodyLimit, forwardedQuery, isFileEndpoint, isVideoEndpoint } from './bff-policy.ts';
import { deviceCookieName, usesDeviceCookie } from './session-cookie.ts';

const ID = '3f2b8c1e-0a4d-4f6e-9b7a-1c2d3e4f5a6b';

describe('driver consent forms through the BFF', () => {
  it('allows publishing, opening and signing, with room for a PDF or a signature image', () => {
    assert.equal(allowedEndpoint('POST', 'safety/consents'), true);
    assert.equal(allowedEndpoint('POST', `driver/consents/${ID}/view`), true);
    assert.equal(allowedEndpoint('POST', `driver/consents/${ID}/sign`), true);
    assert.equal(allowedEndpoint('POST', `driver/consents/${ID}/delete`), false);
    for (const path of [`safety/consents/${ID}/file`, `safety/drivers/${ID}/consents/${ID}/signed`, `driver/consents/${ID}/file`, `driver/consents/${ID}/signed`]) assert.equal(isFileEndpoint(path), true, path);
    assert.equal(bodyLimit('safety/consents'), 4_400_000);
    assert.equal(bodyLimit(`safety/drivers/${ID}/trucks/${ID}/documents`), 4_400_000);
    assert.equal(isFileEndpoint(`safety/drivers/${ID}/trucks/${ID}/documents/${ID}/file`), true);
    assert.equal(bodyLimit(`safety/drivers/${ID}/annual-reviews`), 4_400_000);
    assert.equal(bodyLimit(`driver/consents/${ID}/sign`), 400_000);
  });
});

describe('staff sign-up links through the BFF', () => {
  it('allows the link’s two routes and sharing or cancelling one, exactly', () => {
    for (const path of ['sign-up/open', 'sign-up/send', 'users/sign-ups', `users/sign-ups/${ID}/cancel`]) {
      assert.equal(allowedEndpoint('POST', path), true, path);
      for (const method of ['GET', 'PATCH', 'DELETE']) assert.equal(allowedEndpoint(method, path), false, `${method} ${path}`);
    }
    for (const path of ['sign-up', 'sign-up/approve', 'sign-up/open/x', 'users/sign-ups/x/cancel', `users/sign-ups/${ID}/delete`]) assert.equal(allowedEndpoint('POST', path), false, path);
  });
});

describe('driver screening through the BFF', () => {
  it('allows the screening and decision mutations, and nothing beside them', () => {
    for (const path of [`safety/drivers/${ID}/checks/IDENTITY`, `safety/drivers/${ID}/mvr`, `safety/drivers/${ID}/left`, `safety/drivers/${ID}/annual-reviews`, `safety/drivers/${ID}/tests`, `safety/drivers/${ID}/trucks`, `safety/drivers/${ID}/trucks/${ID}`, `safety/drivers/${ID}/trucks/${ID}/archive`, `safety/drivers/${ID}/trucks/${ID}/documents`, `safety/drivers/${ID}/tests/${ID}/void`, `safety/drivers/${ID}/incidents`, `safety/drivers/${ID}/incidents/${ID}/settle`, `safety/drivers/${ID}/incidents/${ID}/void`, `safety/drivers/${ID}/corrections`, `safety/drivers/${ID}/send-for-decision`, `safety/drivers/${ID}/decision`])
      assert.equal(allowedEndpoint('POST', path), true, path);
    assert.equal(allowedEndpoint('GET', `safety/drivers/${ID}/decision`), false);
    assert.equal(allowedEndpoint('POST', `safety/drivers/${ID}/checks/identity`), false);
    assert.equal(allowedEndpoint('POST', `safety/drivers/${ID}/decision/undo`), false);
  });
  it('refuses other methods and unlisted paths on the yearly review, testing, incident and truck routes', () => {
    for (const path of [`safety/drivers/${ID}/left`, `safety/drivers/${ID}/annual-reviews`, `safety/drivers/${ID}/tests`, `safety/drivers/${ID}/incidents`, `safety/drivers/${ID}/tests/${ID}/void`,
      `safety/drivers/${ID}/incidents/${ID}/settle`, `safety/drivers/${ID}/incidents/${ID}/void`, `safety/drivers/${ID}/trucks`, `safety/drivers/${ID}/trucks/${ID}`, `safety/drivers/${ID}/trucks/${ID}/archive`, `safety/drivers/${ID}/trucks/${ID}/documents`]) {
      for (const method of ['GET', 'PATCH', 'DELETE']) assert.equal(allowedEndpoint(method, path), false, `${method} ${path}`);
    }
    assert.equal(allowedEndpoint('POST', `safety/drivers/${ID}/trucks/${ID}/documents/${ID}/file`), false);
    assert.equal(allowedEndpoint('POST', `safety/drivers/${ID}/trucks/${ID}/restore`), false);
    assert.equal(allowedEndpoint('POST', `safety/drivers/${ID}/tests/${ID}/settle`), false);
    assert.equal(allowedEndpoint('POST', `safety/drivers/${ID}/annual-reviews/${ID}/void`), false);
    assert.equal(allowedEndpoint('POST', `safety/drivers/${ID}/incidents/${ID}`), false);
  });
  it('serves the MVR as a private file and lets only its upload carry a PDF', () => {
    assert.equal(isFileEndpoint(`safety/drivers/${ID}/reports/${ID}/file`), true);
    assert.equal(allowedEndpoint('GET', `safety/drivers/${ID}/reports/${ID}/file`), true);
    assert.equal(bodyLimit(`safety/drivers/${ID}/mvr`), 4_400_000);
    assert.equal(bodyLimit(`safety/drivers/${ID}/decision`), 16384);
  });
});

describe('notice letters through the BFF', () => {
  it('allows publishing a letter and serves letters and a driver’s filled-in letter as private files', () => {
    assert.equal(allowedEndpoint('POST', 'safety/letters'), true);
    assert.equal(bodyLimit('safety/letters'), 4_400_000);
    for (const path of [`safety/letters/${ID}/file`, `safety/drivers/${ID}/letters/pre-adverse`, `safety/drivers/${ID}/letters/final`]) {
      assert.equal(isFileEndpoint(path), true, path);
      assert.equal(allowedEndpoint('GET', path), true, path);
      assert.equal(allowedEndpoint('POST', path), false, path);
    }
    assert.equal(isFileEndpoint(`safety/drivers/${ID}/letters/other`), false);
    assert.equal(allowedEndpoint('PATCH', 'safety/letters'), false);
  });
});

describe('expiration reminders through the BFF', () => {
  it('allows the driver’s own Telegram connection and Safety’s one-time link, and nothing else', () => {
    assert.equal(allowedEndpoint('GET', 'driver/telegram'), true);
    for (const path of ['driver/telegram/connect', 'driver/telegram/check', `safety/drivers/${ID}/telegram-link`]) assert.equal(allowedEndpoint('POST', path), true, path);
    assert.equal(allowedEndpoint('POST', 'driver/telegram'), false);
    assert.equal(allowedEndpoint('GET', 'driver/telegram/connect'), false);
    assert.equal(allowedEndpoint('GET', `safety/drivers/${ID}/telegram-link`), false);
    assert.equal(allowedEndpoint('POST', 'driver/telegram/disconnect'), false);
    assert.equal(bodyLimit(`safety/drivers/${ID}/telegram-link`), 16384);
  });
});

describe('a new authenticator through the BFF', () => {
  it('allows starting and confirming it, and nothing else', () => {
    for (const path of ['auth/mfa/replacement', 'auth/mfa/replacement/confirm']) assert.equal(allowedEndpoint('POST', path), true, path);
    assert.equal(allowedEndpoint('GET', 'auth/mfa/replacement'), false);
    assert.equal(allowedEndpoint('POST', 'auth/mfa/replacement/cancel'), false);
  });
});

describe('document renewals through the BFF', () => {
  it('allows renewing, the renewal link and its cancellation, marking a scan as not readable, and the driver page', () => {
    for (const path of [`safety/drivers/${ID}/documents/renew`, `safety/drivers/${ID}/renewals`, `safety/drivers/${ID}/renewals/cancel`, `safety/drivers/${ID}/documents/${ID}/unreadable`, 'driver/renewal'])
      assert.equal(allowedEndpoint('POST', path), true, path);
    assert.equal(allowedEndpoint('GET', 'driver/renewal'), true);
    for (const method of ['GET', 'PATCH', 'DELETE']) assert.equal(allowedEndpoint(method, `safety/drivers/${ID}/renewals`), false, method);
    assert.equal(allowedEndpoint('PATCH', 'driver/renewal'), false);
    assert.equal(allowedEndpoint('POST', `safety/drivers/${ID}/renewals/${ID}`), false);
    assert.equal(allowedEndpoint('POST', `safety/drivers/${ID}/documents/renew/${ID}`), false);
  });
  it('lets only the two renewal uploads carry a document', () => {
    assert.equal(bodyLimit(`safety/drivers/${ID}/documents/renew`), 4_400_000);
    assert.equal(bodyLimit('driver/renewal'), 4_400_000);
    assert.equal(bodyLimit(`safety/drivers/${ID}/renewals`), 16384);
    assert.equal(bodyLimit(`safety/drivers/${ID}/documents/${ID}/unreadable`), 16384);
  });
});

describe('driver clearance and dispatch assignment through the BFF', () => {
  it('allows the clearance mutations and the assignment, and nothing beside them', () => {
    for (const path of [`safety/drivers/${ID}/clearance/DRUG_TEST`, `safety/drivers/${ID}/employers`, `safety/drivers/${ID}/employers/${ID}`, `safety/drivers/${ID}/employers/${ID}/remove`,
      `safety/drivers/${ID}/clear`, `dispatch/drivers/${ID}/assign`, `team/drivers/${ID}/assign`])
      assert.equal(allowedEndpoint('POST', path), true, path);
    assert.equal(allowedEndpoint('POST', `safety/drivers/${ID}/clearance/drug_test`), false);
    assert.equal(allowedEndpoint('POST', `safety/drivers/${ID}/employers/${ID}/delete`), false);
    assert.equal(allowedEndpoint('POST', `safety/drivers/${ID}/clear/undo`), false);
    assert.equal(allowedEndpoint('POST', `dispatch/drivers/${ID}/unassign`), false);
    // Lists and dialog options are read by server pages, never through the BFF.
    assert.equal(allowedEndpoint('GET', 'dispatch/drivers'), false);
    assert.equal(bodyLimit(`dispatch/drivers/${ID}/assign`), 16384);
  });
});

describe('offboarding and manager hand-over through the BFF', () => {
  it('allows the IT task list, the removal checklist and the hand-over routes, and nothing beside them', () => {
    // The task list is read by the server page only.
    assert.equal(allowedEndpoint('GET', 'it/tasks'), false);
    assert.equal(allowedEndpoint('GET', `it/removals/${ID}`), true);
    assert.equal(allowedEndpoint('PATCH', `it/removals/${ID}/tasks/SHARED_PASSWORDS`), true);
    assert.equal(allowedEndpoint('PATCH', `it/removals/${ID}/tasks/shared`), false);
    // A team lead's sign-in: one step, by its id only.
    assert.equal(allowedEndpoint('POST', `it/sign-ins/${ID}`), true);
    assert.equal(allowedEndpoint('GET', `it/sign-ins/${ID}`), false);
    assert.equal(allowedEndpoint('POST', `it/sign-ins/${ID}/extra`), false);
    assert.equal(allowedEndpoint('DELETE', `it/removals/${ID}`), false);
    assert.equal(allowedEndpoint('POST', `onboarding/applications/${ID}/manager`), true);
    assert.equal(allowedEndpoint('GET', `onboarding/applications/${ID}/manager`), false);
    assert.equal(allowedEndpoint('GET', `users/${ID}/open-records`), true);
    assert.equal(allowedEndpoint('POST', `it/removals/${ID}/follow-ups/${ID}/done`), true);
    assert.equal(allowedEndpoint('POST', `google/actions/removal/${ID}/delete`), true);
    for (const action of ['delete-now', 'transfer', 'transfer-check']) assert.equal(allowedEndpoint('POST', `google/actions/removal/${ID}/${action}`), true);
    assert.equal(allowedEndpoint('GET', `google/actions/removal/${ID}/delete`), false);
    // Section 88: one of a leaver's emails at another company, closed in Google or recorded by hand, by its account's id.
    assert.equal(allowedEndpoint('POST', `google/actions/removal/${ID}/accounts/${ID}/close`), true);
    assert.equal(allowedEndpoint('PATCH', `it/removals/${ID}/accounts/${ID}`), true);
    // Section 95: one of their numbers at another company, by its account's id, never by the number.
    assert.equal(allowedEndpoint('PATCH', `it/removals/${ID}/numbers/${ID}`), true);
    for (const [method, path] of [['POST', `it/removals/${ID}/numbers/${ID}`], ['PATCH', `it/removals/${ID}/numbers/5555550101`], ['PATCH', `it/removals/${ID}/numbers`]] as const) assert.equal(allowedEndpoint(method, path), false, path);
    for (const path of [`google/actions/removal/${ID}/accounts/${ID}/delete`, `google/actions/setup/${ID}/accounts/${ID}/close`, `it/removals/${ID}/accounts/${ID}`, `google/actions/removal/${ID}/accounts/someone@example.test/close`]) assert.equal(allowedEndpoint('POST', path), false, path);
    // Slice 2: an account request's email, by the request's id only, and Check Google now there.
    for (const path of [`google/actions/account/${ID}/close`, `google/checks/account/${ID}`]) { assert.equal(allowedEndpoint('POST', path), true); assert.equal(allowedEndpoint('GET', path), false); }
    for (const path of [`google/actions/account/${ID}/delete`, `google/actions/account/${ID}/group`, `google/actions/account/${ID}/accounts/${ID}/close`, 'google/actions/account/someone@example.test/close']) assert.equal(allowedEndpoint('POST', path), false, path);
    // Section 83: the Dispatch group buttons.
    for (const kind of ['setup', 'removal']) assert.equal(allowedEndpoint('POST', `google/actions/${kind}/${ID}/group`), true);
    assert.equal(allowedEndpoint('POST', `google/actions/leave/${ID}/group`), false);
    // Section 83 slice 2: Add or Remove on Compared with Google.
    assert.equal(allowedEndpoint('POST', 'google/compare/group'), true);
    assert.equal(allowedEndpoint('GET', 'google/compare/group'), false);
    assert.equal(allowedEndpoint('GET', `it/removals/${ID}/follow-ups/${ID}/done`), false);
    assert.equal(allowedEndpoint('POST', `users/${ID}/open-records`), false);
    for (const action of ['last-day', 'cancel-notice', 'remove-access']) assert.equal(allowedEndpoint('POST', `dispatch/members/${ID}/${action}`), true, action);
    // Leave (section 35) and an administrator's corrections (section 36); IT's suspend and restore checklists.
    for (const action of ['on-leave', 'on-leave/return', 'on-leave/cancel', 'on-leave/back-on', 'on-leave/reason', 'correct']) assert.equal(allowedEndpoint('POST', `dispatch/members/${ID}/${action}`), true, action);
    assert.equal(allowedEndpoint('POST', `dispatch/members/${ID}/on-leave/delete`), false);
    // Keeping records (section 34): searching people to hold, holds and the switch; the lists are read on the server.
    assert.equal(allowedEndpoint('GET', 'retention/people'), true);
    for (const path of ['retention/settings', 'retention/holds', `retention/holds/${ID}/extend`, `retention/holds/${ID}/end`]) assert.equal(allowedEndpoint('POST', path), true, path);
    assert.equal(allowedEndpoint('GET', 'retention/due'), false);
    // Telegram groups (section 34): the page links groups and changes routes through the BFF; it reads them on the server.
    for (const path of ['telegram/groups/codes', `telegram/groups/codes/${ID}/check`, `telegram/groups/${ID}/unlink`, `telegram/groups/${ID}/test`]) assert.equal(allowedEndpoint('POST', path), true, path);
    assert.equal(allowedEndpoint('PATCH', 'telegram/routes/IT_SETUP'), true);
    assert.equal(allowedEndpoint('PATCH', 'telegram/routes/it-setup'), false);
    assert.equal(allowedEndpoint('DELETE', `telegram/groups/${ID}`), false);
    // Search as you type and shared accounts (section 35): the dropdowns read as you type; whose an email is goes by POST, never in a URL.
    for (const path of ['dispatch/members/suggest', 'search']) assert.equal(allowedEndpoint('GET', path), true, path);
    assert.equal(allowedEndpoint('POST', 'dispatch/existing/account-owners'), true);
    assert.equal(allowedEndpoint('GET', 'dispatch/existing/account-owners'), false);
    // IT requests from everywhere (section 73): a request added by hand, board moves, who asked, the people picker and a ticket for the board.
    for (const path of ['it/help', `it/help/${ID}/move`, `it/help/${ID}/person`]) assert.equal(allowedEndpoint('POST', path), true, path);
    for (const path of ['it/help/people', `it/help/${ID}`]) assert.equal(allowedEndpoint('GET', path), true, path);
    assert.equal(allowedEndpoint('GET', 'it/help'), false);
    assert.deepEqual(forwardedQuery('it/help/people'), ['q']);
    // Drivers while their dispatcher is away (section 34): the dialog reads who may cover, and Change who covers.
    assert.equal(allowedEndpoint('GET', `dispatch/members/${ID}/cover-options`), true);
    assert.equal(allowedEndpoint('POST', `dispatch/members/${ID}/cover-options`), false);
    // Returning applicants (section 42): more time and resetting the code limit; the status is read by the server page only.
    assert.equal(allowedEndpoint('POST', `onboarding/applications/${ID}/more-time`), true);
    assert.equal(allowedEndpoint('POST', `onboarding/applications/${ID}/reset-code-limit`), true);
    assert.equal(allowedEndpoint('GET', `onboarding/applications/${ID}/returning`), false);
    // Bringing back someone who left (section 41): what the dialogs show, Undo leaving and Rehire.
    assert.equal(allowedEndpoint('GET', `dispatch/members/${ID}/bring-back`), true);
    assert.equal(allowedEndpoint('POST', `dispatch/members/${ID}/undo-leaving`), true);
    assert.equal(allowedEndpoint('POST', `dispatch/members/${ID}/rehire`), true);
    assert.equal(allowedEndpoint('POST', `dispatch/members/${ID}/bring-back`), false);
    assert.equal(allowedEndpoint('POST', `dispatch/members/${ID}/on-leave/covers`), true);
    assert.equal(allowedEndpoint('GET', `it/leave/${ID}`), true);
    assert.equal(allowedEndpoint('PATCH', `it/leave/${ID}/tasks/GOOGLE_WORKSPACE`), true);
    assert.equal(allowedEndpoint('PATCH', `it/leave/${ID}/tasks/google`), false);
    assert.equal(allowedEndpoint('GET', `dispatch/members/${ID}/last-day`), false);
    assert.equal(allowedEndpoint('POST', `applicant/documents/${ID}/acknowledge`), true);
    assert.equal(allowedEndpoint('GET', `applicant/documents/${ID}/acknowledge`), false);
    // People already working here.
    for (const path of ['dispatch/existing/check', 'dispatch/existing/add', 'dispatch/paperwork/links']) { assert.equal(allowedEndpoint('POST', path), true, path); assert.equal(allowedEndpoint('DELETE', path), false, path); }
    // The add options became a browser read in section 58 (tested below); the paperwork list stays server-only.
    assert.equal(allowedEndpoint('GET', 'dispatch/paperwork'), false);
    assert.equal(allowedEndpoint('PATCH', `dispatch/members/${ID}/existing`), true);
    for (const action of ['place', 'start-date', 'support-type']) { assert.equal(allowedEndpoint('POST', `dispatch/members/${ID}/${action}`), true, action); assert.equal(allowedEndpoint('GET', `dispatch/members/${ID}/${action}`), false, action); }
    assert.equal(allowedEndpoint('POST', `dispatch/members/${ID}/more-time`), true);
    // Asking IT to set things up for a support or updater (section 32).
    assert.equal(allowedEndpoint('POST', `dispatch/members/${ID}/it-setup`), true);
    assert.equal(allowedEndpoint('GET', `dispatch/members/${ID}/it-setup`), false);
    assert.equal(allowedEndpoint('POST', `dispatch/members/${ID}/it-setup/cancel`), false);
    assert.equal(allowedEndpoint('GET', `dispatch/members/${ID}/more-time`), false);
    assert.equal(bodyLimit('dispatch/existing/add'), 1_000_000);
    assert.equal(bodyLimit('dispatch/paperwork/links'), 16384);
  });
});

describe('stolen accounts through the BFF (section 92)', () => {
  it('allows Secure account and Sign out everywhere, each with its own method', () => {
    assert.equal(allowedEndpoint('GET', `users/${ID}/ways-in`), true);
    for (const action of ['secure', 'sign-out']) { assert.equal(allowedEndpoint('POST', `users/${ID}/${action}`), true, action); assert.equal(allowedEndpoint('GET', `users/${ID}/${action}`), false, action); }
    assert.equal(allowedEndpoint('POST', `users/${ID}/ways-in`), false);
    assert.equal(allowedEndpoint('POST', 'users/anyone/secure'), false);
  });
});

describe('trusted devices and paper scans through the BFF (section 38)', () => {
  it('allows listing and forgetting devices, and forwards the device cookie only on sign-in and those routes', () => {
    assert.equal(allowedEndpoint('GET', 'auth/mfa/devices'), true);
    assert.equal(allowedEndpoint('POST', 'auth/mfa/devices/forget-all'), true);
    assert.equal(allowedEndpoint('POST', `auth/mfa/devices/${ID}/forget`), true);
    assert.equal(allowedEndpoint('POST', 'auth/mfa/devices'), false);
    assert.equal(allowedEndpoint('GET', `auth/mfa/devices/${ID}`), false);
    for (const path of ['auth/login', 'auth/mfa/verify', 'auth/mfa/devices', `auth/mfa/devices/${ID}/forget`, 'auth/mfa/devices/forget-all']) assert.equal(usesDeviceCookie(path), true, path);
    for (const path of ['auth/me', 'auth/mfa', 'auth/mfa/challenge', 'users', `dispatch/members/${ID}`]) assert.equal(usesDeviceCookie(path), false, path);
    assert.equal(deviceCookieName('production'), '__Host-operations.device');
    assert.equal(deviceCookieName('development'), 'operations.device');
  });
  it('allows adding a paper scan with room for a PDF, and opening one as a file', () => {
    assert.equal(allowedEndpoint('POST', `dispatch/members/${ID}/paper-scans`), true);
    assert.equal(bodyLimit(`dispatch/members/${ID}/paper-scans`), 4_400_000);
    assert.equal(isFileEndpoint(`dispatch/members/${ID}/paper-scans/${ID}/file`), true);
    assert.equal(allowedEndpoint('GET', `dispatch/members/${ID}/paper-scans/${ID}/file`), true);
    assert.equal(allowedEndpoint('POST', `dispatch/members/${ID}/paper-scans/${ID}/delete`), false);
  });
});

describe('photos of people added by hand through the BFF', () => {
  it('lets an administrator add one and staff open them, and nothing else', () => {
    const id = '2c3c0529-044c-450f-901f-201b8d17aa00';
    assert.equal(allowedEndpoint('POST', `dispatch/members/${id}/hand-photos/profile`), true);
    assert.equal(allowedEndpoint('POST', `dispatch/members/${id}/hand-photos/passport`), false);
    assert.equal(isFileEndpoint(`member-photos/${id}/id`), true);
    assert.ok(bodyLimit(`dispatch/members/${id}/hand-photos/id`) > 1_000_000);
  });
});

describe('load board accounts and seats through the BFF', () => {
  it('lets IT and administrators keep the accounts and seats, and nothing else under them', () => {
    assert.equal(allowedEndpoint('POST', 'lists/load-board-accounts'), true);
    assert.equal(allowedEndpoint('PATCH', 'lists/load-board-accounts/2c3c0529-044c-450f-901f-201b8d17aa00'), true);
    assert.equal(allowedEndpoint('POST', 'load-board-seats'), true);
    assert.equal(allowedEndpoint('POST', 'load-board-seats/2c3c0529-044c-450f-901f-201b8d17aa00'), true);
    assert.equal(allowedEndpoint('GET', 'load-board-seats/people'), false);
    assert.equal(allowedEndpoint('POST', 'load-board-seats/people'), false);
    assert.equal(allowedEndpoint('POST', 'company-accounts'), true);
    assert.equal(allowedEndpoint('PATCH', 'company-accounts/2c3c0529-044c-450f-901f-201b8d17aa00'), true);
    assert.equal(allowedEndpoint('GET', 'company-accounts'), false);
    assert.equal(allowedEndpoint('POST', 'company-accounts/2c3c0529-044c-450f-901f-201b8d17aa00/close'), true);
    assert.equal(allowedEndpoint('GET', 'it/accounts/2c3c0529-044c-450f-901f-201b8d17aa00'), true);
    assert.equal(allowedEndpoint('PATCH', 'it/accounts/2c3c0529-044c-450f-901f-201b8d17aa00/tasks/NEW_EMAIL'), true);
    assert.equal(allowedEndpoint('PATCH', 'it/accounts/2c3c0529-044c-450f-901f-201b8d17aa00/contact'), true);
    assert.equal(allowedEndpoint('POST', 'it/accounts/2c3c0529-044c-450f-901f-201b8d17aa00/contact'), false);
  });
});

describe('people who left and other names through the BFF', () => {
  it('lets the dispatcher page save a last day, ask IT to close accounts and edit names', () => {
    for (const route of ['left-day', 'close-accounts', 'names']) {
      assert.equal(allowedEndpoint('POST', `dispatch/members/2c3c0529-044c-450f-901f-201b8d17aa00/${route}`), true);
      assert.equal(allowedEndpoint('GET', `dispatch/members/2c3c0529-044c-450f-901f-201b8d17aa00/${route}`), false);
    }
    assert.equal(allowedEndpoint('POST', 'dispatch/members/not-an-id/names'), false);
  });
  it('lets the dispatcher page set a leaving reason, and reads Reports on the server only (section 62)', () => {
    assert.equal(allowedEndpoint('POST', 'dispatch/members/2c3c0529-044c-450f-901f-201b8d17aa00/leaving-reason'), true);
    assert.equal(allowedEndpoint('GET', 'dispatch/members/2c3c0529-044c-450f-901f-201b8d17aa00/leaving-reason'), false);
    assert.equal(allowedEndpoint('GET', 'reports/dispatch'), false);
  });
});

describe('changing a name through the BFF (section 45)', () => {
  it('lets the dispatcher page change a name, by POST only', () => {
    assert.equal(allowedEndpoint('POST', 'dispatch/members/2c3c0529-044c-450f-901f-201b8d17aa00/name'), true);
    assert.equal(allowedEndpoint('GET', 'dispatch/members/2c3c0529-044c-450f-901f-201b8d17aa00/name'), false);
    assert.equal(allowedEndpoint('POST', 'dispatch/members/not-an-id/name'), false);
  });
});

describe('announcements through the BFF', () => {
  it('reads the teams for the New announcement window, sends and takes back, and nothing else (sections 37 and 100)', () => {
    assert.equal(allowedEndpoint('GET', 'announcements/options'), true);
    assert.equal(allowedEndpoint('POST', 'announcements/options'), false);
    assert.equal(allowedEndpoint('POST', 'announcements'), true);
    assert.equal(allowedEndpoint('GET', 'announcements'), false);
    assert.equal(allowedEndpoint('GET', `announcements/${ID}`), false);
    assert.equal(allowedEndpoint('POST', `announcements/${ID}/take-back`), true);
  });
});

describe('the Dispatchers list through the BFF', () => {
  it('reads the list with its filters, so the filter sheet can say how many match, and nothing else under it', () => {
    assert.equal(allowedEndpoint('GET', 'dispatch/members'), true);
    assert.equal(allowedEndpoint('POST', 'dispatch/members'), false);
    assert.deepEqual(forwardedQuery('dispatch/members'), ['page', 'pageSize', 'status', 'search', 'sort', 'direction', 'mcId', 'teamId', 'leadId', 'jobTitleId', 'position', 'source', 'drivers', 'only', 'loadBoardAccountId', 'joined', 'joinedHow', 'left', 'leftDecision', 'leftCategory', 'starting']);
    assert.deepEqual(forwardedQuery('onboarding/review-queue'), ['page', 'pageSize', 'status', 'search', 'sort', 'direction']);
    assert.deepEqual(forwardedQuery('dispatch/members/suggest'), ['q']);
    assert.deepEqual(forwardedQuery('search'), ['q']);
    assert.deepEqual(forwardedQuery('dispatch/teams'), []);
  });
});

describe('view-only access through the BFF (section 39)', () => {
  it('opens only the files a viewer may be given, and never a view route that writes', () => {
    for (const path of [`view/dispatch/members/${ID}/documents/${ID}/signed`, `view/dispatch/members/${ID}/paper-scans/${ID}/file`, `view/safety/drivers/${ID}/documents/${ID}/file`,
      `view/safety/drivers/${ID}/consents/${ID}/signed`, `view/safety/units/${ID}/files/${ID}/file`]) assert.equal(isFileEndpoint(path), true, path);
    assert.equal(isFileEndpoint(`view/safety/drivers/${ID}/reports/${ID}/file`), false);
    // The pages read on the server; the browser reaches no view route except these files.
    assert.equal(allowedEndpoint('GET', 'view/dispatch/members'), false);
    assert.equal(allowedEndpoint('POST', `view/dispatch/members/${ID}`), false);
  });
});

describe('the claims helper through the BFF (section 53)', () => {
  it('lets the claims manager change a report’s kind and pin a group’s how-to again, and nothing else under them', () => {
    assert.equal(allowedEndpoint('PATCH', `claim-reports/${ID}/kind`), true);
    assert.equal(allowedEndpoint('POST', 'claim-reports/keywords/try'), true);
    assert.equal(allowedEndpoint('GET', 'claim-reports/keywords/try'), false);
    assert.equal(allowedEndpoint('PATCH', 'claude-settings'), true);
    assert.equal(allowedEndpoint('POST', 'claude-settings'), false);
    assert.equal(allowedEndpoint('POST', `claim-reports/groups/${ID}/pin`), true);
    assert.equal(allowedEndpoint('POST', `claim-reports/${ID}/kind`), false);
    assert.equal(allowedEndpoint('PATCH', `claim-reports/groups/${ID}/pin`), false);
    assert.equal(allowedEndpoint('POST', 'claim-reports/groups/not-an-id/pin'), false);
    // Section 65: Not the same group? separates a group from the earlier one it continued.
    assert.equal(allowedEndpoint('POST', `claim-reports/groups/${ID}/separate`), true);
    assert.equal(allowedEndpoint('GET', `claim-reports/groups/${ID}/separate`), false);
    assert.equal(allowedEndpoint('POST', `claim-reports/groups/${ID}/continue`), true);
    assert.equal(allowedEndpoint('POST', `claim-reports/groups/${ID}/not-same`), true);
    assert.equal(allowedEndpoint('PATCH', `claim-reports/groups/${ID}/separate`), false);
    assert.equal(allowedEndpoint('POST', 'claim-reports/groups/not-an-id/separate'), false);
  });
});

describe('videos in claims through the BFF (section 54)', () => {
  it('asks for a video’s link by POST, and lets a video type through only on the video file routes', () => {
    assert.equal(allowedEndpoint('POST', `claim-reports/${ID}/videos/${ID}/link`), true);
    assert.equal(allowedEndpoint('POST', `claim-reports/${ID}/videos/${ID}/download-link`), true);
    assert.equal(allowedEndpoint('POST', `claims/${ID}/files/${ID}/link`), true);
    // A link starts a fetch from Telegram, so never a GET a page elsewhere could make.
    assert.equal(allowedEndpoint('GET', `claim-reports/${ID}/videos/${ID}/link`), false);
    assert.equal(allowedEndpoint('POST', `claim-reports/${ID}/videos/${ID}/other`), false);
    assert.equal(isFileEndpoint(`claim-reports/${ID}/videos/${ID}/file`), true);
    assert.equal(isVideoEndpoint(`claim-reports/${ID}/videos/${ID}/file`), true);
    assert.equal(isVideoEndpoint(`claims/${ID}/files/${ID}`), true);
    assert.equal(isVideoEndpoint(`company-documents/${ID}/file`), false);
  });
  it('opens, confirms and cancels a video upload, and takes a development piece up to 4.4 MB (section 72)', () => {
    assert.equal(allowedEndpoint('POST', `claims/${ID}/videos/uploads`), true);
    for (const step of ['piece', 'alive', 'done', 'cancel']) assert.equal(allowedEndpoint('POST', `claims/${ID}/videos/uploads/${ID}/${step}`), true);
    // A hosted (production) build never passes development pieces; the rest are the same.
    const was = process.env.NODE_ENV;
    try {
      (process.env as Record<string, string>).NODE_ENV = 'production';
      assert.equal(allowedEndpoint('POST', `claims/${ID}/videos/uploads/${ID}/piece`), false);
      assert.equal(allowedEndpoint('POST', `claims/${ID}/videos/uploads/${ID}/done`), true);
    } finally { if (was === undefined) delete (process.env as Record<string, string | undefined>).NODE_ENV; else (process.env as Record<string, string>).NODE_ENV = was; }
    assert.equal(allowedEndpoint('GET', `claims/${ID}/videos/uploads`), false);
    assert.equal(allowedEndpoint('POST', `claims/${ID}/videos/uploads/${ID}/other`), false);
    assert.equal(bodyLimit(`claims/${ID}/videos/uploads/${ID}/piece`), 4_400_000);
    assert.ok(bodyLimit(`claims/${ID}/videos/uploads`) < 4_400_000);
  });
});

describe('Add one person from Dispatchers through the BFF', () => {
  it('lets the browser read the lists the form picks from when it opens (section 58), and nothing else there', () => {
    assert.equal(allowedEndpoint('GET', 'dispatch/existing/options'), true);
    assert.equal(allowedEndpoint('POST', 'dispatch/existing/options'), false);
    assert.equal(allowedEndpoint('GET', 'dispatch/existing/check'), false);
  });
});

describe('IT guides and the Co-driver settings through the BFF (section 76 slice 1)', () => {
  it('lets the guides be saved, checked and drafted, and the two new Claude cards be saved, and nothing else under them', () => {
    assert.equal(allowedEndpoint('PATCH', 'it/guides'), true);
    // Section 81 slice 2: Save as a guide reads the guides from the Co-driver panel.
    assert.equal(allowedEndpoint('GET', 'it/guides'), true);
    // Section 81 slice 5: Draft a reply from the Co-driver panel and the reply box.
    assert.equal(allowedEndpoint('POST', 'co-driver/reply'), true);
    assert.equal(allowedEndpoint('GET', 'co-driver/reply'), false);
    assert.equal(allowedEndpoint('POST', 'it/guides/check'), true);
    assert.equal(allowedEndpoint('POST', 'it/guides/draft'), true);
    assert.equal(allowedEndpoint('DELETE', 'it/guides'), false);
    assert.equal(allowedEndpoint('POST', 'it/guides/other'), false);
    // Section 76 slice 5: the morning plan and the drafts, written only (POST), nothing beside them.
    assert.equal(allowedEndpoint('POST', 'it/morning-plan'), true);
    assert.equal(allowedEndpoint('POST', 'it/drafts'), true);
    assert.equal(allowedEndpoint('GET', 'it/morning-plan'), false);
    assert.equal(allowedEndpoint('POST', 'it/drafts/other'), false);
    // Section 76 slice 2: Co-driver's panel, a question, Useful and Save as a note; the ticket is the only query passed on.
    assert.equal(allowedEndpoint('GET', 'co-driver'), true);
    assert.equal(allowedEndpoint('POST', 'co-driver/ask'), true);
    assert.equal(allowedEndpoint('POST', 'co-driver/note'), true);
    assert.equal(allowedEndpoint('POST', 'co-driver/uses/00000000-0000-4000-8000-000000000001/useful'), true);
    assert.equal(allowedEndpoint('POST', 'co-driver/uses/not-an-id/useful'), false);
    assert.equal(allowedEndpoint('GET', 'co-driver/ask'), false);
    assert.equal(allowedEndpoint('PATCH', 'co-driver'), false);
    assert.deepEqual(forwardedQuery('co-driver'), ['ticketId', 'setupId', 'removalId', 'helpList']);
    assert.equal(bodyLimit('co-driver/ask'), 4_400_000);
    // Section 98 slice 1a: load recovery; its reads are the server pages' own.
    for (const path of ['', '/check', '/report', `/${ID}/start`, `/${ID}/manager`, `/${ID}/not-needed`, `/${ID}/notes`, `/${ID}/notes/clear`, `/${ID}/calculate`, `/${ID}/estimates`, `/${ID}/amounts/calculate`, `/${ID}/delivered`, `/${ID}/not-delivered`, `/${ID}/put-back`, `/${ID}/approve`, `/${ID}/reopen`, `/${ID}/told`, `/${ID}/broker/clear-name`, `/${ID}/costs/${ID}/clear-name`, `/${ID}/costs/${ID}/receipts`, `/${ID}/receipts/${ID}/clear`, `/${ID}/first-continues`, `/${ID}/first-stopped`, `/${ID}/carrier`, `/${ID}/drivers/${ID}/stopped`, `/${ID}/drivers/${ID}/did-not-go`, `/${ID}/drivers`, `/${ID}/drivers/${ID}/give`, `/${ID}/drivers/${ID}/remove`]) assert.equal(allowedEndpoint('POST', `load-recoveries${path}`), true, path);
    for (const path of ['', '/price-miles', '/amounts', '/broker', '/first-continues', `/drivers/${ID}/carrier`, `/drivers/${ID}`, `/drivers/${ID}/given`]) assert.equal(allowedEndpoint('PATCH', `load-recoveries/${ID}${path}`), true, path);
    assert.equal(bodyLimit(`load-recoveries/${ID}/amounts`), 64_000); assert.equal(bodyLimit(`load-recoveries/${ID}/amounts/calculate`), 64_000); assert.equal(bodyLimit(`load-recoveries/${ID}/broker`), 16384);
    for (const path of ['/drivers', '/carrier', '/put-back', `/drivers/${ID}/stopped`, `/drivers/${ID}/give`, '/delivered']) assert.equal(allowedEndpoint('PATCH', `load-recoveries/${ID}${path}`), false, path);
    for (const path of ['', '/options', `/${ID}`, `/${ID}/costs/${ID}/receipts`, `/${ID}/receipts/${ID}`, `/${ID}/receipts/x/file`]) assert.equal(allowedEndpoint('GET', `load-recoveries${path}`), false, path);
    // Slice 6: receipts.
    for (const how of ['file', 'download']) assert.equal(allowedEndpoint('GET', `load-recoveries/${ID}/receipts/${ID}/${how}`), true, how);
    assert.equal(bodyLimit(`load-recoveries/${ID}/costs/${ID}/receipts`), 4_400_000); assert.equal(bodyLimit(`load-recoveries/${ID}/receipts/${ID}/clear`), 16384);
    for (const path of [`/${ID}`, `/${ID}/other`, '/not-an-id/start', `/${ID}/price-miles`, `/${ID}/amounts`, `/${ID}/broker`, `/${ID}/drivers/${ID}`, `/${ID}/drivers/x/give`, `/${ID}/costs/${ID}`, `/${ID}/costs/x/clear-name`, `/${ID}/costs/x/receipts`, `/${ID}/receipts`, `/${ID}/receipts/${ID}`, `/${ID}/receipts/${ID}/file`]) assert.equal(allowedEndpoint('POST', `load-recoveries${path}`), false, path);
    assert.equal(allowedEndpoint('PATCH', 'claude-settings/it-admin'), true);
    assert.equal(allowedEndpoint('PATCH', 'claude-settings/co-driver'), true);
    assert.equal(allowedEndpoint('POST', 'claude-settings/co-driver'), false);
    assert.equal(allowedEndpoint('PATCH', 'claude-settings/other'), false);
    // Section 80 slice 1: Co-driver for claims, its panel, a question and Useful; the report is the only query passed on.
    assert.equal(allowedEndpoint('GET', 'claims-co-driver'), true);
    assert.equal(allowedEndpoint('POST', 'claims-co-driver/ask'), true);
    assert.equal(allowedEndpoint('POST', 'claims-co-driver/uses/00000000-0000-4000-8000-000000000001/useful'), true);
    // Slice 2: Save as a note on a claim.
    assert.equal(allowedEndpoint('POST', 'claims-co-driver/note'), true);
    assert.equal(allowedEndpoint('GET', 'claims-co-driver/note'), false);
    assert.equal(allowedEndpoint('GET', 'claims-co-driver/ask'), false);
    assert.deepEqual(forwardedQuery('claims-co-driver'), ['reportId', 'claimId']);
    assert.equal(bodyLimit('claims-co-driver/ask'), 400_000);
    assert.equal(allowedEndpoint('PATCH', 'claude-settings/claims-co-driver'), true);
    // Section 81 slice 6: Co-driver for staff, its panel, a question, Send to IT, Useful and its settings; no query is passed on.
    assert.equal(allowedEndpoint('GET', 'co-driver/staff'), true);
    assert.equal(allowedEndpoint('POST', 'co-driver/staff/ask'), true);
    assert.equal(allowedEndpoint('POST', 'co-driver/staff/send'), true);
    assert.equal(allowedEndpoint('POST', 'co-driver/staff/uses/00000000-0000-4000-8000-000000000001/useful'), true);
    assert.equal(allowedEndpoint('POST', 'co-driver/staff/uses/not-an-id/useful'), false);
    assert.equal(allowedEndpoint('GET', 'co-driver/staff/ask'), false);
    assert.equal(allowedEndpoint('POST', 'co-driver/staff'), false);
    assert.equal(allowedEndpoint('PATCH', 'claude-settings/staff-co-driver'), true);
    assert.equal(allowedEndpoint('POST', 'claude-settings/staff-co-driver'), false);
    assert.deepEqual(forwardedQuery('co-driver/staff'), []);
    assert.equal(bodyLimit('co-driver/staff/ask'), 400_000);
    assert.equal(bodyLimit('co-driver/staff/send'), 64_000);
  });
});

describe('Confirm it’s off through the BFF (section 87, slice 2)', () => {
  it('allows recording and taking back by id, and nothing beside them', () => {
    for (const path of ['google/main/checks', `google/${ID}/checks`, `google/${ID}/remove`, `ringcentral/${ID}/checks`, `ringcentral/${ID}/remove`]) assert.equal(allowedEndpoint('GET', `accounts-register/turning-off/${path}`), true, path);
    for (const path of ['google/main/remove', 'ringcentral/main/checks', `google/${ID}/other`, `dat/${ID}/checks`]) assert.equal(allowedEndpoint('GET', `accounts-register/turning-off/${path}`), false, path);
    assert.equal(allowedEndpoint('POST', 'accounts-register/turning-off/google/main/checks'), false);
    for (const path of ['accounts-register/closures', 'accounts-register/kept-on', 'accounts-register/kept-on/remove', `accounts-register/closures/${ID}/remove`, `accounts-register/mailboxes/${ID}/remove`]) assert.equal(allowedEndpoint('POST', path), true, path);
    for (const [method, path] of [['GET', 'accounts-register/closures'], ['GET', 'accounts-register/kept-on'], ['DELETE', 'accounts-register/kept-on'], ['POST', 'accounts-register/kept-on/1'], ['DELETE', `accounts-register/closures/${ID}`], ['POST', 'accounts-register/closures/1/remove'], ['POST', `accounts-register/closures/${ID}`], ['POST', `accounts-register/other/${ID}/remove`]]) assert.equal(allowedEndpoint(method, path), false, path);
  });
});

describe('RingCentral through the BFF (section 85)', () => {
  it('allows adding, testing, replacing the credentials of and removing an MC’s account (section 89), each path exactly', () => {
    for (const path of ['ringcentral/connections', `ringcentral/connections/${ID}/test`, `ringcentral/connections/${ID}/credentials`, `ringcentral/connections/${ID}/remove`, `ringcentral/connections/${ID}/read`]) assert.equal(allowedEndpoint('POST', path), true, path);
    assert.equal(allowedEndpoint('PATCH', `ringcentral/connections/${ID}/checks`), true);
    for (const [method, path] of [['PATCH', 'ringcentral/connections'], ['DELETE', `ringcentral/connections/${ID}`], ['PATCH', `ringcentral/connections/${ID}`], ['POST', `ringcentral/connections/${ID}`], ['PATCH', `ringcentral/connections/${ID}/credentials`], ['PATCH', `ringcentral/connections/${ID}/read`], ['POST', `ringcentral/connections/${ID}/checks`], ['POST', `ringcentral/connections/${ID}/test/more`], ['POST', 'ringcentral/connections/1/test']]) assert.equal(allowedEndpoint(method, path), false, `${method} ${path}`);
  });
  it('allows the switch, Test connection and Check now on a checklist, and nothing beside them', () => {
    for (const kind of ['setup', 'removal', 'leave']) assert.equal(allowedEndpoint('POST', `ringcentral/checks/${kind}/${ID}`), true, kind);
    for (const path of ['ringcentral/read', 'ringcentral/known', 'ringcentral/known/remove']) assert.equal(allowedEndpoint('POST', path), true, path);
    for (const [method, path] of [['POST', `ringcentral/checks/other/${ID}`], ['POST', 'ringcentral/checks/setup/1'], ['PATCH', `ringcentral/checks/setup/${ID}`], ['PATCH', 'ringcentral/known'], ['POST', 'ringcentral/compare'], ['PATCH', 'ringcentral/settings'], ['POST', 'ringcentral/settings/test']]) assert.equal(allowedEndpoint(method, path), false, path);
  });
});
