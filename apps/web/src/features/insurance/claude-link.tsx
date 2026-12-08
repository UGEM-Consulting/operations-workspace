import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import type { ClaudeSettings } from './types';
/** Settings' way to Admin › Settings › Claude (section 61), shown only when the API has the Claude settings. */
export function ClaudeSettingsLink({ settings }: { settings: ClaudeSettings }) {
  return <Card className="mb-6"><CardHeader className="pb-4" title="Claude"
    description={`Claude reads the messages the claims bot’s keywords flag. ${!settings.connected ? 'Not connected.' : settings.on ? 'On.' : 'Off.'}`}
    actions={<Button asChild size="sm" variant="outline"><Link href="/settings/claude">Open</Link></Button>} /></Card>;
}
