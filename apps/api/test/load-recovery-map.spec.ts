import { randomBytes } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { type Environment, OPENROUTESERVICE_API, validateEnvironment } from '../src/config/environment';
import { splitOf } from '../src/modules/load-recovery/estimates';
import { MapClient } from '../src/modules/load-recovery/map.client';
import { type FakeMap, fakeMap } from './fake-map';

// Section 98 slice 5a: the only code that talks to openrouteservice, against a local stand-in, and the split of its miles.
const KEY = 'fictional-map-key-0123456789==';
describe('Estimate miles: the map service', () => {
 let map: FakeMap, warn: jest.SpyInstance;
 const client = (key: string | undefined = KEY) => new MapClient({ get: (name: string) => name === 'OPENROUTESERVICE_API_KEY' ? key : map.url } as unknown as ConfigService<Environment, true>);
 beforeAll(async () => { map = await fakeMap(); warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined); });
 beforeEach(() => { map.asked.length = 0; map.fail = null; map.line = undefined; warn.mockClear(); });
 afterAll(async () => { warn.mockRestore(); await map.close(); });

 it('sends only the places, with the key in a header, and gives whole miles and the places it found', async () => {
  expect(await client().measure(['Denver, CO', 'Lincoln, NE', 'Chicago, IL'])).toEqual({ found: ['Denver, Colorado', 'Lincoln, Nebraska', 'Chicago, Illinois'], miles: [505, 505], line: null });
  expect(map.asked).toHaveLength(5);
  expect(map.asked.every(one => one.key === KEY && !one.url.includes(KEY))).toBe(true);
  // A look-up's address holds the place and three fixed settings, a route's nothing.
  expect(map.asked.filter(one => one.method === 'GET').map(one => Object.fromEntries(new URL(one.url, map.url).searchParams)).sort((a, b) => a.text.localeCompare(b.text))).toEqual(['Chicago, IL', 'Denver, CO', 'Lincoln, NE'].map(text => ({ text, size: '20', 'boundary.country': 'USA', layers: 'locality,borough,localadmin' })));
  expect(map.asked.filter(one => one.method === 'POST').map(one => one.url)).toEqual(Array(2).fill('/openrouteservice/v2/directions/driving-hgv/json'));
  expect(map.asked.filter(one => one.path === '/openrouteservice/v2/directions/driving-hgv/json').map(one => one.body)).toEqual(expect.arrayContaining([{ coordinates: [[0, 40], [50.5, 40]], radiuses: [5000, 5000], units: 'mi', instructions: false, geometry: false }]));
 });
 it('gives the route to draw when asked, and the miles without it when the line can’t be read', async () => {
  const trip = ['Denver, CO', 'Lincoln, NE', 'Chicago, IL'];
  expect((await client().measure(trip, true)).line).toEqual({ driven: [[0, 40], [25.25, 41], [50.5, 40]], left: [[50.5, 40], [75.75, 41], [101, 40]] });
  expect(map.asked.filter(one => one.method === 'POST').every(one => (one.body as { geometry: boolean }).geometry)).toBe(true);
  // Two places on one spot are a stretch of no miles, drawn as a dot.
  expect((await client().measure(['Denver, CO', 'Denver, CO', 'Chicago, IL'], true)).line!.driven).toEqual([[0, 40], [0, 40]]);
  for (const line of ['not a line', 7, { coordinates: [[0, 40]] }]) { map.line = line; expect(await client().measure(trip, true)).toMatchObject({ miles: [505, 505], line: null }); }
 });
 it('never takes a like-named place in another state, and prefers a city to its township', async () => {
  expect(await client().measure(['Springfield, NE', '68508'])).toEqual({ found: ['Springfield, Nebraska', '68508, Lincoln, Nebraska'], miles: [15], line: null });
  await expect(client().measure(['Denver, CO', 'Lincon, NE'])).rejects.toMatchObject({ code: 'NOT_FOUND', place: 'Lincon, NE' });
 });
 it('takes the place with the typed name first, even one the service calls a guess, and no other guess', async () => {
  expect((await client().measure(['Denver, CO', 'St. Louis, MO'])).found).toEqual(['Denver, Colorado', 'Saint Louis, Missouri']);
  await expect(client().measure(['Denver, CO', 'Mercy Hospital, NE'])).rejects.toMatchObject({ code: 'NOT_FOUND', place: 'Mercy Hospital, NE' });
 });
 it('says when there is no route, or no miles', async () => {
  await expect(client().measure(['Denver, CO', 'Honolulu, HI'])).rejects.toMatchObject({ code: 'NO_ROUTE' });
  await expect(client().measure(['Denver, CO', 'Denver, CO'])).rejects.toMatchObject({ code: 'SAME_PLACE' });
  await expect(client().measure(['Denver, CO', 'Far Point, AK'])).rejects.toMatchObject({ code: 'NO_ROUTE' });
  // Stopped in the city it started from: those miles are 0, the rest are not.
  expect((await client().measure(['Denver, CO', 'Denver, CO', 'Chicago, IL'])).miles).toEqual([0, 1010]);
 });
 it('shows a place’s name as at most 80 plain characters', async () => {
  const { found: [name] } = await client().measure(['Long Name, NE', 'Chicago, IL']); expect(name).toHaveLength(80); expect(name).toMatch(/^Long Namee+$/);
 });
 it('never follows it to another address', async () => {
  const other = await fakeMap(); map.fail = { redirect: other.url };
  try { await expect(client().measure(['Denver, CO', 'Chicago, IL'])).rejects.toMatchObject({ code: 'NETWORK' }); expect(other.asked).toEqual([]); } finally { await other.close(); }
 });
 it.each([['an outage', { status: 503 }, 'HTTP_503'], ['a refused key', { status: 403 }, 'HTTP_403'], ['too many questions', { status: 429 }, 'HTTP_429'], ['words that aren’t JSON', { body: '<html>Denver, CO</html>' }, 'BAD_ANSWER'], ['JSON of another shape', { body: '{"features":"no"}' }, 'BAD_ANSWER']])('answers %s with a code, and logs no place, key or answer', async (_what, fail, code) => {
  map.fail = fail;
  await expect(client().measure(['Denver, CO', 'Chicago, IL'])).rejects.toMatchObject({ code });
  expect(warn).toHaveBeenCalledTimes(1); expect(warn).toHaveBeenCalledWith(`No estimate from the map service: ${code}`);
 });
 it('stops waiting after its time limit', async () => {
  map.fail = { hang: true };
  const limit = jest.spyOn(AbortSignal, 'timeout').mockImplementation(() => { const stop = new AbortController(); setTimeout(() => stop.abort(new DOMException('late', 'TimeoutError')), 50); return stop.signal; });
  try { await expect(client().measure(['Denver, CO', 'Chicago, IL'])).rejects.toMatchObject({ code: 'TIMEOUT' }); expect(limit).toHaveBeenCalledTimes(1); expect(limit).toHaveBeenCalledWith(10_000); } finally { limit.mockRestore(); }
 });
 it('asks nothing without a key', async () => {
  const none = new MapClient({ get: (name: string) => name === 'OPENROUTESERVICE_API_KEY' ? undefined : map.url } as unknown as ConfigService<Environment, true>);
  expect(none.ready).toBe(false); await expect(none.measure(['Denver, CO', 'Chicago, IL'])).rejects.toMatchObject({ code: 'NOT_SET_UP' }); expect(map.asked).toEqual([]);
 });
});

