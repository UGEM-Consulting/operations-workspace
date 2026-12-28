import { notFound } from 'next/navigation';
import { seatTask } from '@/features/it/task-pages';
export const metadata = { title: 'Load board seat' };
/** The task as a full page: from a link elsewhere, a new tab or a refresh. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return await seatTask((await params).id) ?? notFound();
}
