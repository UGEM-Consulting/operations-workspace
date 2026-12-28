import type { RingCentralOff } from './ringcentral-words';
import type {SeatPool} from '@/features/load-boards/seat-count';
import type { EmailAction, EmailDone } from './email-words';
export const taskStatuses=['PENDING','IN_PROGRESS','BLOCKED','COMPLETED'] as const;
export type TaskStatus=typeof taskStatuses[number];
// Not needed is a task outcome for optional tasks only; request progress never uses it.
export const taskOutcomes=[...taskStatuses,'NOT_NEEDED'] as const;
export type TaskOutcome=typeof taskOutcomes[number];
// Someone coming back (section 41): what IT restores and why.
export interface ReturningProfile {kind:'UNDO'|'REHIRE';leftOn:string|null;firstDay:string|null;emailWas:'ARCHIVED'|'SUSPENDED'|'DELETED'|null;emailDeletedOn:string|null;by:string;notClosed?:('EMAIL'|'RINGCENTRAL')[];}
export interface ItProfile {returning?:ReturningProfile;assists?:string|null;legalFirstName:string|null;legalLastName:string|null;preferredAmericanFirstName:string|null;preferredAmericanLastName:string|null;proposedDisplayName:string|null;personalPhoneNumber:string|null;workPhoneNumber:string|null;personalEmail:string|null;mcName:string;teamLead:string;jobTitle:string;}
// purpose SUPPORT: a support's or updater's setup (section 32), with only the tasks asked for, who asked and their note.
export interface ItRequest {id:string;/** A new dispatcher's first day recorded at approval (section 67 part 2). */firstDay?:string|null;/** The name they had before a new one given with a rehire (section 45); an older API sends none. */formerName?:string|null;applicationId:string|null;purpose?:'DISPATCHER'|'SUPPORT'|'REHIRE'|'RESTORE';restoreKeys?:string[];retiredCompanyEmail?:string|null;retiredRingCentralNumber?:string|null;note?:string|null;requestedByName?:string|null;profile:ItProfile;version:number;status:TaskStatus;assignedRingCentralPhoneNumber:string|null;companyEmail:string|null;ringCentralExtension?:string|null;datEmail?:string|null;truckstopEmail?:string|null;profilePhoto?:boolean;workPhoneVerifiedAt:string|null;completedAt:string|null;cancelledAt?:string|null;updatedAt:string;}
export interface ItTask {id:string;key:string;label:string;description:string;optional:boolean;status:TaskOutcome;notes:string;updatedAt:string;
 /** Section 68 part 3: the checked IT guide for this step (an older API sends none). */
 guide?:{body:string;checkedAt:string;checkedByName:string|null}|null;}
export function taskDone(task:Pick<ItTask,'status'>){return task.status==='COMPLETED'||task.status==='NOT_NEEDED';}
// Section 48: the person's open load board seats, so Approved business software shows what they have; an older API sends none.
export interface SetupSeat {id:string;accountId:string;account:string;provider:'DAT'|'TRUCKSTOP';placeholder:boolean;mc:string|null;signInEmail:string;status:string;
 /** Section 84: who else uses the same sign-in; an older API sends none. */
 sharedWith?:string[]}
export interface ItDetail {seats?:SetupSeat[];
 /** Section 84: whether this viewer can open the dispatcher page (administrators and the GM); IT changes seats from Lists. */
 canOpenMember?:boolean;
 /** Section 84: the person the setup is for, to link their page; empty before they have a record. */
 memberId?:string|null;
 /** Section 68 part 2: the step dialogs offer Draft the note and Draft a message to the vendor. */
 drafts?:boolean;
 /** Section 71 part B: someone back whose removal still has a follow-up (a forwarding rule to remove). An older API sends none. */
 removalFollowUps?:{removalId:string;items:RemovalFollowUp[];moved?:{to:string|null;on:string;running:boolean;partly?:boolean}|null}|null;request:ItRequest;tasks:ItTask[];activity:{id:string;event:string;createdAt:string;metadata:Record<string,string|boolean|null>}[];}
