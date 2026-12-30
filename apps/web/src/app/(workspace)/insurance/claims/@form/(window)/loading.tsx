import { TaskHeader } from '@/components/task-window';
export default function Loading() {
  return <><TaskHeader noTask title="New claim" /><p role="status" className="text-sm text-muted-foreground">Loading… This can take up to a minute if the service is starting up.</p></>;
}
