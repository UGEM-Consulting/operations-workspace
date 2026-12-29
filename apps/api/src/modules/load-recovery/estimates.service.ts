import { BadRequestException, ConflictException, HttpException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { attemptKey, countAttempts, readAttempts } from '../auth/attempts';
import type { User } from '../users/user.entity';
import { ESTIMATE, estimateView, type EstimateRow, lastStretch, nextStretch, type Places } from './estimates';
import type { EstimateDto } from './load-recovery.dto';
import { MapClient, MapError, type Measured } from './map.client';
import { type LoadRecoveryRow, requireLoadRecovery } from './store';

const HOUR = 3600, EACH_HOUR = 30, EACH_DAY = 300;
const LATER = 'Miles can’t be estimated right now. Type them. Save as usual.';
/** What to add, and where: Price and miles is on the page only until the load is over. */
const needs = ({ from, to }: Places, status: string) => status === 'AMOUNTS' ? 'A place is missing, so miles can’t be estimated. Type the miles.'
 : `Add ${[!from && 'the origin', !to && 'where the load delivers to'].filter(Boolean).join(' and ')} ${status === 'FINDING' ? 'under What to offer' : 'in Price and miles'} on the load recovery’s page first, or type the miles.`;

/**
 * Estimate miles (section 98, slice 5a): asks the map service about the checked places and keeps its answer, so that saving only names it. Nothing else about the
 * load changes. The only places sent are a city and state, or a ZIP: every one of them passed isPlace when it was typed.
 */
@Injectable()
export class LoadRecoveryEstimatesService {
 constructor(private readonly db: DataSource, private readonly map: MapClient) {}

 async make(user: User, id: string, dto: EstimateDto) {
  requireLoadRecovery(user);
  const [recovery]: LoadRecoveryRow[] = await this.db.query(`SELECT * FROM load_recoveries WHERE id = $1`, [id]);
  if (!recovery) throw new NotFoundException();
  const { from, stop, to } = await this.places(recovery, dto), { found, miles, line } = await this.ask(user, [from, stop, to].filter((place): place is string => !!place));
  const [row]: EstimateRow[] = await this.db.query(`INSERT INTO load_recovery_estimates ("recoveryId", "fromPlace", "stopPlace", "toPlace", found, "drivenMiles", "leftMiles", "createdBy", line) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING ${ESTIMATE}`,
   [id, from, stop, to, JSON.stringify(found), miles[0], miles[1] ?? 0, user.id, line && JSON.stringify(line)]);
  return { ...estimateView(row), line };
 }

 /** Typed places where the form has them, else those saved. */
 private async places(recovery: LoadRecoveryRow, dto: EstimateDto): Promise<Places & { from: string; to: string }> {
  const { status } = recovery, all = ({ from, stop, to }: Places, words?: string) => { if (!from || !to || dto.about !== 'EMPTY' && !stop) throw new BadRequestException(words ?? needs({ from, stop, to }, status)); return { from, stop, to }; };
  const open = dto.about === 'EMPTY' ? ['FINDING'] : dto.about === 'STOP' ? ['ON_THE_WAY'] : dto.about === 'PRICE_MILES' ? ['FINDING', 'ON_THE_WAY'] : ['FINDING', 'ON_THE_WAY', 'AMOUNTS'];
  if (!open.includes(status)) throw new ConflictException('This changed since you opened it. Reload the page and try again.');
  if (dto.about === 'EMPTY') return all({ from: dto.place ?? null, stop: null, to: recovery.stoppedAt }, 'Type where the driver is now first.');
  if (dto.about === 'STOP') return all({ ...await nextStretch(this.db, recovery), stop: dto.stoppedAt ?? null }, dto.stoppedAt ? undefined : 'Type where the driver stopped first.');
  const stretch = await lastStretch(this.db, recovery);
  if (!stretch || dto.about === 'PRICE_MILES' && recovery.stoppedDriverId) throw new ConflictException('This changed since you opened it. Reload the page and try again.');
  return dto.about === 'AMOUNTS' ? all(stretch) : all({ from: stretch.row.fromPlace ?? dto.origin ?? null, stop: dto.stoppedAt ?? null, to: dto.deliversTo ?? null }, 'Type the origin, where it stopped and where it delivers to first.');
 }

 /** Counted only when the service is really asked: both limits are read first, and counting them decides between two people at once. */
 private async ask(user: User, places: string[]): Promise<Measured> {
  if (!this.map.ready) throw new ServiceUnavailableException(LATER);
  const [own, all] = [user.id, 'workspace'].map(who => attemptKey('load-recovery-estimates', who));
  const within = ([mine, day]: number[]) => {
   if (mine > EACH_HOUR) throw new HttpException('You have used this hour’s estimates. Type the miles, or wait.', 429);
   if (day > EACH_DAY) throw new HttpException('The map’s limit for today is reached. Type the miles.', 429);
  };
  within([await readAttempts(this.db, own) + 1, await readAttempts(this.db, all) + 1]);
  within(await countAttempts(this.db, [{ key: own, seconds: HOUR }, { key: all, seconds: 24 * HOUR }]));
  try { return await this.map.measure(places, places.length > 2); }
  catch (error) {
   if (error instanceof MapError && error.code === 'NOT_FOUND') throw new BadRequestException(`We couldn’t find ${error.place}. Check the spelling, or type the miles.`);
   if (error instanceof MapError && error.code === 'SAME_PLACE') throw new BadRequestException(`${places.length > 2 ? 'These' : 'Both'} places are the same on the map, so there are no miles to estimate. Check them, or type the miles.`);
   if (error instanceof MapError && error.code === 'NO_ROUTE') throw new BadRequestException('The map found no truck route between these places. Check them, or type the miles.');
   throw new ServiceUnavailableException(LATER);
  }
 }
}
