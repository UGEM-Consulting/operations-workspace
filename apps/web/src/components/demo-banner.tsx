'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { DEMO_ROLE_CHOICES } from '@/lib/demo-roles';
/**
 * The live demo's banner (AGENTS.md "Live demo"): says the data is fictional and nothing is saved, and switches the role
 * the demo signs in as. Switching opens that role's landing page, since the page on screen may not be theirs.
 */
export function DemoBanner({ role }: { role: string }) {
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  async function choose(next: string) {
    setBusy(true);
    const response = await fetch('/api/demo/role', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ role: next }) }).catch(() => null);
    if (response?.ok) { router.push('/'); router.refresh(); }
    setBusy(false);
  }
  return <div role="note" className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-b border-info-border bg-info-background px-4 py-1.5 text-center text-xs font-medium text-foreground">
    <span>Demo: fictional data, nothing is saved.</span>
    <label className="flex items-center gap-2"><span className="text-muted-foreground">Viewing as</span>
      <select value={role} disabled={busy} onChange={event => choose(event.target.value)} aria-label="Demo role"
        className="h-7 rounded-md border border-input bg-card px-2 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {DEMO_ROLE_CHOICES.map(choice => <option key={choice.role} value={choice.role}>{choice.label}</option>)}
      </select></label>
  </div>;
}
