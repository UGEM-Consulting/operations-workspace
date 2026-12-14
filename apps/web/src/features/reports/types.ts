/** Section 62: what GET reports/* answers (counts and totals only). `previous` is null without a comparison. */
export interface Pair<T = number | null> { value: T; previous: T | null }
export interface ReportPeriod { from: string; to: string; compareFrom: string | null; compareTo: string | null }
export interface Starting { total: number; newHires: number; rehires: number; promoted: number; firstDayAhead: number }

export interface DispatchPeople {
  // Left out of a team lead's report (section 62).
  hires?: Pair<number>; rehires?: Pair<number>; promotions?: Pair<number>; left: Pair<number>; turnover: Pair; averageWorking: number; working: Pair<number>; unit: 'week' | 'month';
  monthly: { key: string; dispatchers: number; supports: number; updaters: number; hires?: number; rehires?: number; promotions?: number; left: number }[];
  tenure?: { band: string; count: number }[]; unknownStart?: number; reasons?: { decision: string | null; category: string; count: number }[]; notCategorised?: number;
  mcs?: { mcId: string | null; name: string; working: number; joined: number; left: number; turnover: number | null }[];
}
export interface DispatchDrivers {
  histogram: { drivers: string; count: number }[]; dispatchers: number; average: number | null; averagePrevious: number | null; withoutDrivers: Pair<number>; helpers: number;
  teams: { teamId: string | null; name: string; dispatchers: number; drivers: number; withoutDrivers: number; helpers: number }[];
  awayNow: number; nextBack: string | null; leaveMedian: number | null; leaves: { band: string; count: number }[];
}
export interface DispatchHiring {
  approved: Pair<number>; decisionDays: Pair; changesShare: Pair; toWorking: Pair; unit: 'week' | 'month';
  funnel: { created: number; claimed: number; sent: number; approved: number; fromEarlier: number };
  decisions: { total: number; approved: number; changes: number; cameBack: number; rejected: number };
  weekly: { key: string; medianDays: number | null; decisions: number }[];
  toWorkingKinds: { kind: 'NEW_HIRE' | 'PROMOTED' | 'REHIRED'; people: number; median: number | null; waiting: number | null; working: number | null }[];
}
export interface DispatchReport { period: ReportPeriod; scope: 'ALL' | 'TEAMS'; people: DispatchPeople; drivers: DispatchDrivers; hiring?: DispatchHiring; starting?: Starting }

export interface SafetyReport {
  period: ReportPeriod; scope: 'ALL' | 'OWN' | 'LEAD'; unit: 'week' | 'month'; cleared: Pair<number>; clearDays: Pair;
  pipeline: { step: string; count: number; medianDays: number | null; over14: number; waitingOn: { key: string; count: number }[] }[];
  monthly: { key: string; cleared: number; medianDays: number | null; toApproved: number | null; toCleared: number | null }[];
  documents: { upToDate: number; expiring: number; expired: number; total: number; share: number | null; byKind: { kind: string; upToDate: number; expiring: number; expired: number }[] };
  reviewsOverdue: number; onHold: number; incidents: { key: string; preventable: number; outOfService: number; all: number }[];
  tests: { recorded: number; negative: number; notNegative: number; refused: number; cancelled: number } | null;
  lead: { newLeads: Pair<number>; sent: Pair<number>; toDecision: Pair } | null;
}
export interface ItReport {
  period: ReportPeriod; unit: 'week' | 'month'; weekly: { key: string; setups: number; removals: number }[]; days: { kind: string; finished: number; medianDays: number | null }[];
  finished: Pair<number>; setups: Pair<number>; removals: Pair<number>; other: number;
  onTime: { onTime: number; late: number; total: number; share: number | null; previousShare: number | null; previousOnTime: number | null; previousTotal: number | null };
  pastDueNow: number; blocked: { checklists: number; tasks: number };
  // Section 73: help requests in the period; an older API sends none.
  help?: HelpReport | null;
}
export interface HelpReport {
  // Section 74: possible requests from group messages decided in the period; an older API sends none.
  possible?: { created: number; added: number; notIt: number; forgotten: number; ignored: number; medianDecisionHours: number | null };
  opened: Pair<number>; fixed: number; closed: Record<string, number>; medianFirstAnswerHours: number | null; answerHours: number;
  withinTarget: { inTime: number; total: number; share: number | null };
  byKind: { kind: string; opened: number; fixed: number; medianHoursToFixed: number | null }[]; bySource: { source: string; opened: number }[];
  unit: 'week' | 'month'; weekly: { key: string; opened: number; fixed: number }[];
}
export type Payer = 'INSURANCE' | 'DRIVER' | 'BROKER' | 'COMPANY';
export interface PaidRow { key: string | null; name?: string; claimed: number; paid: Record<Payer, number>; total: number; claims: number }
export interface InsuranceReport {
  period: ReportPeriod; open: Pair<number>; oldestDays: number | null; stale: number; ages: { band: string; count: number; stale: number }[];
  byMc: PaidRow[]; byKind: PaidRow[]; totals: { claimed: number; paid: number }; settleDays: Pair; settled: number; repeatDrivers: number;
  charges: { amount: number; claims: number; previous: number | null; year: number };
  expiring: { coi: { expiring: number; expired: number }; policies: { expiring: number; expired: number } };
}
export interface OverviewReport {
  period: ReportPeriod;
  dispatch: { approved: Pair<number>; decisionDays: Pair; working: Pair<number>; turnover: Pair; left: Pair<number>; spark: number[] };
  starting: Starting;
  safety: { cleared: Pair<number>; clearDays: Pair; documents: { share: number | null; expired: number; expiring: number }; onHold: number; decisions: number };
  it: { finished: Pair<number>; setups: number; removals: number; other: number; onTime: ItReport['onTime']; pastDueNow: number; blocked: { checklists: number; tasks: number } };
  insurance: { open: Pair<number>; oldestDays: number | null; stale: number; totals: { claimed: number; paid: number }; expiring: InsuranceReport['expiring'] };
}
export type ReportTab = 'overview' | 'dispatch' | 'safety' | 'it' | 'insurance';
export const TAB_LABELS: Record<ReportTab, string> = { overview: 'Overview', dispatch: 'Onboarding and Dispatch', safety: 'Safety', it: 'IT', insurance: 'Insurance' };
/** Who sees which tab: a copy of reportTabs in the API's reports.module.ts (the API decides; this only builds the tabs). */
export function reportTabs(role: string): ReportTab[] {
  if (role === 'SYSTEM_ADMIN' || role === 'GENERAL_MANAGER') return ['overview', 'dispatch', 'safety', 'it', 'insurance'];
  if (role === 'DISPATCHER_MANAGER' || role === 'TEAM_LEAD') return ['dispatch'];
  if (['SAFETY_MANAGER', 'SAFETY_LEAD', 'SAFETY_STAFF'].includes(role)) return ['safety'];
  if (role === 'IT_SPECIALIST') return ['it'];
  if (role === 'INSURANCE_CLAIMS_MANAGER') return ['insurance'];
  return [];
}
