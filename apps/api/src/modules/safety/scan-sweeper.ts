import { BeforeApplicationShutdown, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { JOB_RULES, noteJobFailure, trackJob, unfinishedJobRun } from '../health/job-runs';
import { DataSource } from 'typeorm';
import { StorageService } from '../storage/storage.service';

/**
 * A scan file is left alone until it is this old, so an upload between storing its file and committing its row (seconds)
 * is never mistaken for a leftover.
 */
export const LEFTOVER_SCAN_AGE_MS = 24 * 3600_000;
/**
 * A file no row names waits this long before it goes (REL-2, Dec 24, 2026): after the database is restored from an older backup, the
 * files stored since then have no row and look exactly like leftovers, too few to stop the sweep. Longer than any backup the host
 * keeps (7 days), so there is time to notice.
 */
export const NO_ROW_AGE_MS = 14 * 24 * 3600_000;
/** More files without a row than this and the sweep removes nothing: an upload that never committed is rare, so many mean a database that isn't these files' own. */
export const MAX_WITHOUT_ROW = 20;
const SWEEP_MS = JOB_RULES.SCAN_SWEEPER.everyMs, BATCH = 500;
const U = '[0-9a-f-]{36}', S = '[a-z]+(?:-[a-z]+)*';
// A replaced scan nobody verified goes, unless it was the current scan when the driver sent their application (a
// renewal replaced it later): that one is kept like a verified one (sentWithApplication).
const SCANS = `SELECT d.id, NOT (d."replacedAt" IS NOT NULL AND d."verifiedAt" IS NULL AND NOT (a."submittedAt" IS NOT NULL AND d."createdAt" <= a."submittedAt" AND d."replacedAt" > a."submittedAt")) AS keep
 FROM driver_documents d LEFT JOIN driver_applications a ON a."driverId" = d."driverId" WHERE d.id = ANY($1::uuid[])`;
// Every MVR row is kept, replaced ones included; only a file no row names (an upload that never committed) is a leftover.
const REPORTS = `SELECT id FROM driver_reports WHERE id = ANY($1::uuid[])`;
// An owner-operator document (all versions are kept); only a file no row names is a leftover.
const OWNER_DOCUMENTS = `SELECT id FROM driver_owner_documents WHERE id = ANY($1::uuid[])`;
// A consent form whose publish never committed; every published version is kept.
const CONSENTS = `SELECT id FROM driver_consent_documents WHERE id = ANY($1::uuid[])`;
// A notice letter whose publish never committed; every published version is kept.
const LETTERS = `SELECT id FROM driver_notice_letters WHERE id = ANY($1::uuid[])`;
// A paper NDA or SOP scan (every scan is kept, replaced ones included); only a file no row names is a leftover: an upload
// refused after storing its file whose own removal failed.
const PAPER_SCANS = `SELECT id FROM member_paper_scans WHERE id = ANY($1::uuid[])`;
// A photo an administrator added for someone added by hand (replaced ones are kept); only a file no row names is a leftover.
const MEMBER_PHOTOS = `SELECT id FROM member_photos WHERE id = ANY($1::uuid[])`;
// A copy of a unit's paper (every copy is kept, replaced ones included); only a file no row names is a leftover.
const UNIT_FILES = `SELECT id FROM unit_files WHERE id = ANY($1::uuid[])`;
const OWNER_CONTRACTS = `SELECT id FROM owner_contract_files WHERE id = ANY($1::uuid[])`;
// Section 50: company documents per MC and claim files (every version and removed file keeps its row), and policy
// declarations, kept while their policy exists (a replaced declarations file stays with its policy).
const MC_DOCUMENTS = `SELECT id FROM mc_documents WHERE id = ANY($1::uuid[])`;
const CLAIM_FILES = `SELECT id FROM claim_files WHERE id = ANY($1::uuid[])`;
const POLICIES = `SELECT id FROM insurance_policies WHERE id = ANY($1::uuid[])`;
// Section 54: a report's video fetched into storage, kept while its row says so (a report deleted by Add to moves its rows first);
// a row that doesn't say so yet counts as none.
const REPORT_VIDEOS = `SELECT id FROM claim_report_photos WHERE id = ANY($1::uuid[]) AND "keptAt" IS NOT NULL`;
// Section 98: a load recovery's receipts. Clear deletes the file; its row says so, should that fail.
const RECOVERY_RECEIPTS = `SELECT id, "clearedAt" IS NULL AS keep FROM load_recovery_receipts WHERE id = ANY($1::uuid[])`;
/**
 * Each listed prefix, and which file patterns under it are swept against which rows (both storage layouts). The captured
 * group is the record ID; a query answers the rows it knows, with keep false for one that says its file may go. A file matching
 * no pattern, such as a saved signed copy under drivers/<driver>/signed/, is never touched.
 */
const SWEPT = [
 { prefix: 'drivers/', rules: [
  { pattern: new RegExp(`^drivers/${U}/(?:documents/${S}/)?(${U})\\.pdf$`), rows: SCANS },
  { pattern: new RegExp(`^drivers/${U}/reports/${S}/(${U})\\.pdf$`), rows: REPORTS },
  { pattern: new RegExp(`^drivers/${U}/owner-operator/${S}/(${U})\\.pdf$`), rows: OWNER_DOCUMENTS },
 ] },
 { prefix: 'driver-reports/', rules: [{ pattern: new RegExp(`^driver-reports/${U}/(${U})\\.pdf$`), rows: REPORTS }] },
 { prefix: 'driver-consents/', rules: [{ pattern: new RegExp(`^driver-consents/(${U})\\.pdf$`), rows: CONSENTS }] },
 { prefix: 'company-documents/driver-consents/', rules: [{ pattern: new RegExp(`^company-documents/driver-consents/${S}/(${U})\\.pdf$`), rows: CONSENTS }] },
 { prefix: 'company-documents/notice-letters/', rules: [{ pattern: new RegExp(`^company-documents/notice-letters/${S}/(${U})\\.pdf$`), rows: LETTERS }] },
 { prefix: 'members/', rules: [{ pattern: new RegExp(`^members/${U}/paper/${S}/(${U})\\.pdf$`), rows: PAPER_SCANS }, { pattern: new RegExp(`^members/${U}/photos/(?:profile|id)/(${U})\\.jpg$`), rows: MEMBER_PHOTOS }] },
 { prefix: 'units/', rules: [{ pattern: new RegExp(`^units/${U}/${S}/(${U})\\.pdf$`), rows: UNIT_FILES }] },
 { prefix: 'company-documents/mcs/', rules: [{ pattern: new RegExp(`^company-documents/mcs/${U}/(?:mc-certificate|w9|coi|noa)/(${U})\\.pdf$`), rows: MC_DOCUMENTS }] },
 { prefix: 'insurance/policies/', rules: [{ pattern: new RegExp(`^insurance/policies/(${U})/${U}\\.pdf$`), rows: POLICIES }] },
 { prefix: 'claims/', rules: [{ pattern: new RegExp(`^claims/${U}/(?:photos|files|videos)/(${U})\\.(?:jpg|pdf|mp4|mov)$`), rows: CLAIM_FILES }] },
 { prefix: 'claim-reports/', rules: [{ pattern: new RegExp(`^claim-reports/videos/(${U})\\.(?:mp4|mov)$`), rows: REPORT_VIDEOS }, { pattern: new RegExp(`^claim-reports/photos/(${U})\\.jpg$`), rows: REPORT_VIDEOS }] },
 { prefix: 'load-recoveries/', rules: [{ pattern: new RegExp(`^load-recoveries/${U}/receipts/(${U})\\.pdf$`), rows: RECOVERY_RECEIPTS }] },
 { prefix: 'truck-owners/', rules: [{ pattern: new RegExp(`^truck-owners/${U}/contracts/${S}/(${U})\\.pdf$`), rows: OWNER_CONTRACTS }] },
] as const;

/**
 * Removes driver scan files nothing should keep: a file with no driver_documents row (the API stopped between storing it
 * and committing, or its driver was deleted) and a replaced scan Safety never verified whose best-effort removal failed.
 * Current scans, verified ones (kept when a reopened application replaces them) and ones the driver sent with their
 * application (kept when a renewal replaces them) are never touched, and neither is any
 * MVR, consent form (in either storage layout) or paper scan that a row names, or any saved signed copy. Runs at startup
 * and every 6 hours; overlapping instances are harmless because removal is idempotent. Each file is checked against its
 * own row, and any failure stops the sweep, so a failed query never reads as "nothing is referenced".
 *
 * An empty table is a normal answer, so an empty, older or wrong database would make every real file look like a leftover (REL-2).
 * So every folder is read before anything is removed, and the sweep removes nothing, not even a replaced scan, when more than
 * MAX_WITHOUT_ROW files have no row or more files have no row than have one. It then records FILES_WITHOUT_RECORDS, which System
 * health shows as Failing. Files too few to stop it wait NO_ROW_AGE_MS.
 */
@Injectable()
export class ScanSweeper implements OnApplicationBootstrap, BeforeApplicationShutdown {
 private readonly logger = new Logger('ScanSweeper');
 private timer: NodeJS.Timeout | null = null;
 private sweeping = false;
 constructor(private readonly db: DataSource, private readonly storage: StorageService) {}
 onApplicationBootstrap() {
  if (!this.storage.enabled) return;
  if (this.timer) clearInterval(this.timer);
  const sweep = () => void trackJob(this.db, 'SCAN_SWEEPER', () => this.sweep()).catch(() => undefined);
  sweep();
  this.timer = setInterval(sweep, SWEEP_MS);
  this.timer.unref();
 }
 beforeApplicationShutdown() { if (this.timer) clearInterval(this.timer); this.timer = null; }

 /** Returns how many leftover files it removed. `now` lets tests age the files instead of waiting. */
 async sweep(now = Date.now()): Promise<number> {
  if (this.sweeping || !this.storage.enabled) { unfinishedJobRun(); return 0; }
  this.sweeping = true;
  let removed = 0;
  try {
   const leftovers: string[] = [];
   let known = 0, withoutRow = 0;
   const byFolder: Record<string, number> = {};
   for (const swept of SWEPT) {
    const files = (await this.storage.list(swept.prefix)).filter(file => now - file.storedAt.getTime() >= LEFTOVER_SCAN_AGE_MS);
    for (const rule of swept.rules) {
     const matched = files.flatMap(file => { const id = rule.pattern.exec(file.key)?.[1]; return id ? [{ ...file, id }] : []; });
     for (let start = 0; start < matched.length; start += BATCH) {
      const batch = matched.slice(start, start + BATCH);
      const rows: { id: string; keep?: boolean }[] = await this.db.query(rule.rows, [batch.map(file => file.id)]);
      const keep = new Map(rows.map(row => [row.id, row.keep !== false]));
      for (const file of batch) {
       if (keep.has(file.id)) { known++; if (!keep.get(file.id)) leftovers.push(file.key); }
       else { withoutRow++; byFolder[swept.prefix] = (byFolder[swept.prefix] ?? 0) + 1; if (now - file.storedAt.getTime() >= NO_ROW_AGE_MS) leftovers.push(file.key); }
      }
     }
    }
   }
   // Counts for each folder kind only: keys name drivers.
   const where = Object.entries(byFolder).map(([folder, count]) => `${folder} ${count}`).join(', ');
   if (withoutRow > MAX_WITHOUT_ROW || withoutRow > known) {
    noteJobFailure({ code: 'FILES_WITHOUT_RECORDS' });
    this.logger.error(`Scan sweep stopped and removed nothing: ${withoutRow} stored files have no record in this database, ${known} have one (${where}). Check that the API is on the right database and storage`);
    return 0;
   }
   if (withoutRow) this.logger.warn(`Stored files with no record in this database: ${withoutRow} (${where}). Each is removed two weeks after it was stored`);
   for (const key of leftovers) { await this.storage.remove(key); removed++; }
   // A count only: keys name drivers.
   if (removed) this.logger.log(`Removed ${removed} leftover scan files`);
  } catch (error) { noteJobFailure(error); this.logger.error('Scan sweep failed; it runs again later'); }
  finally { this.sweeping = false; }
  return removed;
 }
}
