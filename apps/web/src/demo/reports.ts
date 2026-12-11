// Reports (section 62) in the live demo: fictional counts only, shaped like GET reports/*. Numbers follow the period asked for
// (weeks up to 93 days, else months) so the charts and tables move with the period picker; nothing here names a person.
import type { DispatchReport, InsuranceReport, ItReport, OverviewReport, SafetyReport } from '../features/reports/types.ts';

const addDays = (day: string, days: number) => { const at = new Date(`${day}T12:00:00Z`); at.setUTCDate(at.getUTCDate() + days); return at.toISOString().slice(0, 10); };
function buckets(from: string, to: string) {
  const length = Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000) + 1, unit = length > 93 ? 'month' as const : 'week' as const;
  const keys: string[] = [];
  let day = from;
  while (day <= to) {
    const key = unit === 'month' ? `${day.slice(0, 7)}-01` : addDays(day, -((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7));
    keys.push(key);
    day = unit === 'month' ? (Number(key.slice(5, 7)) === 12 ? `${Number(key.slice(0, 4)) + 1}-01-01` : `${key.slice(0, 5)}${String(Number(key.slice(5, 7)) + 1).padStart(2, '0')}-01`) : addDays(key, 7);
  }
  return { unit, keys };
}
// A steady fictional series: the same period always gives the same numbers.
const wave = (index: number, base: number, swing: number) => Math.max(0, Math.round(base + swing * Math.sin(index * 1.7 + base)));
function period(query: URLSearchParams) {
  const from = query.get('from') ?? '2026-10-01', to = query.get('to') ?? '2026-12-08';
  return { from, to, compareFrom: query.get('compareFrom'), compareTo: query.get('compareTo') };
}
const pair = <T extends number | null>(value: T, previous: T | null, compared: boolean) => ({ value, previous: compared ? previous : null });

