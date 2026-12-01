import { notFound } from 'next/navigation';
import { apiRequest, requirePage } from '@/lib/auth';
import { readResponse, seatRequestDetailSchema } from '@/lib/api-schemas';
import { SeatRequestView, type SeatRequestDetail } from '@/features/it/seat-request';
export const metadata={title:'Load board seat'};
/** IT's task for a load board seat request (section 48: LbItTaskScreen). */
export default async function Page({params}:{params:Promise<{id:string}>}){
 await requirePage('it');const {id}=await params;if(!/^[0-9a-f-]{36}$/.test(id))notFound();
 const response=await apiRequest(`load-board-requests/${id}`);if(response.status===404)notFound();if(!response.ok)throw new Error('Unable to load the request');
 return <SeatRequestView data={await readResponse<SeatRequestDetail>(response,'load board seat request',seatRequestDetailSchema)}/>;
}
