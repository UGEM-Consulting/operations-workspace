import { TaskWindowGone } from '@/components/task-window';
import { setupTask } from '@/features/it/task-pages';
export const metadata = { title: 'IT request' };
/** The same task opened from IT tasks: in the window. Next can leave this folder's (.) mark on the id, so it's taken off. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return await setupTask((await params).id.replace(/^(\(\.\))+/, '')) ?? <TaskWindowGone />;
}
