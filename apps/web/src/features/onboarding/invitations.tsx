'use client';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { AlreadyHereTag } from './already-here';
import { Copy, Plus, SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Alert, Notice } from '@/components/ui/alert';
import { LocalTime } from '@/components/ui/local-time';
import { PendingHint } from '@/components/ui/pending-hint';
import { useToast } from '@/components/ui/toast';
import { Badge } from '@/components/ui/status-badge';
import { CopyButton } from '@/components/ui/copy-button';
import { Person } from '@/components/ui/avatar';
import { FilterBar } from '@/components/ui/filter-bar';
import { FilterChips, inDayRange, listHref, rangeLabel } from '@/features/reports/list-filter';
import { PageHeader } from '@/components/workspace-ui';
import { useUnsavedChanges } from '@/components/shell-context';
import { EmptyState } from '@/components/ui/feedback';
import { Checkbox, Input, Select,RadioGroup } from '@/components/ui/field';
import { Table } from '@/components/ui/table';
import { ApiError, errorMessage, mutate } from '@/lib/client-api';
import { INVITATION_DEFAULTS } from '@/lib/navigation';
import { Invitation, readApi, type DispatcherOption, type InvitationStop } from './types';
import { EmploymentPicker, type Employment, type EmploymentOptions } from './employment-picker';
import { supportName, supportWord, underMc } from '@/features/dispatch/types';
const NO_EMPLOYMENT: Employment = { mcName: '', teamLead: '', jobTitle: '' };
const PATH='/onboarding/invitations';
// Invitation states in the manager's words; the badges use the same labels as the tabs.
// Stopped (section 82) shows on top of Not opened and In progress while the link is unclaimed, and comes first.
const STATUSES=[['STOPPED','Stopped','warning'],['PENDING','Not opened','neutral'],['OPENED','In progress','info'],['COMPLETED','Sent','success'],['EXPIRED','Expired','neutral'],['REVOKED','Revoked','danger']] as const;
function InvitationBadge({status}:{status:string}){const [,label,tone]=STATUSES.find(([key])=>key===status)??[status,status,'neutral' as const];return <Badge label={label} tone={tone}/>;}
// Once sent (section 44): the decision, and the word before its date.
const DECISIONS={WAITING:['Waiting for review','info','Sent'],CHANGES_REQUESTED:['Changes requested','warning','Asked'],APPROVED:['Approved','success','Approved'],REJECTED:['Rejected','danger','Rejected']} as const;
// A status a newer API adds gets a neutral label, never a broken page.
const decision=(status:string)=>(DECISIONS as Record<string,readonly [string,'info'|'warning'|'success'|'danger'|'neutral',string]>)[status]??(['Sent','neutral','Sent'] as const);
const EXPIRY=[3,7,14,30];
const OPEN=['STOPPED','PENDING','OPENED'];
// Section 82 (HereNowInvitationsScreen): why a link was stopped, in one plain line with who matched, linked to their page.
const STATE_WORDS:Record<string,string>={ACTIVE:'Active',LEAVING:'Leaving',ON_LEAVE:'On leave',ONBOARDING:'Onboarding',LEFT:'Left'};
const positionWord=(member:{position:string;supportType:string})=>member.position==='DISPATCHER'?'dispatcher':member.supportType==='UPDATER'?'updater':'support';
const Who=({member,prefix=''}:{member:InvitationStop['member'];prefix?:string})=>member?<Link href={`/dispatch/dispatchers/${member.id}`} className="text-primary underline-offset-4 hover:underline">{prefix}{member.name}, {STATE_WORDS[member.state]??'Active'} {positionWord(member)}</Link>:<>someone whose record was deleted</>;
/** The lines under the applicant: an email stop (or Earlier stopped once claimed), then the latest phone stop or a let-through. */
function StopLine({row}:{row:Invitation}){
 const email=(row.stops??[]).filter(stop=>stop.on==='EMAIL'),phone=(row.stops??[]).filter(stop=>stop.on==='PHONE'),lines=[];
 if(email[0]){const more=new Set(email.map(item=>item.member?.id??'deleted')).size-1;
  lines.push(<p key="email" className="mt-1 text-sm">{row.consumedAt?<>Earlier stopped, <LocalTime iso={email[0].at} format="monthDay"/>: first verified an email of </>:<>Email already here, <LocalTime iso={email[0].at} format="monthDay"/>: </>}<Who member={email[0].member}/>{more>0?` and ${more} more`:''}</p>);}
 if(row.letThrough&&!row.phone?.open)lines.push(<p key="through" className="mt-1 text-sm">Let through by {row.letThrough.byYou?'you':row.letThrough.by??'a manager'}, <LocalTime iso={row.letThrough.at} format="monthDay"/>: <Who member={row.letThrough.member} prefix="not "/></p>);
 else if(phone[0]&&row.phone?.open)lines.push(<p key="phone" className="mt-1 text-sm">{row.phone.locked?<>{row.phone.numbers} phones stopped, Submit locked. The latest, </>:<>Phone already here, </>}<LocalTime iso={phone[0].at} format="monthDay"/>: <Who member={phone[0].member}/></p>);
 return lines.length?<>{lines}</>:null;
}
type ExpectedCheck={kind:'HERE_NOW';message:string;open:{id:string;name:string}}|{kind:'LEFT';title:string;message:string;open:{id:string;name:string}}|{kind:'NONE'};
const EMAIL_SHAPE=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Invitation links in the manager's scope (the most recent 200), filtered in the browser by the status and search in the URL.
 * Create invitation makes a seven-day link in one click; Create with options adds an expected email, another expiry
 * and, from the managed lists, the MC, team and job title to pre-fill (sent as the existing text fields).
 * The raw link is shown once, so leaving before copying it asks first.
 */
