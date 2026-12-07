// Section 50: how the claims import and the driver charge list read a spreadsheet's header row. Kept apart from the page so
// the rules have unit tests (columns.test.ts).

/** Header words matched to each field, ignoring case and anything after them; the first column that matches wins. */
// Who paid comes first, so "Driver paid" and "Company paid" are never taken for the Driver or MC column. Only money paid
// counts: a Deductible or Driver charge column (an amount owed, not paid) matches nothing and is left out. Insurance is paid
// unless the header names something else about the insurer (claim #, company, adjuster, policy).
export const CLAIM_COLUMNS: [string, RegExp][] = [['driverPaid', /^(driver paid|paid by driver)/], ['brokerPaid', /^(rate cut|broker paid|cut)/], ['companyPaid', /^(company paid|we paid|out of pocket)/],
  ['insurancePaid', /^(?!.*\b(claim|company|carrier|adjuster|policy|name|number|no|agent|contact|deductible)\b)(?!.*#)(insurance\b|paid by insurance)/], ['occurredOn', /^(date|when|happened)/], ['mc', /^(mc|carrier)\b/], ['truck', /^(?!.*\b(driver|name)\b)(truck|unit)/],
  ['driver', /^(?!.*\b(paid|charges?|charged|deduct\w*)\b)(driver|name|truck)/], ['broker', /^broker/], ['loadNumber', /^(load|ref)/],
  ['description', /^(what|description|details|damage|claim$|notes?)/], ['amountClaimed', /^(amount|claim amount|claimed|value)/], ['status', /^status/]];

// Date first ("Charge date"), then the amount by its words anywhere ("Driver charge", "What was charged") so the Driver pattern
// never takes it, unless the header starts with a note word ("Reason for deduction" is the note). Truck only when the header
// doesn't also name the driver ("Truck/Driver" is the driver column, "Sam 112" split).
export const CHARGE_COLUMNS: [string, RegExp][] = [['date', /(^|\s)(date|when)\b/],
  ['amount', /^(?!(notes?|reason)\b)(?!.*\b(date|when)\b).*\b(amount|charges?|charged|deduct\w*)\b/],
  ['note', /^(notes?|reason|for|what)/], ['truck', /^(?!.*\b(driver|name)\b)(truck|unit)/], ['driver', /^(driver|name|truck)/]];

/** Which column (by index) is which field, from the header cells: the first unused column matching each field in order. */
export function matchColumns(header: string[], columns: [string, RegExp][]): Map<number, string> {
  const cells = header.map(cell => cell.trim().toLowerCase()), map = new Map<number, string>();
  for (const [field, pattern] of columns) { const index = cells.findIndex((cell, at) => !map.has(at) && pattern.test(cell)); if (index >= 0) map.set(index, field); }
  // A Truck or Unit column is the truck only beside a Driver column; on its own it is the driver column ("Sam 112" split into both).
  const values = [...map.values()];
  if (!values.includes('driver') && values.includes('truck')) for (const [index, field] of map) if (field === 'truck') map.set(index, 'driver');
  return map;
}
