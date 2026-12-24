import { useEffect, useRef } from 'react';
import { Notice } from '@/components/ui/alert';

/** Why a dialog's save was refused, brought into view: on a phone the end of the form is under the dialog's buttons. */
export function DialogRefusal({ message, reload }: { message: string; /** The dialog offers Reload in place of Save. */ reload: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (message) box.current?.scrollIntoView({ block: 'nearest' }); }, [message]);
  return <div ref={box}><Notice message={message && reload ? `${message} Reloading clears what you typed here.` : message} error /></div>;
}
