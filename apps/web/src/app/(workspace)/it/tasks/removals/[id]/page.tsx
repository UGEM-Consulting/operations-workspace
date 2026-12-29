import { notFound } from 'next/navigation';
import { removalTask } from '@/features/it/task-pages';
export const metadata = { title: 'Remove access' };
/** The task as a full page: from a link elsewhere, a new tab or a refresh. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return await removalTask((await params).id) ?? notFound();
}
