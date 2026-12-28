import { notFound } from 'next/navigation';
import { helpTask } from '@/features/it/task-pages';
export const metadata = { title: 'Help request' };
/** The task as a full page: from a link elsewhere, a new tab or a refresh. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return await helpTask((await params).id) ?? notFound();
}
