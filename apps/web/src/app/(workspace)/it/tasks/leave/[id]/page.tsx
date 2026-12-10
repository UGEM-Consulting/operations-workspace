import { notFound } from 'next/navigation';
import { ItReadOnly, readsItOnly } from '@/features/it/read-only';
import { apiRequest, requirePage } from '@/lib/auth';
import { googleCheckFor } from '@/features/google/load';
import { itLeaveSchema, readResponse } from '@/lib/api-schemas';
import { ItLeave } from '@/features/it/leave';
import type { LeaveDetail } from '@/features/it/types';
export const metadata={title:'Leave'};
export default async function Page({params}:{params:Promise<{id:string}>}){
 const identity=await requirePage('it');const {id}=await params;if(!/^[0-9a-f-]{36}$/.test(id))notFound();
 // What Google says (section 71) is asked for alongside the checklist.
 const google=googleCheckFor('leave',id);
 const response=await apiRequest(`it/leave/${id}`);if(response.status===404)notFound();if(!response.ok)throw new Error('Unable to load the leave checklist');
 return <ItReadOnly on={readsItOnly(identity.user.role)}><ItLeave google={await google} readOnly={readsItOnly(identity.user.role)} initial={await readResponse<LeaveDetail>(response,'IT leave checklist',itLeaveSchema)}/></ItReadOnly>;
}
