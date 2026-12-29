import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Environment } from '../../config/environment';
import { type Point, type RouteLine, shortLine, unpackLine } from './route-line';

/** Why there is no answer: a place it doesn't know, no truck route between them, no miles because they are one place, or no answer at all. */
export class MapError extends Error {
 constructor(readonly code: string, readonly place?: string) { super(code); }
}
export interface Measured { /** The places it found, as text. */ found: string[]; /** Whole miles between each two of them. */ miles: number[]; /** The route to draw; null when it wasn't asked for, or can't be read: the miles count without it. */ line: RouteLine | null }

const LIMIT_MS = 10_000, MOST_MILES = 5000, MOST_TEXT = 80, LAYERS = ['locality', 'borough', 'localadmin'];
/** A place a little off a road (the middle of a ZIP) still has a route, up to 3 miles away. */
const RADIUS_METERS = 5000;
/** One name however it is written: "St. Louis" and "Saint Louis", "Coeur d’Alene" and "Coeur d'Alene". */
const plain = (name: string) => name.normalize('NFD').toLowerCase().replace(/\b(st|ft|mt)\b/g, short => ({ st: 'saint', ft: 'fort', mt: 'mount' })[short]!).replace(/[^a-z0-9]/g, '');
interface Feature { geometry?: { coordinates?: unknown }; properties?: Record<string, unknown> }

/**
 * openrouteservice (HeiGIT), section 98 slice 5a: the usual truck route between places. It gets only the place fields, each checked to look like a city and state, or a ZIP: no
 * other field is ever sent. A name typed as a city ("Mercy Hospital, NE") can't be told apart, so every place field says City only. One fixed host, no redirects, 10 seconds for the whole question. The key goes in a header, never in the
 * address, and a failure is logged by its code only, never with a place or an answer.
 */
@Injectable()
export class MapClient {
 private readonly logger = new Logger('MapClient');
 constructor(private readonly config: ConfigService<Environment, true>) {}
 private get key() { return this.config.get('OPENROUTESERVICE_API_KEY', { infer: true }); }
 get ready() { return !!this.key; }

 /** `draw`: three places, and the route between them to draw. */
 async measure(places: string[], draw = false): Promise<Measured> {
  const signal = AbortSignal.timeout(LIMIT_MS);
  try {
   const spots = await Promise.all(places.map(place => this.find(place, signal)));
   const routes = await Promise.all(spots.slice(1).map((spot, index) => this.route(spots[index].at, spot.at, draw, signal))), miles = routes.map(route => route.miles), [driven, left] = routes, total = miles.reduce((sum, one) => sum + one, 0);
   if (total <= 0) throw new MapError('SAME_PLACE');
   if (total >= MOST_MILES) throw new MapError('NO_ROUTE');
   return { found: spots.map(spot => spot.name), miles, line: draw && driven?.line && left?.line ? { driven: driven.line, left: left.line } : null };
  } catch (error) {
   const failure = error instanceof MapError ? error : new MapError('BAD_ANSWER');
   this.logger.warn(`No estimate from the map service: ${failure.code}`);
   throw failure;
  }
 }

 /** The city in the typed state, or the ZIP. A like-named city in another state is never taken. One with the typed name comes first, as the service puts Kaneohe before
  *  Honolulu, and is taken even when it calls it a guess, as it does Denver; its other guesses aren't. */
 private async find(place: string, signal: AbortSignal): Promise<{ at: Point; name: string }> {
  const zip = /^\d{5}$/.test(place), [city, state] = place.split(', '), named = (feature: Feature) => plain(text(feature, 'name')) === plain(city);
  const text = (feature: Feature, key: string) => { const value = feature.properties?.[key]; return typeof value === 'string' ? value : ''; };
  const query = new URLSearchParams({ text: place, size: '20', 'boundary.country': 'USA', layers: zip ? 'postalcode' : LAYERS.join(',') });
  const answer = await this.ask(`/pelias/v1/search?${query.toString()}`, { method: 'GET' }, signal) as { features?: unknown };
  if (!Array.isArray(answer?.features)) throw new MapError('BAD_ANSWER');
  const right = (answer.features as Feature[]).filter(feature => zip ? named(feature) : text(feature, 'region_a') === state && LAYERS.includes(text(feature, 'layer')) && (named(feature) || text(feature, 'match_type') !== 'fallback'));
  const [best] = right.sort((a, b) => Number(named(b)) - Number(named(a)) || LAYERS.indexOf(text(a, 'layer')) - LAYERS.indexOf(text(b, 'layer'))), at = best?.geometry?.coordinates;
  if (!best) throw new MapError('NOT_FOUND', place);
  if (!Array.isArray(at) || at.length < 2 || !at.slice(0, 2).every(Number.isFinite) || Math.abs(at[0] as number) > 180 || Math.abs(at[1] as number) > 90) throw new MapError('BAD_ANSWER');
  const name = [text(best, 'name'), ...(zip ? [text(best, 'locality')] : []), text(best, 'region')].filter(Boolean).join(', ').replace(/[\p{Cc}\p{Cf}]/gu, '').slice(0, MOST_TEXT);
  return { at: [at[0] as number, at[1] as number], name };
 }

 private async route(from: Point, to: Point, draw: boolean, signal: AbortSignal): Promise<{ miles: number; line: Point[] | null }> {
  if (from[0] === to[0] && from[1] === to[1]) return { miles: 0, line: [from, to] };
  const answer = await this.ask('/openrouteservice/v2/directions/driving-hgv/json', { method: 'POST', body: JSON.stringify({ coordinates: [from, to], radiuses: [RADIUS_METERS, RADIUS_METERS], units: 'mi', instructions: false, geometry: draw }) }, signal) as { routes?: { summary?: { distance?: unknown }; geometry?: unknown }[] };
  const summary = answer?.routes?.[0]?.summary;
  // Two places on one spot of the road: it leaves the distance out.
  const miles = summary && summary.distance === undefined ? 0 : summary?.distance;
  if (typeof miles !== 'number' || !Number.isFinite(miles) || miles < 0) throw new MapError('BAD_ANSWER');
  const line = draw ? unpackLine(answer.routes![0].geometry) : null;
  return { miles: Math.round(miles), line: line && shortLine(line) };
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