export function dispatchReport(query: URLSearchParams, role: string): DispatchReport {
  const p = period(query), c = !!p.compareFrom, { unit, keys } = buckets(p.from, p.to), lead = role === 'TEAM_LEAD';
  const scale = lead ? 0.14 : 1;
  const monthly = keys.map((key, i) => ({ key, dispatchers: Math.round((52 + i * (unit === 'month' ? 1 : 0.2)) * scale), supports: Math.round((13 + i * 0.25) * scale), updaters: Math.round((5 + (i > 4 ? 1 : 0)) * scale),
    hires: lead ? (i % 4 === 1 ? 1 : 0) : wave(i, unit === 'month' ? 4 : 1.4, 1.5), rehires: lead ? 0 : i % 5 === 2 ? 1 : 0, promotions: lead ? (i === 2 ? 1 : 0) : i % 4 === 3 ? 1 : 0, left: lead ? (i === keys.length - 2 ? 1 : 0) : wave(i + 3, unit === 'month' ? 2 : 0.6, 1) }));
  const sum = (key: 'hires' | 'rehires' | 'promotions' | 'left') => monthly.reduce((total, row) => total + row[key], 0);
  // A team lead gets no hiring numbers (section 62).
  const rows = lead ? monthly.map(({ key, dispatchers, supports, updaters, left }) => ({ key, dispatchers, supports, updaters, left })) : monthly;
  const last = monthly[monthly.length - 1], working = last.dispatchers + last.supports + last.updaters, average = Math.round((working - 3 * scale) * 10) / 10;
  const left = sum('left'), turnover = average >= 10 ? Math.round(left / average * 1000) / 10 : null;
  const people: DispatchReport['people'] = { ...(lead ? {} : { hires: pair(sum('hires'), sum('hires') - 3, c), rehires: pair(sum('rehires'), 1, c), promotions: pair(sum('promotions'), 1, c) }), left: pair(left, Math.max(0, left - 1), c),
    turnover: pair(turnover, turnover === null ? null : Math.round((turnover - 1.2) * 10) / 10, c), averageWorking: average, working: pair(working, working - Math.round(5 * scale), c), unit, monthly: rows,
    ...(lead ? {} : { tenure: [{ band: 'UNDER_30_DAYS', count: 5 }, { band: '1_TO_3_MONTHS', count: 7 }, { band: '3_TO_6_MONTHS', count: 5 }, { band: '6_TO_12_MONTHS', count: 3 }, { band: '1_TO_2_YEARS', count: 2 }, { band: 'OVER_2_YEARS', count: 1 }],
      unknownStart: 3, reasons: [{ decision: 'THEM', category: 'JOB', count: 3 }, { decision: 'THEM', category: 'PAY', count: 2 }, { decision: 'COMPANY', category: 'ROLE', count: 2 }, { decision: 'THEM', category: 'PERSONAL', count: 1 }, { decision: 'UNKNOWN', category: 'UNKNOWN', count: 1 }],
      notCategorised: Math.max(0, left - 9),
      mcs: [{ mcId: '00000000-0000-4000-8000-000000000401', name: 'Northwind Freight', working: Math.round(working * 0.56), joined: 14, left: Math.round(left * 0.55), turnover: 31 },
        { mcId: '00000000-0000-4000-8000-000000000402', name: 'Lakeside Carriers', working: Math.round(working * 0.36), joined: 9, left: Math.round(left * 0.35), turnover: 34 },
        { mcId: '00000000-0000-4000-8000-000000000403', name: 'Summit Lines', working: Math.round(working * 0.08), joined: 2, left: 1, turnover: null }] }) };
  const histogram = lead ? [1, 0, 1, 2, 3, 1, 1, 0] : [9, 6, 8, 13, 12, 8, 5, 3];
  const dispatchers = histogram.reduce((a, b) => a + b, 0), drivers = histogram.reduce((total, n, i) => total + n * (i === 7 ? 7 : i), 0);
  const driversPart: DispatchReport['drivers'] = { histogram: histogram.map((count, i) => ({ drivers: i === 7 ? '7+' : String(i), count })), dispatchers, average: Math.round(drivers / dispatchers * 10) / 10, averagePrevious: c ? 2.9 : null,
    withoutDrivers: pair(histogram[0], histogram[0] + 2, c), helpers: lead ? 3 : 22,
    teams: lead ? [{ teamId: '00000000-0000-4000-8000-000000000501', name: 'Lakeside East', dispatchers, drivers, withoutDrivers: histogram[0], helpers: 3 }]
      : [{ teamId: '00000000-0000-4000-8000-000000000501', name: 'Lakeside East', dispatchers: 9, drivers: 34, withoutDrivers: 1, helpers: 3 }, { teamId: '00000000-0000-4000-8000-000000000502', name: 'Northwind North', dispatchers: 11, drivers: 39, withoutDrivers: 2, helpers: 4 },
        { teamId: '00000000-0000-4000-8000-000000000503', name: 'Summit West', dispatchers: 6, drivers: 17, withoutDrivers: 2, helpers: 2 }, { teamId: null, name: 'Independent', dispatchers: dispatchers - 26, drivers: drivers - 90, withoutDrivers: 4, helpers: 13 }],
    awayNow: lead ? 1 : 3, nextBack: '2026-12-14', leaveMedian: 8, leaves: [{ band: 'UP_TO_A_WEEK', count: lead ? 1 : 4 }, { band: '1_TO_2_WEEKS', count: lead ? 0 : 2 }, { band: '2_TO_4_WEEKS', count: lead ? 0 : 1 }, { band: 'OVER_4_WEEKS', count: lead ? 0 : 1 }] };
  if (lead) return { period: p, scope: 'TEAMS', people, drivers: driversPart };
  const weekly = keys.map((key, i) => ({ key, medianDays: Math.round((3.4 - i * 0.12 + (i % 3) * 0.2) * 10) / 10, decisions: wave(i, unit === 'month' ? 8 : 2.4, 1.3) }));
  const approved = sum('hires'), total = weekly.reduce((sum, row) => sum + row.decisions, 0), changes = Math.round(total * 0.29), rejected = Math.max(0, Math.round(total * 0.12));
  return { period: p, scope: 'ALL', people, drivers: driversPart, starting: { total: 11, newHires: 6, rehires: 3, promoted: 1, firstDayAhead: 1 },
    hiring: { approved: pair(approved, approved - 3, c), decisionDays: pair(2.4, 3.2, c), changesShare: pair(total ? Math.round(changes / total * 1000) / 10 : null, 25, c), toWorking: pair(3, 4, c), unit,
      funnel: { created: approved + 22, claimed: approved + 15, sent: approved + 10, approved: Math.max(0, approved - 3), fromEarlier: Math.min(3, approved) },
      decisions: { total, approved: Math.max(0, total - changes - rejected), changes, cameBack: Math.max(0, changes - 1), rejected }, weekly,
      toWorkingKinds: [{ kind: 'NEW_HIRE', people: 12, median: 3, waiting: 1, working: 2 }, { kind: 'PROMOTED', people: 2, median: 1.8, waiting: 0.6, working: 1.2 }, { kind: 'REHIRED', people: 3, median: 1.4, waiting: null, working: null }] } };
}

