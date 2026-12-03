// Address, buildings, route and door logic. Every answer is real data or marked "likely".

const PDOK_SUGGEST = 'https://api.pdok.nl/bzk/locatieserver/search/v3_1/suggest';
const PDOK_LOOKUP = 'https://api.pdok.nl/bzk/locatieserver/search/v3_1/lookup';
const BAG_VBO = 'https://api.pdok.nl/kadaster/bag/ogc/v2/collections/verblijfsobject/items';
const OSRM = 'https://routing.openstreetmap.de/routed-bike/route/v1/driving/';

// Every request gives up after a while, so one slow free service can never freeze a search or a re-route.
export function getJSON(url, init = {}, ms = 8000) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  return fetch(url, { ...init, signal: ctl.signal })
    .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .finally(() => clearTimeout(t));
}

/* ---------- small geometry helpers (metres around a point) ---------- */
const R = 6378137;
export function toLocal(lng, lat, o) { // metres east/north of o
  return [ (lng - o[0]) * Math.PI / 180 * R * Math.cos(o[1] * Math.PI / 180), (lat - o[1]) * Math.PI / 180 * R ];
}
export function toLngLat(x, y, o) {
  return [ o[0] + x / (R * Math.cos(o[1] * Math.PI / 180)) * 180 / Math.PI, o[1] + y / R * 180 / Math.PI ];
}
export function dist(a, b) { const o = a; const p = toLocal(b[0], b[1], o); return Math.hypot(p[0], p[1]); }
export function bearing(a, b) {
  const t = Math.PI / 180, y = Math.sin((b[0] - a[0]) * t) * Math.cos(b[1] * t),
    x = Math.cos(a[1] * t) * Math.sin(b[1] * t) - Math.sin(a[1] * t) * Math.cos(b[1] * t) * Math.cos((b[0] - a[0]) * t);
  return (Math.atan2(y, x) / t + 360) % 360;
}
function pointInRing(p, ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi + 1e-15) + xi) c = !c;
  }
  return c;
}
function polysOf(g) { return g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []; }

/* ---------- Dutch RD coordinates, used to find our 1 km building files ---------- */
export function wgs2rd(lat, lon) {
  const dp = 0.36 * (lat - 52.15517440), dl = 0.36 * (lon - 5.38720621);
  const Rr = [[0,1,190094.945],[1,1,-11832.228],[2,1,-114.221],[0,3,-32.391],[1,0,-0.705],[3,1,-2.340],[1,3,-0.608],[0,2,-0.008],[2,3,0.148]];
  const Ss = [[1,0,309056.544],[0,2,3638.893],[2,0,73.077],[1,2,-157.984],[3,0,59.788],[0,1,0.433],[2,2,-6.439],[1,1,-0.032],[0,4,0.092],[1,4,-0.054]];
  let x = 155000, y = 463000;
  for (const [p, q, v] of Rr) x += v * dp ** p * dl ** q;
  for (const [p, q, v] of Ss) y += v * dp ** p * dl ** q;
  return [x, y];
}

/* ---------- buildings: load the 1 km squares we need ---------- */
let INDEX = null; const CELLS = new Map();
export async function buildingCells(bounds) {
  if (!INDEX) INDEX = await getJSON('data/buildings/index.json', {}, 20000);
  const [ox, oy] = INDEX.origin_rd, s = INDEX.cell_m, n = INDEX.grid;
  const a = wgs2rd(bounds.getSouth(), bounds.getWest()), b = wgs2rd(bounds.getNorth(), bounds.getEast());
  const i0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - ox) / s)), i1 = Math.min(n - 1, Math.floor((Math.max(a[0], b[0]) - ox) / s));
  const j0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - oy) / s)), j1 = Math.min(n - 1, Math.floor((Math.max(a[1], b[1]) - oy) / s));
  const want = [];
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) want.push(`${i}_${j}`);
  if (want.length > 12) return null; // too far out: keep what we have
  await Promise.all(want.filter(k => !CELLS.has(k)).map(async k => {
    CELLS.set(k, []);
    try { CELLS.set(k, (await getJSON(`data/buildings/${k}.json`, {}, 20000)).features); } catch (e) { CELLS.delete(k); }
  }));
  return want;
}
export function featuresFor(keys) { return keys.flatMap(k => CELLS.get(k) || []); }
export function partsAt(lngLat) { // every 3DBAG part of the building under a point
  for (const feats of CELLS.values()) {
    const hit = feats.find(f => polysOf(f.geometry).some(p => pointInRing(lngLat, p[0])));
    if (hit) return feats.filter(f => f.properties.id === hit.properties.id);
  }
  return [];
}

