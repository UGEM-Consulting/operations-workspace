import { TaskWindowGone } from '@/components/task-window';
import { removalTask } from '@/features/it/task-pages';
export const metadata = { title: 'Remove access' };
/** The same task opened from IT tasks: in the window. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return await removalTask((await params).id) ?? <TaskWindowGone />;
}