export function safetyReport(query: URLSearchParams, role: string): SafetyReport {
  const p = period(query), c = !!p.compareFrom, { unit, keys } = buckets(p.from, p.to), own = role === 'SAFETY_STAFF', lead = role === 'SAFETY_LEAD';
  const k = own ? 0.3 : 1;
  const monthly = keys.map((key, i) => ({ key, cleared: wave(i, unit === 'month' ? 3 * k : 1 * k, 1), medianDays: 18 + (i % 4), toApproved: 10 + (i % 3), toCleared: 8 }));
  const cleared = monthly.reduce((sum, row) => sum + row.cleared, 0);
  return { period: p, scope: own ? 'OWN' : lead ? 'LEAD' : 'ALL', unit, cleared: pair(cleared, Math.max(0, cleared - 2), c), clearDays: pair(19, 23, c),
    pipeline: [{ step: 'LEAD', count: lead ? 6 : 14, medianDays: 6, over14: 5, waitingOn: [] }, { step: 'APPLYING', count: lead ? 3 : 9, medianDays: 8, over14: 3, waitingOn: [] }, { step: 'SCREENING', count: lead ? 2 : 6, medianDays: 4, over14: 1, waitingOn: [] },
      { step: 'DECISION', count: 2, medianDays: 1, over14: 0, waitingOn: [] }, { step: 'CLEARANCE', count: own ? 2 : 5, medianDays: 9, over14: 2, waitingOn: [{ key: 'PREVIOUS_EMPLOYERS', count: 3 }, { key: 'ROAD_TEST', count: 1 }] }],
    monthly,
    documents: own ? { upToDate: 92, expiring: 5, expired: 1, total: 98, share: 93.9, byKind: [{ kind: 'LICENSE', upToDate: 32, expiring: 1, expired: 0 }, { kind: 'MEDICAL_CARD', upToDate: 30, expiring: 3, expired: 1 }, { kind: 'WORK_AUTHORIZATION', upToDate: 9, expiring: 1, expired: 0 }, { kind: 'OWNER', upToDate: 21, expiring: 0, expired: 0 }] }
      : { upToDate: 314, expiring: 19, expired: 6, total: 339, share: 92.6, byKind: [{ kind: 'LICENSE', upToDate: 118, expiring: 6, expired: 2 }, { kind: 'MEDICAL_CARD', upToDate: 112, expiring: 9, expired: 3 }, { kind: 'WORK_AUTHORIZATION', upToDate: 21, expiring: 2, expired: 1 }, { kind: 'OWNER', upToDate: 63, expiring: 2, expired: 0 }] },
    reviewsOverdue: own ? 1 : 4, onHold: own ? 0 : 2,
    incidents: keys.map((key, i) => ({ key, preventable: own ? (i === 2 ? 1 : 0) : i % 3 === 0 ? 1 : 0, outOfService: own ? (i % 4 === 0 ? 1 : 0) : wave(i, 1, 1), all: own ? 1 : 2 + (i % 3) })),
    tests: lead ? null : own ? { recorded: 14, negative: 14, notNegative: 0, refused: 0, cancelled: 0 } : { recorded: 58, negative: 55, notNegative: 1, refused: 0, cancelled: 2 },
    lead: lead ? { newLeads: pair(23, 18, c), sent: pair(11, 9, c), toDecision: pair(10, 12, c) } : null };
}

