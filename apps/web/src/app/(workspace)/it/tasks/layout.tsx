/** Section 95: a task opened from IT tasks, or from a task's own page, shows in a window over it (@task). */
export default function Layout({ children, task }: { children: React.ReactNode; task: React.ReactNode }) { return <>{children}{task}</>; }
