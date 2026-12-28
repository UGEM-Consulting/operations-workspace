import { TaskWindowGone } from '@/components/task-window';
import { accountTask } from '@/features/it/task-pages';
export const metadata = { title: 'Company accounts' };
/** The same task opened from IT tasks: in the window. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return await accountTask((await params).id) ?? <TaskWindowGone />;
}
