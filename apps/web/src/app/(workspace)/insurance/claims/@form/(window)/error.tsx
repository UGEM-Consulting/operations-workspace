'use client';
import { RouteError } from '@/components/route-error';
import { TaskHeader, WindowFoot } from '@/components/task-window';
export default function ClaimWindowError({ retry }: { error: unknown; retry: () => void }) {
  return <><TaskHeader noTask title="New claim" /><RouteError retry={retry} title="This form could not load" /><WindowFoot closeLabel="Close" /></>;
}
