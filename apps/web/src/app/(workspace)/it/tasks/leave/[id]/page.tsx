import { notFound } from 'next/navigation';
import { ItReadOnly, readsItOnly } from '@/features/it/read-only';
import { apiRequest, requirePage } from '@/lib/auth';
import { googleCheckFor } from '@/features/google/load';
import { rcCheckFor } from '@/features/ringcentral/load';
import { itLeaveSchema, readResponse } from '@/lib/api-schemas';
import { ItLeave } from '@/features/it/leave';
import type { LeaveDetail } from '@/features/it/types';
export const metadata={title:'Leave'};
export default async function Page({params}:{params:Promise<{id:string}>}){
 const identity=await requirePage('it');const {id}=await params;if(!/^[0-9a-f-]{36}$/.test(id))notFound();
 // What Google says (section 71) and RingCentral says (section 85) is asked for alongside the checklist.
 const google=googleCheckFor('leave',id),rc=rcCheckFor('leave',id);
 const response=await apiRequest(`it/leave/${id}`);if(response.status===404)notFound();if(!response.ok)throw new Error('Unable to load the leave checklist');
 return <ItReadOnly on={readsItOnly(identity.user.role)}><ItLeave google={await google} rc={await rc} emergency={!!identity.user.emergency} readOnly={readsItOnly(identity.user.role)} initial={await readResponse<LeaveDetail>(response,'IT leave checklist',itLeaveSchema)}/></ItReadOnly>;
}
