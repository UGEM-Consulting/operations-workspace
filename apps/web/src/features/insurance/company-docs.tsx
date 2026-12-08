'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Download, FileDown, Upload } from 'lucide-react';
import { Alert, Notice } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/field';
import { LocalTime } from '@/components/ui/local-time';
import { PendingHint } from '@/components/ui/pending-hint';
import { Badge } from '@/components/ui/status-badge';
import { Table } from '@/components/ui/table';
import { Timeline } from '@/components/ui/timeline';
import { useToast } from '@/components/ui/toast';
import { PageCrumb } from '@/components/shell-context';
import { PageHeader } from '@/components/workspace-ui';
import { ViewDocumentButton } from '@/features/documents/document-modal';
import { imageForUpload, PhotoError } from '@/features/onboarding/photo';
import { downloadBlob } from '@/features/documents/pdf';
import { errorMessage, mutate, responseError } from '@/lib/client-api';
import { fileToBase64, MAX_PDF_BYTES } from '@/lib/files';
import { ExpiringBadge, ExpiryWords } from './expiry';
import { documentNames, documentStates, readable, type CompanyDocsList, type McDocument, type McDocumentKind, type McDocumentsDetail, type McDocumentSlot } from './types';

const fileUrl = (id: string) => `/api/backend/company-documents/${id}/file`;
const downloadPath = (id: string) => `company-documents/${id}/download`;
const packetPath = (mcId: string) => `company-documents/mcs/${mcId}/packet`;

/** The name the API gives the file (Content-Disposition), else the fallback. */
function fileName(response: Response, fallback: string) {
  const header = response.headers.get('content-disposition') ?? '';
  const star = /filename\*=UTF-8''([^;]+)/i.exec(header)?.[1], plain = /filename="?([^";]+)"?/i.exec(header)?.[1];
  try { return star ? decodeURIComponent(star) : plain ?? fallback; } catch { return plain ?? fallback; }
}
/**
 * Download and Carrier packet. The file is fetched first and saved only when it is a PDF, so a refusal (too many downloads,
 * a document replaced meanwhile) shows as a message instead of being saved as the document.
 */
function DownloadButton({ path, name, size, variant, children }: { path: string; name: string; size?: 'sm'; variant?: 'ghost' | 'outline'; children: React.ReactNode }) {
  const toast = useToast();
  const [pending, setPending] = useState(false);
  async function download() {
    if (pending) return;
    setPending(true);
    try {
      const response = await fetch(`/api/backend/${path}`, { credentials: 'same-origin' });
      const type = response.headers.get('content-type') ?? '';
      if (!response.ok) {
        const json = type.includes('application/json');
        throw responseError(path, response.status, json ? await response.json().catch(() => null) : null, json);
      }
      if (!type.includes('application/pdf')) throw new Error('not a PDF');
      downloadBlob(await response.blob(), fileName(response, name));
    } catch (failure) { toast({ tone: 'danger', title: 'Not downloaded', description: errorMessage(failure, 'The file couldn’t be downloaded. Try again.') }); }
    finally { setPending(false); }
  }
  return <Button type="button" size={size} variant={variant} disabled={pending} onClick={() => void download()}>{children}{pending ? <span className="sr-only"> (preparing)</span> : null}</Button>;
}
function StateBadge({ slot }: { slot: McDocumentSlot }) {
  // An expiring COI says when ("Expires in 2 days"), not only that it will.
  if (slot.state === 'EXPIRING' && slot.current?.expiresOn) return <ExpiringBadge expiresOn={slot.current.expiresOn} />;
  const [label, tone] = documentStates[slot.state];
  return <Badge label={label} tone={tone} />;
}
/** What the document says beyond its kind: a COI's expiration and insurer, an NOA's factoring company, else when it was added. */
function details(doc: McDocument) {
  return doc.kind === 'COI' ? <>{doc.expiresOn ? <ExpiryWords expiresOn={doc.expiresOn} /> : 'No expiration recorded'} · {doc.insurer}</> : doc.kind === 'NOA' ? <>Factoring: {doc.factoringCompany}</>
    : <>Added <LocalTime iso={doc.createdAt} format="date" /></>;
}
/** What a packet would leave out or send expired, named before downloading (section 50 part 2). */
function packetWarning(slots: McDocumentSlot[]) {
  const missing = slots.filter(slot => slot.state === 'MISSING').map(slot => documentNames[slot.kind]);
  const expired = slots.filter(slot => slot.state === 'EXPIRED').map(slot => documentNames[slot.kind]);
  return [missing.length ? `Not on file: ${missing.join(', ')}` : '', expired.length ? `Expired: ${expired.join(', ')}` : ''].filter(Boolean).join('. ');
}

