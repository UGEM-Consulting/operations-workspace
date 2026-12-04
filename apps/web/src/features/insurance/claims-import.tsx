'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import { Alert, Notice } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Field, RadioGroup, Select } from '@/components/ui/field';
import { PendingHint } from '@/components/ui/pending-hint';
import { Badge } from '@/components/ui/status-badge';
import { Table } from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { PageHeader } from '@/components/workspace-ui';
import { parseRows } from '@/features/dispatch/existing-csv';
import { errorMessage, mutate } from '@/lib/client-api';
import { claimKinds, dollars, payers, type ClaimKind } from './types';

/** Header words matched to each field, ignoring case and anything after them; the first column that matches wins. */
// Who paid comes first, so "Driver paid" and "Company paid" are never taken for the Driver or MC column. Only money paid
// counts: a Deductible or Driver charge column (an amount owed, not paid) matches nothing and is left out.
const COLUMNS: [string, RegExp][] = [['driverPaid', /^(driver paid|paid by driver)/], ['brokerPaid', /^(rate cut|broker paid|cut)/], ['companyPaid', /^(company paid|we paid|out of pocket)/],
  ['insurancePaid', /^insurance/], ['occurredOn', /^(date|when|happened)/], ['mc', /^(mc|carrier)\b/], ['truck', /^(?!.*\b(driver|name)\b)(truck|unit)/],
  ['driver', /^(?!.*\b(paid|charges?|charged|deduct\w*)\b)(driver|name|truck)/], ['broker', /^broker/], ['loadNumber', /^(load|ref)/],
  ['description', /^(what|description|details|damage|claim$|notes?)/], ['amountClaimed', /^(amount|claim amount|claimed|value)/], ['status', /^status/]];
const MAX_ROWS = 1000;
type Row = Record<string, string> & { row: number };
interface Checked {
  row: number; kind: ClaimKind; mc: string | null; occurredOn: string | null; driverName: string | null; truckNumber: string | null; broker: string | null; brokerContact: string | null;
  loadNumber: string | null; description: string; amountClaimed: number | null; status: string; payments: { payer: string; amount: number }[]; problems: string[]; check: string[]; already: string | null;
}

/** Reads one saved tab: its header row decides which column is which. Each row keeps its spreadsheet row number. */
export function readClaimsCsv(text: string): { rows: Row[]; columns: string[] } | { error: string } {
  const lines = parseRows(text);
  if (lines.length < 2) return { error: 'The file has no rows under its header.' };
  const header = lines[0].cells.map(cell => cell.trim().toLowerCase());
  const map = new Map<number, string>();
  for (const [field, pattern] of COLUMNS) { const index = header.findIndex((cell, at) => !map.has(at) && pattern.test(cell)); if (index >= 0) map.set(index, field); }
  if (![...map.values()].some(field => field === 'driver' || field === 'description')) return { error: 'No Driver or What happened column was found in the first row.' };
  if (lines.length - 1 > MAX_ROWS) return { error: `Add at most ${MAX_ROWS} rows at a time.` };
  return { columns: [...map.values()], rows: lines.slice(1).map(line => ({ row: line.number, ...Object.fromEntries([...map].map(([index, field]) => [field, (line.cells[index] ?? '').trim()])) }) as Row) };
}

/**
 * Add claims from a spreadsheet, once (section 50: ClaimImportScreen). Each tab is saved as CSV and added with the MC and
 * kind it holds. Nothing is added until the rows are checked; rows missing a date or driver are added, marked to check.
 */