/* ---------- address search ---------- */
export async function suggest(q) {
  const u = `${PDOK_SUGGEST}?q=${encodeURIComponent(q + ' Groningen')}&fq=type:adres&rows=6`;
  const j = await getJSON(u);
  return (j.response?.docs || []).map(d => ({ id: d.id, label: d.weergavenaam }));
}
// Restaurants and shops by name (OpenStreetMap, via Photon). Only inside Groningen.
const FOOD = new Set(['restaurant', 'fast_food', 'cafe', 'bar', 'pub', 'food_court', 'ice_cream', 'biergarten']);
export async function places(q) {
  const u = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=53.2194&lon=6.5665&bbox=6.45,53.15,6.70,53.28&limit=12&lang=en`;
  const j = await getJSON(u);
  return (j.features || []).filter(f => { const p = f.properties;
      return p.name && ((p.osm_key === 'amenity' && FOOD.has(p.osm_value)) || p.osm_key === 'shop'); })
    .slice(0, 5).map(f => { const p = f.properties, addr = [p.street, p.housenumber].filter(Boolean).join(' ');
      return { id: 'p' + p.osm_type + p.osm_id, name: p.name, street: p.street || '', housenumber: p.housenumber || '', label: addr ? `${p.name}, ${addr}` : p.name, point: f.geometry.coordinates }; });
}
// The address closest to a point on the map (a shop's pin). Prefers the same street, because the
// address text on a shop is often missing or points at the next door.
export async function addressAt(point, street = '') {
  const base = PDOK_LOOKUP.replace(/\/lookup$/, '');
  const u = `${base}/reverse?lat=${point[1]}&lon=${point[0]}&type=adres&rows=8&fl=id,afstand,straatnaam`;
  const docs = (await getJSON(u)).response?.docs || [];
  const st = street.toLowerCase();
  const pick = docs.find(d => st && (d.straatnaam || '').toLowerCase() === st && d.afstand <= 60) || docs.find(d => d.afstand <= 25);
  return pick ? lookup(pick.id) : null;
}
export async function lookup(id) {
  const j = await getJSON(`${PDOK_LOOKUP}?id=${encodeURIComponent(id)}`);
  const d = j.response.docs[0];
  const [lng, lat] = d.centroide_ll.match(/[-\d.]+/g).map(Number);
  return { street: d.straatnaam, number: d.huisnummer, letter: d.huisletter || '', addition: d.huisnummertoevoeging || '',
    postcode: d.postcode, label: d.weergavenaam.split(',')[0], point: [lng, lat] };
}

// The street named in the address, as a line (PDOK road data, so it does not depend on map tiles being loaded).
// Several towns can have a Herestraat: take the one nearest to the address.
const streetCache = {};
export async function streetGeom(street, near) {
  if (!street) return [];
  const key = street + '|' + near.map(v => v.toFixed(3)).join(',');
  if (streetCache[key]) return streetCache[key];
  const u = `https://api.pdok.nl/bzk/locatieserver/search/v3_1/free?q=${encodeURIComponent(street)}&rows=12&fq=type:weg&fl=straatnaam,geometrie_ll`;
  const j = await getJSON(u);
  let best = null;
  for (const doc of j.response?.docs || []) {
    if ((doc.straatnaam || '').toLowerCase() !== street.toLowerCase() || !doc.geometrie_ll) continue;
    const lines = [...doc.geometrie_ll.matchAll(/\(([^()]+)\)/g)].map(m => m[1].split(',').map(p => p.trim().split(/\s+/).map(Number)));
    let dmin = 1e9;
    for (const l of lines) for (const c of l) dmin = Math.min(dmin, dist(near, c));
    if (dmin < 400 && (!best || dmin < best.dmin)) best = { dmin, lines };
  }
  return (streetCache[key] = best ? best.lines : []);
}