/**
 * Company documents (CompanyDocsListScreen): each MC with its MC certificate, W-9, COI and NOA and whether each is on file.
 * The same page serves the Company documents view (base /view/company-documents), read only.
 */
export function CompanyDocsListView({ data, base }: { data: CompanyDocsList; base: string }) {
  const kinds: McDocumentKind[] = ['MC_CERTIFICATE', 'W9', 'COI', 'NOA'];
  return <div className="space-y-6">
    <PageHeader title="Company documents" description={`Each MC’s MC certificate, W-9, COI and NOA. A COI shows as expiring ${data.expiringDays} days before it ends.`} />
    {!data.canChange && <Alert tone="info" title="View only"><p>You can open, download and send these documents. The insurance and claims manager keeps them up to date.</p></Alert>}
    <Card>
      <Table caption="Company documents by MC" rows={data.items} rowKey={mc => mc.id} columns={[
        { key: 'mc', label: 'MC', primary: true, cell: mc => <Link href={`${base}/${mc.id}`} className="font-medium text-primary underline-offset-4 hover:underline">{mc.name}{mc.mcNumber ? <span className="block text-[13px] font-normal text-muted-foreground">MC {mc.mcNumber}</span> : null}</Link> },
        ...kinds.map(kind => ({ key: kind, label: documentNames[kind], cell: (mc: CompanyDocsList['items'][number]) => <StateBadge slot={mc.documents.find(slot => slot.kind === kind)!} /> })),
        { key: 'packet', label: 'Carrier packet', srOnly: true, align: 'right' as const, cell: mc => { const warning = packetWarning(mc.documents);
          return mc.documents.some(slot => slot.current) ? <>
            <DownloadButton path={packetPath(mc.id)} name={`${mc.name} carrier packet.pdf`} size="sm" variant="outline"><FileDown aria-hidden="true" className="size-4" />Packet</DownloadButton>
            {/* What the packet would leave out or send expired, as the MC's page says it. */}
            {warning && <span className="block text-[13px] text-warning">{warning}</span>}</> : null; } },
      ]} empty={<EmptyState compact title="No MCs yet" description="MCs come from Lists › MCs." />} />
    </Card>
  </div>;
}

