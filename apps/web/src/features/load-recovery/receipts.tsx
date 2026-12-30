'use client';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Textarea } from '@/components/ui/field';
import { LocalTime } from '@/components/ui/local-time';
import { pdfOrPhotos, PhotoError } from '@/features/onboarding/photo';
import { DownloadButton } from '@/features/documents/download-button';
import { ViewDocumentButton } from '@/features/documents/document-modal';
import { mutate } from '@/lib/client-api';
import { ASK_SOMEONE_ELSE, LEFT } from './approved';
import type { Ways } from './dialogs';
import { AskDialog } from './parts';
import { costLabel, money, receiptName, receiptsWords, type Cost, type Receipt, type RecoveryDetail } from './types';

const link = 'h-auto min-h-0 p-0 text-xs underline decoration-current max-sm:min-h-10';
/** On a cost's line: its receipts, or adding the first one. */
export function ReceiptsLink({ data, cost, onOpen }: { data: RecoveryDetail; cost: Cost; onOpen: (costId: string) => void }) {
  const receipts = data.receipts?.items.filter(one => one.costId === cost.id) ?? [], kept = receipts.filter(one => !one.clearedAt).length, words = receiptsWords(receipts, !!data.receipts?.takes);
  return words && <Button type="button" variant="link" className={link} aria-label={`${words}: ${costLabel(cost)}, ${money(cost.amountCents)}`} onClick={() => onOpen(cost.id)}>{words}</Button>;
}

/** The receipts of one cost: open, download, clear, and add one while its costs can change. */
export function ReceiptsDialog({ data, costId, row, onSaved, onClear, ...ways }: Ways & { data: RecoveryDetail; costId: string; onClear: (receipt: Receipt) => void }) {
  const { items, most, storage, takes } = data.receipts!, cost = data.money.costs.find(one => one.id === costId), receipts = items.filter(one => one.costId === costId), kept = receipts.filter(one => !one.clearedAt).length;
  const [files, setFiles] = useState<File[]>([]), [failed, setFailed] = useState<{ name: string; message: string } | null>(null), full = kept >= most, adds = takes && storage && !!cost && !full, label = cost ? costLabel(cost) : costLabel({ kind: receipts[0]?.cost ?? 'OTHER' });
  return <AskDialog {...ways} title={`Receipts: ${label}, ${cost ? money(cost.amountCents) : 'removed'}`} submit="Add receipt" sending="Adding…" closeLabel="Close" focusTitle hideSubmit={!adds} changed={files.length > 0}
    check={(): Record<string, string> => files.length ? {} : { file: 'Choose a PDF, or photos of the receipt.' }}
    onSend={async () => {
      let body;
      try { body = await pdfOrPhotos(files); }
      catch (failure) { if (!(failure instanceof PhotoError)) throw failure; return { file: failure.message }; }
      await mutate(`load-recoveries/${row.id}/costs/${costId}/receipts`, 'POST', body); onSaved('Receipt added');
    }}>
    {errors => <>
      {receipts.length ? <ul className="text-sm leading-6">{receipts.map(receipt => { const name = receiptName(receipt), path = `load-recoveries/${row.id}/receipts/${receipt.id}`; return <li key={receipt.id} className="border-t border-border py-2.5 first:border-t-0 first:pt-0">
        {receipt.clearedAt ? <p className="text-muted-foreground">{name} · Cleared by {receipt.clearedBy ?? LEFT}, <LocalTime iso={receipt.clearedAt} format="dayTime" /></p> : <>
          <div className="flex flex-wrap items-center justify-between gap-x-3">
            <ViewDocumentButton variant="link" className="h-auto min-h-0 p-0 text-sm underline decoration-current max-sm:min-h-10" documents={[{ url: `/api/backend/${path}/file`, title: name }]}>{name}</ViewDocumentButton>
            {!receipt.someoneElse && <Button type="button" size="sm" variant="ghost" className="max-sm:min-h-10" aria-label={`Clear ${name}`} disabled={files.length > 0} onClick={() => onClear(receipt)}>Clear</Button>}</div>
          <p className="text-xs leading-5 text-muted-foreground">{receipt.by ?? LEFT} · <LocalTime iso={receipt.createdAt} format="dayTime" />{receipt.pages && ` · ${receipt.pages} ${receipt.pages === 1 ? 'page' : 'pages'}`} · <DownloadButton path={`${path}/download`} name={`${name.toLowerCase().replace(/ /g, '-')}.pdf`} variant="link" className={link} label={`Download ${name}`} onFailure={message => setFailed(message ? { name, message } : null)}>Download</DownloadButton></p>
          {receipt.someoneElse && <p className="text-xs leading-5 text-muted-foreground">{ASK_SOMEONE_ELSE}</p>}</>}
      </li>; })}</ul> : <p className="text-sm leading-6 text-muted-foreground">No receipts yet.</p>}
      {failed && <Alert tone="danger" role="alert" title={`${failed.name} wasn’t downloaded`}><p>{failed.message}</p></Alert>}
      {takes && !storage ? <Alert tone="warning" title="Receipts can’t be added yet"><p>File storage isn’t set up. Ask an administrator. Everything else works.</p></Alert>
        : takes && !!cost && full ? <p className="text-sm leading-6">This cost has {most} receipts, the most it can have.</p>
        : adds && <Field id="receipt-file" label="Add a receipt" hint={`One PDF, up to 3 MB, or up to 4 photos of one receipt. Up to ${most} receipts for each cost. Cover bank and card numbers and medical details first. No broker papers.`} error={errors.file}>
          <input id="receipt-file" name="file" type="file" accept="application/pdf,image/jpeg,image/png,image/heic" multiple aria-invalid={errors.file ? true : undefined} aria-describedby={`receipt-file-hint${errors.file ? ' receipt-file-error' : ''}`} onChange={event => setFiles([...event.target.files ?? []])}
            className="block w-full text-sm file:mr-3 file:min-h-9 file:cursor-pointer file:rounded-sm file:border file:border-input file:bg-card file:px-3 file:text-sm file:font-medium file:shadow-xs hover:file:bg-accent max-sm:file:min-h-10" /></Field>}
      {files.length > 0 && kept > 0 && <p role="status" className="text-sm leading-6 text-muted-foreground">To clear a receipt, add the chosen file first, or close this window.</p>}
    </>}
  </AskDialog>;
}

export function ClearReceiptDialog({ receipt, row, onSaved, ...ways }: Ways & { receipt: Receipt }) {
  const name = receiptName(receipt);
  return <AskDialog {...ways} title={`Clear ${name}?`} submit="Clear receipt" sending="Clearing…" danger description="The file is removed for good, also from the approvals. Nobody can open it again. The cost and its amount stay. The history says you cleared it."
    onSend={async values => { await mutate(`load-recoveries/${row.id}/receipts/${receipt.id}/clear`, 'POST', { reason: values.reason }); onSaved(`${name} cleared`); }}>
    <Textarea name="reason" label="Why" rows={2} required maxLength={300} hint="Don’t repeat what the receipt shows." />
  </AskDialog>;
}
