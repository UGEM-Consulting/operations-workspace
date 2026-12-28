'use client';
import { NoteDrafts } from './note-drafts';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { PageCrumb } from '@/components/shell-context';
import { Button } from '@/components/ui/button';
import { RefreshCw } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Checklist, type ChecklistItem } from '@/components/ui/checklist';
import { CopyButton } from '@/components/ui/copy-button';
import { Avatar } from '@/components/ui/avatar';
import { Checkbox, Input, Select, Textarea } from '@/components/ui/field';
import { Progress } from '@/components/ui/feedback';
import { DescriptionList } from '@/components/ui/description-list';
import { Timeline } from '@/components/ui/timeline';
import { Dialog } from '@/components/ui/dialog';
import { Alert, Notice } from '@/components/ui/alert';
import { LocalTime } from '@/components/ui/local-time';
import { PendingHint } from '@/components/ui/pending-hint';
import { useToast } from '@/components/ui/toast';
import { PrivateImage } from '@/components/ui/private-image';
import { Badge, StatusBadge, statusLabel } from '@/components/ui/status-badge';
import { TaskHeader, useKeepWindowOpen } from '@/components/task-window';
import { focusAfterReload } from './reload-focus';
import { ApiError, errorMessage, mutate } from '@/lib/client-api';
import { readApi } from '@/features/onboarding/types';
import { ItDetail, ItTask, taskDone, taskOutcomes, TaskOutcome, type SetupSeat } from './types';
import { TaskGuide } from './guides';
import { NoSeats, StepSeats } from './step-seats';
import { GoogleCheckAlerts, googleLine } from '@/features/google/checks';
import { RcCheckAlerts, rcLine, RcUseThese, useCheckNow } from '@/features/ringcentral/checks';
import type { RcCheck, RcLine } from '@/features/ringcentral/types';
import { phoneLabel } from '@/lib/phone';
import { fromRingCentral } from '@/features/ringcentral/compare-words';
import { GoogleActionButtons, GoogleGroupButton } from '@/features/google/actions';
import { googleActionTitle } from '@/features/google/action-words';
import type { GoogleCheck } from '@/features/google/types';
import { accountLabel } from '@/features/load-boards/requests';
import { PROVIDER, type LoadBoardAccount } from '@/features/load-boards/seats';
import { seatLine } from '@/features/load-boards/seat-count';
import { SeatLines } from '@/features/load-boards/seat-lines';
import { RemovalFollowUps } from './follow-ups';
const RINGCENTRAL=['RINGCENTRAL','SMS','CALL_RECORDING'];
const GROUPS=[{heading:'Google Workspace',keys:['GOOGLE_WORKSPACE','DISPATCH_GROUP']},{heading:'RingCentral',keys:RINGCENTRAL}];
// SMS and call recording are ticks inside the RingCentral step (section 47, as the removal checklist's Turned off), while each
// stays its own task with its own status, notes and history in the API.
const RC_PARTS=[{key:'SMS',label:'SMS'},{key:'CALL_RECORDING',label:'Call recording'}];
const isPart=(key:string)=>RC_PARTS.some(part=>part.key===key);
/** One status for the step: completed when all are, blocked when one is, not started when none is. */
const combined=(list:{status:TaskOutcome}[]):TaskOutcome=>list.every(taskDone)?'COMPLETED':list.some(item=>item.status==='BLOCKED')?'BLOCKED':list.every(item=>item.status==='PENDING')?'PENDING':'IN_PROGRESS';
/** An unticked part follows the step, but is never completed. */
const partStatus=(step:TaskOutcome):TaskOutcome=>step==='BLOCKED'?'BLOCKED':step==='PENDING'?'PENDING':'IN_PROGRESS';
// Task names in the activity list, written as on the checklist (not the key in sentence case: SMS, not Sms).
const TASK_NAMES:Record<string,string>={GOOGLE_WORKSPACE:'Google Workspace',DISPATCH_GROUP:'Dispatch group',RINGCENTRAL:'RingCentral',SMS:'SMS',CALL_RECORDING:'Call recording',BUSINESS_SOFTWARE:'Business software',EQUIPMENT:'Equipment'};
// The account a task creates: recorded first in that task's dialog, before its status can change.
const ACCOUNTS:Record<string,{label:string;prompt:string;type:'email'|'tel';max:number;placeholder:string;hint?:string}>={
 GOOGLE_WORKSPACE:{label:'Company email',prompt:'company email',type:'email',max:254,placeholder:'name@ugemconsulting.com'},
 RINGCENTRAL:{label:'Assigned RingCentral number',prompt:'RingCentral number',type:'tel',max:40,placeholder:'+1 202 555 0190',hint:'Include the country code, such as +1 202 555 0190.'}};