export function itReport(query: URLSearchParams): ItReport {
  const p = period(query), c = !!p.compareFrom, { unit, keys } = buckets(p.from, p.to);
  const weekly = keys.map((key, i) => ({ key, setups: wave(i, unit === 'month' ? 6 : 1.7, 1), removals: wave(i + 2, unit === 'month' ? 4 : 1.2, 1) }));
  const setups = weekly.reduce((sum, row) => sum + row.setups, 0), removals = weekly.reduce((sum, row) => sum + row.removals, 0), other = 12;
  return { period: p, unit, weekly,
    days: [{ kind: 'DISPATCHER_SETUP', finished: 12, medianDays: 1.9 }, { kind: 'SUPPORT_SETUP', finished: 3, medianDays: 1.1 }, { kind: 'REHIRE_RESTORE', finished: 2, medianDays: 1.4 }, { kind: 'LEAVE_SUSPEND', finished: 5, medianDays: 0.5 },
      { kind: 'LEAVE_RESTORE', finished: 4, medianDays: 0.7 }, { kind: 'ACCOUNT', finished: 4, medianDays: 2.6 }, { kind: 'SEAT', finished: 3, medianDays: 0.8 }],
    finished: pair(setups + removals + other, setups + removals + other - 6, c), setups: pair(setups, setups - 3, c), removals: pair(removals, removals - 2, c), other,
    onTime: { onTime: Math.max(0, removals - 1), late: removals ? 1 : 0, total: removals, share: removals ? Math.round((removals - 1) / removals * 1000) / 10 : null, previousShare: c ? 100 : null, previousOnTime: c ? 10 : null, previousTotal: c ? 10 : null },
    pastDueNow: 1, blocked: { checklists: 2, tasks: 3 },
    // Section 73: fictional help request counts.
    help: { opened: pair(46, 39, c), fixed: 37, closed: { FIXED: 37, AUTO: 2, NOT_IT: 3, MANAGER: 1, NOTHING: 1, OPEN: 2 }, medianFirstAnswerHours: 0.8, answerHours: 4,
      withinTarget: { inTime: 33, total: 36, share: 91.7 }, unit,
      byKind: [{ kind: 'LOAD_BOARD', opened: 14, fixed: 12, medianHoursToFixed: 0.6 }, { kind: 'EMAIL', opened: 11, fixed: 9, medianHoursToFixed: 1.4 }, { kind: 'RINGCENTRAL', opened: 9, fixed: 8, medianHoursToFixed: 2.1 },
        { kind: 'SIGN_IN', opened: 6, fixed: 5, medianHoursToFixed: 0.4 }, { kind: 'DEVICE', opened: 4, fixed: 3, medianHoursToFixed: 5.2 }, { kind: 'OTHER', opened: 2, fixed: 0, medianHoursToFixed: null }],
      bySource: [{ source: 'FORWARD', opened: 19 }, { source: 'MANUAL', opened: 8 }, { source: 'GROUP', opened: 9 }, { source: 'MENTION', opened: 7 }, { source: 'PRIVATE', opened: 3 }],
      weekly: keys.map((key, i) => ({ key, opened: wave(i, unit === 'month' ? 15 : 3.5, 1), fixed: wave(i + 1, unit === 'month' ? 13 : 3, 1) })) } };
}

export function insuranceReport(query: URLSearchParams): InsuranceReport {
  const p = period(query), c = !!p.compareFrom;
  const row = (key: string | null, name: string | undefined, claimed: number, paid: [number, number, number, number], claims: number) => ({ key, name, claimed, paid: { INSURANCE: paid[0], DRIVER: paid[1], BROKER: paid[2], COMPANY: paid[3] }, total: paid.reduce((a, b) => a + b, 0), claims });
  return { period: p, open: pair(12, 10, c), oldestDays: 74, stale: 3,
    ages: [{ band: 'UNDER_30_DAYS', count: 5, stale: 0 }, { band: '30_TO_60_DAYS', count: 4, stale: 1 }, { band: '60_TO_90_DAYS', count: 2, stale: 1 }, { band: 'OVER_90_DAYS', count: 1, stale: 1 }],
    byMc: [row('00000000-0000-4000-8000-000000000401', 'Northwind Freight', 26400, [11200, 2400, 1250, 2000], 6), row('00000000-0000-4000-8000-000000000402', 'Lakeside Carriers', 15300, [5800, 1100, 0, 1490], 4), row('00000000-0000-4000-8000-000000000403', 'Summit Lines', 6500, [0, 900, 0, 1800], 2)],
    byKind: [row('CARGO', undefined, 21800, [9200, 1800, 1250, 1200], 6), row('AUTO_LIABILITY', undefined, 19600, [7800, 900, 0, 1600], 4), row('OWN_EQUIPMENT', undefined, 6800, [0, 1700, 0, 2490], 2)],
    totals: { claimed: 48200, paid: 27940 }, settleDays: pair(41, 47, c), settled: 7, repeatDrivers: 3, charges: { amount: 2150, claims: 3, previous: c ? 1800 : null, year: 6450 },
    expiring: { coi: { expiring: 1, expired: 0 }, policies: { expiring: 1, expired: 0 } } };
}

export function overviewReport(query: URLSearchParams): OverviewReport {
  const d = dispatchReport(query, 'GENERAL_MANAGER'), s = safetyReport(query, 'SAFETY_MANAGER'), it = itReport(query), ins = insuranceReport(query);
  return { period: d.period,
    dispatch: { approved: d.hiring!.approved, decisionDays: d.hiring!.decisionDays, working: d.people.working, turnover: d.people.turnover, left: d.people.left, spark: d.people.monthly.map(row => row.dispatchers + row.supports + row.updaters) },
    starting: d.starting!,
    safety: { cleared: s.cleared, clearDays: s.clearDays, documents: { share: s.documents.share, expired: s.documents.expired, expiring: s.documents.expiring }, onHold: s.onHold, decisions: 2 },
    it: { finished: it.finished, setups: it.setups.value, removals: it.removals.value, other: it.other, onTime: it.onTime, pastDueNow: it.pastDueNow, blocked: it.blocked },
    insurance: { open: ins.open, oldestDays: ins.oldestDays, stale: ins.stale, totals: ins.totals, expiring: ins.expiring } };
}