export interface ItQueue {items:ItRequest[];total:number;page:number;pageCount:number;pageSize:number;}
// A notice is IT_ONBOARDING_COMPLETED (an application) or IT_REMOVAL_COMPLETED (a dispatcher who left); an older API sends only the first, without kind.
export interface Notifications {items:{seat?:{status:string;kind:string}|null;id:string;kind?:string;driverId?:string|null;requestId:string|null;applicationId:string|null;memberId?:string|null;displayName:string|null;createdAt:string;readAt:string|null}[];unread:number;}
/**
 * What a notice says and where it goes, shared by the bell and the dashboard. A support's or updater's setup (section 32)
 * names no application, so it opens their page and doesn't say they're ready to work: nothing changed about their work.
 */
export function notificationView(item:Notifications['items'][number]){
 const name=item.displayName;
 // Safety's bell (section 59): what someone else did about a driver that Safety waits on. Each opens the driver.
 const driver=item.driverId?`/safety/drivers/${item.driverId}`:null;
 if(item.kind==='DRIVER_APPLICATION_SENT')return {title:'Application sent',text:`${name??'A driver'} sent their application. It’s ready for screening.`,href:driver,link:'Open the driver'};
 if(item.kind==='DRIVER_RENEWAL_SENT')return {title:'Renewal scan sent',text:`${name??'A driver'} sent a renewed document. Type the date printed on it to make it count.`,href:driver,link:'Open the driver'};
 if(item.kind==='ACKNOWLEDGEMENT_SIGNED')return {title:'Acknowledgement signed',text:`The Driver and Contractor Acknowledgement for ${name??'a driver'} was signed.`,href:driver,link:'Open the driver'};
 if(item.kind==='DRIVER_LEFT_GROUP')return {title:'A driver left',text:`${name??'A driver'} left. Remove them and their dispatcher from the truck’s Telegram group.`,href:driver,link:'Open the driver'};
 // Section 56: the claims team asks Safety to record an accident (their claim's day and place are on the driver's page).
 if(item.kind==='CLAIM_ACCIDENT_TO_RECORD')return {title:'An accident to record',text:`Insurance asks Safety to record an accident for ${name??'a driver'}.`,href:driver,link:'Open the driver'};
 if(item.kind==='DRIVER_DISPATCH_CHANGED')return {title:'Dispatch changed a driver',text:`Dispatch changed ${name??'a driver'}’s dispatcher or truck. Update the truck’s Telegram group.`,href:driver,link:'Open the driver'};
 // Leave (section 35): IT suspended or restored the accounts of someone on leave.
 if(item.kind==='IT_SUSPEND_COMPLETED')return {title:'Access suspended',text:name?`IT suspended ${name}’s accounts while they’re away.`:'IT suspended their accounts while they’re away.',href:item.memberId?`/dispatch/dispatchers/${item.memberId}`:null,link:'View their page'};
 if(item.kind==='IT_RESTORE_COMPLETED')return {title:'Access restored',text:name?`IT restored ${name}’s accounts.`:'IT restored their accounts.',href:item.memberId?`/dispatch/dispatchers/${item.memberId}`:null,link:'View their page'};
 // Company accounts (section 33): IT closed an account, or set up their accounts after a move.
 if(item.kind==='IT_ACCOUNT_COMPLETED')return {title:'Company accounts updated',text:name?`IT finished what you asked about ${name}’s company accounts.`:'IT finished what you asked about their company accounts.',href:item.memberId?`/dispatch/dispatchers/${item.memberId}`:null,link:'View their page'};
 // A load board seat request (section 48): IT did it, or couldn't (the request's status says which).
 if(item.kind==='IT_SEAT_DONE')return {title:item.seat?.status==='CANT'?'IT couldn’t do a seat request':'Load board seat done',text:item.seat?.status==='CANT'?`IT couldn’t do the load board seat request for ${name??'them'}. Their page says why.`:`IT did the load board seat request for ${name??'them'}.`,href:item.memberId?`/dispatch/dispatchers/${item.memberId}`:null,link:'View their page',warning:item.seat?.status==='CANT'};
 if(item.kind==='IT_REMOVAL_COMPLETED')return {title:'IT access removed',text:`IT removed ${name??'the dispatcher'}’s accounts.`,href:item.memberId?`/dispatch/dispatchers/${item.memberId}`:null,link:'View their page'};
 if(!item.applicationId)return {title:'IT setup completed',text:`IT finished what you asked for ${name??'them'}.`,href:item.memberId?`/dispatch/dispatchers/${item.memberId}`:null,link:'View their page'};
 return {title:'IT setup completed',text:`${name??'Dispatcher'} is ready to work.`,href:`/onboarding/applications/${item.applicationId}`,link:'View application'};
}
export type ItTasks=import('zod').infer<typeof import('@/lib/api-schemas').itTasksSchema>;
export interface RemovalProfile {displayName:string;position?:string;companyEmail:string|null;ringCentralNumber:string|null;mcName:string|null;teamName:string|null;setUpAt:string|null;noSetupRecord?:boolean;suspendedOnLeave?:boolean;ringCentralExtension?:string|null;datEmail?:string|null;truckstopEmail?:string|null;companyAccounts?:RemovalCompanyAccount[];shared?:RemovalSharing;}
/** Shared company email and RingCentral number (section 35): what they used of someone else's, who uses theirs, and who gets them. An older API sends none. */
export interface RemovalSharing {uses:{kind:'EMAIL'|'RINGCENTRAL';value:string;owner:string|null;handedOver:boolean}[];usedBy:{kind:'EMAIL'|'RINGCENTRAL';value:string;users:string[]}[];handOverToId:string|null;handOverTo:string|null}
export type NumberOutcome='KEPT'|'FORWARDED'|'RELEASED';
export interface RemovalRequest {id:string;memberId:string;version:number;status:TaskStatus;scheduled:boolean;removeNowAt:string|null;cancelledAt:string|null;dueOn:string;/** When IT must finish: the last day, never before the day IT was asked (the API decides; an older API sends none). */dueDay?:string;emailAfter:'FORWARD'|'SUSPEND';forwardToName:string|null;managerName:string|null;recordedByName?:string|null;leftAt:string|null;note?:string|null;numberOutcome:NumberOutcome|null;profile:RemovalProfile;completedAt:string|null;
 /** Section 40; an older API sends none of these. */
 emailAction?:EmailAction;emailDone?:EmailDone|null;ringCentralOff?:RingCentralOff[];
 /** Their email or number goes to someone staying, so IT keeps it open: the API's rule (handedOver), never worked out here. */
 handedOver?:{email:boolean;number:boolean;/** Section 95: the accounts at other companies (their ids) whose number goes to that person too; an older API sends none. */elsewhere?:string[]};}