// Only completing the task needs its account; IT can start it, or record what blocks it (often the account itself), before.
const WITHOUT_ACCOUNT:readonly TaskOutcome[]=['PENDING','IN_PROGRESS','BLOCKED'];
// A calendar day (YYYY-MM-DD) from a returning person's checklist, shown as the same date everywhere.
const ReturnDay=({day}:{day:string})=><LocalTime iso={`${day}T12:00:00Z`} format="date"/>;
/**
 * An IT request: the setup checklist with progress and the profile in a side rail. The Google Workspace and RingCentral
 * dialogs ask for the company email or number first; the status can change once it is filled in.
 */
export function ItOnboarding({initial,loadBoardAccounts=[],readOnly=false,google=null,rc=null,emergency=false}:{initial:ItDetail;loadBoardAccounts?:LoadBoardAccount[];readOnly?:boolean;google?:GoogleCheck|null;rc?:RcCheck|null;emergency?:boolean}){
 const checkNow=useCheckNow(google,rc,'setup',initial.request.id);
 // Load board seats IT set them up on (section 48): picked from the list in Approved business software, added when saved.
 const [newSeats,setNewSeats]=useState<{accountId:string;signInEmail:string}[]>([]);
 const toast=useToast();
 const router=useRouter();
 const [data,setData]=useState(initial),[pending,setPending]=useState<'refresh'|'task'|null>(null);
 useKeepWindowOpen(pending==='task');
 // A refresh from elsewhere (a Co-driver note, section 76) brings new server data: take it.
 const [loaded,setLoaded]=useState(initial);
 if(loaded!==initial){setLoaded(initial);setData(initial);}
 const [editing,setEditing]=useState<ItTask|null>(null),[taskStatus,setTaskStatus]=useState<TaskOutcome>('PENDING'),[taskError,setTaskError]=useState('');
 // Section 44: an email or number that was someone's who left is saved once IT ticks that it's theirs now; asked when the API says so.
 const [formerAsked,setFormerAsked]=useState(false),[formerOk,setFormerOk]=useState(false);
 const [turnedOn,setTurnedOn]=useState<string[]>([]),[account,setAccount]=useState(''),[verified,setVerified]=useState(false),[extension,setExtension]=useState(''),[dat,setDat]=useState(''),[truckstop,setTruckstop]=useState('');
 // Section 85: what Use these filled in, until the dialog closes; a number changed by hand is no longer RingCentral's.
 const [filled,setFilled]=useState<NonNullable<RcLine['fill']>|null>(null);
 // A setup cancelled because the dispatcher left is read-only too; their removal checklist takes over.
 const {request,tasks}=data,profile=request.profile,cancelled=!!request.cancelledAt,closed=!!request.completedAt||cancelled,busy=!!pending;
 // The RingCentral step carries SMS and call recording when the request has them.
 const parts=editing?.key==='RINGCENTRAL'?tasks.filter(task=>isPart(task.key)):[];
 // A ticked part is completed. An unticked one changes only when it was completed (unticked now) or the step's own status
 // changed; one blocked on its own stays blocked, keeping its reason. Otherwise it keeps its status and notes.
 const planned=(task:ItTask):TaskOutcome=>{
  if(task.id===editing?.id)return taskStatus;
  if(!parts.some(part=>part.id===task.id))return task.status;
  if(turnedOn.includes(task.key))return 'COMPLETED';
  if(task.status==='COMPLETED')return partStatus(taskStatus);
  if(taskStatus===editing?.status||(task.status==='BLOCKED'&&editing?.status!=='BLOCKED'))return task.status;
  return partStatus(taskStatus);};
 const completing=!!editing&&tasks.every(task=>taskDone({status:planned(task)}));
 const field=editing?ACCOUNTS[editing.key]:undefined;
 // An account task without its account offers only the statuses that don't need it (and keeps the one it has).
 const locked=!!field&&!account.trim(),allowed=(status:TaskOutcome)=>WITHOUT_ACCOUNT.includes(status)||status===editing?.status;
 const recorded=(key:string)=>key==='GOOGLE_WORKSPACE'?request.companyEmail??'':key==='RINGCENTRAL'?request.assignedRingCentralPhoneNumber??'':'';
 const legacyPhone=!!profile.workPhoneNumber?.trim();
 async function refresh(){setPending('refresh');try{setData(await readApi<ItDetail>(`it/onboarding/${request.id}`));router.refresh();toast({title:'Request refreshed'});}catch(error){toast({tone:'danger',title:'Request not refreshed',description:errorMessage(error,'Unable to refresh.')});}finally{setPending(null);}}
 function useThese(fill:NonNullable<RcLine['fill']>){const task=tasks.find(item=>item.key==='RINGCENTRAL');if(!task)return;open(task);setAccount(phoneLabel(fill.number));setExtension(fill.extension??'');setFilled(fill);}
 function open(task:ItTask){setFilled(null);setNewSeats([]);setTurnedOn(task.key==='RINGCENTRAL'?tasks.filter(item=>isPart(item.key)&&item.status==='COMPLETED').map(item=>item.key):[]);setFormerAsked(false);setFormerOk(false);setEditing(task);setTaskStatus(task.status);setTaskError('');setAccount(recorded(task.key));setVerified(!!request.workPhoneVerifiedAt);setExtension(request.ringCentralExtension??'');setDat(request.datEmail??'');setTruckstop(request.truckstopEmail??'');}
 async function update(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault();if(!editing||busy)return;
  const values=new FormData(event.currentTarget),notes=String(values.get('notes')??'');
  if(field&&locked&&(!allowed(taskStatus)||recorded(editing.key))){setTaskError(`Enter the ${field.prompt} first.`);return;}
  if(taskStatus==='BLOCKED'&&!notes.trim()){setTaskError('Describe what is blocking this task.');return;}
  if(taskStatus==='COMPLETED'&&parts.some(part=>!turnedOn.includes(part.key))){setTaskError(`Tick ${parts.map(part=>RC_PARTS.find(item=>item.key===part.key)!.label.toLowerCase().replace('sms','SMS')).join(' and ')} once ${parts.length>1?'they’re':'it’s'} on.`);return;}
  const seatRows=newSeats.filter(row=>row.accountId||row.signInEmail.trim());
  if(seatRows.some(row=>!row.accountId||!row.signInEmail.trim())){setTaskError('Choose the account and enter the sign-in email for each seat, or remove it.');return;}
  setPending('task');setTaskError('');
  try{
   // Seats first: they don't change the setup, so its version stays as it is.
   if(seatRows.length){const saved=await mutate<ItDetail>(`it/onboarding/${request.id}/seats`,'POST',{seats:seatRows.map(row=>({accountId:row.accountId,signInEmail:row.signInEmail.trim()}))});setData(saved);setNewSeats([]);}
   // The account is saved first (its own versioned change), then the task with the version it returns.
   let version=request.version;
   const accountChanged=!!field&&(account.trim()!==recorded(editing.key)||(editing.key==='RINGCENTRAL'&&legacyPhone&&verified!==!!request.workPhoneVerifiedAt));
   // Sent only when changed and only with these tasks, and never needed to finish setup.
   const extras={...(editing.key==='RINGCENTRAL'&&extension.trim()!==(request.ringCentralExtension??'')?{ringCentralExtension:extension.trim()}:{}),
    ...(editing.key==='BUSINESS_SOFTWARE'&&dat.trim().toLowerCase()!==(request.datEmail??'')?{datEmail:dat.trim()}:{}),...(editing.key==='BUSINESS_SOFTWARE'&&truckstop.trim().toLowerCase()!==(request.truckstopEmail??'')?{truckstopEmail:truckstop.trim()}:{})};
   const extrasChanged=Object.keys(extras).length>0;
   if(accountChanged||extrasChanged){
    const saved=await mutate<ItDetail>(`it/onboarding/${request.id}/contact`,'PATCH',{version,workPhoneVerified:editing.key==='RINGCENTRAL'?verified:!!request.workPhoneVerifiedAt,
     ...(!accountChanged?{}:editing.key==='GOOGLE_WORKSPACE'?{companyEmail:account.trim()}:{assignedRingCentralPhoneNumber:account.trim()}),...extras,...(fromRingCentral(filled,account)?{fromRingCentral:true}:{}),...(formerAsked&&formerOk?{previousOwnerConfirmed:true}:{})});
    setData(saved);version=saved.request.version;
   }
   // The step first whenever its own status or notes changed, so nothing typed is lost if a part then finishes the request;
   // then SMS and call recording that change, each with the version the last change returned (a newly blocked one gets the reason).
   const changing=parts.filter(part=>planned(part)!==part.status),stepChanged=taskStatus!==editing.status||notes!==editing.notes;
   let updated:ItDetail|null=null;
   if(stepChanged||(!accountChanged&&!extrasChanged&&!changing.length)){updated=await mutate<ItDetail>(`it/onboarding/${request.id}/tasks/${editing.key}`,'PATCH',{version,status:taskStatus,notes});setData(updated);version=updated.request.version;}
   for(const part of changing){const status=planned(part);
    updated=await mutate<ItDetail>(`it/onboarding/${request.id}/tasks/${part.key}`,'PATCH',{version,status,...(status==='BLOCKED'&&part.status!=='BLOCKED'?{notes}:{})});setData(updated);version=updated.request.version;}
   setEditing(null);
   // The button that opened the dialog goes once a number is recorded: focus stays on the step.
   if(filled)requestAnimationFrame(()=>document.getElementById('it-update-RINGCENTRAL')?.focus());
   // Finished: the buttons are gone, so the title says it.
   if(updated?.request.completedAt)focusAfterReload(`it-update-${editing.key}`);
   // Finishing changes the IT tasks count in the sidebar, which comes from the server layout.
   // Google's and RingCentral's lines follow the saved step.
   router.refresh();
   toast(updated?.request.completedAt?{title:'Onboarding completed',description:'The responsible manager has been notified.'}:{title:accountChanged&&!updated?`${field!.label} saved`:'Checklist task updated'});
  }catch(error){const message=errorMessage(error,'Unable to update. Your entries have been kept.');if(error instanceof ApiError&&error.reason?.code==='PREVIOUS_OWNER')setFormerAsked(true);setTaskError(message);}finally{setPending(null);}
 }
 const name=profile.proposedDisplayName??'Approved dispatcher';
 const blocked=tasks.filter(task=>task.status==='BLOCKED');
 const created=data.activity.find(event=>event.event==='IT_REQUEST_CREATED')?.createdAt??data.activity[0]?.createdAt;
 const rcParts=tasks.some(task=>task.key==='RINGCENTRAL')?tasks.filter(task=>isPart(task.key)):[];
 // Section 84: their load board seats sit in Approved business software, as on their page; Update adds one, their page changes one.
 // Only for those who can open the dispatcher page (from the first load: a save's answer doesn't repeat it); IT changes seats in Lists.
 const memberHref=data.memberId&&initial.canOpenMember?`/dispatch/dispatchers/${data.memberId}`:null;
 const seatRows=(data.seats??[]).map(seat=>({...seat,sharedWith:seat.sharedWith??[]}));
 const setupSeats=data.seats===undefined?null:seatRows.length?<StepSeats seats={seatRows} memberHref={memberHref} moveHint caption={closed?undefined:<>Add a seat with Update.{memberHref?<> Change a seat on <Link className="text-foreground underline underline-offset-4" href={memberHref}>their page</Link>.</>:' Change a seat from its account in Lists › Load board accounts.'} The sign-in email only, never a password.</>}/>
  :<NoSeats>If they’ll use DAT or Truckstop, add the seat with Update.</NoSeats>;
 const toChecklist=(task:ItTask):ChecklistItem=>{const own=task.key==='RINGCENTRAL'?rcParts:[],status=own.length?combined([task,...own]):task.status;
  const updatedAt=[task,...own].map(item=>item.updatedAt).sort().pop()!;
  return {id:task.key,title:task.label,optional:task.optional,status,note:task.notes||undefined,
  description:own.length?`${task.description} ${own.map(part=>`${RC_PARTS.find(item=>item.key===part.key)!.label} ${part.status==='COMPLETED'?'on':part.status==='BLOCKED'?'blocked':'not on yet'}`).join(' · ')}.`:task.description,
  meta:(status!=='PENDING'||googleLine(google,task.key)||rcLine(rc,task.key))&&<>{status!=='PENDING'&&<>Updated <LocalTime iso={updatedAt}/></>}{googleLine(google,task.key)}{rcLine(rc,task.key)}{task.key==='RINGCENTRAL'&&!closed&&!readOnly&&!emergency&&!request.assignedRingCentralPhoneNumber&&<RcUseThese line={rc?.lines.RINGCENTRAL} onUse={useThese}/>}{task.key==='GOOGLE_WORKSPACE'&&!closed&&!readOnly&&<GoogleActionButtons<ItDetail> check={google} kind="setup" requestId={request.id} version={request.version} lastOpen={tasks.filter(item=>item.key!=='GOOGLE_WORKSPACE').every(item=>taskDone(item))} onSaved={setData}/>}{task.key==='DISPATCH_GROUP'&&!closed&&!readOnly&&<GoogleGroupButton<ItDetail> check={google} kind="setup" requestId={request.id} version={request.version} lastOpen={tasks.filter(item=>item.key!=='DISPATCH_GROUP').every(item=>taskDone(item))} onSaved={setData}/>}</>,
  extra:task.key==='BUSINESS_SOFTWARE'&&setupSeats?<>{setupSeats}{task.guide?<div className="mt-3"><TaskGuide guide={task.guide}/></div>:null}</>:task.guide?<TaskGuide guide={task.guide}/>:undefined,
  actionBelow:true,
  action:!closed&&!readOnly&&<Button id={`it-update-${task.key}`} variant="outline" size="sm" disabled={busy} onClick={()=>open(task)}>Update<span className="sr-only">: {task.label}</span></Button>};};
 // RingCentral, SMS and call recording are one group, and the company email with the Dispatch group (a Google group) another
 // (section 47); each shows where the first of its tasks falls in the checklist.
 const groupOf=(key:string)=>GROUPS.find(group=>group.keys.includes(key));
 const shown=tasks.filter(task=>!rcParts.includes(task));
 // Progress counts the rows on screen: the RingCentral step is done when it and its ticks are.
 const rowsDone=shown.filter(task=>taskDone({status:task.key==='RINGCENTRAL'&&rcParts.length?combined([task,...rcParts]):task.status})).length;
 const sections=shown.flatMap((task,index):{heading?:string;items:ItTask[]}[]=>{const group=groupOf(task.key);if(!group)return [{heading:undefined,items:[task]}];
  return shown.findIndex(item=>group.keys.includes(item.key))===index?[{heading:group.heading,items:shown.filter(item=>group.keys.includes(item.key))}]:[];});
 const supportSetup=request.purpose==='SUPPORT',hasTask=(key:string)=>tasks.some(task=>task.key===key);
 // Someone coming back (section 41: ItRestoreAfterUndoScreen, ItRehireSetupScreen): what IT restores rather than creates, and why.
 const returning=profile.returning??null,restoring=(request.restoreKeys?.length??0)>0;
 const emailWas=returning?.emailWas?{ARCHIVED:'archived',SUSPENDED:'suspended',DELETED:'deleted'}[returning.emailWas]:null;
 const activityTone=(event:ItDetail['activity'][number])=>event.event==='IT_ONBOARDING_COMPLETED'||event.metadata.newStatus==='COMPLETED'?'success' as const:event.metadata.newStatus==='BLOCKED'?'warning' as const:'neutral' as const;
 return <div className="space-y-6">
 <PageCrumb label={name}/>
 <div className="has-[>[role=status]:only-child:empty]:mb-0!"><TaskHeader title={name} badge={cancelled?<Badge label="Cancelled" tone="neutral"/>:<StatusBadge status={closed?'COMPLETED':request.status}/>}
  meta={returning?(returning.kind==='REHIRE'?[returning.firstDay&&<>First day back <ReturnDay day={returning.firstDay}/></>,`Rehired by ${returning.by}`]:[created&&<>Asked <LocalTime iso={created} format="date"/></>,'Active again']).filter(Boolean):[created&&<>{supportSetup?'Asked':'Request created'} <LocalTime iso={created} format="date"/>{supportSetup&&request.requestedByName?` by ${request.requestedByName}`:''}</>,supportSetup?[profile.assists,profile.mcName||'No MC yet',profile.teamLead].filter(Boolean).join(' · '):`${profile.mcName} · ${profile.teamLead} · ${profile.jobTitle}`,request.firstDay&&<>First day <ReturnDay day={request.firstDay}/></>].filter(Boolean)}
  action={!closed&&<div className="flex flex-wrap items-start gap-2">{!readOnly&&!emergency&&checkNow.button}<Button variant="outline" disabled={busy} onClick={()=>void refresh()}><RefreshCw aria-hidden="true" className="size-4"/>{pending==='refresh'?'Refreshing…':'Refresh'}</Button></div>}/>{checkNow.status}</div>
 <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start">
  <div className="min-w-0 space-y-6">
   {returning&&!closed&&(returning.kind==='UNDO'?<Alert tone="info" title={<>Leaving undone by {returning.by}{created?<> on <LocalTime iso={created} format="date"/></>:null}</>}><p>{name} didn’t leave after all. Give back what was removed{returning.leftOn?<> after <ReturnDay day={returning.leftOn}/></>:null}.</p></Alert>
    :<Alert tone="info" title={restoring?'Rehired: restore, don’t create':'Rehired: set them up again'}><p>{name} worked here{returning.leftOn?<> until <ReturnDay day={returning.leftOn}/></>:' before'}. {restoring?'Each step that says Restore brings back what they had':'Their old accounts can’t come back, so create what’s listed'}{emailWas&&request.restoreKeys?.includes('GOOGLE_WORKSPACE')?`; their email is ${emailWas}`:''}.{returning.notClosed?.length?` IT was never asked to close their ${returning.notClosed.map(kind=>kind==='EMAIL'?'email':'RingCentral user').join(' or ')} when they left, so check ${returning.notClosed.length>1?'each is':'it’s'} still theirs and wasn’t changed outside the workspace.`:''}</p></Alert>)}
   {request.formerName&&!closed&&<Alert tone="info" title={`New name: ${name}`}><p>Set their new accounts up for {name}. Their earlier name was {request.formerName}.</p></Alert>}
   {supportSetup&&request.note&&<Alert tone="info" title={`Note from ${request.requestedByName??'the manager'}`}><p className="whitespace-pre-line">{request.note}</p></Alert>}
   {cancelled?<Alert tone="info" title="Setup cancelled"><p>{supportSetup?'They':'The dispatcher'} left on <LocalTime iso={request.cancelledAt} format="date"/> before setup finished. Remove anything already created on their removal checklist in <Link href="/it/tasks?view=removal" className="text-primary underline-offset-4 hover:underline">IT tasks</Link>.</p></Alert>
    :closed?<Alert tone="success" title="Setup complete"><p>Finished <LocalTime iso={request.completedAt}/>. The manager was notified and this checklist is read-only.</p></Alert>
    :blocked.length>0&&<Alert tone="warning" title={blocked.length===1?'1 task is blocked':`${blocked.length} tasks are blocked`}><ul className="space-y-1">{blocked.map(task=><li key={task.key}><span className="font-medium">{task.label}:</span> {task.notes}</li>)}</ul></Alert>}
   <GoogleCheckAlerts check={google}/>
   <RcCheckAlerts check={rc} compare={!readOnly&&!emergency}/>
   {/* Section 71 part B: someone back whose mail a forwarding rule still sends away. */}
   {/* Section 71 part B, slice 3 (GoogleRestoreFilesMovedScreen): their files went to the manager before a deletion; Google can't reverse it. */}
   {data.removalFollowUps?.moved&&!closed&&<Alert tone="warning" title={`Their Drive files ${data.removalFollowUps.moved.running?'are being moved':data.removalFollowUps.moved.partly?'may have been partly moved':'were moved'} to ${data.removalFollowUps.moved.to??'their manager'}`}><p>Move them back by hand: the account comes back with an empty Drive. Google can’t stop or reverse a transfer, so the files stay with {data.removalFollowUps.moved.to??'the manager'} until then.</p></Alert>}
   {data.removalFollowUps&&data.removalFollowUps.items.length>0&&<RemovalFollowUps removalId={data.removalFollowUps.removalId} initial={data.removalFollowUps.items} readOnly={readOnly} title="Follow-ups from their removal"/>}
   <Card>
    <CardHeader title="Setup checklist" description={closed?'Every task is finished.':'Finishing the last task completes setup and lets the manager know.'}
     actions={<Progress className="w-44" label="Progress" value={rowsDone} max={shown.length}/>}/>
    <div className="mt-3 border-t border-border">{sections.map((section,index)=><Checklist key={section.items[0].key} className={index>0?'border-t border-border':undefined} heading={section.heading} titleAs={section.heading?'h4':'h3'} items={section.items.map(toChecklist)}/>)}</div>
   </Card>
   {/* Section 84: with no Business software step on this checklist (a support's setup), the seats still show here. */}
   {!tasks.some(task=>task.key==='BUSINESS_SOFTWARE')&&seatRows.length>0&&<Card><CardHeader title="Load board seats" description="Not a step on this checklist. Check them anyway."/><CardBody><StepSeats seats={seatRows} memberHref={memberHref} moveHint/></CardBody></Card>}
   <Card><CardHeader title="Activity"/><CardBody><Timeline items={[...data.activity].reverse().map(event=>({id:event.id,tone:activityTone(event),title:event.event==='GOOGLE_ACTION'?googleActionTitle(event.metadata):event.event==='CO_DRIVER_NOTE'?`From the Co-driver, checked by ${String(event.metadata.checkedBy??'IT')} · ${TASK_NAMES[String(event.metadata.key)]??statusLabel(String(event.metadata.key))}`:`${statusLabel(event.event)}${event.metadata.key?` · ${TASK_NAMES[String(event.metadata.key)]??statusLabel(String(event.metadata.key))}`:''}`,meta:<LocalTime iso={event.createdAt}/>,body:event.event==='CO_DRIVER_NOTE'&&event.metadata.text?<p className="whitespace-pre-wrap">{String(event.metadata.text)}</p>:undefined}))}/></CardBody></Card>
  </div>
  <div data-task-rail className="min-w-0 space-y-6 xl:sticky xl:top-20 xl:-mx-1 xl:max-h-[calc(100dvh-6rem)] xl:overflow-y-auto xl:overscroll-contain xl:px-1 xl:pb-1">
   <Card><CardHeader title="Profile"/><CardBody className="space-y-4">
    <div className="flex items-center gap-3">{request.profilePhoto?<PrivateImage src={`/api/backend/it/onboarding/${request.id}/photo`} alt="Profile photo" className="size-14 shrink-0 rounded-full border object-cover"/>:<Avatar name={name} size="lg"/>}
     <div className="min-w-0"><p className="truncate font-medium">{name}</p><p className="text-[13px] text-muted-foreground">Proposed display name</p></div></div>
    <DescriptionList layout="rows" items={[
     {label:'Legal name',value:[profile.legalFirstName,profile.legalLastName].filter(Boolean).join(' ')},
     {label:'Personal email',value:profile.personalEmail&&<><span className="block break-all">{profile.personalEmail}</span><span className="-ml-2.5 mt-1 block"><CopyButton text={profile.personalEmail} label="Copy email" size="sm" variant="ghost"/></span></>},
     {label:'Personal phone',value:profile.personalPhoneNumber,mono:true},
     ...(supportSetup||profile.assists?[{label:'Position',value:profile.assists??profile.jobTitle},{label:'MC',value:profile.mcName||null,emptyLabel:'No MC yet'},{label:'Team',value:profile.teamLead||null,emptyLabel:'Independent or none'}]
      :[{label:'MC',value:profile.mcName},{label:'Team lead',value:profile.teamLead},{label:'Job title',value:profile.jobTitle}]),
     // Recorded in the Google Workspace and RingCentral tasks; the manager sees these on the employee details.
     // A support's setup asks only for some: the others say so.
     {label:'Company email',value:request.companyEmail??(request.retiredCompanyEmail?<span className="break-all">{request.retiredCompanyEmail} <span className="text-muted-foreground">(replaced later)</span></span>:null),emptyLabel:hasTask('GOOGLE_WORKSPACE')?'Set in the Google Workspace task':'Not asked for'},
     {label:'RingCentral number',value:request.assignedRingCentralPhoneNumber??(request.retiredRingCentralNumber?<>{request.retiredRingCentralNumber} <span className="font-sans text-muted-foreground">(replaced later)</span></>:null),mono:true,emptyLabel:hasTask('RINGCENTRAL')?'Set in the RingCentral task':'Not asked for'},
     ...(request.ringCentralExtension?[{label:'Extension',value:request.ringCentralExtension,mono:true}]:[]),
     ...(request.datEmail?[{label:'DAT sign-in',value:<span className="break-all">{request.datEmail}</span>}]:[]),...(request.truckstopEmail?[{label:'Truckstop sign-in',value:<span className="break-all">{request.truckstopEmail}</span>}]:[]),
     ...(legacyPhone?[{label:'Older application work phone',value:<span className="flex flex-wrap items-center gap-2"><span className="font-mono text-[13px]">{profile.workPhoneNumber}</span><Badge label={request.workPhoneVerifiedAt?'Verified by IT':'Applicant provided'} tone={request.workPhoneVerifiedAt?'success':'neutral'}/></span>}]:[])]}/>
   </CardBody></Card>
   <p className="text-xs leading-5 text-muted-foreground">Checklist updates are records and send no messages. Only Create or Restore in Google changes the account, after you confirm. Don’t put passwords in notes.</p>
  </div>
 </div>
 {editing&&<Dialog open onClose={()=>setEditing(null)} title={`Update ${editing.label}`} description={[name,profile.mcName].filter(Boolean).join(' · ')} busy={pending==='task'} actions={<Button form="it-task-editor" type="submit">{pending==='task'?'Saving…':completing?'Complete onboarding':'Save task'}</Button>}>
 <form id="it-task-editor" onSubmit={update} className="space-y-4">
 {filled&&editing.key==='RINGCENTRAL'&&!taskError&&<Alert tone="info" title="Filled in from RingCentral"><p>Check the number and extension, then save. Nothing is recorded until you do.{filled.others.length>0&&` RingCentral also has ${filled.others.map(number=>phoneLabel(number)).join(', ')} on this user: change the number if it’s that one.`}</p></Alert>}
 {field&&<Input label={field.label} name="account" type={field.type} required={!allowed(taskStatus)||!!recorded(editing.key)} optional={allowed(taskStatus)&&!recorded(editing.key)} maxLength={field.max} value={account}
  onChange={event=>{setAccount(event.target.value);setFormerAsked(false);setFormerOk(false);if(!event.target.value.trim()&&!allowed(taskStatus))setTaskStatus(allowed(editing.status)?editing.status:'IN_PROGRESS');}}
  placeholder={field.placeholder} autoComplete="off" width="md" hint={field.hint??'The manager sees it on the employee details.'}/>}
 {editing.key==='RINGCENTRAL'&&<Input label="Extension" optional name="extension" inputMode="numeric" pattern="[0-9]{1,6}" maxLength={6} value={extension} onChange={event=>setExtension(event.target.value)} autoComplete="off" width="sm" hint="Digits only."/>}
 {editing.key==='RINGCENTRAL'&&legacyPhone&&<Checkbox name="verified" checked={verified} onChange={event=>setVerified(event.target.checked)} label={`I verified the older application work phone (${profile.workPhoneNumber}).`}/>}
 <Select label="Status" name="status" value={taskStatus} hint={field&&locked?`Enter the ${field.prompt} to mark it completed.`:undefined} onChange={event=>setTaskStatus(event.target.value as TaskOutcome)} width="sm"
  options={taskOutcomes.filter(status=>(status!=='NOT_NEEDED'||editing.optional)&&(!locked||allowed(status))).map(status=>({value:status,label:statusLabel(status)}))}/>
 {parts.length>0&&<fieldset className="grid gap-2"><legend className="mb-1 text-sm font-medium">Turned on</legend>
  {parts.map(part=><Checkbox key={part.key} name="turnedOn" value={part.key} label={RC_PARTS.find(item=>item.key===part.key)!.label} checked={turnedOn.includes(part.key)} disabled={locked} onChange={event=>setTurnedOn(list=>event.target.checked?[...list,part.key]:list.filter(key=>key!==part.key))}/>)}
  <p className="text-[13px] leading-5 text-muted-foreground">{locked?`Enter the RingCentral number first.`:`Completed needs ${parts.length>1?'both':'it'} ticked.`}</p></fieldset>}
 {editing.key==='BUSINESS_SOFTWARE'&&data.seats&&<SetupSeatsPicker seats={data.seats} accounts={loadBoardAccounts} rows={newSeats} onChange={setNewSeats} defaultEmail={request.companyEmail??''}/>}
 {editing.key==='BUSINESS_SOFTWARE'&&!data.seats&&<><div className="grid gap-4 sm:grid-cols-2"><Input label="DAT sign-in email" optional name="dat" type="email" maxLength={254} value={dat} onChange={event=>setDat(event.target.value)} autoComplete="off" width="full"/><Input label="Truckstop sign-in email" optional name="truckstop" type="email" maxLength={254} value={truckstop} onChange={event=>setTruckstop(event.target.value)} autoComplete="off" width="full"/></div>
  <p className="text-[13px] leading-5 text-muted-foreground">The email only. Never a password, here or in notes.</p></>}
 <Textarea label={taskStatus==='BLOCKED'?'Blocked reason':'Notes'} optional={taskStatus!=='BLOCKED'} name="notes" defaultValue={editing.notes} required={taskStatus==='BLOCKED'} maxLength={1000} hint="Visible to IT only. Don’t put passwords in notes."/>
  {data.drafts&&!readOnly&&<NoteDrafts checklist="SETUP" requestId={data.request.id} stepKey={editing.key}/>}
 {completing&&<div className="space-y-3 rounded-md bg-warning-background p-4 text-sm text-warning"><p className="font-semibold">This completes onboarding.</p><p>Every task will be completed or marked not needed. The checklist becomes read-only and the manager is notified. It needs the company email and RingCentral number recorded in their tasks.</p><Checkbox name="confirmCompletion" required label="I confirm setup is complete." className="text-foreground"/></div>}
 {formerAsked&&<Checkbox name="formerOk" checked={formerOk} onChange={event=>setFormerOk(event.target.checked)} label={`IT confirmed it’s ${profile.proposedDisplayName?.trim()?`${profile.proposedDisplayName.trim().split(' ')[0]}’s`:'theirs'} now`} description="Recorded on this setup’s activity."/>}
 <Notice message={taskError} error/><PendingHint pending={pending==='task'}/>{taskError&&!taskError.includes('already recorded for')&&<p className="text-sm text-muted-foreground">If someone else updated this request, close this dialog and refresh its status before trying again.</p>}</form>
 </Dialog>}

 </div>;
}

