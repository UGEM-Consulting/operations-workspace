import 'maplibre-gl/dist/maplibre-gl.css';
import { type GeoJSONSource, LngLatBounds, Map as RouteMapView, Marker, setWorkerUrl } from 'maplibre-gl';
import { markElement, type Picture, setNames } from './map-marks';
import { boundsOf, LEFT, LINES, marksOf } from './route';
import type { Point, Route } from './types';

// The real map (section 98, slice 5b): MapLibre with OpenFreeMap's picture, loaded only when a map is on the page. The browser asks OpenFreeMap for the pieces on
// screen, so it learns the area looked at and never a name, a load or a driver. The route is ours, drawn over it.
const STYLES = { light: 'https://tiles.openfreemap.org/styles/positron', dark: 'https://tiles.openfreemap.org/styles/dark' };
/** The lower 48 states, before there is a route. */
const COUNTRY: [number, number, number, number] = [-125, 24.5, -66.5, 49.5];
/** The picture's own towns come back from here on: over a whole route they would hide its places, some with the same name. */
const TOWNS_FROM = 7.5;
const HOST = new URL(STYLES.light).origin;
/** Without a picture by then, the page says so. */
const WAIT_MS = 15_000;

export function openMap(box: HTMLElement, routeNow: () => Route | null, { dark, label, onReady, onFail }: { dark: boolean; label: string; onReady: () => void; onFail: () => void }): Picture {
  setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).toString());
  const color = (name: string) => getComputedStyle(box).getPropertyValue(name).trim(), still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const map = new RouteMapView({ container: box, style: dark ? STYLES.dark : STYLES.light, bounds: COUNTRY, fitBoundsOptions: { padding: 8 }, maxZoom: 16, attributionControl: false, cooperativeGestures: true, dragRotate: false, pitchWithRotate: false, touchPitch: false, renderWorldCopies: false,
    // Whatever its style may name one day, the browser asks nobody but OpenFreeMap.
    transformRequest: url => ({ url: /^https?:/.test(url) && new URL(url).origin !== HOST && !url.startsWith(location.origin) ? 'data:,' : url }), locale: { 'Map.Title': label } });
  map.touchZoomRotate.disableRotation(); map.keyboard.disableRotation();
  let marks: { marker: Marker; name: HTMLElement; at: Point; dot: boolean }[] = [], road: Point[][] = [], ready = false;
  const names = () => { const { clientWidth: width, clientHeight: height } = box; setNames(marks.map(({ name, at, dot }) => ({ name, dot, ...pick(map.project(at)) })), { width, height }, road.map(line => line.map(point => pick(map.project(point))))); };
  const pick = ({ x, y }: { x: number; y: number }) => ({ x, y });
  function whole(animate = !still) {
    const route = routeNow(), [west, south, east, north] = route ? boundsOf(route) : COUNTRY;
    void map.fitBounds(new LngLatBounds([west, south], [east, north]), { padding: route ? 40 : 8, maxZoom: 13, animate });
  }
  function draw() {
    if (!ready) return;
    const route = routeNow(), lines = route ? [...route.legs.map((leg, index) => ({ points: leg.line, color: color(LINES[index % LINES.length]), left: false })), { points: route.left.line, color: color(LEFT), left: true }] : [];
    void (map.getSource('route') as GeoJSONSource).setData({ type: 'FeatureCollection', features: lines.map(({ points, ...properties }) => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates: points } })) });
    marks.forEach(({ marker }) => marker.remove());
    marks = (route ? marksOf(route) : []).map(mark => { const { box: element, name } = markElement(mark); return { marker: new Marker({ element, anchor: 'top-left' }).setLngLat(mark.at).addTo(map), name, at: mark.at, dot: !!mark.dot }; });
    road = lines.map(({ points }) => points); whole(false); names();
  }
  // A tab nobody looks at draws nothing, so the wait counts only while it is seen.
  let late: ReturnType<typeof setTimeout> | undefined;
  const wait = () => { clearTimeout(late); if (!document.hidden) late = setTimeout(fail, WAIT_MS); }, stop = () => { clearTimeout(late); document.removeEventListener('visibilitychange', wait); };
  // A failure is final: a picture that comes after it would be drawn in a box that is gone, and take the message away. MapLibre is let finish what it was saying first.
  let failed = false, gone = false, styled = false;
  const remove = () => { stop(); if (!gone) { gone = true; map.remove(); } };
  function fail() { if (!ready && !failed && !gone) { failed = true; stop(); onFail(); setTimeout(remove); } }
  document.addEventListener('visibilitychange', wait); wait();
  // Before it is drawn: no style, no list of pieces, or no way to draw at all. A missing piece, or its icons, leaves a gap and nothing else.
  map.on('style.load', () => { styled = true; });
  map.on('error', event => { if (!styled || ('sourceId' in event && !('tile' in event))) fail(); });
  map.on('load', () => {
    if (failed) return;
    stop(); ready = true; onReady();
    // Every trip is in one country: its name would only cover the route.
    for (const { id, maxzoom } of map.getStyle().layers) {
      if (/^(label|place)_country/.test(id)) map.setLayoutProperty(id, 'visibility', 'none');
      else if (/^(label|place)_(city|town)/.test(id)) map.setLayerZoomRange(id, TOWNS_FROM, Math.max(TOWNS_FROM, maxzoom ?? 24));
    }
    map.addSource('route', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    const paint = { 'line-color': ['get', 'color'], 'line-width': 5 } as const;
    map.addLayer({ id: 'route-left', type: 'line', source: 'route', filter: ['==', ['get', 'left'], true], layout: { 'line-join': 'round' }, paint: { ...paint, 'line-color': ['get', 'color'], 'line-dasharray': [1.8, 1.2] } });
    map.addLayer({ id: 'route-driven', type: 'line', source: 'route', filter: ['==', ['get', 'left'], false], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { ...paint, 'line-color': ['get', 'color'] } });
    draw();
  });
  map.on('moveend', names);
  return { draw, zoom: by => { void map.zoomTo(map.getZoom() + by, { animate: !still }); }, whole: () => whole(), remove };
}
