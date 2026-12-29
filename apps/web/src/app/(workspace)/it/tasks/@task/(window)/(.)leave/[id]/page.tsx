import { TaskWindowGone } from '@/components/task-window';
import { leaveTask } from '@/features/it/task-pages';
export const metadata = { title: 'Leave' };
/** The same task opened from IT tasks: in the window. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return await leaveTask((await params).id) ?? <TaskWindowGone />;
}
