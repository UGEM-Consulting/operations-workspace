import { notFound } from 'next/navigation';
import { apiRequest, requirePage } from '@/lib/auth';
import { helpTicketSchema, readResponse, type HelpTicket } from '@/lib/api-schemas';
import { HelpTicketPage } from '@/features/it/help-ticket';
export const metadata = { title: 'Help request' };

/** Section 69: one IT help request from Telegram. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requirePage('it');
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const response = await apiRequest(`it/help/${id}`);
  if (response.status === 404) notFound();
  if (!response.ok) throw new Error('Unable to load the help request');
  return <HelpTicketPage data={await readResponse<HelpTicket>(response, 'Help request', helpTicketSchema)} />;
}
