import type { SVGProps } from 'react';

/** Co-driver's mark (section 76): a steering wheel with a small spark, drawn like the lucide icons the workspace uses. */
export function CoDriverIcon({ className = 'size-4', ...props }: SVGProps<SVGSVGElement>) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className} {...props}>
    <circle cx="10.5" cy="13.5" r="8" /><circle cx="10.5" cy="13.5" r="2" />
    <path d="M10.5 15.5v6" /><path d="M8.6 12.9 2.8 11.4" /><path d="m12.4 12.9 5.8-1.5" />
    <path d="M20 1v5" /><path d="M17.5 3.5h5" />
  </svg>;
}
