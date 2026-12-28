import { TaskWindow } from '@/components/task-window';
/** Section 95: every task in this group opens in one window over the page it was opened from. */
export default function Layout({ children }: { children: React.ReactNode }) { return <TaskWindow>{children}</TaskWindow>; }