describe('Estimate miles: the split', () => {
 const whole = { startMiles: 0, beforeMiles: 0 }, half = { drivenMiles: 505, leftMiles: 505 };
 it('keeps the rate confirmation’s miles as the whole trip, to a whole mile', () => {
  expect(splitOf(half, 1000, whole)).toEqual({ miles: 500, driven: 500, left: 500, wholeMiles: 1000, total: 1000, mapMiles: 1010, whole: 1010, far: false });
  expect(splitOf({ drivenMiles: 1, leftMiles: 2 }, 1000, whole)).toMatchObject({ driven: 333, left: 667 });
 });
 it('offers the map’s total when no whole trip is typed', () => expect(splitOf(half, null, whole)).toMatchObject({ miles: 505, left: 505, total: null, whole: 1010, far: false }));
 it('splits only the miles that were left at a later stop, and adds the driver’s own from before', () => {
  expect(splitOf({ drivenMiles: 195, leftMiles: 310 }, 1000, { startMiles: 0, beforeMiles: 500 })).toMatchObject({ miles: 193, driven: 193, left: 307, total: 500 });
  expect(splitOf({ drivenMiles: 195, leftMiles: 310 }, 1000, { startMiles: 500, beforeMiles: 500 })).toMatchObject({ miles: 693, driven: 193 });
 });
 it('warns when the map and the typed miles are more than 10% apart', () => {
  const far = (map: number, typed: number) => splitOf({ drivenMiles: map, leftMiles: 0 }, typed, whole).far;
  expect([far(1100, 1000), far(1101, 1000), far(900, 1000), far(899, 1000)]).toEqual([false, true, false, true]);
 });
});