/** One MC's documents (CompanyDocsMcScreen): the current four, Upload or Replace, earlier versions, and who opened what. */
export function McDocumentsView({ data, base }: { data: McDocumentsDetail; base: string }) {
  const [uploading, setUploading] = useState<McDocumentKind | null>(null);
  const warning = packetWarning(data.documents), any = data.documents.some(slot => slot.current);
  const canUpload = data.canChange && data.storageEnabled && !data.mc.archivedAt;
  return <div className="space-y-6">
    <PageCrumb label={data.mc.name} />
    <PageHeader title={data.mc.name} meta={[data.mc.mcNumber ? `MC ${data.mc.mcNumber}` : 'No MC number', data.mc.dotNumber ? `DOT ${data.mc.dotNumber}` : null].filter(Boolean)}
      action={any ? <DownloadButton path={packetPath(data.mc.id)} name={`${data.mc.name} carrier packet.pdf`}><Download aria-hidden="true" className="size-4" />Download carrier packet</DownloadButton> : undefined} />
    {data.canChange && !data.storageEnabled && <Alert tone="info"><p>Uploads aren’t available here: file storage isn’t set up.</p></Alert>}
    {any && warning && <Alert tone="warning" title="The packet will leave something out"><p>{warning}. Download it anyway, or add what’s missing first.</p></Alert>}
    <div className="grid gap-4 lg:grid-cols-2">
      {data.documents.map(slot => <Card key={slot.kind}>
        <CardHeader title={documentNames[slot.kind]} actions={<StateBadge slot={slot} />} />
        <CardBody className="space-y-3">
          {slot.current ? <div className="space-y-1 text-sm">
            <p>{details(slot.current)}</p>
            <p className="text-[13px] text-muted-foreground">{slot.kind === 'MC_CERTIFICATE' || slot.kind === 'W9' ? <>{slot.current.pageCount} {slot.current.pageCount === 1 ? 'page' : 'pages'}</>
              : <>Added <LocalTime iso={slot.current.createdAt} format="date" /></>}{slot.current.uploadedBy ? ` by ${slot.current.uploadedBy}` : ''}</p>
          </div> : <p className="text-sm text-muted-foreground">Not on file yet.</p>}
          <div className="flex flex-wrap gap-2">
            {slot.current && <ViewDocumentButton variant="outline" documents={[{ url: fileUrl(slot.current.id), title: `${documentNames[slot.kind]} · ${data.mc.name}` }]}>View</ViewDocumentButton>}
            {slot.current && <DownloadButton path={downloadPath(slot.current.id)} name={`${documentNames[slot.kind]} ${data.mc.name}.pdf`} size="sm" variant="ghost"><Download aria-hidden="true" className="size-4" />Download</DownloadButton>}
            {canUpload && <Button size="sm" variant={slot.current ? 'ghost' : 'default'} onClick={() => setUploading(slot.kind)}><Upload aria-hidden="true" className="size-4" />{slot.current ? 'Replace' : 'Upload'}</Button>}
          </div>
          {!!slot.earlier?.length && <details className="text-sm"><summary className="cursor-pointer text-muted-foreground">Earlier versions ({slot.earlier.length})</summary>
            <ul className="mt-2 space-y-1">{slot.earlier.map(doc => <li key={doc.id} className="flex flex-wrap items-center gap-2">
              <span>{details(doc)} · replaced {doc.replacedAt ? <LocalTime iso={doc.replacedAt} format="date" /> : null}</span>
              <ViewDocumentButton size="sm" documents={[{ url: fileUrl(doc.id), title: `${documentNames[slot.kind]} (earlier) · ${data.mc.name}` }]}>View</ViewDocumentButton>
            </li>)}</ul></details>}
        </CardBody>
      </Card>)}
    </div>
    <Card>
      <CardHeader title="History" description="Every upload, view and download, with who did it. Nothing is emailed from the workspace." />
      <CardBody>{data.history.length ? <Timeline items={data.history.map(row => ({ id: row.id, title: historyTitle(row), meta: <>{row.by ?? 'Someone'} · <LocalTime iso={row.createdAt} /></> }))} />
        : <p className="text-sm text-muted-foreground">Nothing yet.</p>}</CardBody>
    </Card>
    <p className="text-[13px] text-muted-foreground"><Link href={base} className="hover:underline">All MCs</Link></p>
    {uploading && <UploadDialog mcId={data.mc.id} mcName={data.mc.name} kind={uploading} replacing={!!data.documents.find(slot => slot.kind === uploading)?.current} onClose={() => setUploading(null)} />}
  </div>;
}
function historyTitle(row: McDocumentsDetail['history'][number]) {
  const kind = typeof row.metadata.kind === 'string' ? documentNames[row.metadata.kind as McDocumentKind] : '';
  if (row.event === 'UPLOADED') return `${kind} ${row.metadata.replaced ? 'replaced' : 'added'}`;
  if (row.event === 'VIEWED') return `${kind} opened`;
  if (row.event === 'DOWNLOADED') return `${kind} downloaded`;
  if (row.event !== 'PACKET_DOWNLOADED') return readable(row.event);
  const missing = Array.isArray(row.metadata.missing) && row.metadata.missing.length ? ` without ${(row.metadata.missing as McDocumentKind[]).map(item => documentNames[item]).join(', ')}` : '';
  return `Carrier packet downloaded${missing}`;
}