/** Leave (section 35): suspending accounts while someone is away (SUSPEND), and restoring them (RESTORE). */
export interface LeaveProfile {displayName:string;position:string;companyEmail:string|null;ringCentralNumber:string|null;mcName:string|null;teamName:string|null;firstDay:string;backOn:string;emailWhileAway:'FORWARD'|'AUTO_REPLY'|null;callsWhileAway:'FORWARD'|'VOICEMAIL'|null;forwardToName:string|null;datEmail:string|null;truckstopEmail:string|null;teamLead?:boolean;sharedWith?:{email:string[];number:string[]};}
export interface LeaveRequest {id:string;memberId:string;kind:'SUSPEND'|'RESTORE';version:number;status:TaskStatus;scheduled:boolean;dueOn:string;completedAt:string|null;cancelledAt:string|null;managerName:string|null;profile:LeaveProfile;suspended?:{by:string|null;at:string}|null;signInWaiting?:boolean;leaveEnded?:'RETURNED'|'CANCELLED'|'LEAVING'|null;}
export interface LeaveDetail {canOpenMember?:boolean;seats?:{id:string;account:string;provider:'DAT'|'TRUCKSTOP';mc?:string|null;placeholder?:boolean;signInEmail:string;status:string;sharedWith:{name:string}[]}[];photos?:{profile:boolean;id:boolean};request:LeaveRequest;tasks:ItTask[];activity:ItDetail['activity'];sharedSignIns?:{dat:{id:string;name:string}[];truckstop:{id:string;name:string}[]};}
/** Section 71 part B: a follow-up after a removal (removing a forwarding rule set by hand). */
export interface RemovalFollowUp {id:string;kind:'REMOVE_FORWARDING'|'DELETE_NOW';
 /** DELETE_NOW (slice 3): Google's Drive transfer to the manager. An older API sends none. */
 transferStatus?:'RUNNING'|'DONE'|'FAILED'|null;transferStarted?:boolean;transferToName?:string|null;transferCheckedAt?:string|null;transferDoneAt?:string|null;email:string;dueOn:string;due?:boolean;returnedAt:string|null;handedOverAt:string|null;forwardToName:string|null;doneAt:string|null;doneByName:string|null;cancelledAt:string|null;version:number}
