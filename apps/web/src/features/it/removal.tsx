'use client';
import { NoteDrafts } from './note-drafts';
import { GoogleCheckAlerts, googleLine } from '@/features/google/checks';
import { RcCheckAlerts, rcLine, useCheckNow } from '@/features/ringcentral/checks';
import type { RcCheck } from '@/features/ringcentral/types';
import { GoogleActionButtons, GoogleGroupButton } from '@/features/google/actions';
import { googleActionTitle } from '@/features/google/action-words';
import type { GoogleCheck } from '@/features/google/types';
import { useRouter } from 'next/navigation';
import { phoneKeyOf, phoneLabel } from '@/lib/phone';
import { focusAfterReload } from './reload-focus';
import { DialogRefusal } from './dialog-refusal';
import { WhoThisIs } from './who';
import { RemovalFollowUps } from './follow-ups';
import { useState } from 'react';
import { OtherEmails, focusNextEmail, otherEmailTitle, type EmailSaid } from './other-emails';
import { OtherNumbers } from './other-numbers';
import { NoSeats, PROVIDER_NAME, SeatDone, SeatNote, sharedNames, StepSeats } from './step-seats';
import { RefreshCw } from 'lucide-react';
import { PageCrumb } from '@/components/shell-context';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Checklist, type ChecklistItem } from '@/components/ui/checklist';
import { CopyButton } from '@/components/ui/copy-button';
import { Avatar } from '@/components/ui/avatar';
import { Checkbox, RadioGroup, Select, Textarea } from '@/components/ui/field';
import { Progress } from '@/components/ui/feedback';
import { DescriptionList } from '@/components/ui/description-list';
import { Timeline } from '@/components/ui/timeline';
import { Dialog } from '@/components/ui/dialog';
import { Alert } from '@/components/ui/alert';
import { LocalTime } from '@/components/ui/local-time';
import { PendingHint } from '@/components/ui/pending-hint';
import { useToast } from '@/components/ui/toast';
import { Badge, StatusBadge, statusLabel } from '@/components/ui/status-badge';
import { TaskHeader } from '@/components/task-window';
import { ApiError, errorMessage, mutate } from '@/lib/client-api';
import { readApi } from '@/features/onboarding/types';
import { seatLine } from '@/features/load-boards/seat-count';
import { SeatLines } from '@/features/load-boards/seat-lines';
import { type ItTask, type NumberOutcome, type RemovalDetail, type RemovalSeat, taskDone, taskOutcomes, type TaskOutcome } from './types';
import { OffBefore, OffParts, OffTicks } from './ringcentral-off';
import {allOff, handedWords, numberPlaces, offWords, otherNumberTitle, ringCentralStep, unlistedNumbers, TICK_FIRST, usedByLabel, type RingCentralOff,handedOverToo} from './ringcentral-words';
import { TaskGuide } from './guides';
import { actionWord, allEmailsStepText, doneWord, emailDoneOptions, startDone, emailAfterText, emailStepText, type EmailDone } from './email-words';

// Before section 40 IT recorded what happened to the number; an older API still asks for it, and finished removals show it.
const NUMBER_OUTCOMES:{value:NumberOutcome;label:string}[]=[{value:'KEPT',label:'Kept for the next dispatcher'},{value:'FORWARDED',label:'Forwarded to the team'},{value:'RELEASED',label:'Released'}];
const outcomeLabel=(value:NumberOutcome|null)=>NUMBER_OUTCOMES.find(option=>option.value===value)?.label;
// Task names in the activity list, written as on the checklist.
const TASK_NAMES:Record<string,string>={GOOGLE_WORKSPACE:'Google Workspace',DISPATCH_GROUP:'Dispatch group',RINGCENTRAL:'RingCentral',BUSINESS_SOFTWARE:'Business software',SHARED_PASSWORDS:'Shared passwords',EQUIPMENT:'Equipment'};
const today=()=>new Date().toLocaleDateString('en-CA',{timeZone:'America/New_York'});
// Only what a scheduled removal can record: nothing is removed yet.
const PLANNING:readonly TaskOutcome[]=['PENDING','IN_PROGRESS','BLOCKED'];

/**
 * An IT removal request (designed as ItRemovalScreen and ItRemovalScheduledScreen): the reverse of setup, opened when a
 * dispatcher's last day is recorded. Before that day IT can plan (notes, in progress) but not complete tasks, unless a
 * manager asked to remove access now. The Google Workspace task records what IT did with the email (the manager chose
 * archive, suspend or delete) and the RingCentral task what was turned off (section 40); finishing the last task tells the
 * manager who recorded it.
 */
