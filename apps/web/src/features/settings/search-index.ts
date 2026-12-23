/**
 * Section 78: every setting Search finds, with the words people use for it. Settings pages' entries show only while that page is in
 * Settings' list (an older API leaves some out); other Admin pages' entries only while the person's menu has that page (`nav`).
 * The `href`'s #part is the field's id; arriving there highlights it.
 */
export interface SearchEntry { label: string; words: string; where: string; href: string; nav?: string;
  /** A part an older API may not send (see settingsFeatures); the entry shows only when it is there. */ needs?: string }

export const SEARCH_INDEX: SearchEntry[] = [
  { label: 'Require two-step verification for all staff', words: '2fa mfa two factor two-step authenticator code everyone', where: 'Sign-in › Danger zone', href: '/settings/sign-in#danger-two-step' },
  { label: 'Sign in with Google', words: 'google login sso single sign-on link', where: 'Sign-in', href: '/settings/sign-in#google-sign-in', needs: 'googleSignIn' },
  { label: 'Due dates for IT tasks', words: 'targets deadline sla business days new hire setup account requests team lead sign-ins load board seats', where: 'IT work', href: '/settings/it#target-setupDays' },
  { label: 'When IT is away', words: 'cover backup alerts emergency administrator overdue removals gm', where: 'IT work', href: '/settings/it#it-cover' },
  { label: 'Private chats with the bot', words: 'telegram dm direct message help', where: 'Help requests › How requests come in', href: '/settings/help#help-private' },
  { label: '@mentions of IT', words: 'mention tag telegram help', where: 'Help requests › How requests come in', href: '/settings/help#help-mentions' },
  { label: 'Groups that take /it', words: 'telegram groups /it command help department team', where: 'Help requests › How requests come in', href: '/settings/help#help-groups' },
  { label: 'Answer within', words: 'sla response time hours how fast help', where: 'Help requests › Answering', href: '/settings/help#help-hours' },
  { label: 'Requests one person may open an hour', words: 'limit flood rate spam help', where: 'Help requests › Answering', href: '/settings/help#help-per-hour' },
  { label: 'Problem words', words: 'keywords words russian kyrgyz group chats it problems', where: 'Help requests', href: '/settings/help#help-problem-words', needs: 'helpKeywords' },
  { label: 'Read group chats for IT problems', words: 'keywords notice telegram groups ai claude', where: 'Help requests › Danger zone', href: '/settings/help#danger-group-chats', needs: 'helpKeywords' },
  { label: 'Check flagged claim messages', words: 'claude ai claims keywords anthropic', where: 'Claude › Claims', href: '/settings/claude#claude-claims' },
  { label: 'Claims messages a month', words: 'limit cost claude ai month', where: 'Claude › Claims', href: '/settings/claude#claude-claims-limit' },
  { label: 'Translate and draft for claims', words: 'translation russian kyrgyz english claude ai', where: 'Claude › Claims', href: '/settings/claude#claude-translate', needs: 'translate' },
  { label: 'Translations and drafts a month', words: 'limit cost claude ai month', where: 'Claude › Claims', href: '/settings/claude#claude-translate-limit', needs: 'translate' },
  { label: 'How Claude did on claims', words: 'results accuracy is claude helping missed claims ai', where: 'Claude › Claims', href: '/settings/claude/results' },
  { label: 'Sort unclear mentions of IT', words: 'claude ai help mentions', where: 'Claude › IT help', href: '/settings/claude#claude-help-sorts', needs: 'help' },
  { label: 'Unclear mentions a month', words: 'limit cost claude ai month help', where: 'Claude › IT help', href: '/settings/claude#claude-help-sort-limit', needs: 'helpLimit' },
  { label: 'Group chat checks a month', words: 'limit cost claude ai month keyword checks', where: 'Claude › IT help', href: '/settings/claude#claude-help-keyword-limit', needs: 'helpKeywords' },
  { label: 'Draft IT guides', words: 'claude ai guides checklist', where: 'Claude › IT and admin', href: '/settings/claude#claude-guides', needs: 'itAdmin' },
  { label: 'Morning plan', words: 'claude ai plan home needs you', where: 'Claude › IT and admin', href: '/settings/claude#claude-plan', needs: 'plan' },
  { label: 'Draft notes and vendor messages', words: 'claude ai notes vendor email', where: 'Claude › IT and admin', href: '/settings/claude#claude-drafts', needs: 'plan' },
  { label: 'IT and admin uses a month', words: 'limit cost claude ai month', where: 'Claude › IT and admin', href: '/settings/claude#claude-it-limit', needs: 'itAdmin' },
  { label: 'Co-driver', words: 'assistant chat claude ai', where: 'Claude › Co-driver', href: '/settings/claude#claude-codriver', needs: 'coDriver' },
  { label: 'Screenshots for Co-driver', words: 'images pictures paste claude ai', where: 'Claude › Co-driver', href: '/settings/claude#claude-codriver-images', needs: 'coDriver' },
  { label: 'Co-driver questions a month and each person a day', words: 'limit cost claude ai month daily', where: 'Claude › Co-driver', href: '/settings/claude#claude-codriver-limit', needs: 'coDriver' },
  { label: 'Co-driver for claims', words: 'assistant chat claude ai claims insurance fill limit month daily', where: 'Claude › Claims', href: '/settings/claude#claude-claims-codriver', needs: 'claimsCoDriver' },
  { label: 'Google connections and keys', words: 'google workspace mc key replace add service account domain', where: 'Google Workspace', href: '/settings/google' },
  { label: 'Read-only checks', words: 'google compare checklist read', where: 'Google Workspace › Main company', href: '/settings/google#google-checks' },
  { label: 'Dispatch group', words: 'google group members', where: 'Google Workspace › Main company', href: '/settings/google#google-group' },
  { label: 'Before Create in Google', words: 'licenses licences forwarding confirm admin console', where: 'Google Workspace › Main company', href: '/settings/google#google-licenses', needs: 'googleActions' },
  { label: 'One-click actions on IT checklists', words: 'google create archive suspend restore password buttons', where: 'Google Workspace › Danger zone', href: '/settings/google#danger-google-actions', needs: 'googleActions' },
  { label: 'RingCentral connection and Test connection', words: 'ringcentral phone numbers extensions jwt integration user', where: 'RingCentral', href: '/settings/ringcentral' },
  { label: 'RingCentral read-only checks', words: 'ringcentral phone compare checklist read', where: 'RingCentral', href: '/settings/ringcentral#rc-checks' },
  // Settings that live on other Admin pages.
  { label: 'Telegram groups and where each alert goes', words: 'alerts notifications routes link group bot', where: 'Admin › Telegram', href: '/telegram', nav: 'telegram' },
  { label: 'Delete records past their period', words: 'retention keeping records holds deleting', where: 'Admin › Keeping records', href: '/retention', nav: 'retention' },
  { label: 'Secure an account, sign out everywhere, lockouts, reset two-step, unlink Google', words: 'security people stolen hacked lost laptop computer phone trusted forget devices 2fa mfa unlock locked wrong password codes', where: 'Admin › Security', href: '/staff-security', nav: 'staffsecurity' },
  { label: 'Emergency administrator', words: 'backup admin staff accounts', where: 'Admin › Staff accounts', href: '/staff-accounts', nav: 'users' },
  { label: 'Messages not delivered and background jobs', words: 'system health outbox failures', where: 'Admin › System health', href: '/system-health', nav: 'systemhealth' },
  { label: 'Claims keywords and drivers’ groups', words: 'claims keywords telegram groups languages', where: 'Insurance › From Telegram › Groups and keywords', href: '/insurance/claims/reports/groups', nav: 'claimreports' },
  { label: 'IT guides', words: 'checklist steps how to', where: 'IT › IT guides', href: '/it/guides', nav: 'it' },
];

