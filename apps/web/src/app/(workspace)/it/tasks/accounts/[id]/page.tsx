import { notFound } from 'next/navigation';
import { accountTask } from '@/features/it/task-pages';
export const metadata = { title: 'Company accounts' };
/** The task as a full page: from a link elsewhere, a new tab or a refresh. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return await accountTask((await params).id) ?? notFound();
}
