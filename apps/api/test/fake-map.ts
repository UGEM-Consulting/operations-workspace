import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/** A local stand-in for openrouteservice: fictional miles on a straight line, and every request it got. */
export interface FakeMap { url: string; asked: { method: string; path: string; /** The whole address, as sent. */ url: string; text: string | null; key: string | undefined; body: unknown }[]; /** Answers everything with this instead. */ fail: { status?: number; body?: string; hang?: boolean; redirect?: string } | null; /** Its packed line, instead of one through 41 degrees north. */ line?: unknown; close: () => Promise<void> }
/** Google's packed line, five decimals, latitude first, as the service sends it. */
export const packed = (points: [number, number][]) => { let was = [0, 0]; return points.map(([x, y]) => { const now = [Math.round(y * 1e5), Math.round(x * 1e5)], out = now.map((one, axis) => { let value = one - was[axis]; value = value < 0 ? ~(value << 1) : value << 1; let text = ''; while (value >= 32) { text += String.fromCharCode((32 | value & 31) + 63); value >>>= 5; } return text + String.fromCharCode(value + 63); }).join(''); was = now; return out; }).join(''); };
/** Longitude is the miles from Denver, latitude how far off the road. */
const PLACES: Record<string, [string, string, string, number, string?, string?][]> = {
 // It calls the real Denver a guess, puts Kaneohe before Honolulu, and writes short names out.
 'Denver, CO': [['Denver', 'Colorado', 'CO', 0, 'locality', 'fallback']], 'St. Louis, MO': [['Saint Louis', 'Missouri', 'MO', 80, 'locality', 'fallback']], 'Mercy Hospital, NE': [['Mercer', 'Nebraska', 'NE', 57, 'locality', 'fallback']], 'Lincoln, NE': [['Lincoln', 'Nebraska', 'NE', 50.5]], 'Des Moines, IA': [['Des Moines', 'Iowa', 'IA', 70]], 'Chicago, IL': [['Chicago', 'Illinois', 'IL', 101]], 'Omaha, NE': [['Omaha', 'Nebraska', 'NE', 56]],
 // The best match is in another state; the right one comes later, and a township before its city.
 'Springfield, NE': [['Springfield', 'Georgia', 'GA', 90], ['Springfield Township', 'Nebraska', 'NE', 10, 'localadmin'], ['Springfield', 'Nebraska', 'NE', 52]],
 // Too far, and a name no page should show as it came.
 'Far Point, AK': [['Far Point', 'Alaska', 'AK', 170]], 'Long Name, NE': [['Long Name\u0007\u202e' + 'e'.repeat(200), 'Nebraska', 'NE', 51]],
 'Lincon, NE': [['Linconia', 'Pennsylvania', 'PA', 99]], '68508': [['68508', 'Nebraska', 'NE', 50.5, 'postalcode']], 'Honolulu, HI': [['Kaneohe', 'Hawaii', 'HI', 3], ['Honolulu', 'Hawaii', 'HI', -157]],
};
export async function fakeMap(): Promise<FakeMap> {
 const map: FakeMap = { url: '', asked: [], fail: null, close: () => new Promise(resolve => { server.closeAllConnections(); server.close(() => resolve()); }) };
 const server: Server = createServer((req, res) => {
  let sent = ''; req.on('data', chunk => { sent += chunk; });
  req.on('end', () => {
   const url = new URL(req.url!, 'http://localhost'), text = url.searchParams.get('text'), body = sent ? JSON.parse(sent) as { coordinates: [number, number][]; geometry?: boolean } : null;
   map.asked.push({ method: req.method!, path: url.pathname, url: req.url!, text, key: req.headers.authorization, body });
   const answer = (status: number, value: unknown) => { res.statusCode = status; res.setHeader('content-type', 'application/json'); res.end(typeof value === 'string' ? value : JSON.stringify(value)); };
   if (map.fail?.hang) return;
   if (map.fail?.redirect) { res.statusCode = 302; res.setHeader('location', map.fail.redirect); res.end(); return; }
   if (map.fail) { answer(map.fail.status ?? 200, map.fail.body ?? '{}'); return; }
   if (text !== null) { answer(200, { features: (PLACES[text] ?? []).map(([name, region, region_a, x, layer = 'locality', match_type = 'exact']) => ({ geometry: { coordinates: [x, 40] }, properties: { name, region, region_a, layer, match_type, ...(layer === 'postalcode' ? { locality: 'Lincoln' } : {}) } })) }); return; }
   const { coordinates: [from, to], geometry } = body!;
   if (to[0] < -150) { answer(404, { error: { code: 2009, message: 'Route could not be found' } }); return; }
   answer(200, { routes: [{ summary: { distance: Math.abs(to[0] - from[0]) * (to[0] > 160 ? 30 : 10) + 0.2 }, ...(geometry ? { geometry: map.line ?? packed([from, [(from[0] + to[0]) / 2, 41], to]) } : {}) }] });
  });
 });
 await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
 map.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
 return map;
}