/* ---------- bells: every flat behind the same front door (BAG) ---------- */
export async function bells(addr) {
  const [x, y] = addr.point, d = 0.0006;
  const u = `${BAG_VBO}?f=json&limit=200&bbox=${x - d},${y - d},${x + d},${y + d}`;
  try {
    const j = await getJSON(u);
    const list = (j.features || []).map(f => f.properties)
      .filter(p => p.openbare_ruimte_naam === addr.street && p.huisnummer === addr.number)
      .map(p => `${p.huisnummer}${p.huisletter || ''}${p.toevoeging ? '-' + p.toevoeging : ''}`);
    return [...new Set(list)].sort((a, b) => a.localeCompare(b, 'nl', { numeric: true }));
  } catch (e) { return []; }
}

/* ---------- floor: confirmed sources first, otherwise "likely" ---------- */
export function floorGuess(addr, note) {
  const t = `${note || ''}`.toLowerCase();
  if (/\b(begane grond|ground floor|parterre)\b/.test(t)) return { floor: 0, sure: true, from: 'note' };
  // "2 hoog", "2-hoog", "10e verdieping", "2e etage", "3rd floor", "floor 2", "tweede verdieping"
  const m = t.match(/\b(\d{1,2})\s*-?\s*(?:e|ste|de|st|nd|rd|th)?\s*-?\s*(?:verdieping|hoog|floor|etage)\b/)
    || t.match(/\b(?:floor|verdieping|etage)\s*(\d{1,2})\b/)
    || t.match(/\b(eerste|tweede|derde|vierde|first|second|third|fourth)\s*(?:verdieping|floor|etage)\b/);
  const words = { eerste: 1, tweede: 2, derde: 3, vierde: 4, first: 1, second: 2, third: 3, fourth: 4 };
  if (m) return { floor: words[m[1]] ?? Number(m[1]), sure: true, from: 'note' };
  const a = `${addr.addition}`.toLowerCase();
  const roman = { i: 1, ii: 2, iii: 3, iv: 4 };
  if (/^\d+\s*-?\s*hoog$/.test(a)) return { floor: parseInt(a), sure: false, from: 'address' };
  if (roman[a]) return { floor: roman[a], sure: false, from: 'address' };
  if (addr.letter && !addr.addition) return { floor: 1, sure: false, from: 'pattern' }; // 11a above 11
  return null;
}

/* ---------- route ---------- */
/* ---------- route: the shortest legal bike route ----------
   Two free route services are asked at the same time:
   - Valhalla (FOSSGIS) in "shortest" mode: distance only
   - OSRM (FOSSGIS) bike profile: fastest, plus its alternatives
   Routes through Groningen streets where cycling is not allowed right now are dropped.
   Of what is left, the shortest wins. */
const VALHALLA_BASE = 'https://valhalla1.openstreetmap.de';