export interface RemovalDetail {drafts?:boolean;photos?:{profile:boolean;id:boolean};request:RemovalRequest;tasks:ItTask[];activity:(ItDetail['activity'][number]&{/** Who recorded a number at another company (section 95). */byName?:string|null})[];
 /** Section 71 part B: follow-ups after the removal. An older API sends none. */
 followUps?:RemovalFollowUp[];sharedSignIns?:{dat:{id:string;name:string}[];truckstop:{id:string;name:string}[]};
 /** Their load board seats (section 33): live while open, as they were once finished. An older API sends none. */
 seats?:RemovalSeat[];
 /** Section 84: how many seats IT still has to record; an older API sends none. */
 seatsLeft?:number;
 /** Section 88: their emails at other companies, each with its own record; what is still to record (the main email's address and
  * the companies' names); and whether anyone was asked what to do with them. An older API sends none. */
 otherEmails?:OtherEmail[];emailsLeft?:{count:number;main:string|null;others:string[]};emailAsked?:boolean;
 /** Section 95: their numbers at other companies, each with its own record, and what is still to record (the main number, and accounts by id). */
 otherNumbers?:OtherNumber[];numbersLeft?:{main:boolean;others:string[]};}
/** One of a leaver's numbers at another company, from the API. kept: handed over to someone staying. before: the step was completed before each number had its own record. */
export interface OtherNumber {id:string;company:string;nameUsed:string|null;number:string;extension:string|null;kept:boolean;usedBy:string[];off:RingCentralOff[];done:{byName:string|null;at:string}|null;before:boolean}
export type OtherEmailDid='ARCHIVED'|'SUSPENDED'|'DELETED'|'NOTHING'|'PASSWORD_CHANGED';
/** One of a leaver's emails at another company, from the API: who here still needs it, what counts as recorded, and a close Google did only part of. */
export interface OtherEmail {id:string;company:string;nameUsed:string|null;email:string;keepers:{id:string;name:string;why:'HANDED_OVER'|'SHARED'|'SEAT'|'OWN';seats:string[]}[];ownSeats:string[];
 /** Only shared, not handed over: IT may close it by hand when they don't need it. */
 mayClose:boolean;done:{did:OtherEmailDid;by:'GOOGLE'|'HAND';byName:string|null;at:string}|null;partly:{action:string|null;parts:string[];failed:string;code:string|null;reason:string|null;at:string}|null;
 /** Section 88 slice 2: closed, but still in that company's Dispatch group; an older API sends none. */
 groupLeft?:{group:string;unconfirmed:boolean;at:string}|null;}
/** An account at another company, as the removal kept it (section 33). */
export interface RemovalCompanyAccount {id:string;company:string;nameUsed:string|null;companyEmail:string|null;ringCentralNumber:string|null;ringCentralExtension:string|null;status:string;keptFor:string[];}
export interface RemovalSeat {id:string;account:string;provider:'DAT'|'TRUCKSTOP';signInEmail:string;status:string;sharedWith:string[];
 /** Section 84, from the API (an older one sends none): the MC, whether it holds an older sign-in, whether IT records it
  * (ENDED) or leaves it for the people staying who share it (NONE), and who recorded it. */
 mc?:string|null;placeholder?:boolean|null;record?:'ENDED'|'NONE';done?:{byName:string|null;at:string}|null;
 /** Section 86: its account's seats, on a seat still open to record. */
 pool?:SeatPool;}

