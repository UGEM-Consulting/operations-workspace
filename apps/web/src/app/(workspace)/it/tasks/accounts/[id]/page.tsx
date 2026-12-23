import { notFound } from 'next/navigation';
import { ItReadOnly, readsItOnly } from '@/features/it/read-only';
import { apiRequest, requirePage } from '@/lib/auth';
import { itAccountRequestSchema, readResponse } from '@/lib/api-schemas';
import { googleCheckFor } from '@/features/google/load';
import { ItAccountRequestView, type AccountRequestDetail } from '@/features/it/accounts';
export const metadata={title:'Company accounts'};
/** IT's checklist for a request about company accounts (section 33). */
export default async function Page({params}:{params:Promise<{id:string}>}){
 const identity=await requirePage('it');const {id}=await params;if(!/^[0-9a-f-]{36}$/.test(id))notFound();
 const [response,google]=await Promise.all([apiRequest(`it/accounts/${id}`),googleCheckFor('account',id)]);if(response.status===404)notFound();if(!response.ok)throw new Error('Unable to load the request');
 return <ItReadOnly on={readsItOnly(identity.user.role)}><ItAccountRequestView google={google} emergency={!!identity.user.emergency} readOnly={readsItOnly(identity.user.role)} initial={await readResponse<AccountRequestDetail>(response,'IT account request',itAccountRequestSchema)}/></ItReadOnly>;
}