// Groningen city centre: bicycles allowed only in these hours (Gemeenteblad 2024, 482851)
export const TIME_RULES = [
  { street: 'Oosterstraat', from: 21, to: 9 },
  { street: 'Carolieweg', from: 21, to: 9 },
  { street: 'Gelkingestraat', from: 5, to: 12 },
  // Older rule (2008): shopping streets where bikes are only allowed 21:00 to 09:00. Kept to be safe.
  ...['Herestraat', 'Zwanestraat', 'Tussen Beide Markten', 'Kleine Pelsterstraat', 'Bruine Ruiterstraat', 'Hoogstraatje']
    .map(street => ({ street, from: 21, to: 9 }))
];
// Car-free squares where cycling is allowed at all times (Gemeenteblad 2024, 482851)
const BIKE_OK = ['Grote Markt', 'Kreupelstraat', 'Martinikerkhof', 'Oude Ebbingestraat'];
// The Grote Markt square itself: bikes are allowed, but the map data often marks the crossing
// as "push your bike" with no street name. Unnamed bits inside this box count as rideable.
const SQUARE = [6.5650, 53.2175, 6.5695, 53.2200];
// the old town: pedestrian streets here are ridden by couriers, so pushing-bike steps inside it are not a walk part
const CENTRE = [6.5575, 53.2120, 6.5760, 53.2220];
const inCentre = (c) => c[0]>=CENTRE[0] && c[0]<=CENTRE[2] && c[1]>=CENTRE[1] && c[1]<=CENTRE[3];
const inSquare = (c) => c[0] >= SQUARE[0] && c[0] <= SQUARE[2] && c[1] >= SQUARE[1] && c[1] <= SQUARE[3];
export function bannedNow(names, date = new Date()) {
  return []; // riders are allowed on every street (rider's call), so no street is ever banned. TIME_RULES kept for reference.
  const h = date.getHours() + date.getMinutes() / 60;
  return TIME_RULES.filter(r => names.includes(r.street) && !(r.from < r.to ? (h >= r.from && h < r.to) : (h >= r.from || h < r.to))).map(r => r.street);
}