export function ItRemoval({initial,readOnly=false,google=null,rc=null,emergency=false}:{initial:RemovalDetail;readOnly?:boolean;google?:GoogleCheck|null;rc?:RcCheck|null;emergency?:boolean}){
 const checkNow=useCheckNow(google,rc,'removal',initial.request.id);
 const toast=useToast();
 const router=useRouter();
 const [data,setData]=useState(initial),[pending,setPending]=useState<'refresh'|'task'|'seat'|null>(null);
 // A refresh from elsewhere (a Co-driver note, section 76) brings new server data: take it.
 const [loaded,setLoaded]=useState(initial);
 if(loaded!==initial){setLoaded(initial);setData(initial);}
 const [editing,setEditing]=useState<ItTask|null>(null),[taskStatus,setTaskStatus]=useState<TaskOutcome>('PENDING'),[outcome,setOutcome]=useState<NumberOutcome|''>(''),[taskError,setTaskError]=useState('');
 const [emailDone,setEmailDone]=useState<EmailDone|''>(''),[turnedOff,setTurnedOff]=useState<RingCentralOff[]>([]),[stale,setStale]=useState(false);
 const {request,tasks}=data,profile=request.profile,cancelled=!!request.cancelledAt,closed=!!request.completedAt||cancelled,scheduled=request.scheduled&&!cancelled,busy=!!pending;
 // Section 84: the load board seats sit in Business software. The API says which IT records (Record ended in DAT or Truckstop)
 // and which it leaves for the people staying who share the sign-in; the page never decides or counts.
 const seats=data.seats??[];
 // Section 88: their emails at other companies sit in Google Workspace, each with its own record. An older API sends none.
 const [emailSaid,setEmailSaid]=useState<EmailSaid|null>(null);
 const others=data.otherEmails??[],othersLeft=others.length?data.emailsLeft?.others??[]:[];
 const [recording,setRecording]=useState<RemovalSeat|null>(null),[recordError,setRecordError]=useState(''),[seatStatus,setSeatStatus]=useState('');
 const completed=tasks.filter(taskDone).length;
 const completing=!!editing&&taskDone({status:taskStatus})&&tasks.filter(task=>task.id!==editing.id).every(taskDone);
 // Section 40: what IT did with the email and what it turned off, unless that account goes to someone staying. An older API
 // sends no emailAction and still asks what happens to the number. Nothing is recorded as done before their last day.
 const current=request.emailAction!==undefined,emailHanded=!!request.handedOver?.email,numberHanded=!!request.handedOver?.number;
 const needsOutcome=!current&&editing?.key==='RINGCENTRAL'&&!!profile.ringCentralNumber;
 const needsEmailDone=current&&!scheduled&&editing?.key==='GOOGLE_WORKSPACE'&&!!profile.companyEmail&&!emailHanded;
 // One completed before the ticks were asked for shows none while it stays Completed (section 95).
 const closesNumber=current&&!scheduled&&editing?.key==='RINGCENTRAL'&&!!profile.ringCentralNumber&&!numberHanded;
 const beforeTicks=closesNumber&&editing.status==='COMPLETED'&&taskStatus==='COMPLETED'&&!request.ringCentralOff?.length&&!turnedOff.length,needsTicks=closesNumber&&!beforeTicks;
 // The API's due day: a leaving recorded after the last day is due the day IT was asked (an older API sends none).
 const dueDay=request.dueDay??request.dueOn,due=!closed&&!scheduled&&dueDay<=today();
 async function record(){
  if(!recording||busy)return;setPending('seat');setRecordError('');
  try{
   const updated=await mutate<RemovalDetail>(`it/removals/${request.id}/seats/${recording.id}`,'POST',{version:request.version});
   const left=updated.seatsLeft??0;setData(updated);setRecording(null);
   // The seat's button is gone: focus moves to the next seat's button, else to the step's Update, once the page has redrawn.
   requestAnimationFrame(()=>requestAnimationFrame(()=>(document.querySelector<HTMLElement>('[data-seat-record]')??document.getElementById('removal-update-BUSINESS_SOFTWARE'))?.focus()));
   setSeatStatus(`${recording.account}: recorded. ${left===0?'No seats left to record.':`${left} ${left===1?'seat':'seats'} left to record.`}`);
  }catch(error){setRecordError(errorMessage(error,'Unable to record. Reload and try again.'));}finally{setPending(null);}
 }
 const seatAction=(seat:RemovalSeat)=>{
  const provider=PROVIDER_NAME[seat.provider];
  if(seat.done)return <SeatDone>Ended in {provider} · {seat.done.byName??'IT'} · <LocalTime iso={seat.done.at}/></SeatDone>;
  if(cancelled)return null;
  if(seat.record==='NONE')return <SeatNote>{request.completedAt?`Left in ${provider} for ${sharedNames(seat.sharedWith)}`:`Nothing to do: leave it in ${provider} for ${sharedNames(seat.sharedWith)}`}</SeatNote>;
  if(request.completedAt)return <SeatNote>Ended when the removal finished · <LocalTime iso={request.completedAt} format="date"/></SeatNote>;
  if(readOnly||!seat.record)return null;
  if(scheduled)return <SeatNote>Record from <LocalTime iso={`${request.dueOn}T12:00:00Z`} format="date"/>, their last day</SeatNote>;
  return <Button variant="outline" size="sm" className="max-sm:min-h-11" data-seat-record={seat.id} disabled={busy} aria-label={`Record ended in ${provider}: ${seat.account}`} onClick={()=>{setRecording(seat);setRecordError('');}}>Record ended in {provider}</Button>;
 };
 const toRecord=seats.filter(seat=>seat.record==='ENDED').length,left=data.seatsLeft,alreadyEnded=seats.some(seat=>seat.record==='ENDED'&&!seat.done&&seat.status==='ENDED');
 const seatCaption=closed||left===undefined||!toRecord?undefined:left>0?`Do it in DAT or Truckstop first, then record it here. Recording ends the seat on their page${alreadyEnded?' (one that already ended changes only the record)':''}. ${left} of ${toRecord} still to record.${seats.some(seat=>seat.record==='NONE')?' A shared sign-in stays as it is.':''}`:'All seats recorded. Complete the step when their other apps are done.';
 const seatList=data.seats===undefined?null:seats.length?<StepSeats seats={seats} endedNote={seat=>{const item=seat as RemovalSeat;return !closed&&item.record==='ENDED'&&!item.done&&item.status==='ENDED';}} sharedNote={closed?undefined:', who is staying'} caption={seatCaption} status={closed||readOnly?undefined:seatStatus} action={seatAction}/>
  :<NoSeats>Check DAT and Truckstop by hand for a user under their name or email, and remove it.</NoSeats>;
 // Completed waits until every seat IT records is recorded (section 84); before their last day the scheduled reason shows instead.
 const seatsHold=!!editing&&editing.key==='BUSINESS_SOFTWARE'&&!scheduled&&(data.seatsLeft??0)>0;
 // The same for each email at another company (section 88); a step completed before it was asked stays Completed.
 const emailsHold=!!editing&&editing.key==='GOOGLE_WORKSPACE'&&!scheduled&&editing.status!=='COMPLETED'&&othersLeft.length>0;
 // And for each number at another company (section 95).
 const numbers=data.otherNumbers??[],numbersLeft=numbers.filter(item=>data.numbersLeft?.others.includes(item.id));
 const numbersHold=!!editing&&editing.key==='RINGCENTRAL'&&!scheduled&&editing.status!=='COMPLETED'&&numbersLeft.length>0;
 const firstLeft=seats.find(seat=>seat.record==='ENDED'&&!seat.done);
 async function refresh(){setPending('refresh');try{setData(await readApi<RemovalDetail>(`it/removals/${request.id}`));router.refresh();toast({title:'Request refreshed'});}catch(error){toast({tone:'danger',title:'Request not refreshed',description:errorMessage(error,'Unable to refresh.')});}finally{setPending(null);}}
 function open(task:ItTask){setEditing(task);setTaskStatus(task.status);setOutcome(request.numberOutcome??'');// With other emails on the step, what was done with the main one is chosen, never assumed: In progress saves it too.
  setEmailDone(others.length&&!request.emailDone?'':startDone(request.emailDone,request.emailAction,request.emailAfter==='FORWARD'));setTurnedOff(request.ringCentralOff??[]);setTaskError('');setStale(false);}
 async function update(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault();if(!editing||busy)return;
  const notes=String(new FormData(event.currentTarget).get('notes')??'');
  if(taskStatus==='BLOCKED'&&!notes.trim()){setTaskError('Describe what is blocking this task.');return;}
  if(needsOutcome&&taskStatus==='COMPLETED'&&!outcome){setTaskError('Choose what happens to the RingCentral number.');return;}
  if(needsEmailDone&&taskStatus==='COMPLETED'&&!emailDone){setTaskError('Choose what you did with the account.');return;}
  if(needsTicks&&taskStatus==='COMPLETED'&&!allOff(turnedOff)){setTaskError(TICK_FIRST);return;}
  setPending('task');setTaskError('');
  try{
   const updated=await mutate<RemovalDetail>(`it/removals/${request.id}/tasks/${editing.key}`,'PATCH',{version:request.version,status:taskStatus,notes,...(needsOutcome&&outcome?{numberOutcome:outcome}:{}),...(needsEmailDone&&emailDone?{emailDone}:{}),...(needsTicks?{ringCentralOff:turnedOff}:{})});
   setData(updated);setEditing(null);
   // Finished: the buttons are gone, so the title says it.
   if(updated.request.completedAt)focusAfterReload(`removal-update-${editing.key}`);
   // Google's and RingCentral's lines follow the saved step.
   router.refresh();
   toast(updated.request.completedAt?{title:'Access removed',description:'The manager who marked them as left has been notified.'}:{title:'Checklist task updated'});
  }catch(error){setTaskError(errorMessage(error,'Unable to update. Your entries have been kept.'));setStale(error instanceof ApiError&&error.reason?.code==='RELOAD');}finally{setPending(null);}
 }
 const blocked=tasks.filter(task=>task.status==='BLOCKED');
 // Shared email and number (SharedItRemovalScreen): handed over, keep and change the password; used by others staying, say so.
 const sharing=profile.shared,handOver=sharing?.handOverTo??null,sharedOf=(kind:'EMAIL'|'RINGCENTRAL')=>sharing?.usedBy.find(item=>item.kind===kind);
 // Section 88: a shared email at another company stays open for whoever uses it; its row says so. Section 95: a number's row too.
 // An API from before their rows: the step and the side card still say these numbers are IT's to do.
 const unlisted=data.otherNumbers?[]:(profile.companyAccounts??[]).flatMap(account=>account.ringCentralNumber?[{company:account.company,kept:!!request.handedOver?.elsewhere?.includes(account.id)}]:[]);
 const closing=(sharing?.usedBy??[]).filter(item=>item.kind==='EMAIL'?!others.some(other=>other.email.toLowerCase()===item.value.toLowerCase()):!numbers.some(other=>phoneKeyOf(other.number)===phoneKeyOf(item.value)));
 const mainNumber=phoneLabel(profile.ringCentralNumber),mainNumberKept=!!handOver&&(request.handedOver?.elsewhere?numberHanded:!!sharedOf('RINGCENTRAL'));
 const handed=handedWords(sharing?.usedBy??[],profile);
 const borrowed=(kind:'EMAIL'|'RINGCENTRAL')=>sharing?.uses.find(item=>item.kind===kind&&!item.handedOver);
 // Who marked them as left stays the same when the manager's records are handed over; an older API sends only the manager.
 const recordedBy=request.recordedByName??request.managerName;
 const taskText=(task:ItTask)=>{
  // Section 84: with no seats recorded, the step doesn't point at a list below.
  if(task.key==='BUSINESS_SOFTWARE'&&data.seats&&!data.seats.length)return 'Remove their access to every business app they had. List the apps in notes; never store credentials.';
  const email=sharing?.usedBy.find(item=>item.kind==='EMAIL'&&(!others.length||item.value.toLowerCase()===profile.companyEmail?.toLowerCase())),number=profile.ringCentralNumber??(mainNumberKept?sharedOf('RINGCENTRAL')?.value:null),usedEmail=borrowed('EMAIL');
  const each=others.length?' Close each email at another company below.':'';
  if(task.key==='GOOGLE_WORKSPACE'&&handOver&&email)return `Keep ${email.value} for ${handOver}: change its password, sign it out everywhere and give the new one to ${handOver}. Don’t suspend it.${usedEmail?` ${profile.displayName} also used ${usedEmail.owner??'someone else'}’s email ${usedEmail.value}: change its password.`:''}${each}`;
  if(task.key==='GOOGLE_WORKSPACE'&&usedEmail&&!profile.companyEmail)return `${profile.displayName} used ${usedEmail.owner??'someone else'}’s email ${usedEmail.value}. Don’t close it: change its password and give the new one to ${usedEmail.owner??'its owner'}.${each}`;
  if(task.key==='GOOGLE_WORKSPACE'&&request.emailAction&&others.length)return allEmailsStepText(profile.companyEmail,request.emailAction,data.emailAsked===false?null:recordedBy??'The manager',request.emailAfter==='FORWARD',request.forwardToName);
  if(task.key==='GOOGLE_WORKSPACE'&&request.emailAction&&profile.companyEmail)return emailStepText(profile.companyEmail,request.emailAction,request.emailAfter==='FORWARD',request.forwardToName);
  if(task.key==='RINGCENTRAL')return `${ringCentralStep({name:profile.displayName,description:task.description,main:number?{number,kept:mainNumberKept}:null,borrowed:borrowed('RINGCENTRAL')??null,handOver,others:numbers})}${unlistedNumbers(unlisted)}${!current&&number&&mainNumberKept?' Record the number as Kept.':''}`;
  return task.key==='GOOGLE_WORKSPACE'&&request.emailAfter==='FORWARD'?`${task.description} Forward new email to ${request.forwardToName??'the manager'} for 30 days.`:task.description;
 };
 // One that goes on to someone staying is kept, so it isn't named to close.
 const goesOn=handOver?(sharing?.usedBy??[]).map(item=>item.value):[];
 const handedToo=(task:ItTask)=>task.key==='GOOGLE_WORKSPACE'?handedOverToo('EMAIL',sharing?.uses,[...goesOn,profile.companyEmail,...(profile.companyAccounts??[]).map(account=>account.companyEmail)])
  :task.key==='RINGCENTRAL'?handedOverToo('RINGCENTRAL',sharing?.uses,[...goesOn,profile.ringCentralNumber,...(profile.companyAccounts??[]).map(account=>account.ringCentralNumber)]):'';
 // One handed over to them and closed as their main one is already in its own row.
 const uses=(sharing?.uses??[]).filter(item=>!item.handedOver||(item.kind==='EMAIL'?item.value.toLowerCase()!==profile.companyEmail?.toLowerCase():!profile.ringCentralNumber||phoneKeyOf(item.value)!==phoneKeyOf(profile.ringCentralNumber)));
 // What was turned off for their main number, on the step itself (section 95): not for a number IT keeps, nor one recorded the older way.
 const offParts=!current||!profile.ringCentralNumber||numberHanded||!request.ringCentralOff||(cancelled&&!request.ringCentralOff.length)?null
  :tasks.some(task=>task.key==='RINGCENTRAL'&&task.status==='COMPLETED')&&!request.ringCentralOff.length?<OffBefore/>:<OffParts off={request.ringCentralOff} title={numbers.length?`Main number ${mainNumber}`:'In RingCentral'}/>;
 const toChecklist=(task:ItTask):ChecklistItem=>({id:task.key,title:task.label,optional:task.optional,status:task.status,note:task.notes||undefined,
  description:taskText(task)+handedToo(task),
  meta:(task.status!=='PENDING'||googleLine(google,task.key)||rcLine(rc,task.key))&&<>{task.status!=='PENDING'&&<>Updated <LocalTime iso={task.updatedAt}/></>}{googleLine(google,task.key)}{rcLine(rc,task.key)}{task.key==='GOOGLE_WORKSPACE'&&!closed&&!readOnly&&<GoogleActionButtons<RemovalDetail> who={profile.displayName} check={google} kind="removal" requestId={request.id} version={request.version} lastOpen={tasks.filter(item=>item.key!=='GOOGLE_WORKSPACE').every(taskDone)} groupLastOpen={tasks.filter(item=>item.key!=='GOOGLE_WORKSPACE'&&item.key!=='DISPATCH_GROUP').every(taskDone)} others={others.length?{open:othersLeft.length>0,main:!!data.emailsLeft?.main,onDone:(words,version)=>{if(words)setEmailSaid({words,version});focusNextEmail(true);}}:null} onSaved={setData}/>}{task.key==='DISPATCH_GROUP'&&!closed&&!readOnly&&<GoogleGroupButton<RemovalDetail> who={profile.displayName} check={google} kind="removal" requestId={request.id} version={request.version} lastOpen={tasks.filter(item=>item.key!=='DISPATCH_GROUP').every(taskDone)} onSaved={setData}/>}</>,
  actionBelow:true,
  extra:task.key==='GOOGLE_WORKSPACE'&&others.length?<><OtherEmails data={data} emails={others} google={google} readOnly={readOnly} said={emailSaid} onSaid={setEmailSaid} onSaved={setData} onReload={refresh}/>{task.guide?<div className="mt-3"><TaskGuide guide={task.guide}/></div>:null}</>:task.key==='BUSINESS_SOFTWARE'&&seatList?<>{seatList}{task.guide?<div className="mt-3"><TaskGuide guide={task.guide}/></div>:null}</>:task.key==='RINGCENTRAL'&&(offParts||numbers.length)?<>{offParts}{numbers.length>0&&<OtherNumbers data={data} numbers={numbers} readOnly={readOnly} onSaved={setData} onReload={refresh}/>}{task.guide?<div className="mt-3"><TaskGuide guide={task.guide}/></div>:null}</>:task.guide?<TaskGuide guide={task.guide}/>:undefined,
  action:!closed&&!readOnly&&<Button id={`removal-update-${task.key}`} variant="outline" size="sm" disabled={busy} onClick={()=>open(task)}>{scheduled?'Add note':'Update'}<span className="sr-only">: {task.label}</span></Button>});
 const ringCentral=tasks.filter(task=>task.key==='RINGCENTRAL'),before=tasks.filter(task=>['GOOGLE_WORKSPACE','DISPATCH_GROUP'].includes(task.key)),after=tasks.filter(task=>!['GOOGLE_WORKSPACE','DISPATCH_GROUP','RINGCENTRAL'].includes(task.key));
 // The forwarding target changed after IT started on the email task, so what they set up may point at the wrong person.
 const forwardingMoved=!closed&&!cancelled&&request.emailAfter==='FORWARD'&&data.activity.some(event=>event.event==='MANAGER_HANDED_OVER'&&event.metadata.forwardingStarted===true);
 const activityTitle=(event:RemovalDetail['activity'][number])=>event.event==='REMOVAL_REQUEST_CREATED'?`Removal request created${recordedBy?` · recorded by ${recordedBy}`:''}`
  :event.event==='MANAGER_HANDED_OVER'?'Handed over to another manager':event.event==='IT_REMOVAL_COMPLETED'?'Access removed':event.event==='LAST_DAY_CHANGED'?'Last day changed':event.event==='ACCOUNTS_CORRECTED'?'Manager corrected the recorded accounts':event.event==='REMOVAL_CANCELLED'?'Notice cancelled: the dispatcher is staying':event.event==='ACCESS_REMOVAL_REQUESTED'?'Manager asked to remove access now':event.event==='SEAT_RECORDED'?`Load board seat ended in ${event.metadata.provider==='TRUCKSTOP'?'Truckstop':'DAT'} · ${String(event.metadata.account??'')}`:event.event==='GOOGLE_ACTION'?googleActionTitle(event.metadata):event.event==='OTHER_EMAIL_CLOSED'?otherEmailTitle(event.metadata):event.event==='OTHER_NUMBER_OFF'?otherNumberTitle(event.metadata):event.event==='OTHER_EMAIL_GROUP'?googleActionTitle({...event.metadata,action:'GROUP_REMOVE'})
  :event.event==='FOLLOW_UP_DONE'?(event.metadata.kind==='DELETE_NOW'?(event.metadata.deleted?'Deleted in Google after the Drive transfer':'Delete now done by hand'):'Forwarding rule removed')
  :event.event==='FOLLOW_UP_CANCELLED'?'They’re back: Delete now cancelled, nothing deleted':event.event==='FOLLOW_UP_DUE_NOW'?'They’re back: removing the forwarding rule is due now':event.event==='FOLLOW_UP_HANDED_OVER'?'Forwarding moved to the new manager: change the rule':`Task updated · ${TASK_NAMES[String(event.metadata.key)]??statusLabel(String(event.metadata.key))}`;
 const activityTone=(event:RemovalDetail['activity'][number])=>event.event==='IT_REMOVAL_COMPLETED'||event.metadata.newStatus==='COMPLETED'?'success' as const:event.metadata.newStatus==='BLOCKED'?'warning' as const:'neutral' as const;
 return <div className="space-y-6">
 <PageCrumb label={profile.displayName}/>
 <TaskHeader status={checkNow.status} title={profile.displayName} badge={cancelled?<Badge label="Cancelled" tone="neutral"/>:closed?<StatusBadge status="COMPLETED"/>:scheduled?<Badge label="Scheduled" tone="info"/>:<Badge label="Remove access" tone="danger"/>}
  meta={[request.leftAt&&<>Left <LocalTime iso={request.leftAt} format="date"/></>,scheduled?<>Last day <LocalTime iso={`${request.dueOn}T12:00:00Z`} format="date"/></>:null,scheduled?'Remove at the end of that day':<>Remove by end of <LocalTime iso={`${dueDay}T12:00:00Z`} format="date"/></>,recordedBy&&`Recorded by ${recordedBy}`].filter(Boolean)}
  action={!closed&&<div className="flex flex-wrap items-start gap-2">{!readOnly&&!emergency&&checkNow.button}<Button variant="outline" disabled={busy} onClick={()=>void refresh()}><RefreshCw aria-hidden="true" className="size-4"/>{pending==='refresh'?'Refreshing…':'Refresh'}</Button></div>}/>
 <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start">
  <div className="min-w-0 space-y-6">
   {forwardingMoved&&<Alert tone="warning" title="Email forwarding changed"><p>The manager’s records were handed over, so new email now goes to {request.forwardToName??'the new manager'}. If you’ve already set up forwarding, change it.</p></Alert>}
   {!closed&&!cancelled&&data.activity.some(event=>event.event==='ACCOUNTS_CORRECTED'&&event.metadata.reopened===true)&&<Alert tone="warning" title="A manager corrected the accounts"><p>A step you finished opened again because a company email, RingCentral number or load board sign-in changed. Check the accounts below.</p></Alert>}
   {sharing&&!closed&&!cancelled&&sharing.usedBy.length>0&&(handOver?handed.length:closing.length)>0&&(handOver?<Alert tone="info" title={`Handed over to ${handOver}`}><p>{profile.displayName}’s {sharedNames(handed)} {handed.length>1?'stay':'stays'} open for {handOver}, who uses {handed.length>1?'them':'it'} now.{sharing.usedBy.some(item=>item.users.some(user=>user!==handOver))?` ${[...new Set(sharing.usedBy.flatMap(item=>item.users).filter(user=>user!==handOver))].join(' and ')} keep using them too.`:''}</p></Alert>
    :<Alert tone="warning" title="Someone else still uses their email or number"><p>{[...new Set(closing.flatMap(item=>item.users))].join(' and ')} also {new Set(closing.flatMap(item=>item.users)).size===1?'uses':'use'} them and {new Set(closing.flatMap(item=>item.users)).size===1?'is':'are'} staying. The manager chose to close them, so they stop working for them too.</p></Alert>)}
   {sharing&&!closed&&!cancelled&&sharing.uses.some(item=>!item.handedOver)&&<Alert tone="warning" title="They used someone else’s email or number"><p>{sharing.uses.filter(item=>!item.handedOver).map(item=>`${item.owner??'Someone else'}’s ${item.kind==='EMAIL'?'company email':'RingCentral number'}`).join(' and ')}. Remove {profile.displayName}’s access and change the password; don’t close {sharing.uses.filter(item=>!item.handedOver).length>1?'them':'it'}.</p></Alert>}
   {profile.suspendedOnLeave&&!closed&&!cancelled&&<Alert tone="info" title="Suspended during leave"><p>{profile.displayName} was on leave, so some accounts may already be suspended. Check them, then remove them.</p></Alert>}
   {request.note&&!closed&&!cancelled&&<Alert tone="info" title={`Note from ${request.managerName??'the manager'}`}><p className="whitespace-pre-wrap">{request.note}</p></Alert>}
   {profile.noSetupRecord&&!closed&&!cancelled&&<Alert tone="warning" title="No IT setup on record"><p>{profile.displayName} started before the workspace, so these accounts come from their manager and may be incomplete. Check the admin consoles as well.</p></Alert>}
   {cancelled?<Alert tone="info" title="Removal cancelled"><p>The manager cancelled the notice: this dispatcher is staying, and nothing needs removing.</p></Alert>
    :scheduled?<Alert tone="info" title="Don’t remove anything yet"><p>{profile.displayName} keeps working until the end of <LocalTime iso={`${request.dueOn}T12:00:00Z`} format="date"/>. You can add notes and plan now; tasks can be marked completed from that day. If the manager asks to remove access now, this page says so and you get an alert.</p></Alert>
    :request.removeNowAt&&!closed?<Alert tone="danger" title="Remove access now"><p>A manager asked for this <LocalTime iso={request.removeNowAt}/>, before the dispatcher’s last day. Remove sign-in first: email, then RingCentral.</p></Alert>
    :closed?<Alert tone="success" title="Access removed"><p>Finished <LocalTime iso={request.completedAt}/>. The manager was notified and this checklist is read-only.</p></Alert>
    :blocked.length>0?<Alert tone="warning" title={blocked.length===1?'1 task is blocked':`${blocked.length} tasks are blocked`}><ul className="space-y-1">{blocked.map(task=><li key={task.key}><span className="font-medium">{task.label}:</span> {task.notes}</li>)}</ul></Alert>
    :due&&<Alert tone="warning" title={dueDay<today()?'Overdue':'Due today'}><p>Their last day has come. Remove sign-in first: email, then RingCentral.</p></Alert>}
   <GoogleCheckAlerts check={google}/>
   <RcCheckAlerts check={rc} compare={!readOnly&&!emergency}/>
   {/* Section 71 part B: above the checklist, so a phone shows it near the top. */}
   <RemovalFollowUps who={profile.displayName} removalId={request.id} initial={data.followUps} readOnly={readOnly}/>
   <Card>
    <CardHeader title="Removal checklist" description={closed?'Every task is finished.':'Finishing the last task closes the request and lets the manager know.'}
     actions={<Progress className="w-44" label="Progress" value={completed} max={tasks.length}/>}/>
    <div className="mt-3 border-t border-border">
     {before.length>0&&<Checklist heading="Google Workspace" titleAs="h4" items={before.map(toChecklist)}/>}
     {ringCentral.length>0&&<Checklist className="border-t border-border" heading="RingCentral" titleAs="h4" items={ringCentral.map(toChecklist)}/>}
     <Checklist className="border-t border-border" titleAs="h3" items={after.map(toChecklist)}/>
    </div>
   </Card>
   <Card><CardHeader title="Activity"/><CardBody><Timeline items={[...data.activity].reverse().map(event=>({id:event.id,tone:activityTone(event),title:event.event==='CO_DRIVER_NOTE'?`From the Co-driver, checked by ${String(event.metadata.checkedBy??'IT')} · ${TASK_NAMES[String(event.metadata.key)]??statusLabel(String(event.metadata.key))}`:activityTitle(event),meta:<>{event.byName?`${event.byName} · `:''}{event.event!=='OTHER_NUMBER_OFF'&&offWords(event.metadata.ringCentralOff)&&<>{offWords(event.metadata.ringCentralOff)} · </>}<LocalTime iso={event.createdAt}/></>,body:event.event==='CO_DRIVER_NOTE'&&event.metadata.text?<p className="whitespace-pre-wrap">{String(event.metadata.text)}</p>:undefined}))}/></CardBody></Card>
  </div>
  <div data-task-rail className="min-w-0 space-y-6 xl:sticky xl:top-20">
   <WhoThisIs memberId={request.memberId} name={profile.displayName} photos={data.photos}/>
   <Card><CardHeader title="Accounts to remove"/><CardBody className="space-y-4">
    <div className="flex items-center gap-3"><Avatar name={profile.displayName} size="lg"/>
     <div className="min-w-0"><p className="truncate font-medium">{profile.displayName}</p><p className="text-[13px] text-muted-foreground">{profile.position??'Dispatcher'}{profile.mcName?` · ${profile.mcName}`:''}{profile.teamName?` · ${profile.teamName}`:''}</p></div></div>
    <DescriptionList layout="rows" items={[
     {label:'Company email',value:profile.companyEmail&&<><span className="block break-all">{profile.companyEmail}</span><span className="-ml-2.5 mt-1 block"><CopyButton text={profile.companyEmail} label="Copy email" size="sm" variant="ghost"/></span></>,emptyLabel:profile.noSetupRecord?'Not recorded':'None recorded'},
     ...(profile.companyEmail&&!emailHanded?[{label:request.emailDone?'Email':'Email afterwards',value:current?emailAfterText(request.emailAction,request.emailAfter==='FORWARD',request.forwardToName,request.emailDone):request.emailAfter==='FORWARD'?`Forward to ${request.forwardToName??'the manager'}, 30 days`:'Suspend only'}]:!profile.companyEmail&&others.length&&request.emailAction?[{label:'Email afterwards',value:actionWord(request.emailAction)}]:[]),
     {label:'RingCentral number',value:mainNumber,mono:true,emptyLabel:profile.noSetupRecord?'Not recorded':'None recorded'},
     ...uses.map(item=>({label:item.kind==='EMAIL'?'Uses company email':'Uses RingCentral number',value:<><span className="block break-all">{item.kind==='EMAIL'?item.value:phoneLabel(item.value)}</span><span className="block text-[13px] text-muted-foreground">{item.handedOver?'Handed over to them':`${item.owner??'Someone else'}’s, shared`}</span></>})),
     ...(sharing?.usedBy??[]).map(item=>({label:usedByLabel(item,profile),value:`${item.users.join(', ')}${handOver?` · handed over to ${handOver}`:''}`})),
     ...(profile.ringCentralExtension?[{label:'Extension',value:profile.ringCentralExtension,mono:true}]:[]),
     ...(profile.ringCentralNumber&&!current?[{label:'The number',value:outcomeLabel(request.numberOutcome),emptyLabel:'Chosen in the RingCentral task'}]:[]),
     ...(profile.ringCentralNumber&&current&&request.numberOutcome?[{label:'The number',value:outcomeLabel(request.numberOutcome)}]:[]),
     ...(profile.ringCentralNumber&&current&&!numberHanded&&!request.numberOutcome?[{label:'RingCentral afterwards',value:allOff(request.ringCentralOff??[])?'User disabled · SMS and call recording off':'Disable the user · SMS and call recording off'}]:[]),
     {label:'Set up',value:profile.setUpAt&&<LocalTime iso={profile.setUpAt} format="date"/>,emptyLabel:profile.noSetupRecord?'Before the workspace':'Setup wasn’t finished'}]}/>
   </CardBody></Card>
   {!!profile.companyAccounts?.length&&<Card><CardHeader title="Accounts at other companies" description={others.length&&numbers.length?'Their emails are in the Google Workspace step, their numbers in the RingCentral step.':others.length?`Their emails are in the Google Workspace step.${unlisted.length?' Remove each RingCentral user by hand.':''}`:numbers.length?'Their numbers are in the RingCentral step.':'Remove each as well. A kept email still signs in to a load board seat below.'}/><CardBody>
    <ul className="divide-y divide-border">{profile.companyAccounts.map(account=><li key={account.id} className="grid gap-1 py-3 first:pt-0 last:pb-0">
     <span className="font-medium">{account.company}{account.nameUsed?<span className="font-normal text-muted-foreground"> · as {account.nameUsed}</span>:null}</span>
     <DescriptionList layout="rows" stacked items={[...(others.length&&account.companyEmail&&!account.ringCentralNumber?[{label:'Account',value:'Email only'}]:account.companyEmail&&!others.length?[{label:'Company email',value:<span className="break-all">{account.companyEmail}</span>}]:[]),...(account.ringCentralNumber?[{label:'RingCentral number',value:phoneLabel(account.ringCentralNumber),mono:true}]:[]),...(account.ringCentralExtension?[{label:'Extension',value:account.ringCentralExtension,mono:true}]:[])]}/>
     {account.keptFor.length>0&&!others.length&&<span className="text-[13px] text-muted-foreground">Signs in to {account.keptFor.join(' and ')}</span>}</li>)}</ul>
   </CardBody></Card>}
   <p className="text-xs leading-5 text-muted-foreground">Checklist updates are records. Only the Google buttons change the account, after you confirm. Don’t put passwords in notes.</p>
  </div>
 </div>
 {editing&&<Dialog open onClose={()=>setEditing(null)} title={`Update ${editing.label}`} description={scheduled?`${profile.displayName} · Can be marked completed from their last day.`:closesNumber?`${profile.displayName} · ${numbers.length?'main number ':''}${mainNumber}`:[profile.displayName,profile.mcName].filter(Boolean).join(' · ')} busy={busy} actions={stale?<Button onClick={()=>{const id=`removal-update-${editing.key}`;setEditing(null);void refresh().then(()=>focusAfterReload(id));}}><RefreshCw aria-hidden="true" className="size-4"/>Reload</Button>:<Button form="it-removal-editor" type="submit">{pending==='task'?'Saving…':completing?'Finish removal':'Save task'}</Button>}>
 <form id="it-removal-editor" onSubmit={update} className="space-y-4">
  <Select id="removal-status" label="Status" name="status" value={taskStatus} onChange={event=>setTaskStatus(event.target.value as TaskOutcome)} width="md"
   options={taskOutcomes.filter(status=>(status!=='NOT_NEEDED'||editing.optional)&&(!scheduled||PLANNING.includes(status))&&(status!=='COMPLETED'||editing.status==='COMPLETED'||!(seatsHold||emailsHold||numbersHold))).map(status=>({value:status,label:statusLabel(status)}))}
   hint={seatsHold?`Completed comes back when each load board seat is recorded (${data.seatsLeft} left${firstLeft?`: ${firstLeft.account}`:''}). Use its button in the step.`
    :emailsHold?`Completed comes back when each email at another company is recorded (${othersLeft.length} left: ${sharedNames(othersLeft)}). Use the buttons in the step.`
    :numbersHold?`Completed comes back when each number at another company is recorded (${numbersLeft.length} left: ${sharedNames(numberPlaces(numbersLeft,numbers))}). Use ${numbersLeft.length>1?'the buttons':'its button'} in the step.`:undefined}/>
  {needsEmailDone&&request.emailAction&&<>
   <p className="rounded-md border border-border bg-muted px-4 py-3 text-[13px] leading-5"><span className="font-semibold">{recordedBy??'The manager'} chose {actionWord(request.emailAction)}</span>{request.emailAfter==='FORWARD'?', and to get new email for 30 days.':'.'}</p>
   <RadioGroup name="emailDone" label={others.length?`What you did with ${profile.companyEmail}`:'What you did with the account'} value={emailDone} onChange={value=>setEmailDone(value as EmailDone)} options={emailDoneOptions(request.emailAfter==='FORWARD')} hint={`${others.length?'Choose it once it’s done.':'Starts at what the manager chose.'} Needed to mark the task completed.${request.emailDone?` Recorded so far: ${doneWord(request.emailDone)}.`:''}`}/>
  </>}
  {beforeTicks&&<OffBefore/>}
  {needsTicks&&<OffTicks value={turnedOff} onChange={setTurnedOff} legend={numbers.length?`Turned off for the main number ${mainNumber}`:undefined}/>}
  {needsOutcome&&<Select id="removal-number" label="What happens to the number" name="numberOutcome" value={outcome} placeholder="Choose what happens" optional={taskStatus!=='COMPLETED'}
   onChange={event=>setOutcome(event.target.value as NumberOutcome)} width="md" options={NUMBER_OUTCOMES} hint={`${profile.ringCentralNumber}. Needed to mark the task completed.`}/>}
  <Textarea id="removal-notes" label={taskStatus==='BLOCKED'?'Blocked reason':'Notes'} optional={taskStatus!=='BLOCKED'} name="notes" defaultValue={editing.notes} required={taskStatus==='BLOCKED'} maxLength={1000} hint="Visible to IT only. Don’t put passwords in notes."/>
  {data.drafts&&!readOnly&&<NoteDrafts checklist="REMOVAL" requestId={request.id} stepKey={editing.key}/>}
  {completing&&<div className="space-y-3 rounded-md bg-warning-background p-4 text-sm text-warning"><p className="font-semibold">This finishes the removal.</p><p>Every task will be completed or marked not needed. The checklist becomes read-only and the manager who marked them as left receives a portal notification.</p><Checkbox name="confirmCompletion" required label="I confirm their access is removed." className="text-foreground"/></div>}
  <DialogRefusal message={taskError} reload={stale}/><PendingHint pending={pending==='task'}/>
 </form>
 </Dialog>}
 {recording&&<Dialog open onClose={()=>setRecording(null)} title={`Record ${profile.displayName}’s seat as ended in ${PROVIDER_NAME[recording.provider]}?`} description={`${recording.account} · ${recording.signInEmail}`} busy={pending==='seat'} protectChanges={false} closeLabel={recordError?'Close':'Cancel'}
  actions={recordError?<Button onClick={()=>{setRecording(null);void refresh();}}><RefreshCw aria-hidden="true" className="size-4"/>Reload</Button>:<Button onClick={()=>void record()} disabled={busy}>{pending==='seat'?'Recording…':`Record ended in ${PROVIDER_NAME[recording.provider]}`}</Button>}>
  {recordError?<Alert tone="danger" role="alert" title="Not recorded"><p>{recordError}</p></Alert>
   :<div className="space-y-3 text-sm"><p>Do this in {PROVIDER_NAME[recording.provider]} first: remove the user, or the sign-in{recording.placeholder?'':<>, from {recording.account}</>}. Nobody staying uses this sign-in.{recording.status==='ENDED'?' The seat already ended when they left, but their access may still be open.':''}</p>
    <DescriptionList layout="rows" items={[{label:'The seat',value:recording.status==='ENDED'?'Already ended on their page. This changes only the record.':'Ends now. Their page shows it as Ended when they left.'},{label:'Recorded',value:`Ended in ${PROVIDER_NAME[recording.provider]}, by you, now`},{label:`In ${PROVIDER_NAME[recording.provider]}`,value:'Nothing changes from here'}]}/>
    <SeatLines lines={[recording.status==='ENDED'?null:seatLine(recording.account,recording.pool,'END',recording.signInEmail)]}/>
    <p className="text-xs text-muted-foreground">This can’t be undone here.</p><PendingHint pending={pending==='seat'}/></div>}
 </Dialog>}
 </div>;
}
