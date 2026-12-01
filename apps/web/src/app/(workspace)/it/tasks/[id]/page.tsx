import { notFound } from 'next/navigation';
import { apiRequest, requirePage } from '@/lib/auth';
import { itDetailSchema, loadBoardAccountsSchema, readResponse } from '@/lib/api-schemas';
import { ItOnboarding } from '@/features/it/onboarding';
import type { ItDetail } from '@/features/it/types';
import type { LoadBoardAccount } from '@/features/load-boards/seats';
export const metadata={title:'IT request'};
export default async function Page({params}:{params:Promise<{id:string}>}){
 await requirePage('it');const {id}=await params;if(!/^[0-9a-f-]{36}$/.test(id))notFound();
 const response=await apiRequest(`it/onboarding/${id}`);if(response.status===404)notFound();if(!response.ok)throw new Error('Unable to load IT onboarding');
 // The load board accounts IT picks from in Approved business software (section 48).
 const accounts=await apiRequest('lists/load-board-accounts?status=ACTIVE');
 const loadBoardAccounts=accounts.ok?(await readResponse<{items:LoadBoardAccount[]}>(accounts,'load board accounts',loadBoardAccountsSchema).catch(()=>({items:[] as LoadBoardAccount[]}))).items.filter(item=>!item.placeholder&&!item.archived):[];
 return <ItOnboarding initial={await readResponse<ItDetail>(response,'IT onboarding request',itDetailSchema)} loadBoardAccounts={loadBoardAccounts}/>;
}