function decode6(str) { // Valhalla encoded polyline, 6 decimals
  let i = 0, lat = 0, lng = 0; const out = [];
  while (i < str.length) {
    for (const k of [0, 1]) {
      let b, shift = 0, res = 0;
      do { b = str.charCodeAt(i++) - 63; res |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
      const d = (res & 1) ? ~(res >> 1) : (res >> 1);
      if (k === 0) lat += d; else lng += d;
    }
    out.push([lng / 1e6, lat / 1e6]);
  }
  return out;
}
// Valhalla manoeuvre numbers -> the same words OSRM uses
const VT = { 1: ['depart', 'straight'], 2: ['depart', 'right'], 3: ['depart', 'left'], 4: ['arrive', 'straight'], 5: ['arrive', 'right'], 6: ['arrive', 'left'],
  7: ['new name', 'straight'], 8: ['continue', 'straight'], 9: ['turn', 'slight right'], 10: ['turn', 'right'], 11: ['turn', 'sharp right'], 12: ['turn', 'uturn'],
  13: ['turn', 'uturn'], 14: ['turn', 'sharp left'], 15: ['turn', 'left'], 16: ['turn', 'slight left'], 17: ['continue', 'straight'], 18: ['fork', 'slight right'],
  19: ['fork', 'slight left'], 20: ['fork', 'slight right'], 21: ['fork', 'slight left'], 22: ['fork', 'straight'], 23: ['fork', 'slight right'], 24: ['fork', 'slight left'],
  25: ['merge', 'straight'], 26: ['roundabout', 'right'], 27: ['new name', 'straight'] };

// Valhalla, two ways: "shortest" (distance only) and "rideable" (distance-minded, but keeps
// the penalties for stairs and pushing the bike). Each comes with up to 2 alternatives.
const MODES = {
  shortest: { shortest: true, bicycle_type: 'city' },
  rideable: { bicycle_type: 'city', use_roads: 0.5, use_hills: 0, avoid_bad_surfaces: 0, use_living_roads: 0.5, use_ferry: 0 }
};
const post = (path, obj) => getJSON(VALHALLA_BASE + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(obj) });
async function valhalla(from, to, mode) {
  const j = await post('/route', { locations: [{ lat: from[1], lon: from[0] }, { lat: to[1], lon: to[0] }], costing: 'bicycle',
    costing_options: { bicycle: MODES[mode] }, alternates: 2, units: 'kilometers', language: 'en-US' });
  if (!j.trip) throw new Error('no route');
  const trips = [j.trip, ...(j.alternates || []).map(a => a.trip)];
  return Promise.all(trips.map(async (t) => {
    const leg = t.legs[0], line = decode6(leg.shape);
    const steps = leg.maneuvers.map(m => { const [type, mod] = VT[m.type] || ['turn', 'straight'];
      return { type, mod, exit: m.roundabout_exit_count, name: (m.street_names || [])[0] || '', at: line[m.begin_shape_index], dist: m.length * 1000 }; });
    const r = { engine: mode, line, dist: t.summary.length * 1000, time: t.summary.time, steps, names: leg.maneuvers.map(m => (m.street_names || [])[0]).filter(Boolean) };
    r.walk = await walkParts(leg.shape, mode);
    return r;
  }));
}
// Which parts of a Valhalla route are not normal riding: stairs always; for "shortest" also any
// footpath or path, except car-free squares where bikes are allowed. First and last 30 m are ignored.
async function walkParts(shape, mode) {
  const j = await post('/trace_attributes', { encoded_polyline: shape, costing: 'bicycle', shape_match: 'edge_walk',
    filters: { attributes: ['edge.names', 'edge.use', 'edge.length', 'edge.begin_shape_index', 'edge.end_shape_index'], action: 'include' } }).catch(() => ({}));
  const pts = decode6(shape), es = j.edges || [], total = es.reduce((a, e) => a + e.length * 1000, 0), bad = [];
  let at = 0;
  for (const e of es) {
    const len = e.length * 1000, name = (e.names || [])[0] || '';
    const mid = at > 30 && at + len < total - 30; at += len;
    if (!mid) continue;
    if (e.use === 'steps') bad.push('stairs');
    else if (mode === 'shortest' && ['footway', 'path', 'pedestrian', 'sidewalk'].includes(e.use) && !BIKE_OK.includes(name)) {
      const seg = pts.slice(e.begin_shape_index ?? 0, (e.end_shape_index ?? 0) + 1);
      if (seg.length && seg.every(inCentre)) continue; // old-town pedestrian street: couriers ride it
      bad.push(name || 'footpath');
    }
  }
  return bad;
}
async function osrm(from, to) {
  const u = `${OSRM}${from[0]},${from[1]};${to[0]},${to[1]}?overview=full&geometries=geojson&steps=true&alternatives=3`;
  const j = await getJSON(u);
  if (!j.routes?.length) throw new Error('no route');
  return j.routes.map(r => { const st = r.legs[0].steps;
    return { engine: 'fastest', line: r.geometry.coordinates, dist: r.distance, time: r.duration,
      steps: st.map(s => ({ type: s.maneuver.type, mod: s.maneuver.modifier || '', exit: s.maneuver.exit, name: s.name, at: s.maneuver.location, dist: s.distance })),
      names: st.map(s => s.name).filter(Boolean),
      // OSRM marks the bits where you must push the bike (footpaths, stairs)
      walk: st.slice(1, -1).filter(s => s.mode !== 'cycling' && s.distance > 10
        && !BIKE_OK.includes(s.name) && !((s.geometry?.coordinates || []).length && s.geometry.coordinates.every(inCentre)))
        .map(s => s.name || 'footpath') }; });
}
export async function route(from, to) {
  const got = await Promise.allSettled([valhalla(from, to, 'shortest'), valhalla(from, to, 'rideable'), osrm(from, to)]);
  const all = got.flatMap(g => g.status === 'fulfilled' ? g.value : []);
  if (!all.length) throw new Error('no route');
  // The first and last street cannot be avoided (pickup or door is on it), so only the streets in between decide
  const middle = (r) => r.names.slice(1, -1);
  const ok = (r) => !r.walk.length && !bannedNow(middle(r)).length;
  const good = all.filter(ok);
  const pick = (good.length ? good : all).slice().sort((a, b) => (a.walk.length - b.walk.length) || (a.dist - b.dist))[0];
  pick.banned = bannedNow(pick.names); // tell the rider where to walk the bike
  pick.options = all.length;
  // for the debug view (?debug=1): every route considered and why it lost
  pick.candidates = all.map(r => ({ engine: r.engine, dist: Math.round(r.dist), walk: r.walk, banned: bannedNow(middle(r)), picked: r === pick, via: r.names.slice(0, 8).join(' > ') }));
  return pick;
}