describe('Estimate miles: its settings', () => {
 const base = { DATABASE_URL: 'postgresql://localhost/operations_m2_test', CORS_ORIGINS: 'http://localhost:3000', WEB_ORIGIN: 'http://localhost:3000', SESSION_SECRET: 's'.repeat(40), BFF_SHARED_SECRET: 'b'.repeat(40) };
 const check = (over: Record<string, unknown>) => () => validateEnvironment({ NODE_ENV: 'test', ...base, ...over });
 it('is optional, and its key may only go to its own host or a local stand-in', () => {
  expect(check({})()).toMatchObject({ OPENROUTESERVICE_API_BASE: OPENROUTESERVICE_API }); expect(check({ OPENROUTESERVICE_API_KEY: '' })().OPENROUTESERVICE_API_KEY).toBeUndefined();
  expect(check({ OPENROUTESERVICE_API_KEY: KEY, OPENROUTESERVICE_API_BASE: 'http://127.0.0.1:4010' })()).toMatchObject({ OPENROUTESERVICE_API_KEY: KEY });
  expect(check({ OPENROUTESERVICE_API_KEY: KEY })).toThrow('OPENROUTESERVICE_API_BASE may only target a local test server');
  expect(check({ OPENROUTESERVICE_API_KEY: KEY, OPENROUTESERVICE_API_BASE: 'https://maps.example.test' })).toThrow('OPENROUTESERVICE_API_BASE'); expect(check({ OPENROUTESERVICE_API_KEY: 'two words and more words' })).toThrow('OPENROUTESERVICE_API_KEY');
 });
 it('sends the key to openrouteservice only, in production and on staging', () => {
  const web = 'https://workspace.example.test', hosted = { NODE_ENV: 'production', PHONE_HASH_KEY: randomBytes(32).toString('base64'), CORS_ORIGINS: web, WEB_ORIGIN: web, OPENROUTESERVICE_API_KEY: KEY };
  for (const DEPLOYMENT_PURPOSE of ['production', 'staging']) {
   expect(check({ ...hosted, DEPLOYMENT_PURPOSE })()).toMatchObject({ OPENROUTESERVICE_API_BASE: 'https://api.heigit.org' });
   for (const OPENROUTESERVICE_API_BASE of ['https://maps.example.test', 'http://api.heigit.org', 'http://127.0.0.1:9']) expect(check({ ...hosted, DEPLOYMENT_PURPOSE, OPENROUTESERVICE_API_BASE })).toThrow('must be the openrouteservice API');
  }
 });
});
