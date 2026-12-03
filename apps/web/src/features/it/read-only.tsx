import type { ReactNode } from 'react';
import { Alert } from '@/components/ui/alert';

/** The GM (section 51) reads IT tasks and their checklists; IT and administrators change them. The API refuses changes too. */
export const readsItOnly = (role: string) => role === 'GENERAL_MANAGER';

/** The note above a checklist shown read-only. The checklist itself hides its Update and decision buttons (its readOnly prop); Refresh, links and viewers still work. */
export function ItReadOnly({ on, children }: { on: boolean; children: ReactNode }) {
  if (!on) return <>{children}</>;
  return <div className="space-y-4">
    <Alert tone="info" title="View only">IT keeps this checklist. You can read it; IT records the changes.</Alert>
    {children}
  </div>;
}