/* ---------- door ----------
   1. a door riders confirmed (handled in app.js)
   2. the wall that faces the street named in the address (corner houses, back doors)
   3. fallback: the wall nearest the end of the route
   The door sits on that wall at the point nearest the address point. */
export function findDoor(addr, parts, routeLine, streetLines = []) {
  if (!parts.length) return null;
  const o = addr.point, end = routeLine[routeLine.length - 1];
  const P = toLocal(o[0], o[1], o), E = toLocal(end[0], end[1], o);
  const streets = streetLines.map(l => l.map(c => toLocal(c[0], c[1], o)));
  const nearestOnStreets = (m) => {
    let best = null;
    for (const l of streets) for (let i = 0; i < l.length - 1; i++) {
      const a = l[i], b = l[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((m[0] - a[0]) * dx + (m[1] - a[1]) * dy) / L2));
      const q = [a[0] + dx * t, a[1] + dy * t], d = Math.hypot(m[0] - q[0], m[1] - q[1]);
      if (!best || d < best.d) best = { q, d };
    }
    return best;
  };
  let best = null;
  for (const f of parts) for (const poly of polysOf(f.geometry)) {
    const ring = poly[0].map(c => toLocal(c[0], c[1], o));
    const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length, cy = ring.reduce((s, p) => s + p[1], 0) / ring.length;
    for (let i = 0; i < ring.length - 1; i++) {
      const a = ring[i], b = ring[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
      if (L < 2.5) continue;
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      let nx = -dy / L, ny = dx / L; if ((mid[0] - cx) * nx + (mid[1] - cy) * ny < 0) { nx = -nx; ny = -ny; } // points out of the building
      const st = nearestOnStreets(mid);
      let score;
      if (st) {
        const facing = (st.q[0] - mid[0]) * nx + (st.q[1] - mid[1]) * ny; // > 0: wall looks at the address street
        if (facing <= 0) continue;
        score = st.d + 0.3 * Math.hypot(mid[0] - P[0], mid[1] - P[1]);
      } else {
        const facing = (E[0] - mid[0]) * nx + (E[1] - mid[1]) * ny; if (facing <= 0) continue;
        score = Math.hypot(mid[0] - E[0], mid[1] - E[1]);
      }
      if (!best || score < best.score) best = { a, b, L, nx, ny, score, byStreet: !!st };
    }
  }
  if (!best) return null;
  const { a, b, L, nx, ny } = best, ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
  let t = (P[0] - a[0]) * ux + (P[1] - a[1]) * uy; t = Math.max(1.2, Math.min(L - 1.2, t));
  const door = [a[0] + ux * t, a[1] + uy * t];
  const facing = (Math.atan2(nx, ny) * 180 / Math.PI + 360) % 360;
  return { door: toLngLat(door[0], door[1], o), step: toLngLat(door[0] + nx * 1.2, door[1] + ny * 1.2, o), facing, sure: false, byStreet: best.byStreet };
}

// Door left or right of travel, from the last stretch of route
export function sideOf(routeLine, door) {
  const n = routeLine.length, a = routeLine[Math.max(0, n - 4)], b = routeLine[n - 1], o = b;
  const A = toLocal(a[0], a[1], o), D = toLocal(door[0], door[1], o);
  const cross = (0 - A[0]) * (D[1] - 0) - (0 - A[1]) * (D[0] - 0);
  return cross < 0 ? 'right' : 'left';
}