/**
 * Approved business software's load board seats (section 48: LbItSetupSoftwareScreen): what they hold now, and rows to add,
 * each an account from the list (with its MC) and the sign-in email. Saving adds them to their page; nothing is typed onto
 * "account not recorded" any more.
 */
function SetupSeatsPicker({seats,accounts,rows,onChange,defaultEmail}:{seats:SetupSeat[];accounts:LoadBoardAccount[];rows:{accountId:string;signInEmail:string}[];onChange:(rows:{accountId:string;signInEmail:string}[])=>void;defaultEmail:string}){
 const held=new Set(seats.map(seat=>seat.accountId));
 const set=(index:number,patch:Partial<{accountId:string;signInEmail:string}>)=>onChange(rows.map((row,at)=>at===index?{...row,...patch}:row));
 return <fieldset className="grid gap-3 rounded-md border border-border p-4"><legend className="px-1 text-sm font-medium">Load board seats</legend>
  {seats.length?<ul className="grid gap-1 text-sm">{seats.map(seat=><li key={seat.id}><span className="font-medium">{seat.account}</span><span className="text-muted-foreground"> · {[PROVIDER[seat.provider],seat.mc].filter(Boolean).join(' · ')}</span><span className="block break-all text-[13px] text-muted-foreground">{seat.signInEmail}{seat.status==='SUSPENDED'?' · suspended':''}</span></li>)}</ul>
   :<p className="text-[13px] text-muted-foreground">No load board seats yet.</p>}
  {rows.map((row,index)=>{const chosen=accounts.find(account=>account.id===row.accountId);return <div key={index}><div className="grid gap-3 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto] sm:items-end">
   <Select label="Account" name={`seat-account-${index}`} width="full" placeholder="Choose an account" value={row.accountId} onChange={event=>set(index,{accountId:event.target.value})}
    options={accounts.map(account=>({value:account.id,label:`${accountLabel(account)}${held.has(account.id)?' (they have one)':''}`}))}/>
   <Input label="Sign-in email" name={`seat-email-${index}`} type="email" maxLength={254} width="full" autoComplete="off" value={row.signInEmail} onChange={event=>set(index,{signInEmail:event.target.value})}/>
   <Button type="button" variant="ghost" size="sm" onClick={()=>onChange(rows.filter((_,at)=>at!==index))}>Remove<span className="sr-only"> seat {index+1}</span></Button>
  </div><SeatLines lines={[chosen?seatLine(chosen.name,chosen.pool,'ADD',row.signInEmail):null]}/></div>;})}
  <div><Button type="button" variant="outline" size="sm" disabled={!accounts.length} onClick={()=>onChange([...rows,{accountId:'',signInEmail:defaultEmail}])}>Add a seat</Button></div>
  <p className="text-[13px] leading-5 text-muted-foreground">{accounts.length?'Pick each account from the list. Saving adds the seats to their page. The email only, never a password.':'No load board accounts are listed yet. Add them in Lists › Load board accounts.'}</p>
 </fieldset>;
}
