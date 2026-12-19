import Link from 'next/link';
import { apiRequest, requirePage } from '@/lib/auth';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Table } from '@/components/ui/table';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState, Progress } from '@/components/ui/feedback';
import { Alert } from '@/components/ui/alert';
import { FilterBar } from '@/components/ui/filter-bar';
import { LocalTime } from '@/components/ui/local-time';
import { itTasksSchema, readResponse } from '@/lib/api-schemas';
import { IT_TASK_DEFAULTS, middayIso, queueHref } from '@/lib/navigation';
import { FilterChips, rangeLabel, readRange } from '@/features/reports/list-filter';
import { Person } from '@/components/ui/avatar';
import { Badge, StatusBadge } from '@/components/ui/status-badge';
import { PageHeader, StatCard } from '@/components/workspace-ui';
import type { ItTasks } from '@/features/it/types';
import { SignInTaskButton } from '@/features/it/sign-in-task';
import { ItReadOnlyNote, readsItOnly } from '@/features/it/read-only';
import { waitingLabel } from '@/features/it/waiting';
import { HELP_KIND as HELP_KIND_LABEL, HelpBoard, NewHelpRequest } from '@/features/it/help-actions';
import { PossibleRequests } from '@/features/it/help-possible';
import { helpPossibleSchema, type HelpPossible } from '@/lib/api-schemas';
// Section 73: where a help request came from and how it closed, as Reports' help numbers name them.
const HELP_SOURCE:Record<string,string>={FORWARD:'Forwarded',MANUAL:'Added by IT',GROUP:'/it in a group',MENTION:'Mentioning or tagging IT',PRIVATE:'Private chat',KEYWORD:'An IT word in a group',CODRIVER:'Co-driver for staff'};
const HELP_CLOSED:Record<string,string>={FIXED:'Fixed',AUTO:'Closed for no answer',NOT_IT:'Not IT’s',NOTHING:'Nothing for IT',MANAGER:'Ask your manager',OPEN:'Still open'};
/** Section 67: when an unfinished task is due, overdue ones in red (it/due.ts in the API decides the day). */
function DueCell({task}:{task:ItTasks['items'][number]}){
 const due=<LocalTime iso={middayIso(task.dueDay!)} format="date"/>;
 return <div className="space-y-1">{task.overdue?<Badge label={`Overdue ${task.overdueDays??1} day${task.overdueDays===1?'':'s'}`} tone="danger"/>:null}
  <div>{task.overdue?<>Was due {due}</>:<>Due {due}</>}</div>
  {(task.kind==='SETUP'||ACCOUNT_KINDS.includes(task.kind))&&typeof task.waitingDays==='number'?<div className="text-xs" title="Since IT was asked">{waitingLabel(task.waitingDays)}</div>:null}</div>;
}
export const metadata={title:'IT tasks'};
const VIEWS=['help','today','overdue','open','setup','signin','leave','accounts','seats','removal','scheduled','finished','all'];
// Company accounts (section 33): closing one at another company, or a move's new accounts.
const ACCOUNT_KINDS:readonly string[]=['CLOSE_ACCOUNT','MOVE_ACCOUNTS'];
// Leave (section 35): suspending accounts while someone is away, and restoring them.
const LEAVE_KINDS:readonly string[]=['SUSPEND','RESTORE'];
// A setup for someone coming back (section 41) says which: restoring access after an undone leaving, or a rehire.
// Section 69: a help request from Telegram, by what it's about.
const HELP_KIND:Record<string,string>={EMAIL:'Email',RINGCENTRAL:'RingCentral',LOAD_BOARD:'Load board',DEVICE:'Computer or phone',SIGN_IN:'Sign-in or password',OTHER:'Something else'};
const HELP_STATUS:Record<string,{label:string;tone:'warning'|'info'|'success'|'neutral'}>={WAITING_IT:{label:'Waiting for IT',tone:'warning'},WAITING_THEM:{label:'Waiting for them',tone:'info'},DONE:{label:'Done',tone:'success'},CLOSED:{label:'Closed',tone:'neutral'}};
const taskName=(kind:string,purpose?:string|null)=>kind==='HELP'?'Help request':kind==='SEAT'?'Load board seat':purpose==='RESTORE'?'Restore access':purpose==='REHIRE'?'Rehire setup':({REMOVAL:'Removal',SIGN_IN:'Sign-in',SUSPEND:'Suspend',RESTORE:'Restore',CLOSE_ACCOUNT:'Close account',MOVE_ACCOUNTS:'New accounts'} as Record<string,string>)[kind]??'Setup';
// A load board seat request (section 48) opens its own page.
const taskHref=(task:{kind:string;id:string})=>task.kind==='HELP'?`/it/tasks/help/${task.id}`:task.kind==='SEAT'?`/it/tasks/seats/${task.id}`:task.kind==='REMOVAL'?`/it/tasks/removals/${task.id}`:LEAVE_KINDS.includes(task.kind)?`/it/tasks/leave/${task.id}`:ACCOUNT_KINDS.includes(task.kind)?`/it/tasks/accounts/${task.id}`:`/it/tasks/${task.id}`;
// What a team lead sign-in's dialog needs from its row.
const signInTask=(task:ItTasks['items'][number])=>({id:task.id,signIn:(task.signIn==='TURN_ON'||task.signIn==='TURN_OFF'?task.signIn:'CREATE') as 'CREATE'|'TURN_ON'|'TURN_OFF',name:task.name??'Dispatcher',email:task.email,team:task.team??null,mc:task.mc});
/**
 * IT tasks: accounts to set up for new dispatchers and to remove when someone leaves, in one list. Removals that are due
 * come first, removals not due yet last. Each row opens its checklist.
 */
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const identity=await requirePage('it');const params=await searchParams;
 // The GM reads IT tasks (section 51); only IT and administrators act on them.
 const signInButton=(task:ItTasks['items'][number])=>readsItOnly(identity.user.role)?<span className="text-muted-foreground">Waiting for IT</span>:<SignInTaskButton task={signInTask(task)}/>;
 const filters=Object.fromEntries(Object.entries({...IT_TASK_DEFAULTS,page:'1'}).map(([key,value])=>[key,typeof params[key]==='string'?params[key].slice(0,100):value]));
 if(!VIEWS.includes(filters.view))filters.view=IT_TASK_DEFAULTS.view;
 filters.finished=readRange(filters.finished);if(!['','SETUP','REMOVAL'].includes(filters.kind))filters.kind='';if(filters.late!=='1')filters.late='';
 filters.opened=readRange(filters.opened);if(filters.helpKind&&filters.helpKind!=='NONE'&&!HELP_KIND_LABEL[filters.helpKind])filters.helpKind='';
 if(!HELP_SOURCE[filters.helpSource])filters.helpSource='';if(!HELP_CLOSED[filters.helpClosed])filters.helpClosed='';
 // The board is the default; a link asking for a list-only view (a tab, or a report's finished, kind or late filter) opens the list unless it names the board.
 const listOnly=filters.view!==IT_TASK_DEFAULTS.view||!!filters.finished||!!filters.kind||!!filters.late;
 if(filters.layout!=='list'&&filters.layout!=='board')filters.layout='board';if(params.layout!=='board'&&listOnly)filters.layout='list';if(!['help','overdue'].includes(filters.only))filters.only='';
 // The board (section 73) shows every card at once, in its own view; layout and only stay on the page.
 const board=filters.layout==='board';
 const asked=Object.fromEntries(Object.entries(filters).filter(([key,value])=>value!==''&&key!=='layout'&&key!=='only'&&!(board&&key==='page')));
 const query=new URLSearchParams({...asked,...(board?{view:'board'}:{}),pageSize:board?'200':'20',signIns:'1',leave:'1',accounts:'1',seats:'1',help:'1'});let response=await apiRequest(`it/tasks?${query}`);
 // An older API refuses signIns or leave, so the page asks again without them (no Sign-ins or Leave rows) until the API is updated.
 if(response.status===400){query.delete('signIns');query.delete('leave');query.delete('accounts');query.delete('seats');query.delete('help');if(['signin','leave','accounts','seats','help'].includes(filters.view)||board)query.set('view',IT_TASK_DEFAULTS.view);if(board){query.set('pageSize','20');for(const key of ['opened','helpKind','helpSource','helpClosed'])query.delete(key);}const older=await apiRequest(`it/tasks?${query}`);if(older.ok){response=older;filters.view=query.get('view')??IT_TASK_DEFAULTS.view;filters.layout='list';}}
 // A read-only reader (the GM) gets neutral wording and the View only note the checklists show.
 const readOnly=readsItOnly(identity.user.role);
 const layoutHref=(layout:string,only='')=>queueHref('/it/tasks',filters,{layout,only,page:'1'});
 const layoutSwitch=<nav aria-label="Show IT tasks as" className="inline-flex rounded-md border border-border p-0.5 text-sm">
  {[['list','List'],['board','Board']].map(([key,label])=><Link key={key} href={layoutHref(key)} aria-current={filters.layout===key?'page':undefined}
   className={`rounded px-3 py-1 ${filters.layout===key?'bg-muted font-medium':'text-muted-foreground hover:text-foreground'}`}>{label}</Link>)}</nav>;
 const header=<><PageHeader title="IT tasks" action={<div className="flex flex-wrap items-center gap-2">{layoutSwitch}<Button asChild variant="outline"><Link href="/it/guides">IT guides</Link></Button>{readOnly?null:<NewHelpRequest/>}</div>} description={board?'Every IT task on one board. Help requests can be moved; checklists move as their tasks are done.':readOnly?'Accounts IT sets up, suspends, restores and removes. These checklists track IT’s work; they don’t change accounts.':'Accounts to set up, suspend, restore and remove. This checklist tracks your work; only its Google buttons change an account, and only when you press one.'} />{readOnly&&<ItReadOnlyNote list/>}</>;
 if(response.status===400)return <div className="space-y-6">{header}<Alert tone="warning" title="These filters cannot be used" action={<Button asChild variant="outline" size="sm"><Link href="/it/tasks">Reset filters</Link></Button>}><p>Check the search length and page number.</p></Alert></div>;
 if(!response.ok)throw new Error('Unable to load IT tasks');const data=await readResponse<ItTasks>(response,'IT tasks',itTasksSchema);
 const {stats}=data,filtered=filters.search!==''||filters.view!==IT_TASK_DEFAULTS.view||!!filters.finished||!!filters.kind||!!filters.late||!!filters.opened||!!filters.helpKind||!!filters.helpSource||!!filters.helpClosed;
 const without=(...keys:string[])=>`/it/tasks?${new URLSearchParams(Object.entries({...filters,page:'1',...Object.fromEntries(keys.map(key=>[key,'']))}).filter(([key,value])=>value!==''&&IT_TASK_DEFAULTS[key]!==value&&!(key==='page'&&value==='1')))}`;
 const chips=[...(filters.finished?[{label:filters.kind==='SETUP'?'Setups finished':filters.kind==='REMOVAL'?'Removals finished':'Finished',value:rangeLabel(filters.finished),removeHref:without('finished','kind')}]:filters.kind?[{label:'Checklist',value:filters.kind==='SETUP'?'Setups':'Removals',removeHref:without('kind')}]:[]),
  ...(filters.late?[{label:'Removals',value:'finished after their day',removeHref:without('late')}]:[]),
  ...(filters.opened?[{label:'Help requests opened',value:rangeLabel(filters.opened),removeHref:without('opened')}]:[]),
  ...(filters.helpKind?[{label:'About',value:filters.helpKind==='NONE'?'Not sorted':HELP_KIND_LABEL[filters.helpKind],removeHref:without('helpKind')}]:[]),
  ...(filters.helpSource?[{label:'Came from',value:HELP_SOURCE[filters.helpSource],removeHref:without('helpSource')}]:[]),
  ...(filters.helpClosed?[{label:'Closed',value:HELP_CLOSED[filters.helpClosed],removeHref:without('helpClosed')}]:[])];
 const href=(view:string)=>queueHref('/it/tasks',filters,{view});
 // Section 74: possible requests from group messages, at the top of Help and the board. An older API answers 404 and none show.
 const possibleResponse=board||filters.view==='help'?await apiRequest('it/help-possible'):null;
 const possible=possibleResponse?.ok?await readResponse<HelpPossible>(possibleResponse,'Possible requests',helpPossibleSchema).catch(()=>null):null;
 if(board){
  const only=(task:ItTasks['items'][number],key:string)=>key==='help'?task.kind==='HELP':key==='overdue'?!!task.overdue&&!task.completedAt:true;
  const cards=data.items.filter(task=>only(task,filters.only)).map(task=>({...task,href:taskHref(task),label:taskName(task.kind,task.purpose)}));
  return <div className="space-y-6">{header}
   <Card className="space-y-3 p-4">
    <nav aria-label="Board filter" className="inline-flex flex-wrap rounded-md border border-border p-0.5 text-sm">
     {(['','help','overdue'] as const).map(key=><Link key={key} href={layoutHref('board',key)} aria-current={filters.only===key?'page':undefined}
      className={`rounded px-3 py-1 ${filters.only===key?'bg-muted font-medium':'text-muted-foreground hover:text-foreground'}`}>{key==='help'?'Only help requests':key==='overdue'?'Overdue':'Everything'} <span className="tabular-nums text-muted-foreground">{data.items.filter(task=>only(task,key)).length}</span></Link>)}</nav>
    <form method="get" action="/it/tasks" role="search"><input type="hidden" name="layout" value="board"/>{filters.only&&<input type="hidden" name="only" value={filters.only}/>}
     <label className="sr-only" htmlFor="board-search">Search name, ticket or email</label>
     <input id="board-search" name="search" defaultValue={filters.search} maxLength={100} placeholder="Search name, ticket or email" className="h-9 w-full max-w-72 rounded-md border border-border bg-background px-3 text-sm"/></form>
    <p className="text-[13px] text-muted-foreground">The Open tab’s tasks, help requests waiting for the person, and everything finished in the last 7 days. Scheduled removals stay in the list’s Scheduled tab.</p>
   </Card>
   {data.total>data.items.length&&<Alert tone="warning" title={`Showing ${data.items.length} of ${data.total}`}><p>The board shows the first 200 tasks, finished ones last. Search, or use the list for the rest.</p></Alert>}
   {possible&&<PossibleRequests data={possible}/>}
   <HelpBoard cards={cards} readOnly={readOnly}/>
  </div>;
 }
 return <div className="space-y-6">{header}
 <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
  {/* Section 67: due dates on every task. An older API sends no overdue count, and the earlier tiles show. */}
  {typeof stats.overdue==='number'?<>
   <StatCard label="Overdue" value={stats.overdue} detail={stats.oldestOverdue?<>Oldest due <LocalTime iso={middayIso(stats.oldestOverdue)} format="date"/></>:'Nothing overdue'} href={href('overdue')} tone="danger"/>
   <StatCard label="Due today" value={stats.dueToday??0} detail="Due by the end of today" href={href('today')} tone="warning"/>
  </>:<>
   <StatCard label="Removals due" value={stats.removalsDue} detail={stats.removalsDue?'Due today or earlier':'Nothing due'} href={href('removal')} tone="danger"/>
   <StatCard label="Setups waiting" value={stats.setupsWaiting} detail="Not started yet" href={href('setup')} tone="neutral"/>
  </>}
  <StatCard label="Blocked" value={stats.blocked} detail="Waiting on someone else" href={href('open')} tone="warning"/>
  <StatCard label="Scheduled removals" value={stats.scheduled} detail={stats.nextScheduled?<>Next: <LocalTime iso={middayIso(stats.nextScheduled)} format="date"/></>:'None coming up'} href={href('scheduled')} tone="info"/>
 </div>
 {possible&&<PossibleRequests data={possible}/>}
 <Card>
  <FilterBar path="/it/tasks" filters={filters} defaults={IT_TASK_DEFAULTS} statusKey="view" searchLabel="Search name, email or MC" statuses={[
   ...(typeof stats.help==='number'?[{key:'help',label:'Help',count:stats.help}]:[]),...(typeof stats.overdue==='number'?[{key:'overdue',label:'Overdue',count:stats.overdue},{key:'today',label:'Due today',count:stats.dueToday??0}]:[]),{key:'open',label:'Open',count:stats.open},{key:'setup',label:'Setup',count:stats.setup},{key:'signin',label:'Sign-ins',count:stats.signIns??0},...(stats.leave!==undefined?[{key:'leave',label:'Leave',count:stats.leave}]:[]),...(stats.accounts!==undefined?[{key:'accounts',label:'Accounts',count:stats.accounts as number}]:[]),...(stats.seats!==undefined?[{key:'seats',label:'Load board seats',count:stats.seats as number}]:[]),{key:'removal',label:'Removal',count:stats.removal},{key:'scheduled',label:'Scheduled',count:stats.scheduled},
   {key:'finished',label:'Finished',count:stats.finished},{key:'all',label:'All',count:stats.all}]}/>
  <FilterChips chips={chips}/>
  <Table caption="IT tasks" className="border-t border-border" rows={data.items} rowKey={task=>`${task.kind}-${task.id}`} columns={[
   {key:'person',label:'Person',primary:true,cell:task=>task.kind==='SIGN_IN'?<div className="space-y-2"><Person name={task.name??'Dispatcher'} secondary={task.signIn==='TURN_OFF'?'No longer a team lead':task.signIn==='TURN_ON'?`Team lead again${task.team?`, ${task.team}`:''}`:`New team lead${task.team?`, ${task.team}`:''}`}/>
    {/* Phones hide the Progress column, so the step's button sits under the name there. */}
    {!task.completedAt&&<div className="md:hidden">{signInButton(task)}</div>}</div>:<Link href={taskHref(task)} className="block rounded-sm hover:underline focus-visible:outline-2"><Person name={task.name??'Dispatcher'} secondary={task.kind==='HELP'?`${task.team??''}${task.signIn?` · ${HELP_KIND[task.signIn]??'Something else'}`:''}`:task.kind==='SEAT'?`${task.signIn==='MOVE'?'Move to ':task.signIn==='END'?'End ':''}${task.team??''}`:task.assists??task.email??undefined}/></Link>},
   {key:'kind',label:'Task',cell:task=>task.kind==='HELP'?(task.assists==='URGENT'?<Badge label="Urgent help request" tone="danger"/>:<Badge label="Help request" tone="info"/>):<Badge label={taskName(task.kind,task.purpose)} tone={task.kind==='REMOVAL'||task.signIn==='TURN_OFF'||task.signIn==='END'?'danger':task.kind==='SUSPEND'||task.kind==='CLOSE_ACCOUNT'?'warning':task.kind==='RESTORE'||task.purpose==='RESTORE'?'success':'info'}/>},
   // Snapshots keep what they said: a removal recorded before 2026-11-09 left the MC empty for Independent; later ones say No MC yet.
   {key:'mc',label:'MC',hideBelow:'lg',cell:task=>task.kind==='HELP'?<span className="text-muted-foreground">—</span>:task.mc??<span className="text-muted-foreground">Independent</span>},
   {key:'progress',label:'Progress',hideBelow:'md',cell:task=>task.kind==='HELP'?<span className="text-muted-foreground">{task.purpose==='TEAM'?'Team group':task.purpose==='PRIVATE'?'Private chat':'Department group'}</span>:task.kind==='SIGN_IN'?(task.completedAt?<span className="text-muted-foreground">Done</span>:signInButton(task)):task.kind==='SEAT'?null:<Progress compact className="w-40" label={`${taskName(task.kind)} for ${task.name??'dispatcher'}`} value={task.done} max={task.total}/>},
   {key:'status',label:'Status',cell:task=>task.kind==='HELP'&&task.outcome&&HELP_STATUS[task.outcome]?<Badge label={HELP_STATUS[task.outcome].label} tone={HELP_STATUS[task.outcome].tone}/>:task.scheduled?<Badge label="Scheduled" tone="info"/>:<StatusBadge status={task.status}/>},
   {key:'when',label:'Due or updated',nowrap:true,muted:true,cell:task=>!task.completedAt&&task.dueDay&&!task.scheduled?<DueCell task={task}/>:task.kind==='REMOVAL'&&!task.completedAt&&task.dueOn?<>{task.scheduled?'Remove':'Due'} <LocalTime iso={middayIso(task.dueOn)} format="date"/></>:LEAVE_KINDS.includes(task.kind)&&!task.completedAt&&task.dueOn?<>{task.kind==='SUSPEND'?'From':'Due'} <LocalTime iso={middayIso(task.dueOn)} format="date"/></>:task.completedAt?<>{task.kind==='SEAT'&&task.outcome==='CANT'?'Couldn’t do':'Finished'} <LocalTime iso={task.completedAt} format="date"/></>:task.kind==='SEAT'?<>Asked <LocalTime iso={task.createdAt??task.updatedAt} format="date"/>{task.assists?` by ${task.assists}`:''}</>:task.kind==='SIGN_IN'?<>Asked <LocalTime iso={task.updatedAt} format="date"/></>:(task.kind==='SETUP'||ACCOUNT_KINDS.includes(task.kind))&&typeof task.waitingDays==='number'?<span title="Since IT was asked">{waitingLabel(task.waitingDays)}</span>:<>Updated <LocalTime iso={task.updatedAt} format="date"/></>},
  ]} empty={<EmptyState compact title={filtered?'Nothing matches these filters':'Nothing waiting for IT'} description={filtered?'Try another view or search.':'Approvals add setups, new team leads add sign-ins, leave adds suspends and restores, and dispatchers who leave add removals here.'}/>}
  footer={data.total>0&&<Pagination label="IT task pages" page={data.page} pageCount={data.pageCount} pageSize={data.pageSize} total={data.total} href={page=>queueHref('/it/tasks',filters,{page:String(page)})}/>}/>
 </Card>
 <p className="text-xs text-muted-foreground">Checklist updates are records. Only the Google buttons on a setup or removal change an account in Google (the main company’s, or a connected MC’s), each after you confirm; everything else stays by hand.</p></div>;
}