// Destination building split into: below the floor, the floor (green), above it
export function destFeatures(parts, floor) {
  const out = [];
  for (const f of parts) {
    const h = f.properties.h, fl = f.properties.fl || Math.max(1, Math.round(h / 3));
    const fh = Math.max(2.6, Math.min(3.8, h / fl));
    const add = (base, top, part) => { if (top - base > 0.05) out.push({ type: 'Feature', geometry: f.geometry, properties: { base, top, part } }); };
    if (floor == null || floor * fh >= h) { add(0, h, 'body'); continue; }
    const b0 = floor * fh, b1 = Math.min(h, b0 + fh);
    add(0, b0, 'body'); add(b0 + 0.05, b1 - 0.05, 'floor'); add(b1, h, 'body');
  }
  return out;
}

// Pedestrian streets (Herestraat, Grote Markt) cannot be routed by the engines: they stop in the nearest alley.
// So when the plain route ends away from the door, ride to the nearer END of the address street and follow the street line to the door.
export async function routeToStreet(from, target, lines) {
  const plain = await route(from, target);
  const gapOf = (r) => dist(r.line[r.line.length - 1], target);
  if (gapOf(plain) < 25 || !lines || !lines.length) return plain;
  let best = null;
  lines.forEach((l, li) => { for (let i = 1; i < l.length; i++) {
    const A = l[i - 1], B = l[i], Bv = toLocal(B[0], B[1], A), Pv = toLocal(target[0], target[1], A);
    const l2 = Bv[0] * Bv[0] + Bv[1] * Bv[1] || 1, t = Math.max(0, Math.min(1, (Pv[0] * Bv[0] + Pv[1] * Bv[1]) / l2));
    const dd = Math.hypot(Pv[0] - Bv[0] * t, Pv[1] - Bv[1] * t);
    if (!best || dd < best.d) best = { d: dd, li, i, p: [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t] };
  } });
  if (!best || best.d > 90) return plain;
  const chain = lines[best.li], p = best.p;
  const pathLen = (pts) => pts.reduce((s, c, i) => i ? s + dist(pts[i - 1], c) : 0, 0);
  const ways = [
    { end: chain[0], path: [...chain.slice(0, best.i), p] },
    { end: chain[chain.length - 1], path: [...chain.slice(best.i).reverse(), p] }];
  const tried = await Promise.all(ways.map(async (w) => { try { const r = await route(from, w.end); return { w, r }; } catch (e) { return null; } }));
  let pick = null;
  for (const t of tried) { if (!t) continue;
    const gap = dist(t.r.line[t.r.line.length - 1], t.w.end); if (gap > 80) continue; // the engine could not get near that end
    const total = t.r.dist + gap + pathLen(t.w.path);
    if (!pick || total < pick.total) pick = { ...t, total, gap }; }
  if (!pick) return plain;
  const { r, w } = pick, name = (plain.names || []).slice(-1)[0] || '';
  const street = r.names && r.names.length ? '' : '';
  const line = r.line.concat(w.path);
  const steps = r.steps.filter(s => s.type !== 'arrive').concat([
    { type: 'new name', mod: 'straight', name: '', at: w.end, dist: pathLen(w.path) },
    { type: 'arrive', mod: '', name: '', at: p, dist: 0 }]);
  const out = { ...r, engine: 'street end', line, dist: pick.total, time: r.time * (pick.total / (r.dist || 1)), steps, walk: [], banned: [], options: plain.options };
  out.candidates = [{ engine: 'to street end', dist: Math.round(pick.total), walk: [], banned: [], picked: true,
    via: `ride to the end of the address street, then ${Math.round(pathLen(w.path))} m along it` }].concat((r.candidates || []).map(c => ({ ...c, picked: false })));
  return out;
}
