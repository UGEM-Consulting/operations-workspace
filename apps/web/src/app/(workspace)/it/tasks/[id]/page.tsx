import { notFound } from 'next/navigation';
import { setupTask } from '@/features/it/task-pages';
export const metadata = { title: 'IT request' };
/** The task as a full page: from a link elsewhere, a new tab or a refresh. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return await setupTask((await params).id) ?? notFound();
}
