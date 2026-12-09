import { LEAVING_CATEGORIES, LEAVING_DECISIONS, type LeavingCategory, type LeavingDecision } from './dispatch.entity';

/**
 * Section 62: whose decision leaving was and the main reason, for Reports. The page offers them as choices; a file's Left rows
 * may name them in words (left_decision, left_category), matched ignoring capitals and spacing.
 */
const key = (value: string) => value.trim().toLowerCase().replace(/[’']/g, '').replace(/\s+/g, ' ');
const DECISION_WORDS: Record<string, LeavingDecision> = { 'they chose to leave': 'THEM', 'they chose': 'THEM', them: 'THEM', 'the company ended it': 'COMPANY', 'company ended it': 'COMPANY', company: 'COMPANY', 'not known': 'UNKNOWN', unknown: 'UNKNOWN' };
const CATEGORY_WORDS: Record<string, LeavingCategory> = { 'another job': 'JOB', job: 'JOB', 'pay or schedule': 'PAY', pay: 'PAY', schedule: 'PAY', 'personal or family': 'PERSONAL', personal: 'PERSONAL', family: 'PERSONAL',
 'moving away': 'MOVED', moved: 'MOVED', 'didnt suit the role': 'ROLE', role: 'ROLE', 'something else': 'OTHER', other: 'OTHER', 'not known': 'UNKNOWN', unknown: 'UNKNOWN' };
for (const value of LEAVING_DECISIONS) DECISION_WORDS[value.toLowerCase()] = value;
for (const value of LEAVING_CATEGORIES) CATEGORY_WORDS[value.toLowerCase()] = value;

/** A file row's two optional columns; a value that isn't one of the choices is a problem on its row. */
export function readLeaving(decisionText: string, categoryText: string) {
 const problems: string[] = [];
 const decision = decisionText ? DECISION_WORDS[key(decisionText)] ?? null : null, category = categoryText ? CATEGORY_WORDS[key(categoryText)] ?? null : null;
 if (decisionText && !decision) problems.push('Left decision should be They chose to leave, The company ended it or Not known.');
 if (categoryText && !category) problems.push('Left category should be Another job, Pay or schedule, Personal or family, Moving away, Didn’t suit the role, Something else or Not known.');
 return { decision, category, problems };
}
