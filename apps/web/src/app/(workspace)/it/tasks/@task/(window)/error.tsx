'use client';
import { RouteError } from '@/components/route-error';
import { TaskHeader } from '@/components/task-window';
export default function TaskWindowError({ retry }: { error: unknown; retry: () => void }) {
  return <><TaskHeader title="IT task" /><RouteError retry={retry} title="The task couldn’t load" /></>;
}