/** Uploads one document: a PDF or photographed pages; a COI with its expiration and insurer, an NOA with its factoring company. */
function UploadDialog({ mcId, mcName, kind, replacing, onClose }: { mcId: string; mcName: string; kind: McDocumentKind; replacing: boolean; onClose: () => void }) {
  const router = useRouter(), toast = useToast();
  const [pending, setPending] = useState(false), [error, setError] = useState(''), [fileError, setFileError] = useState('');
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget), files = (form.getAll('file') as File[]).filter(file => file.size > 0);
    setPending(true); setError(''); setFileError('');
    try {
      const pdfs = files.filter(file => file.type === 'application/pdf');
      if (!files.length) throw new PhotoError('Choose a PDF, or photos of each page.');
      if (pdfs.length && files.length > 1) throw new PhotoError('Choose one PDF, or photos only.');
      if (pdfs.length && pdfs[0].size > MAX_PDF_BYTES) throw new PhotoError('The PDF is larger than 3 MB.');
      if (files.length > 4) throw new PhotoError('Choose at most 4 photos, one per page, or upload a PDF.');
      const pages: string[] = [];
      if (!pdfs.length) for (const file of files) pages.push(await imageForUpload(file, { maxSide: 1800, maxBytes: 760_000 }));
      await mutate(`company-documents/mcs/${mcId}`, 'POST', { kind, ...(pdfs.length ? { file: await fileToBase64(pdfs[0]) } : { pages }),
        ...(kind === 'COI' ? { expiresOn: String(form.get('expiresOn')), insurer: String(form.get('insurer') ?? '') } : {}),
        ...(kind === 'NOA' ? { factoringCompany: String(form.get('factoringCompany') ?? '') } : {}) });
      toast({ title: `${documentNames[kind]} ${replacing ? 'replaced' : 'added'}` }); onClose(); router.refresh();
    } catch (failure) { if (failure instanceof PhotoError) setFileError(failure.message); else setError(errorMessage(failure, 'Unable to upload. Your entries have been kept.')); }
    finally { setPending(false); }
  }
  return <Dialog open onClose={onClose} busy={pending} title={`${replacing ? 'Replace' : 'Upload'} ${documentNames[kind]}`} description={`${mcName}.${replacing ? ' The current one is kept under Earlier versions.' : ''}`}
    actions={<Button type="submit" form="mc-document" disabled={pending}>{pending ? 'Uploading…' : <><Upload aria-hidden="true" className="size-4" />Upload</>}</Button>}>
    <form id="mc-document" onSubmit={submit} className="space-y-4">
      {kind === 'COI' && <div className="grid gap-4 sm:grid-cols-2"><Input name="expiresOn" label="Expires" type="date" required width="full" /><Input name="insurer" label="Insurer" required maxLength={120} width="full" /></div>}
      {kind === 'NOA' && <Input name="factoringCompany" label="Factoring company it names" required maxLength={120} width="full" />}
      <Field id="mc-document-file" label="Document" hint="One PDF (3 MB maximum), or photos of up to 4 pages in order." error={fileError}>
        <input id="mc-document-file" name="file" type="file" accept="application/pdf,image/jpeg,image/png,image/heic" multiple required onChange={() => setFileError('')}
          className="block w-full text-sm file:mr-3 file:min-h-9 file:cursor-pointer file:rounded-sm file:border file:border-input file:bg-card file:px-3 file:text-sm file:font-medium file:shadow-xs hover:file:bg-accent" /></Field>
      <Notice message={error} error /><PendingHint pending={pending} />
    </form>
  </Dialog>;
}
