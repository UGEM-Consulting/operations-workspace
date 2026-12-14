/** Section 71 part B: a follow-up's title (shared by the removal page and the home page's Needs you, a server component). */
export function followUpTitle(followUp: { returnedAt: string | null }) {
  return followUp.returnedAt ? 'They’re back: remove the forwarding rule' : 'Remove the forwarding rule';
}