/** Entries whose every typed word is in its name, its words or where it is; case and order don't matter. */
export function searchSettings(query: string, entries: SearchEntry[]) {
  const terms = query.toLowerCase().split(/\s+/).map(term => term.replace(/^[^\p{L}\p{N}/@]+|[^\p{L}\p{N}]+$/gu, '')).filter(Boolean);
  if (!terms.length) return [];
  return entries.filter(entry => { const text = `${entry.label} ${entry.words} ${entry.where}`.toLowerCase(); return terms.every(term => text.includes(term)); });
}

/** Which optional parts this API sends, for entries' `needs`. */
export function settingsFeatures(input: { claude?: { translate?: unknown; itAdmin?: { planOn?: boolean }; coDriver?: unknown; claimsCoDriver?: unknown } | null;
  help?: { settings: { claudeLimit?: number; keywordsOn?: boolean } } | null; google?: { signIn?: unknown; actions?: unknown } | null; connections?: { connections: { signIn?: unknown }[] } | null }) {
  const features: string[] = [];
  if (input.claude?.translate) features.push('translate');
  if (input.claude?.itAdmin) features.push('itAdmin');
  if (input.claude?.itAdmin?.planOn !== undefined) features.push('plan');
  if (input.claude?.coDriver) features.push('coDriver');
  if (input.claude?.claimsCoDriver) features.push('claimsCoDriver');
  if (input.help) features.push('help');
  if (input.help?.settings.claudeLimit !== undefined) features.push('helpLimit');
  if (input.help?.settings.keywordsOn !== undefined) features.push('helpKeywords');
  if (input.google?.signIn || input.connections?.connections.some(connection => connection.signIn)) features.push('googleSignIn');
  if (input.google?.actions) features.push('googleActions');
  return features;
}
