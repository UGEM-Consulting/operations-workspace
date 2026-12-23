import Link from 'next/link';
import { useId, type ReactNode } from 'react';
import { CircleCheck } from 'lucide-react';
import { Badge } from '@/components/ui/status-badge';

/** A load board seat as a checklist step shows it (section 84). */
export interface StepSeat {id:string;account:string;provider:'DAT'|'TRUCKSTOP';mc?:string|null;placeholder?:boolean|null;signInEmail:string;status:string;sharedWith:string[]}
export const PROVIDER_NAME:Record<StepSeat['provider'],string>={DAT:'DAT',TRUCKSTOP:'Truckstop'};
const names=(list:string[])=>list.length>1?`${list.slice(0,-1).join(', ')} and ${list[list.length-1]}`:list[0]??'';
export const sharedNames=names;

/**
 * The person's load board seats inside the Business software step of a setup, removal or leave checklist (section 84:
 * SeatsSetupStepScreen, SeatsRemovalStepScreen, SeatsLeaveStepScreen): the account, DAT or Truckstop and the MC, the sign-in,
 * who else uses it, and what the step offers for it: under the details (beside them on the widest screens, where the column
 * has room), the button full width on phones.
 */
export function StepSeats({seats,memberHref,moveHint=false,endedNote,sharedNote,caption,status,action}:{seats:StepSeat[];memberHref?:string|null;
 /** An open removal: which seats already ended when they left and still need a record (their access may still be open). */
 endedNote?:(seat:StepSeat)=>boolean;
 /** Without a link, say where an older sign-in moves to (setup and leave). */
 moveHint?:boolean;
 /** Words after "Also used by …" (a removal: ", who is staying"; a suspend: ": leave the sign-in as it is"). */
 sharedNote?:string;caption?:ReactNode;
 /** After a save (a removal): kept in the page while empty, so a screen reader announces it when it fills. */
 status?:string;action?:(seat:StepSeat)=>ReactNode}){
 const heading=useId();
 return <div className="mt-3">
  <p id={heading} className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Load board seats · {seats.length}</p>
  <ul aria-labelledby={heading} className="divide-y divide-border rounded-md border border-border bg-card">
   {seats.map(seat=>{const right=action?.(seat);return <li key={seat.id} className="flex flex-col gap-2 px-4 py-3 2xl:flex-row 2xl:items-center 2xl:justify-between 2xl:gap-4">
    <div className="min-w-0 2xl:flex-1">
     <span className="block text-sm font-semibold text-foreground">{seat.account}</span>
     <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">{[PROVIDER_NAME[seat.provider],seat.mc].filter(Boolean).join(' · ')}{seat.status==='SUSPENDED'&&<Badge label="Suspended" tone="warning"/>}</span>
     <span className="block break-all text-sm text-foreground">{seat.signInEmail}</span>
     {seat.sharedWith.length>0&&<span className="block text-xs text-muted-foreground">Also used by {names(seat.sharedWith)}{sharedNote??''}</span>}
     {endedNote?.(seat)&&<span className="block text-xs text-muted-foreground">Seat ended when they left. Their access may still be open.</span>}
     {seat.placeholder&&<span className="block text-xs text-muted-foreground">Recorded before the list{memberHref?<>. Move it to its real account on <Link className="text-foreground underline underline-offset-4" href={memberHref}>their page</Link>.</>:moveHint?'. Move it to its real account in Lists › Load board accounts.':null}</span>}
    </div>
    {right?<div className="min-w-0 2xl:max-w-60 2xl:shrink-0 2xl:text-right [&>button]:w-full sm:[&>button]:w-auto">{right}</div>:null}
   </li>;})}
  </ul>
  {caption&&<p className="mt-2 text-xs leading-5 text-muted-foreground">{caption}</p>}
  {status!==undefined&&<p role="status" className={`text-xs font-medium text-foreground${status?' mt-2':''}`}>{status}</p>}
 </div>;
}
/** The step with no seats recorded, and what to check by hand. */
export function NoSeats({children}:{children:ReactNode}){
 return <div className="mt-3 rounded-md border border-border px-4 py-3"><p className="text-sm font-semibold">No load board seats recorded</p><p className="text-xs leading-5 text-muted-foreground">{children}</p></div>;
}
/** What was done with a seat, on the right of its row; start keeps it under the text beside it, on the left. */
export function SeatDone({children,start=false}:{children:ReactNode;start?:boolean}){
 return <span className={`flex items-start gap-1 text-xs text-muted-foreground${start?'':' 2xl:justify-end'}`}><CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success"/><span>{children}</span></span>;
}
export function SeatNote({children}:{children:ReactNode}){
 return <span className="block text-xs text-muted-foreground">{children}</span>;
}
