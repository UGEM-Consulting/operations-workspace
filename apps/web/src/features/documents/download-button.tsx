'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { errorMessage, responseError } from '@/lib/client-api';
import { downloadBlob } from './pdf';

/** The name the API gives the file (Content-Disposition), else the fallback. */
function fileName(response: Response, fallback: string) {
  const header = response.headers.get('content-disposition') ?? '';
  const star = /filename\*=UTF-8''([^;]+)/i.exec(header)?.[1], plain = /filename="?([^";]+)"?/i.exec(header)?.[1];
  try { return star ? decodeURIComponent(star) : plain ?? fallback; } catch { return plain ?? fallback; }
}
/**
 * Downloads a PDF whose downloads the API records. The file is fetched first and saved only when it is a PDF, so a refusal (too many downloads,
 * a document replaced meanwhile) shows as a message instead of being saved as the document. Inside a dialog pass onFailure and show the message there:
 * a toast lies under an open dialog. It is called with null when a download starts.
 */
export function DownloadButton({ path, name, size, variant, className, label, onFailure, children }: { path: string; name: string; size?: 'sm'; variant?: 'ghost' | 'outline' | 'link'; className?: string; label?: string; onFailure?: (message: string | null) => void; children: React.ReactNode }) {
  const toast = useToast();
  const [pending, setPending] = useState(false);
  async function download() {
    if (pending) return;
    setPending(true); onFailure?.(null);
    try {
      const response = await fetch(`/api/backend/${path}`, { credentials: 'same-origin' });
      const type = response.headers.get('content-type') ?? '';
      if (!response.ok) {
        const json = type.includes('application/json');
        throw responseError(path, response.status, json ? await response.json().catch(() => null) : null, json);
      }
      if (!type.includes('application/pdf')) throw new Error('not a PDF');
      downloadBlob(await response.blob(), fileName(response, name));
    } catch (failure) {
      const message = errorMessage(failure, 'The file couldn’t be downloaded. Try again.');
      if (onFailure) onFailure(message); else toast({ tone: 'danger', title: 'Not downloaded', description: message });
    }
    finally { setPending(false); }
  }
  return <Button type="button" size={size} variant={variant} className={className} aria-label={label} disabled={pending} onClick={() => void download()}>{children}{pending ? <span className="sr-only"> (preparing)</span> : null}</Button>;
}
