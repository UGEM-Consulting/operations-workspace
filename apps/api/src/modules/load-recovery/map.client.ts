import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Environment } from '../../config/environment';

/** Why there is no answer: a place it doesn't know, no truck route between them, or no answer at all. */
export class MapError extends Error {
 constructor(readonly code: string, readonly place?: string) { super(code); }
}
export interface Measured { /** The places it found, as text. */ found: string[]; /** Whole miles between each two of them. */ miles: number[] }

const LIMIT_MS = 10_000, MOST_MILES = 5000, MOST_TEXT = 80, LAYERS = ['locality', 'borough', 'localadmin'];
/** A place a little off a road (the middle of a ZIP) still has a route, up to 3 miles away. */
const RADIUS_METERS = 5000;
type Point = [number, number];
interface Feature { geometry?: { coordinates?: unknown }; properties?: Record<string, unknown> }

/**
 * openrouteservice (HeiGIT), section 98 slice 5a: the usual truck route between places. It gets only a checked city and state, or a ZIP: never a name, a load
 * number, a broker, an amount or the exact place. One fixed host, no redirects, 10 seconds for the whole question. The key goes in a header, never in the
 * address, and a failure is logged by its code only, never with a place or an answer.
 */
@Injectable()
export class MapClient {
 private readonly logger = new Logger('MapClient');
 constructor(private readonly config: ConfigService<Environment, true>) {}
 private get key() { return this.config.get('OPENROUTESERVICE_API_KEY', { infer: true }); }
 get ready() { return !!this.key; }

 async measure(places: string[]): Promise<Measured> {
  const signal = AbortSignal.timeout(LIMIT_MS);
  try {
   const spots = await Promise.all(places.map(place => this.find(place, signal)));
   const miles = await Promise.all(spots.slice(1).map((spot, index) => this.route(spots[index].at, spot.at, signal))), total = miles.reduce((sum, one) => sum + one, 0);
   if (total <= 0 || total >= MOST_MILES) throw new MapError('NO_ROUTE');
   return { found: spots.map(spot => spot.name), miles };
  } catch (error) {
   const failure = error instanceof MapError ? error : new MapError('BAD_ANSWER');
   this.logger.warn(`No estimate from the map service: ${failure.code}`);
   throw failure;
  }
 }

 /** A city of that name in that state, or the ZIP. The service also answers with a like-named city elsewhere, which is never taken. */
 private async find(place: string, signal: AbortSignal): Promise<{ at: Point; name: string }> {
  const zip = /^\d{5}$/.test(place), state = place.split(', ')[1];
  const query = new URLSearchParams({ text: place, size: '20', 'boundary.country': 'USA', layers: zip ? 'postalcode' : LAYERS.join(',') });
  const answer = await this.ask(`/pelias/v1/search?${query.toString()}`, { method: 'GET' }, signal) as { features?: unknown };
  if (!Array.isArray(answer?.features)) throw new MapError('BAD_ANSWER');
  const text = (feature: Feature, key: string) => { const value = feature.properties?.[key]; return typeof value === 'string' ? value : ''; };
  const right = (answer.features as Feature[]).filter(feature => text(feature, 'match_type') !== 'fallback' && (zip ? text(feature, 'name') === place : text(feature, 'region_a') === state && LAYERS.includes(text(feature, 'layer'))));
  const [best] = zip ? right : LAYERS.flatMap(layer => right.filter(feature => text(feature, 'layer') === layer)), at = best?.geometry?.coordinates;
  if (!best) throw new MapError('NOT_FOUND', place);
  if (!Array.isArray(at) || at.length < 2 || !at.slice(0, 2).every(Number.isFinite) || Math.abs(at[0] as number) > 180 || Math.abs(at[1] as number) > 90) throw new MapError('BAD_ANSWER');
  const name = [text(best, 'name'), ...(zip ? [text(best, 'locality')] : []), text(best, 'region')].filter(Boolean).join(', ').replace(/[\p{Cc}\p{Cf}]/gu, '').slice(0, MOST_TEXT);
  return { at: [at[0] as number, at[1] as number], name };
 }

 private async route(from: Point, to: Point, signal: AbortSignal): Promise<number> {
  if (from[0] === to[0] && from[1] === to[1]) return 0;
  const answer = await this.ask('/openrouteservice/v2/directions/driving-hgv/json', { method: 'POST', body: JSON.stringify({ coordinates: [from, to], radiuses: [RADIUS_METERS, RADIUS_METERS], units: 'mi', instructions: false, geometry: false }) }, signal) as { routes?: { summary?: { distance?: unknown } }[] };
  const summary = answer?.routes?.[0]?.summary;
  // Two places on one spot of the road: it leaves the distance out.
  const miles = summary && summary.distance === undefined ? 0 : summary?.distance;
  if (typeof miles !== 'number' || !Number.isFinite(miles) || miles < 0) throw new MapError('BAD_ANSWER');
  return Math.round(miles);
 }

 private async ask(path: string, init: RequestInit, signal: AbortSignal): Promise<unknown> {
  const key = this.key;
  if (!key) throw new MapError('NOT_SET_UP');
  let response: Response;
  try { response = await fetch(`${this.config.get('OPENROUTESERVICE_API_BASE', { infer: true })}${path}`, { ...init, headers: { authorization: key, accept: 'application/json', ...(init.body ? { 'content-type': 'application/json' } : {}) }, redirect: 'error', signal }); }
  catch (error) { throw new MapError((error as { name?: string }).name === 'TimeoutError' ? 'TIMEOUT' : 'NETWORK'); }
  if (!response.ok) {
   await response.body?.cancel().catch(() => undefined);
   // Its 404 is an answer about the places: no road nearby, or no truck route between them.
   throw new MapError(response.status === 404 && init.method === 'POST' ? 'NO_ROUTE' : `HTTP_${response.status}`);
  }
  try { return await response.json(); }
  catch (error) { throw new MapError((error as { name?: string }).name === 'TimeoutError' ? 'TIMEOUT' : 'BAD_ANSWER'); }
 }
}