export function ClaimsImportView({ mcs }: { mcs: { id: string; name: string }[] }) {
  const router = useRouter(), toast = useToast();
  const [kind, setKind] = useState<ClaimKind>('CARGO'), [mc, setMc] = useState(''), [file, setFile] = useState(''), [rows, setRows] = useState<Row[] | null>(null), [hasMc, setHasMc] = useState(false);
  const [checked, setChecked] = useState<Checked[] | null>(null), [pending, setPending] = useState(false), [error, setError] = useState('');
  async function read(input: File | undefined) {
    setChecked(null); setRows(null); setError('');
    if (!input) return;
    const result = readClaimsCsv(await input.text());
    if ('error' in result) { setError(result.error); return; }
    setFile(input.name); setRows(result.rows); setHasMc(result.columns.includes('mc'));
  }
  const payload = () => ({ source: file, rows: (rows ?? []).map(row => ({ ...row, kind, ...(mc ? { mc: mcs.find(item => item.id === mc)?.name } : {}) })) });
  async function check() {
    if (!rows || pending) return;
    // Without an MC column, the MC is chosen here: claims are never added with no MC by accident.
    if (!mc && !hasMc) { setError('Choose the MC this tab holds; the file has no MC column.'); return; }
    setPending(true); setError('');
    try { setChecked((await mutate<{ rows: Checked[] }>('claims/import/check', 'POST', payload())).rows); }
    catch (failure) { setError(errorMessage(failure, 'Unable to check the rows.')); }
    finally { setPending(false); }
  }
  async function add() {
    if (!rows || pending) return;
    setPending(true); setError('');
    try { const done = await mutate<{ added: number }>('claims/import/add', 'POST', payload()); toast({ title: `${done.added} ${done.added === 1 ? 'claim' : 'claims'} added` }); router.push('/insurance/claims?status=ALL'); }
    catch (failure) { setError(errorMessage(failure, 'Unable to add the claims.')); }
    finally { setPending(false); }
  }
  const ready = (checked ?? []).filter(row => !row.problems.length && !row.already);
  return <div className="space-y-6">
    <PageHeader title="Add claims from a spreadsheet" description="Once, to bring in today’s records. Save each tab as CSV and add it with the MC and kind it holds." />
    <Card><CardHeader title="1. The tab" /><CardBody className="space-y-4">
      <RadioGroup name="kind" label="Kind of claims in this tab" value={kind} onChange={value => { setKind(value as ClaimKind); setChecked(null); }} options={(Object.keys(claimKinds) as ClaimKind[]).map(value => ({ value, label: claimKinds[value] }))} />
      <Select label="MC" width="md" value={mc} onChange={event => { setMc(event.target.value); setChecked(null); }} placeholder={hasMc ? 'Read it from the MC column' : 'Choose the MC'} options={mcs.map(item => ({ value: item.id, label: item.name }))} hint="Each tab is usually one MC." />
      <Field id="claims-csv" label="The tab, saved as CSV" hint="Its first row names the columns: Date, Driver (“Sam 112” is read as driver Sam, truck 112, unless there is a Truck column), Broker, Load, What happened, Amount, and who paid (Insurance, Driver, Rate cut, Company)."><input id="claims-csv" type="file" accept=".csv,text/csv"
        onChange={event => void read(event.target.files?.[0])} className="block w-full text-sm file:mr-3 file:min-h-9 file:cursor-pointer file:rounded-sm file:border file:border-input file:bg-card file:px-3 file:text-sm file:font-medium file:shadow-xs hover:file:bg-accent" /></Field>
      <Alert tone="info"><p>Fines, such as for wrong company signs, aren’t claims: leave those rows out. Never SSNs or bank details.</p></Alert>
      <Notice message={error} error /><PendingHint pending={pending} />
      <Button onClick={() => void check()} disabled={!rows || pending}><FileSpreadsheet aria-hidden="true" className="size-4" />{rows ? `Check ${rows.length} rows` : 'Check rows'}</Button>
    </CardBody></Card>
    {checked && <Card>
      <CardHeader title="2. Check the rows" description={`${ready.length} ready to add. Rows with a problem, or already here, aren’t added.`}
        actions={<Button onClick={() => void add()} disabled={!ready.length || pending}>{`Add ${ready.length} ${ready.length === 1 ? 'claim' : 'claims'}`}</Button>} />
      <Table caption="Rows to add" className="mt-3 border-t border-border" rows={checked} rowKey={row => String(row.row)} columns={[
        { key: 'row', label: 'Row', cell: row => row.row },
        { key: 'claim', label: 'Claim', primary: true, cell: row => <>{row.description}<span className="block text-[13px] text-muted-foreground">{[row.occurredOn, row.mc].filter(Boolean).join(' · ')}</span></> },
        { key: 'driver', label: 'Driver and truck', cell: row => [row.driverName, row.truckNumber ? `Truck ${row.truckNumber}` : null].filter(Boolean).join(' · ') || '—' },
        { key: 'broker', label: 'Broker', hideBelow: 'lg', cell: row => <>{row.broker ?? '—'}{row.brokerContact ? <span className="block text-[13px] text-muted-foreground">{row.brokerContact}</span> : null}</> },
        { key: 'paid', label: 'Paid', hideBelow: 'md', cell: row => row.payments.map(payment => `${payers[payment.payer]} ${dollars(payment.amount)}`).join(', ') || '—' },
        { key: 'state', label: 'Status', cell: row => row.problems.length ? <><Badge label="Problem" tone="danger" /><span className="block text-[13px]">{row.problems.join(' ')}</span></>
          : row.already ? <Badge label={`Already here: ${row.already}`} /> : row.check.length ? <Badge label={`Check: ${row.check.join(', ')}`} tone="warning" /> : <Badge label="Ready" tone="success" /> },
      ]} />
    </Card>}
    <ChargesImport />
    <p className="text-[13px] text-muted-foreground"><Link href="/insurance/claims" className="hover:underline">Back to claims</Link></p>
  </div>;
}

