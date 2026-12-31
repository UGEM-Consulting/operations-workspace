'use client';
import { useSearchParams } from 'next/navigation';
import { TaskWindow } from '@/components/task-window';
import { isReportId } from './types';
/** New claim's window (section 100): opened by its own address, it is over From Telegram when that names a report, else over Claims. */
export function ClaimWindow({ children }: { children: React.ReactNode }) {
  return <TaskWindow over={isReportId(useSearchParams().get('report')) ? '/insurance/claims/reports' : '/insurance/claims'}>{children}</TaskWindow>;
}
