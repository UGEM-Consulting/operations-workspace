/** Section 71 part B: a follow-up's title (shared by the removal page and the home page's Needs you, a server component). */
export function followUpTitle(followUp: { kind?: string; returnedAt: string | null; transferStatus?: string | null }) {
  if (followUp.kind === 'DELETE_NOW') return followUp.transferStatus === 'FAILED' ? 'The transfer failed: nothing was deleted' : 'Delete now';
  return followUp.returnedAt ? 'They’re back: remove the forwarding rule' : 'Remove the forwarding rule';
}
