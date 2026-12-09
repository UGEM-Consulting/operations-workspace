import type { ReactNode } from 'react';
import { Alert } from '@/components/ui/alert';

/** The GM (section 51) reads IT tasks and their checklists; IT and administrators change them. The API refuses changes too. */
export const readsItOnly = (role: string) => role === 'GENERAL_MANAGER';

/** The View only note: about one checklist, or (list) the IT tasks list. */
export function ItReadOnlyNote({ list = false }: { list?: boolean }) {
  return <Alert tone="info" title="View only">{list ? 'IT keeps these checklists. You can read them; IT records the changes.' : 'IT keeps this checklist. You can read it; IT records the changes.'}</Alert>;
}

/** The note above a checklist shown read-only. The checklist itself hides its Update and decision buttons (its readOnly prop); Refresh, links and viewers still work. */
export function ItReadOnly({ on, children }: { on: boolean; children: ReactNode }) {
  if (!on) return <>{children}</>;
  return <div className="space-y-4">
    <ItReadOnlyNote />
    {children}
  </div>;
}
