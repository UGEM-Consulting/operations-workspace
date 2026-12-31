import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { LoadRecoveryListQuery } from '../load-recovery/load-recovery.dto';
import { LoadRecoveryReadersService } from '../load-recovery/readers.service';
import type { User } from '../users/user.entity';
import { requireView } from '../users/view-access';
import { pick, pickAll } from './pick';

/** What a viewer gets of a recovery, taken from what its readers get: no note, no reason, and not how many drivers were asked. */
const FIELDS = ['id', 'number', 'numberLabel', 'status', 'problem', 'stoppedAt', 'origin', 'deliversTo', 'loadNumber', 'broker', 'deliveryDue', 'mc', 'dispatcher', 'dispatcherRemoved', 'manager', 'createdBy', 'createdAt', 'driverName', 'truckNumber',
 'truckType', 'trailerNumber', 'firstStoppedAt', 'firstStopProblem', 'deliveredAt', 'late', 'givenTo', 'givenKind', 'givenTruck', 'firstDrives', 'expectedAt'] as const;
const STEP = ['id', 'kind', 'createdAt', 'by', 'own', 'driver', 'metadata'] as const;
const NOTES = ['NOTE', 'NOTE_CLEARED'];

/** Load recovery, view only (section 102 slice 2): every recovery, read through its readers' own queries and then narrowed. Reads only. */
@Injectable()
export class LoadRecoveryViewService {
 constructor(private readonly db: DataSource, private readonly readers: LoadRecoveryReadersService) {}

 async list(user: User, query: LoadRecoveryListQuery) {
  await requireView(this.db, user, 'LOAD_RECOVERY');
  const { items, ...page } = await this.readers.listFor(null, query);
  return { ...page, items: pickAll(items, FIELDS) };
 }

 async detail(user: User, id: string) {
  await requireView(this.db, user, 'LOAD_RECOVERY');
  const { recovery, events } = await this.readers.detailFor(null, user, id, false);
  return { reader: true, recovery: pick(recovery, FIELDS), events: pickAll(events.filter(event => !NOTES.includes(event.kind)), STEP) };
 }
}
