import { notFound } from 'next/navigation';
import { ItReadOnly, readsItOnly } from '@/features/it/read-only';
import { apiRequest, requirePage } from '@/lib/auth';
import { googleCheckFor } from '@/features/google/load';
import { rcCheckFor } from '@/features/ringcentral/load';
import { itDetailSchema, loadBoardAccountsSchema, readResponse } from '@/lib/api-schemas';
import { ItOnboarding } from '@/features/it/onboarding';
import type { ItDetail } from '@/features/it/types';
import type { LoadBoardAccount } from '@/features/load-boards/seats';
export const metadata={title:'IT request'};
export default async function Page({params}:{params:Promise<{id:string}>}){
 const identity=await requirePage('it');const {id}=await params;if(!/^[0-9a-f-]{36}$/.test(id))notFound();
 // What Google says (section 71) and RingCentral says (section 85) is asked for alongside the checklist.
 const google=googleCheckFor('setup',id),rc=rcCheckFor('setup',id);
 const response=await apiRequest(`it/onboarding/${id}`);if(response.status===404)notFound();if(!response.ok)throw new Error('Unable to load IT onboarding');
 // The load board accounts IT picks from in Approved business software (section 48).
 const accounts=await apiRequest('lists/load-board-accounts?status=ACTIVE');
 const loadBoardAccounts=accounts.ok?(await readResponse<{items:LoadBoardAccount[]}>(accounts,'load board accounts',loadBoardAccountsSchema).catch(()=>({items:[] as LoadBoardAccount[]}))).items.filter(item=>!item.placeholder&&!item.archived):[];
 return <ItReadOnly on={readsItOnly(identity.user.role)}><ItOnboarding google={await google} rc={await rc} emergency={!!identity.user.emergency} readOnly={readsItOnly(identity.user.role)} initial={await readResponse<ItDetail>(response,'IT onboarding request',itDetailSchema)} loadBoardAccounts={loadBoardAccounts}/></ItReadOnly>;
}
