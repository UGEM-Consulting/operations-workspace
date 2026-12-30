/** The roles the live demo's switcher offers, in its order (AGENTS.md "Live demo"). No fictional record lives here. */
export const DEMO_ROLE_CHOICES = [
  { role: 'SYSTEM_ADMIN', label: 'Administrator' }, { role: 'GENERAL_MANAGER', label: 'GM' }, { role: 'DISPATCHER_MANAGER', label: 'Dispatch manager' },
  { role: 'IT_SPECIALIST', label: 'IT specialist' }, { role: 'SAFETY_MANAGER', label: 'Safety Director' }, { role: 'SAFETY_STAFF', label: 'Safety Manager' },
  { role: 'TEAM_LEAD', label: 'Team lead' }, { role: 'INSURANCE_CLAIMS_MANAGER', label: 'Claims manager' }, { role: 'RECOVERY_MANAGER', label: 'Recovery manager' },
] as const;
/** The chosen role, or the administrator's when the cookie is missing or names something else. */
export const demoChoice = (role: string | undefined) => DEMO_ROLE_CHOICES.find(entry => entry.role === role) ?? DEMO_ROLE_CHOICES[0];
