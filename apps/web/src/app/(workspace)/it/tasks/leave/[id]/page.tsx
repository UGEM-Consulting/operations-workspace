import { notFound } from 'next/navigation';
import { leaveTask } from '@/features/it/task-pages';
export const metadata = { title: 'Leave' };
/** The task as a full page: from a link elsewhere, a new tab or a refresh. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return await leaveTask((await params).id) ?? notFound();
}
