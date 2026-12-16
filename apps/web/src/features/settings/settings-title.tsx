import type { ReactNode } from 'react';

/** A page's own title under Settings' header: one heading level below it, with its one line. */
export function SettingsTitle({ title, description, action, badge }: { title: string; description?: ReactNode; action?: ReactNode; badge?: ReactNode }) {
  return <div className="flex flex-wrap items-start justify-between gap-4"><div className="min-w-0 flex-1 basis-80">
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><h2 className="text-lg font-semibold">{title}</h2>{badge}</div>
    {description && <p className="mt-0.5 max-w-2xl text-sm text-muted-foreground">{description}</p>}</div>{action}</div>;
}
