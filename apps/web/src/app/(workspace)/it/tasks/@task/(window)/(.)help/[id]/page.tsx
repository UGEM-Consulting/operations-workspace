import { TaskWindowGone } from '@/components/task-window';
import { helpTask } from '@/features/it/task-pages';
export const metadata = { title: 'Help request' };
/** The same task opened from IT tasks: in the window. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return await helpTask((await params).id) ?? <TaskWindowGone />;
}