// Date first ("Charge date"), then the amount by its words anywhere ("Driver charge") so the Driver pattern never takes it, and Truck
// only when the header doesn't also name the driver ("Truck/Driver" is the driver column, "Sam 112" split).
const CHARGE_COLUMNS: [string, RegExp][] = [['date', /(^|\s)(date|when)\b/], ['amount', /^(?!.*\b(date|when)\b).*\b(amount|charges?|charged|deduct\w*)\b/],
  ['note', /^(note|reason|for|what)/], ['truck', /^(?!.*\b(driver|name)\b)(truck|unit)/], ['driver', /^(driver|name|truck)/]];
interface CheckedCharge { row: number; driverName: string | null; truckNumber: string | null; amount: number | null; date: string | null; note: string | null; claimId: string | null; claimNumber: string | null; already?: string | null; leftOut: string | null; problems: string[] }
/** The driver charge list, matched to claims (section 50 part 4, point 9): each charge becomes that claim's decision. Fines are left out. */
function ChargesImport() {
  const router = useRouter(), toast = useToast();
  const [file, setFile] = useState(''), [rows, setRows] = useState<Record<string, string | number>[] | null>(null), [checked, setChecked] = useState<CheckedCharge[] | null>(null);
  const [pending, setPending] = useState(false), [error, setError] = useState('');
  async function read(input: File | undefined) {
    setChecked(null); setRows(null); setError('');
    if (!input) return;
    const lines = parseRows(await input.text());
    const header = lines[0]?.cells.map(cell => cell.trim().toLowerCase()) ?? [], map = new Map<number, string>();
    for (const [field, pattern] of CHARGE_COLUMNS) { const index = header.findIndex((cell, at) => !map.has(at) && pattern.test(cell)); if (index >= 0) map.set(index, field); }
    if (![...map.values()].includes('driver') || ![...map.values()].includes('amount')) { setError('No Driver or Amount column was found in the first row.'); return; }
    if (lines.length - 1 > MAX_ROWS) { setError(`Add at most ${MAX_ROWS} rows at a time.`); return; }
    setFile(input.name);
    setRows(lines.slice(1).map(line => ({ row: line.number, ...Object.fromEntries([...map].map(([index, field]) => [field, (line.cells[index] ?? '').trim()])) })));
  }
  async function send(step: 'check' | 'add') {
    if (!rows || pending) return;
    setPending(true); setError('');
    try {
      if (step === 'check') setChecked((await mutate<{ rows: CheckedCharge[] }>('claims/import/charges/check', 'POST', { source: file, rows })).rows);
      else { const done = await mutate<{ added: number }>('claims/import/charges/add', 'POST', { source: file, rows }); toast({ title: `${done.added} ${done.added === 1 ? 'charge' : 'charges'} recorded` }); router.push('/insurance/claims/charges'); }
    } catch (failure) { setError(errorMessage(failure, 'Unable to read the charges.')); }
    finally { setPending(false); }
  }
  const ready = (checked ?? []).filter(row => row.claimId && !row.problems.length && !row.leftOut && !row.already);
  return <Card><CardHeader title="The driver charge list" description="After the claims are in: each charge is matched to that driver's undecided claim, the nearest before its date, and recorded as charged. Fines are left out." />
    <CardBody className="space-y-4">
      <Field id="charges-csv" label="The charge list, saved as CSV" hint="Its first row names the columns: Driver, Amount, Date, and optionally Truck and a Note."><input id="charges-csv" type="file" accept=".csv,text/csv"
        onChange={event => void read(event.target.files?.[0])} className="block w-full text-sm file:mr-3 file:min-h-9 file:cursor-pointer file:rounded-sm file:border file:border-input file:bg-card file:px-3 file:text-sm file:font-medium file:shadow-xs hover:file:bg-accent" /></Field>
      <Notice message={error} error /><PendingHint pending={pending} />
      <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => void send('check')} disabled={!rows || pending}>{rows ? `Check ${rows.length} charges` : 'Check charges'}</Button>
        {checked && <Button onClick={() => void send('add')} disabled={!ready.length || pending}>{`Record ${ready.length} ${ready.length === 1 ? 'charge' : 'charges'}`}</Button>}</div>
      {checked && <Table caption="Charges to record" className="border-t border-border" rows={checked} rowKey={row => String(row.row)} columns={[
        { key: 'row', label: 'Row', cell: row => row.row },
        { key: 'driver', label: 'Driver', primary: true, cell: row => [row.driverName, row.truckNumber ? `Truck ${row.truckNumber}` : null].filter(Boolean).join(' · ') || '—' },
        { key: 'amount', label: 'Amount', cell: row => dollars(row.amount) },
        { key: 'claim', label: 'Claim', cell: row => row.claimNumber ?? row.already ?? '—' },
        { key: 'state', label: 'Status', cell: row => row.leftOut ? <Badge label="Fine: left out" /> : row.already ? <Badge label={`Already added to ${row.already}`} /> : row.problems.length ? <><Badge label="Problem" tone="danger" /><span className="block text-[13px]">{row.problems.join(' ')}</span></> : <Badge label="Ready" tone="success" /> },
      ]} />}
    </CardBody></Card>;
}
