import { TaskWindowGone } from '@/components/task-window';
import { seatTask } from '@/features/it/task-pages';
export const metadata = { title: 'Load board seat' };
/** The same task opened from IT tasks: in the window. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return await seatTask((await params).id) ?? <TaskWindowGone />;
}