// managers: for an administrator, the other active managers who can be made responsible (designed as InvitationForManagerScreen).
export function Invitations({initial,filters,options=null,dispatchers=null,managers=null,me=''}:{initial:Invitation[];filters:Record<string,string>;options?:EmploymentOptions|null;dispatchers?:DispatcherOption[]|null;managers?:{id:string;name:string}[]|null;me?:string}) {
 const [rows,setRows]=useState(initial),[server,setServer]=useState(initial);
 // A filter change re-renders the page with a fresh list from the server; take it without an effect.
 if(server!==initial){setServer(initial);setRows(initial);}
 const toast=useToast();
 const [pending,setPending]=useState<'create'|'revoke'|null>(null),[error,setError]=useState('');
 const [url,setUrl]=useState(''),[linkId,setLinkId]=useState(''),[linkOpen,setLinkOpen]=useState(false),[copied,setCopied]=useState(false),[copyMessage,setCopyMessage]=useState('');
 const [revoking,setRevoking]=useState<Invitation|null>(null),[revokeError,setRevokeError]=useState('');
 // Section 82 slice 2 (HereNowLetThroughScreen): a phone stop let through for a different person, and Undo until they submit.
 const [letting,setLetting]=useState<Invitation|null>(null),[letError,setLetError]=useState('');
 async function letThrough(){if(!letting?.phone||pending)return;setPending('revoke');setLetError('');
  try{await mutate(`onboarding/invitations/${letting.id}/let-through`,'POST',{seenAt:letting.phone.latestAt});setLetting(null);toast({title:'They can send now',description:'Their phone was let through. You can undo it until they submit.'});await refreshRows();}
  catch(error){setLetError(errorMessage(error,'Unable to let them send.'));if(error instanceof ApiError&&error.kind==='conflict')await refreshRows();}finally{setPending(null);}}
 async function undoLetThrough(row:Invitation){if(pending)return;setPending('revoke');
  try{await mutate(`onboarding/invitations/${row.id}/undo-let-through`,'POST');toast({title:'Stop put back',description:'They can’t send with that phone until you let them again.'});}
  catch(error){toast({tone:'danger',title:'Not undone',description:errorMessage(error,'Unable to undo.')});}finally{setPending(null);await refreshRows();}}
 const [position,setPosition]=useState<'DISPATCHER'|'SUPPORT'|'UPDATER'>('DISPATCHER'),[supportsId,setSupportsId]=useState(''),[managerId,setManagerId]=useState('');
 const [assisting,setAssisting]=useState('DISPATCHER'),[supportsTeamId,setSupportsTeamId]=useState('');
 const mcName=(id:string)=>options?.mcs.find(mc=>mc.id===id)?.name;
 // Section 82 (HereNowExpectedEmailScreen, HereNowExpectedLeftScreen): the expected email is checked half a second after typing
 // stops, or when the field is left. Someone here now can't get a link; someone who left gets a note. An older API answers nothing.
 const [check,setCheck]=useState<{email:string;result:ExpectedCheck}|null>(null),checkTimer=useRef<ReturnType<typeof setTimeout>|null>(null),checking=useRef('');
 async function checkEmail(value:string){
  if(checkTimer.current)clearTimeout(checkTimer.current);
  const wanted=value.trim().toLowerCase();if(!EMAIL_SHAPE.test(wanted)){checking.current='';setCheck(null);return;}
  if(checking.current===wanted)return;checking.current=wanted;
  try{const result=await mutate<ExpectedCheck>('onboarding/invitations/expected-email','POST',{email:wanted});if(checking.current===wanted)setCheck({email:wanted,result});}catch{if(checking.current===wanted){checking.current='';setCheck(null);}}
 }
 function typeEmail(value:string){setEmail(value);if(checkTimer.current)clearTimeout(checkTimer.current);const wanted=value.trim().toLowerCase();if(check&&check.email!==wanted){setCheck(null);checking.current='';}checkTimer.current=setTimeout(()=>void checkEmail(value),500);}
 const [optionsOpen,setOptionsOpen]=useState(false),[employment,setEmployment]=useState<Employment>(NO_EMPLOYMENT),[email,setEmail]=useState(''),[days,setDays]=useState(7),[linkDays,setLinkDays]=useState(7);
 const shownCheck=check&&check.email===email.trim().toLowerCase()?check.result:null,refused=shownCheck?.kind==='HERE_NOW';
 // Closing the tab, links, Back and code that navigates all ask until the link is copied.
 useUnsavedChanges(!!url&&!copied,'Leave without copying the invitation link? It can’t be shown again.');
 async function refreshRows(){try{setRows(await readApi<Invitation[]>('onboarding/invitations'));}catch{setError('Your change was saved, but the list could not refresh. Reload the page to see the latest invitations.');}}
 async function create(withOptions:boolean) {
  if(pending)return;
  // The previous link has not been copied yet: show it again rather than replacing it.
  if(url&&!copied){setOptionsOpen(false);setLinkOpen(true);return;}
  const expiry=withOptions?days:7;
  setPending('create');setError('');
  try {
   // A support names the dispatcher or whole team they will assist and has no employment of their own; a dispatcher sends no position, as before.
   const support=withOptions&&position!=='DISPATCHER',wholeTeam=assisting==='TEAM';
   if(support&&!(wholeTeam?supportsTeamId:supportsId)){toast({tone:'danger',title:wholeTeam?'Choose a team':'Choose a dispatcher',description:`Pick the ${wholeTeam?'team':'dispatcher'} this ${supportWord({supportType:position})} will assist.`});setPending(null);return;}
   const assignments=support?{position:'SUPPORT',...(wholeTeam?{supportsTeamId}:{supportsMemberId:supportsId}),...(position==='UPDATER'?{supportType:'UPDATER'}:{})}:withOptions?Object.fromEntries(Object.entries(employment).filter(([,value])=>value)):{};
   // Only another manager is sent, so an older API (which refuses the field) still creates the administrator's own invitations.
   const result=await mutate<{id:string;url:string}>('onboarding/invitations','POST',{...(withOptions&&email.trim()?{email:email.trim()}:{}),...assignments,...(withOptions&&managerId?{managerId}:{}),expirationDays:expiry});
   setUrl(result.url);setLinkId(result.id);setLinkDays(expiry);setCopied(false);setCopyMessage('');setOptionsOpen(false);setEmail('');setCheck(null);checking.current='';setEmployment(NO_EMPLOYMENT);setPosition('DISPATCHER');setSupportsId('');setAssisting('DISPATCHER');setSupportsTeamId('');setManagerId('');setLinkOpen(true);
   await refreshRows();
  }catch(error){toast({tone:'danger',title:'Invitation not created',description:errorMessage(error,'Unable to create invitation.')});}finally{setPending(null);}
 }
 async function revoke(){if(!revoking||pending)return;setPending('revoke');setRevokeError('');try{await mutate(`onboarding/invitations/${revoking.id}/revoke`,'POST');
  // A revoked link is useless: drop it, so leaving no longer warns about copying it.
  if(revoking.id===linkId){setUrl('');setLinkId('');setLinkOpen(false);}
  setRevoking(null);toast({title:'Invitation revoked',description:'Its link can no longer be used.'});await refreshRows();}catch(error){setRevokeError(errorMessage(error,'Unable to revoke invitation.'));}finally{setPending(null);}}
 const search=filters.search.toLowerCase();
 const matches=(row:Invitation)=>`${row.sent?.name??''} ${row.email??''} ${row.expectedEmail??''} ${row.mcName??''} ${row.teamLead??''} ${row.applicationReference??''}`.toLowerCase().includes(search);
 // Made between two days, from Reports (section 62): the tabs count only those.
 const created=filters.created??'';
 // Stopped links first, then the newest (the server's order).
 const searched=rows.filter(row=>matches(row)&&inDayRange(row.createdAt,created)),visible=searched.filter(row=>filters.status==='ALL'||row.status===filters.status)
  .map((row,index)=>({row,index})).sort((a,b)=>Number(b.row.status==='STOPPED')-Number(a.row.status==='STOPPED')||a.index-b.index).map(({row})=>row);
 const filtered=filters.search!==''||filters.status!=='ALL'||created!=='';
 return <div className="space-y-6">
  <PageHeader title="Invitations" description="Create a private link for each applicant. Links aren’t emailed: send them yourself."
   action={<div className="flex flex-wrap gap-2"><Button variant="outline" disabled={!!pending} onClick={()=>url&&!copied?setLinkOpen(true):setOptionsOpen(true)}><SlidersHorizontal aria-hidden="true" className="size-4"/>Create with options</Button>
    <Button disabled={!!pending} onClick={()=>void create(false)}><Plus aria-hidden="true" className="size-4"/>{pending==='create'&&!optionsOpen?'Creating…':'Create invitation'}</Button></div>}/>
  <PendingHint pending={pending==='create'}/>
  {error&&<Alert tone="warning"><p>{error}</p></Alert>}
  {url&&!linkOpen&&<Alert tone={copied?'info':'warning'} title={copied?'Latest invitation link':'Your new link has not been copied'} action={<Button size="sm" variant="outline" onClick={()=>setLinkOpen(true)}>Show link</Button>}><p>It expires in {linkDays} days and can’t be shown again after you leave this page.</p></Alert>}
  <Card>
   <FilterBar path={PATH} filters={filters} defaults={INVITATION_DEFAULTS} searchLabel="Search name, email, MC or reference" statuses={[
    ...STATUSES.map(([key,label])=>({key,label,count:searched.filter(row=>row.status===key).length})),{key:'ALL',label:'All',count:searched.length}]}/>
   <FilterChips chips={created?[{label:'Created',value:rangeLabel(created),removeHref:listHref(PATH,Object.entries({...filters,created:''}).filter(([key,value])=>value!==''&&INVITATION_DEFAULTS[key]!==value))}]:[]}/>
   <Table caption="Invitations in your scope" className="border-t border-border" rows={visible} rowKey={row=>row.id} columns={[
    {key:'applicant',label:'Applicant',primary:true,cell:row=>row.consumedAt&&row.email?<div><Person name={row.sent?.name??row.email} secondary={row.sent?.name?row.email:'Verified email'} avatar={false}/>{row.alreadyHere&&<AlreadyHereTag match={row.alreadyHere}/>}<StopLine row={row}/></div>
     :<div><Person name={row.status==='PENDING'?'Not opened yet':'Not claimed yet'} secondary={row.expectedEmail?`For ${row.expectedEmail}`:'Anyone with the link'} avatar={false}/><StopLine row={row}/></div>},
    // Once they verify their email, the reference they return with, to copy and send them while they fill in the form (InvitationReferenceScreen).
    ...(rows.some(row=>row.applicationReference!==undefined)?[{key:'reference',label:'Application reference',hideBelow:'2xl' as const,cell:(row:Invitation)=>row.applicationReference
     ?<span className="inline-flex flex-wrap items-center gap-1"><Link href={`/onboarding/applications/${row.applicationReference}`} className="font-mono text-[13px] text-primary underline-offset-4 hover:underline" title={`Open the application ${row.applicationReference}`}>{row.applicationReference.slice(0,8)}…{row.applicationReference.slice(-4)}</Link>
      <CopyButton text={row.applicationReference} label="Copy" size="sm" variant="ghost" onCopied={()=>toast({title:'Reference copied',description:`They return with it and a code sent to ${row.email??'their verified email'}.`})}/></span>
     :OPEN.includes(row.status)?<span className="text-[13px] text-muted-foreground">After they verify their email</span>:<span className="text-muted-foreground">—</span>}]:[]),
    {key:'employment',label:'Employment',hideBelow:'xl',muted:true,cell:row=>(row.member??row).position==='SUPPORT'?`${supportName(row.member??row)} for ${row.supportsTeam?.name??row.supports?.name??'a dispatcher'}`:[row.jobTitle,row.mcName,row.teamLead].filter(Boolean).join(' · ')||(row.member?'Dispatcher':'Applicant provides')},
    {key:'status',label:'Status',cell:row=>row.sent&&row.status!=='STOPPED'?<Badge label={decision(row.sent.status)[0]} tone={decision(row.sent.status)[1]}/>:<InvitationBadge status={row.status}/>},
    {key:'created',label:'Created',nowrap:true,muted:true,hideBelow:'2xl' as const,cell:row=><LocalTime iso={row.createdAt} format="date"/>},
    {key:'expires',label:'Expires or decided',nowrap:true,muted:true,hideBelow:'md',cell:row=>row.sent?<>{decision(row.sent.status)[2]} <LocalTime iso={row.sent.at} format="date"/></>:row.status==='COMPLETED'?'Used':<LocalTime iso={row.expiresAt} format="date"/>},
    {key:'action',label:'Action',srOnly:true,action:true,align:'right',cell:row=><div className="flex flex-wrap justify-end gap-2">
     {row.phone?.open&&<Button variant="outline" size="sm" disabled={!!pending} onClick={()=>{setLetting(row);setLetError('');}}>{row.phone.locked?'Let the latest send…':'Let them send…'}</Button>}
     {!row.phone?.open&&row.letThrough?.undoable&&<Button variant="ghost" size="sm" disabled={!!pending} onClick={()=>void undoLetThrough(row)}>Undo<span className="sr-only"> let through</span></Button>}
     {OPEN.includes(row.status)&&<Button variant="ghost" size="sm" className="text-danger" disabled={!!pending} onClick={()=>{setRevoking(row);setRevokeError('');}}>Revoke<span className="sr-only"> invitation created <LocalTime iso={row.createdAt}/></span></Button>}</div>},
   ]} empty={filtered?<EmptyState compact title="No matching invitations" description="Try another status or search."/>
    :<EmptyState compact title="Create your first invitation" description="Each link lets one applicant verify their email and fill in their application." action={<Button disabled={!!pending} onClick={()=>void create(false)}><Plus aria-hidden="true" className="size-4"/>Create invitation</Button>}/>}
   footer={<p className="text-[13px] text-muted-foreground">{visible.length} invitation{visible.length===1?'':'s'} · the most recent 200 in your scope.</p>}/>
  </Card>
  {optionsOpen&&<Dialog open onClose={()=>setOptionsOpen(false)} busy={pending==='create'} title="Create an invitation" description="Every setting is optional. The applicant fills in everything else."
   actions={<Button type="submit" form="invitation-options" disabled={refused}>{pending==='create'?'Creating…':'Create invitation'}</Button>}>
   <form id="invitation-options" onSubmit={event=>{event.preventDefault();if(!refused)void create(true);}} className="space-y-4">
    {managers&&managers.length>0&&<Select id="invitation-manager" label="Responsible manager" name="managerId" value={managerId} onChange={event=>setManagerId(event.target.value)} width="md"
     options={[{value:'',label:`Me (${me||'you'})`},...managers.map(manager=>({value:manager.id,label:manager.name}))]}
     hint={managerId?`Shown to administrators only. ${managers.find(manager=>manager.id===managerId)?.name} reviews the application and gets the setup notice.`:'Shown to administrators only. The responsible manager reviews the application and gets the setup notice.'}/>}
    <Input label="Applicant’s personal email" optional name="expectedEmail" type="email" value={email} onChange={event=>typeEmail(event.target.value)} onBlur={event=>void checkEmail(event.target.value)} maxLength={254} placeholder="name@example.com" hint="If you add one, only that person can use the link. Otherwise the first applicant to verify their email claims it." error={shownCheck?.kind==='HERE_NOW'?shownCheck.message:undefined} width="full"/>
    {shownCheck?.kind==='HERE_NOW'&&<Button asChild size="sm" variant="outline" className="self-start"><Link href={`/dispatch/dispatchers/${shownCheck.open.id}`}>Open {shownCheck.open.name}’s page</Link></Button>}
    {shownCheck?.kind==='LEFT'&&<Alert tone="info" title={shownCheck.title}><p>{shownCheck.message}</p><p className="mt-2"><Link href={`/dispatch/dispatchers/${shownCheck.open.id}`} className="font-medium text-primary underline-offset-4 hover:underline">Open {shownCheck.open.name}’s page</Link></p></Alert>}
    {dispatchers&&<Select label="Position" name="position" value={position} onChange={event=>setPosition(event.target.value as 'DISPATCHER'|'SUPPORT'|'UPDATER')} width="full"
     options={[{value:'DISPATCHER',label:'Dispatcher'},{value:'SUPPORT',label:'Support'},{value:'UPDATER',label:'Updater'}]} hint={position==='DISPATCHER'?undefined:`${supportName({supportType:position})}s assist one dispatcher or a whole team. They skip the employment questions and need no IT setup.`}/>}
    {dispatchers&&position!=='DISPATCHER'&&options&&<RadioGroup name="assisting" label="They’ll assist" value={assisting} onChange={setAssisting} options={[{value:'DISPATCHER',label:'One dispatcher'},{value:'TEAM',label:'A whole team'}]}/>}
    {dispatchers&&position!=='DISPATCHER'&&options&&assisting==='TEAM'&&<Select label="Team" name="supportsTeamId" value={supportsTeamId} onChange={event=>setSupportsTeamId(event.target.value)} required placeholder="Choose a team" width="full"
     options={options.teams.map(team=>({value:team.id,label:[team.name,mcName(team.mcId)].filter(Boolean).join(' · ')}))} hint="You can confirm or change this at approval."/>}
    {dispatchers&&position!=='DISPATCHER'&&assisting!=='TEAM'&&<Select label="Dispatcher they assist" name="supportsMemberId" value={supportsId} onChange={event=>setSupportsId(event.target.value)} required placeholder="Choose a dispatcher" width="full"
     options={dispatchers.map(option=>({value:option.id,label:[option.name,option.mc??'No MC yet',underMc(option.mc)?option.team??'Independent':null].filter(Boolean).join(' · ')}))} hint={dispatchers.length?undefined:'There are no dispatcher records yet.'}/>}
    {options&&position==='DISPATCHER'&&<fieldset className="space-y-3 border-t border-border pt-4"><legend className="float-left mb-1 w-full text-sm font-medium">Employment</legend>
     <p className="text-[13px] leading-5 text-muted-foreground">Pre-fills the applicant’s answers. You confirm them again at approval.</p>
     <EmploymentPicker optional options={options} original={NO_EMPLOYMENT} onChange={setEmployment}/></fieldset>}
    <Select label="Expires after" name="expirationDays" value={String(days)} onChange={event=>setDays(Number(event.target.value))} width="sm" options={EXPIRY.map(value=>({value:String(value),label:`${value} days`}))}/>
   </form>
  </Dialog>}
  {linkOpen&&<Dialog open onClose={()=>setLinkOpen(false)} title="Invitation link ready" description={`Copy the link and send it to the applicant. It expires in ${linkDays} days, and you won’t see it again after you leave this page.`} protectChanges={false} closeLabel="Done">
   <div className="space-y-4"><Input label="Invitation link" name="invitationLink" autoComplete="off" value={url} readOnly onFocus={event=>event.currentTarget.select()} width="full"/>
    <Button onClick={async()=>{try{await navigator.clipboard.writeText(url);setCopied(true);setCopyMessage('Link copied. You can now share it privately.');}catch{setCopyMessage('Select the link above and copy it manually, then confirm below.');}}}><Copy aria-hidden="true" className="size-4"/>{copied?'Copy link again':'Copy link'}</Button>
    <p role="status" className="text-sm">{copyMessage}</p>{!copied&&<Checkbox label="I’ve copied the link" onChange={event=>setCopied(event.target.checked)}/>}</div>
  </Dialog>}
  {letting?.phone&&(()=>{const who=(letting.stops??[]).find(stop=>stop.on==='PHONE')?.member,name=who?.name??'someone here';
   return <Dialog open size="sm" onClose={()=>setLetting(null)} title="Let them send their application?" busy={pending==='revoke'} protectChanges={false}
    description={`${letting.email??'This applicant'} was stopped at Submit: their personal phone${letting.phone.number?`, ${letting.phone.number},`:''} belongs to ${name}${who?`, ${/^[AEIOU]/.test(STATE_WORDS[who.state]??'Active')?'an':'a'} ${STATE_WORDS[who.state]??'Active'} ${positionWord(who)}`:''}.`}
    actions={<Button onClick={()=>void letThrough()}>{pending==='revoke'?'Letting them send…':'Let them send'}</Button>}>
    <div className="space-y-3"><p className="text-sm">Only when this is someone else who shares the phone, for example family. If it’s {name.split(' ')[0]}, promote or correct their record instead of a second application.</p>
     <p className="text-sm text-muted-foreground">Your name and the time are kept on the invitation, and the review page shows them. You can undo it until they submit.</p><Notice message={letError} error/></div>
   </Dialog>;})()}
  {revoking&&<Dialog open size="sm" tone="danger" onClose={()=>setRevoking(null)} title="Revoke invitation?" description="This link will stop working. You will need to create a new invitation if the applicant still needs access." busy={pending==='revoke'} protectChanges={false} actions={<Button variant="destructive" onClick={()=>void revoke()}>{pending==='revoke'?'Revoking…':'Revoke invitation'}</Button>}>
   <div className="space-y-4"><p className="break-words font-medium">{revoking.expectedEmail??revoking.email??'Unclaimed invitation'}</p><p className="text-sm text-muted-foreground">Created <LocalTime iso={revoking.createdAt}/></p><p className="break-all text-xs text-muted-foreground">Reference: {revoking.id}</p><Notice message={revokeError} error/><PendingHint pending={pending==='revoke'}/></div>
  </Dialog>}
 </div>;
}
