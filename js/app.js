import { SETTINGS } from './settings.js?v=2612031800';
import { THEME } from './theme.js?v=2612031800';
import { buildStyle, applyColours } from './style.js?v=2612031800';
import * as D from './door.js?v=2612031800';
import { ICONS, instruction, voice, say, metres } from './nav.js?v=2612031800';

const $ = (id) => document.getElementById(id) || stub(id);
function stub(id) { // an element an older cached page does not have: make it, so the app keeps working
  const e = document.createElement(id.endsWith('Key') ? 'button' : 'div'); e.id = id; e.hidden = /Key$/.test(id) ? false : true;
  if (id === 'soundKey') { e.className = 'fab sound'; document.body.appendChild(e); } else { e.hidden = true; document.body.appendChild(e); }
  return e;
}
const body = document.body;
const GRONINGEN = [6.5665, 53.2194];
const ARRIVE_M = SETTINGS.arrivalMetres; // spec: 60 m, so the rider sees the door before stopping (js/settings.js)
document.documentElement.style.setProperty('--glow-count', SETTINGS.doorGlowPulses > 0 ? String(SETTINGS.doorGlowPulses) : 'infinite');
const EXAMPLE = { pickup: 'Poelestraat 15', drop: 'Nieuwe Boteringestraat 11a-1', note: 'Bell 11a-1, first floor' };

let night = matchMedia('(prefers-color-scheme: dark)').matches;
if (new URLSearchParams(location.search).get('mode') === 'night') night = true;
if (new URLSearchParams(location.search).get('mode') === 'day') night = false;

const map = new maplibregl.Map({
  container: 'map', style: buildStyle(night ? THEME.night : THEME.day), center: GRONINGEN, zoom: 14.6,
  pitch: 0, maxPitch: 70, attributionControl: false, fadeDuration: 0,
  pixelRatio: Math.min(window.devicePixelRatio || 1, 2) // 3x screens draw 2x: much smoother, still sharp
});
map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: '© OpenStreetMap · OpenFreeMap · PDOK · 3DBAG' }), 'bottom-left');
window.__map = map;

/* ---------- day / night ---------- */
const MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>';
const SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
function setNight(n) {
  night = n; body.toggleAttribute('data-night', n);
  $('modeKey').innerHTML = n ? SUN : MOON;
  document.querySelector('meta[name=theme-color]').content = '#2B2A28';
  if (map.isStyleLoaded()) applyColours(map, n ? THEME.night : THEME.day);
}
$('modeKey').onclick = () => setNight(!night);
setNight(night);

/* ---------- buildings: load the 1 km squares in view ---------- */
let shownCells = '';
async function refreshBuildings() {
  if (map.getZoom() < 14.5) return;
  const keys = await D.buildingCells(map.getBounds());
  if (!keys) return;
  const id = keys.slice().sort().join(',');
  if (id === shownCells) return; // same squares as now: nothing to redo
  shownCells = id;
  map.getSource('buildings').setData({ type: 'FeatureCollection', features: D.featuresFor(keys) });
}
map.on('load', () => { document.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'); applyColours(map, night ? THEME.night : THEME.day); map.setLight({ anchor: 'viewport', color: '#ffffff', intensity: 0.22, position: [1.2, 200, 35] }); refreshBuildings(); });
map.on('moveend', refreshBuildings);

/* ---------- helpers ---------- */
function moment(m) { body.dataset.moment = m; $('banner').hidden = !['ride', 'arrive', 'done'].includes(m); requestAnimationFrame(sizes); }
function sizes() { document.documentElement.style.setProperty('--sheetH', $('sheet').offsetHeight + 'px'); document.documentElement.style.setProperty('--bannerH', ($('banner').hidden ? 0 : $('banner').offsetHeight) + 'px'); }
function toast(t, ms = 2600) { const el = $('toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, ms); }
function buzz(p) { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} }
const round = (m) => m >= 1000 ? (m / 1000).toFixed(1) + ' km' : m >= 100 ? Math.round(m / 10) * 10 + ' m' : Math.max(5, Math.round(m / 5) * 5) + ' m';
function pad() {
  const top = $('banner').hidden ? 16 : $('banner').offsetHeight + 16;
  return { top, bottom: $('sheet').offsetHeight + 16, left: 56, right: 56 };
}

/* ---------- icons ---------- */
const IC = ICONS;

/* ---------- markers ---------- */
const puckEl = document.createElement('div'); puckEl.className = 'puck';
puckEl.innerHTML = '<div class="disc"><svg viewBox="0 0 24 24"><path d="M12 3l7 17-7-4-7 4z" fill="currentColor"/></svg></div>';
const puck = new maplibregl.Marker({ element: puckEl, rotationAlignment: 'map', pitchAlignment: 'map' });
function pinEl(cls, html) { const e = document.createElement('div'); e.className = 'pin ' + cls; e.innerHTML = `${html}<div class="stem"></div><div class="foot"></div>`; return e; }
let pickMk = null, doorMk = null;

/* ---------- search ---------- */
let qT; const placeById = {}; let pendingPickup = null;
$('q').addEventListener('input', () => {
  clearTimeout(qT); const v = $('q').value.trim();
  if (v.length < 3) { $('results').innerHTML = ''; return; }
  qT = setTimeout(async () => {
    try {
      const [addr, plc] = await Promise.all([D.suggest(v).catch(() => []), D.places(v).catch(() => [])]);
      plc.forEach(p => placeById[p.id] = p);
      const rows = [...plc.map(p => ({ id: p.id, label: p.label, tag: 'Restaurant or shop', place: true })), ...addr.map(a => ({ ...a, tag: 'Address' }))];
      if (/\d/.test(v)) rows.sort((a, b) => (a.place ? 1 : 0) - (b.place ? 1 : 0)); // a number means an address first
      $('results').innerHTML = rows.length ? '' : '<li>Nothing found. Check the name or number.</li>';
      rows.forEach(r => { // real buttons: phones always register a tap on them
        const li = document.createElement('li'), bt = document.createElement('button');
        bt.type = 'button'; bt.className = 'res'; bt.dataset.id = r.id; if (r.place) bt.dataset.place = '1';
        bt.append(r.label); const sm = document.createElement('small'); sm.textContent = r.tag; bt.appendChild(sm);
        li.appendChild(bt); $('results').appendChild(li);
      });
      sizes();
    } catch (e) { toast('Offline. Search needs internet.'); }
  }, 250);
});
$('q').addEventListener('focus', () => { body.classList.add('searching'); });
$('q').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const f = $('results').querySelector('button.res'); if (f) pick(f); } });
// pick a result on touch start, before the keyboard closes and moves the list
let picking = false;
function pick(bt) {
  if (picking) return; picking = true; setTimeout(() => picking = false, 1500);
  if (bt.dataset.place) { const p = placeById[bt.dataset.id]; if (p) openRestaurant(p); return; }
  openSearch(bt.dataset.id);
}
function clearPending() { pendingPickup = null; $('pending').hidden = true; $('q').placeholder = 'Restaurant or address'; sizes(); }
$('pendingX').onclick = clearPending;
// A restaurant is a trip of its own: take the rider to its door first. The customer comes after pickup.
async function openRestaurant(p) {
  closeSearch(); $('results').innerHTML = ''; clearPending(); toast('Finding the restaurant…', 8000);
  try {
    // the pin on the map says where the shop is; the address text on it is often wrong, so go by the pin
    let bag = null; try { bag = await D.addressAt(p.point, p.street); } catch (e) {}
    const rest = { ...(bag || { street: p.street, number: p.housenumber, letter: '', addition: '' }), label: p.name, restaurant: true, pid: p.id,
      point: p.point, alt: bag ? bag.point : null };
    let from = gpsFix ? { label: 'Your position', point: gpsFix } : null;
    if (!from) { const r = await D.suggest(EXAMPLE.pickup); from = { ...(await D.lookup(r[0].id)), label: EXAMPLE.pickup + ' (example start)' }; }
    await prepare(from, rest, ''); $('toast').hidden = true;
  } catch (e) { console.error(e); toast('Could not load this restaurant. Check your internet and try again.'); }
}
// Picked up: ask for the customer address, starting from the restaurant
function askCustomer(rest) {
  pendingPickup = { label: rest.label, point: rest.point };
  $('pendingName').textContent = 'Pickup: ' + rest.label; $('pending').hidden = false;
  $('q').value = ''; $('q').placeholder = 'Customer address'; body.classList.add('searching'); sizes();
  setTimeout(() => $('q').focus(), 100);
}
$('results').addEventListener('pointerdown', e => { const bt = e.target.closest('button.res'); if (!bt) return; e.preventDefault(); bt.classList.add('on'); });
$('results').addEventListener('pointerup', e => { const bt = e.target.closest('button.res'); if (bt && !bt.dataset.place) pick(bt); });
// a restaurant is picked on click, so the phone keyboard stays open for the customer address
$('results').addEventListener('click', e => { const bt = e.target.closest('button.res'); if (bt) pick(bt); });
$('pending').addEventListener('click', e => { if (e.target.id !== 'pendingX') $('q').focus(); });
function closeSearch() { body.classList.remove('searching'); $('q').blur(); }
$('closeSearch').onclick = () => { closeSearch(); clearPending(); $('q').value = ''; $('results').innerHTML = ''; };
async function openSearch(id) {
  closeSearch(); $('results').innerHTML = ''; toast('Finding the door…', 8000);
  try { await openSearchInner(id); $('toast').hidden = true; }
  catch (e) { console.error(e); toast('Could not load this address. Check your internet and try again.'); }
}
async function openSearchInner(id, note = '', fromText = '') {
  const drop = await D.lookup(id);
  let from = pendingPickup || (gpsFix ? { label: 'Your position', point: gpsFix } : null);
  clearPending();
  if (!from) { const r = await D.suggest(EXAMPLE.pickup); from = { ...(await D.lookup(r[0].id)), label: EXAMPLE.pickup + ' (example pickup)' }; }
  if (fromText) { try { const r = await D.suggest(fromText); if (r.length) from = await D.lookup(r[0].id); } catch (e) {} }
  await prepare(from, drop, note);
}
// Text copied from Google or Apple Maps: keep the street, number and city, drop country and extras
function cleanAddress(t) {
  return String(t || '').split('\n').map(x => x.trim()).filter(Boolean).slice(0, 2).join(', ')
    .replace(/\b(the )?netherlands\b|\bnederland\b|\bNL\b/gi, '').replace(/https?:\/\/\S+/g, '')
    .replace(/\b(\d{4})\s?([A-Z]{2})\b/g, '$1$2').replace(/\s+,/g, ',').replace(/,\s*,/g, ',').replace(/[,\s]+$/g, '').replace(/\s{2,}/g, ' ').trim();
}
async function openFromText(text, note, fromText) {
  const q = cleanAddress(text);
  if (q.length < 3) { toast('No address found. Copy the address first.'); return; }
  $('q').value = q; toast('Finding the door…', 8000);
  try {
    let r = await D.suggest(q);
    if (!r.length) r = await D.suggest(q.replace(/,?\s*\d{4}[A-Z]{2}/, '')); // retry without the postcode
    if (!r.length) { toast('Address not found. Check the number.'); return; }
    closeSearch(); await openSearchInner(r[0].id, note, fromText); $('toast').hidden = true;
  } catch (e) { console.error(e); toast('Could not load this address. Check your internet and try again.'); }
}
$('paste').onclick = async () => {
  try { const t = await navigator.clipboard.readText(); await openFromText(t, '', ''); }
  catch (e) { toast('Paste the address into the box.'); $('q').focus(); }
};
// Link from another app: ?to=Street 1&from=Street 2&note=first floor
{ const u = new URLSearchParams(location.search), to = u.get('to');
  if (to) map.once('load', () => openFromText(to, u.get('note') || '', u.get('from') || '')); }
$('example').onclick = async () => {
  try {
    const [p, d] = await Promise.all([D.suggest(EXAMPLE.pickup), D.suggest(EXAMPLE.drop)]);
    const [pickup, drop] = await Promise.all([D.lookup(p[0].id), D.lookup(d[0].id)]);
    await prepare(pickup, drop, EXAMPLE.note);
  } catch (e) { console.error(e); toast('Could not load the example. Check your internet.'); }
};

/* ---------- order ---------- */
// distances along a route and where each turn sits on it
function routeData(r) {
  const cum = [0]; for (let i = 1; i < r.line.length; i++) cum.push(cum[i - 1] + D.dist(r.line[i - 1], r.line[i]));
  const steps = r.steps.map(st => { let bi = 0, bd = 1e9; r.line.forEach((p, i) => { const d = D.dist(p, st.at); if (d < bd) { bd = d; bi = i; } }); return { ...st, s: cum[bi] }; });
  return { cum, steps };
}
// nearest point on the route to a position: distance along the route, and how far off it we are
function snap(pt) {
  const L = O.r.line; let best = { s: 0, d: 1e9, p: L[0], i: 1 };
  for (let i = 1; i < L.length; i++) {
    const a = L[i - 1], b = L[i], B = D.toLocal(b[0], b[1], a), P = D.toLocal(pt[0], pt[1], a);
    const l2 = B[0] * B[0] + B[1] * B[1] || 1, t = Math.max(0, Math.min(1, (P[0] * B[0] + P[1] * B[1]) / l2));
    const d = Math.hypot(P[0] - B[0] * t, P[1] - B[1] * t);
    if (d < best.d) best = { s: O.cum[i - 1] + Math.sqrt(l2) * t, d, p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], i };
  }
  return best;
}
function useRoute(r) { // swap in a new route (after going off route)
  O.r = r; const { cum, steps } = routeData(r); O.cum = cum; O.steps = steps;
  map.getSource('route').setData({ type: 'Feature', geometry: { type: 'LineString', coordinates: r.line } });
}
let O = null; // current order
async function prepare(pickup, drop, note) {
  // load buildings round the address so the door finder can see the house
  const b = new maplibregl.LngLatBounds(drop.point, drop.point); b.extend([drop.point[0] - .002, drop.point[1] - .0015]); b.extend([drop.point[0] + .002, drop.point[1] + .0015]);
  await D.buildingCells(b);
  let parts = D.partsAt(drop.point); if (!parts.length && drop.alt) parts = D.partsAt(drop.alt); // shop pin on a wall: use its address point
  // show the area first so the map has the street lines of this address loaded
  map.fitBounds(b, { padding: pad(), duration: 0, maxZoom: 16 }); await new Promise(res => { map.once('idle', res); setTimeout(res, 2500); });
  const base = drop.alt || drop.point; // the BAG address point sits inside the house; a shop pin can sit deep in the block
  let streetLines = await D.streetGeom(drop.street, base).catch(() => []);
  if (!streetLines.length) streetLines = map.querySourceFeatures('ofm', { sourceLayer: 'transportation_name', filter: ['==', ['get', 'name'], drop.street] })
    .flatMap(f => f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : []);
  // Ride to the street in the address, not to the nearest alley: end the route on that street, in front of the house
  let target = drop.point;
  { let best = null;
    for (const l of streetLines) for (let i = 1; i < l.length; i++) {
      const A = l[i - 1], B = l[i], Bv = D.toLocal(B[0], B[1], A), Pv = D.toLocal(base[0], base[1], A);
      const l2 = Bv[0] * Bv[0] + Bv[1] * Bv[1] || 1, t = Math.max(0, Math.min(1, (Pv[0] * Bv[0] + Pv[1] * Bv[1]) / l2));
      const d = Math.hypot(Pv[0] - Bv[0] * t, Pv[1] - Bv[1] * t);
      if (!best || d < best.d) best = { d, p: [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t] };
    }
    if (best && best.d < 90) target = best.p; }
  let r;
  try { r = await D.routeToStreet(pickup.point, target, streetLines); }
  catch (e) { r = { line: [pickup.point, drop.point], dist: D.dist(pickup.point, drop.point), time: 0, steps: [] }; toast('No route. Showing straight line.'); }
  let door = D.findDoor(drop, parts, r.line, streetLines);
  try { const saved = JSON.parse(localStorage.getItem('door:' + drop.label) || 'null'); if (saved) door = { ...(door || {}), door: saved, step: saved, sure: true, facing: door ? door.facing : 0 }; } catch (e) {}
  const side = door ? D.sideOf(r.line, door.door) : null;
  const floor = D.floorGuess(drop, note);
  const bells = await D.bells(drop);
  const { cum, steps } = routeData(r);
  O = { pickup, drop, note, r, cum, steps, door, side, floor, bells, parts, sl: streetLines.length };
  body.classList.toggle('rest', !!drop.restaurant);

  map.getSource('route').setData({ type: 'Feature', geometry: { type: 'LineString', coordinates: r.line } });
  map.getSource('dest').setData({ type: 'FeatureCollection', features: D.destFeatures(parts, floor ? floor.floor : null) });
  map.setFilter('bld', parts.length ? ['!=', ['get', 'id'], parts[0].properties.id] : null); // the house is drawn by the dest layers
  pickMk && pickMk.remove(); doorMk && doorMk.remove();
  pickMk = new maplibregl.Marker({ element: pinEl('pick', `<div class="label">${drop.restaurant ? 'Start' : 'Pickup'}</div>`), anchor: 'bottom' }).setLngLat(pickup.point).addTo(map);
  const doorAt = door ? door.step : drop.point;
  // one marker: the house number tile as it hangs on Dutch walls, on a green stem down to the door
  doorMk = new maplibregl.Marker({ element: pinEl(door && door.sure ? '' : 'likely', drop.restaurant ? boardHtml(drop) : `<div class="tile">${drop.number}${drop.letter}</div>`), anchor: 'bottom' }).setLngLat(doorAt).addTo(map);
  if (map.getLayer('poi')) map.setLayoutProperty('poi', 'visibility', 'none'); // no shop icons while delivering

  $('pickName').textContent = pickup.label; $('dropName').textContent = drop.label;
  $('tripMeta').textContent = `${round(r.dist)} · ${Math.max(1, Math.round(r.time / 60))} min · shortest bike route`;
  if (new URLSearchParams(location.search).has('debug') && r.candidates) {
    let el = document.getElementById('dbg'); if (!el) { el = document.createElement('pre'); el.id = 'dbg';
      el.style.cssText = 'position:fixed;left:8px;right:8px;top:calc(env(safe-area-inset-top,0px) + 8px);z-index:9;margin:0;max-height:45vh;overflow:auto;padding:10px;border-radius:10px;background:rgba(0,0,0,.85);color:#fff;font:11px/1.35 ui-monospace,Menlo,monospace;white-space:pre-wrap';
      el.onclick = () => el.remove(); document.body.appendChild(el); }
    el.textContent = 'Tap to close\nbuild ' + (new URL(import.meta.url).searchParams.get('v') || '?') + ' | street lines ' + O.sl + ' | door ' + (O.door ? (O.door.byStreet ? 'by street' : 'by route end') : 'none') + '\nfrom ' + pickup.point.map(v => v.toFixed(5)) + '\nto ' + drop.point.map(v => v.toFixed(5)) + '\n\n' + r.candidates.map(c =>
      `${c.picked ? 'PICKED' : 'dropped'} ${c.engine} ${c.dist} m${c.walk.length ? '\n  walk: ' + c.walk.join(', ') : ''}${c.banned.length ? '\n  banned now: ' + c.banned.join(', ') : ''}\n  ${c.via}`).join('\n\n');
  }
  if (r.walk && r.walk.length) toast('Part of this route is stairs or a footpath. Walk your bike there.', 5000);
  if (r.banned && r.banned.length) toast(`No bikes on ${r.banned.join(', ')} right now. Walk your bike there.`, 5000);
  fillArrive();
  moment('preview');
  const fb = new maplibregl.LngLatBounds(r.line[0], r.line[0]); r.line.forEach(p => fb.extend(p));
  map.fitBounds(fb, { padding: pad(), pitch: 30, bearing: 0, duration: 900, maxZoom: 16.5 });
}
// Restaurant board: a fascia sign over the door. If logos/<id>.png exists (supplied by the platform) it shows the logo, else the name.
function boardHtml(d) {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const logo = d.pid ? `<img src="logos/${esc(d.pid)}.png" alt="" onload="this.parentNode.classList.add('hasLogo')" onerror="this.remove()">` : '';
  return `<div class="board">${logo}<span class="bname">${esc(d.label)}</span><span class="bnum">${esc(d.number || '')}${esc(d.letter || '')}</span></div>`;
}
function fillArrive() {
  $('slideDone').querySelector('span').textContent = O.drop.restaurant ? 'Slide when picked up' : 'Slide when delivered';
  const d = O.drop, unit = `${d.number}${d.letter}${d.addition ? '-' + d.addition : ''}`;
  $('arrAddr').textContent = d.label;
  $('fSide').textContent = O.side ? (O.side === 'right' ? 'Right' : 'Left') : '—';
  $('fSide').classList.toggle('likely', !!O.door && !O.door.sure);
  $('fFloor').textContent = O.floor ? (O.floor.floor === 0 ? 'Ground' : String(O.floor.floor)) : '—';
  $('fFloor').classList.toggle('likely', !!O.floor && !O.floor.sure);
  $('fBell').textContent = unit;
  const bn = $('bellnote');
  bn.hidden = O.bells.length < 2; bn.textContent = `${O.bells.length} bells at this front door`;
  $('rideTo').textContent = d.label;
}
$('cancel').onclick = () => { reset(); };
function reset() {
  body.classList.remove('rest'); ride = null; O = null; puck.remove(); [pickMk, doorMk].forEach(m => m && m.remove());
  map.getSource('route').setData({ type: 'FeatureCollection', features: [] }); map.getSource('dest').setData({ type: 'FeatureCollection', features: [] }); map.setFilter('bld', null);
  if (map.getLayer('poi')) map.setLayoutProperty('poi', 'visibility', 'visible');
  moment('start'); map.easeTo({ center: GRONINGEN, zoom: 14.6, pitch: 0, bearing: 0, duration: 900 });
}

/* ---------- riding ---------- */
let ride = null, follow = true, followT;
function at(s) { // point and direction at distance s along the route
  const { line, cum } = O.r ? { line: O.r.line, cum: O.cum } : {};
  let i = cum.findIndex(c => c > s); if (i < 1) i = s <= 0 ? 1 : line.length - 1;
  const a = line[i - 1], b = line[i], seg = cum[i] - cum[i - 1] || 1, t = Math.min(1, Math.max(0, (s - cum[i - 1]) / seg));
  return { p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], brg: D.bearing(a, b) };
}
function banner(s) {
  const left = O.cum[O.cum.length - 1] - s;
  if (left <= ARRIVE_M) {
    setBanner('door', O.side ? `Door on your ${O.side}` : 'Arriving', O.drop.restaurant ? O.drop.label : `Ring ${unitOf(O.drop)}`);
    if (ride && !ride.saidDoor) { ride.saidDoor = true; say(`${O.side ? 'The door is on your ' + O.side : 'You are arriving'}. ${O.drop.restaurant ? O.drop.label : 'Ring ' + unitOf(O.drop).replace('-', ' ')}.`); }
    return;
  }
  const next = O.steps.find(st => st.s > s + 3 && st.type !== 'depart');
  if (!next || next.type === 'arrive') { setBanner('straight', `Stop at ${O.drop.number}`, round(left)); return; }
  const ins = instruction(next), d = next.s - s;
  const name = next.name || (O.steps.find(st => st.s > next.s && st.name) || {}).name || '';
  setBanner(ins.icon, ins.text, name ? `${round(d)} · ${name}` : round(d));
  if (!ride) return;
  // spoken: once ahead of the turn, once at the turn
  const key = next.s;
  if (d <= 150 && d > 45 && ride.saidFar !== key) { ride.saidFar = key; say(`In ${metres(d)}, ${ins.say.toLowerCase()}${name ? ' onto ' + name : ''}`); }
  if (d <= 25 && ride.saidNear !== key) { ride.saidNear = key; say(`${ins.say} now`); }
  if (d < 40 && ride.warned !== key) { ride.warned = key; buzz(ins.icon.includes('left') ? [60, 80, 60] : [220]); }
}
const unitOf = (d) => `${d.number}${d.letter}${d.addition ? '-' + d.addition : ''}`;
function setBanner(icon, big, small) { $('turnIcon').innerHTML = IC[icon] || IC.straight; $('bBig').textContent = big; $('bSmall').textContent = small; }

/* ---------- sound ---------- */
const SPK_ON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/><path d="M19 6a8.5 8.5 0 0 1 0 12"/></svg>';
const SPK_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l5 6M22 9l-5 6"/></svg>';
function soundIcon() { $('soundKey').innerHTML = voice.on ? SPK_ON : SPK_OFF; $('soundKey').setAttribute('aria-pressed', String(voice.on)); }
$('soundKey').onclick = () => { voice.set(!voice.on); soundIcon(); toast(voice.on ? 'Spoken directions on' : 'Sound off', 1400); };
soundIcon();

$('start').onclick = () => {
  moment('ride'); follow = true; puck.setLngLat(O.r.line[0]).addTo(map); pickMk && pickMk.remove(); // picked up
  const useGps = !!gpsFix && snap(gpsFix).d < 300;
  ride = { s: 0, gps: useGps, last: performance.now(), arrived: false };
  if (!useGps) toast('Demo ride: you are not on this route now');
  requestAnimationFrame(tick);
};
$('end').onclick = () => { ride = null; reset(); };
function tick(now) {
  if (!ride) return;
  if (!ride.gps && now - (ride.drawn || 0) < 30) { requestAnimationFrame(tick); return; } ride.drawn = now;
  const dt = Math.min(0.1, (now - ride.last) / 1000); ride.last = now;
  let p, brg, newFix = false;
  if (!ride.gps) {
    if (!ride.freeze) ride.s += dt * SETTINGS.demoSpeedKmh / 3.6; // demo speed from js/settings.js
    ({ p, brg } = at(Math.min(ride.s, O.cum[O.cum.length - 1])));
  } else {
    if (!gps.fix) { requestAnimationFrame(tick); return; }
    newFix = gps.t !== ride.fixT; ride.fixT = gps.t;
    const sn = snap(gps.fix);
    if (sn.d <= 25) { // on the route: sit on the line, never jump backwards by small GPS wobbles
      if (sn.s > ride.s - 15) ride.s = sn.s;
      ride.offSince = null; p = sn.p; brg = at(ride.s).brg;
    } else { // off the route: show where the rider really is, then make a new route
      p = gps.fix; brg = gps.heading ?? at(sn.s).brg;
      ride.offSince = ride.offSince || now;
      if (now - ride.offSince > 3000 && (gps.acc ?? 99) < 40 && !ride.rerouting && now - (ride.lastReroute || 0) > 12000) {
        ride.rerouting = true; ride.lastReroute = now; toast('New route');
        D.route(gps.fix, O.door ? O.door.step : O.drop.point)
          .then(r => { useRoute(r); ride.s = 0; ride.offSince = null; ride.warned = null; })
          .catch(() => toast('No route. Keep going, trying again.'))
          .finally(() => { ride.rerouting = false; });
      }
    }
  }
  const total = O.cum[O.cum.length - 1];
  puck.setLngLat(p); puck.setRotation(brg);
  banner(Math.min(ride.s, total));
  if (total - ride.s <= ARRIVE_M && !ride.arrived) { ride.arrived = true; arrive(); }
  if (!ride.gps && ride.s >= total) { ride = null; return; }
  if (follow && !ride.arrived) {
    ride.brg = ride.brg == null ? brg : ride.brg + (((brg - ride.brg + 540) % 360) - 180) * (ride.gps ? 0.25 : 0.08);
    const H = innerHeight, P = pad(), view = { center: p, bearing: ride.brg, pitch: 48, zoom: 17.4, padding: { ...P, top: Math.round(H * 0.40) } };
    if (!ride.gps) map.jumpTo(view);
    else if (newFix) map.easeTo({ ...view, bearing: brg, duration: 900, easing: t => t }); // one smooth move per GPS fix, facing the way you ride
  }
  requestAnimationFrame(tick);
}
function arrive() {
  moment('arrive'); buzz([300]);
  // look along the street (never across it, where the opposite houses block the view), turned a little toward the door
  const L = O.r.line, n = L.length, along = D.bearing(L[Math.max(0, n - 5)], L[n - 1]);
  const look = (along + (O.side === 'left' ? -35 : 35) + 360) % 360, tgt = O.door ? O.door.door : O.drop.point;
  map.easeTo({ center: tgt, bearing: look, pitch: 58, zoom: 18.9, padding: pad(), duration: 1400 });
}
map.on('dragstart', () => { if (body.dataset.moment === 'ride') { follow = false; $('recentre').hidden = false; clearTimeout(followT); followT = setTimeout(() => { follow = true; $('recentre').hidden = true; }, 8000); } });
$('recentre').onclick = () => { follow = true; $('recentre').hidden = true; };

/* ---------- slide to confirm ---------- */
(function slide() {
  const el = $('slideDone'), th = el.querySelector('.thumb'); let x0 = null, max = 0;
  th.addEventListener('pointerdown', e => { x0 = e.clientX; max = el.clientWidth - th.offsetWidth - 8; th.setPointerCapture(e.pointerId); });
  th.addEventListener('pointermove', e => { if (x0 == null) return; const dx = Math.max(0, Math.min(max, e.clientX - x0)); th.style.transform = `translateX(${dx}px)`; });
  const back = () => { th.style.transition = 'transform .24s var(--ease-out)'; th.style.transform = ''; setTimeout(() => th.style.transition = '', 260); };
  th.addEventListener('pointerup', e => { if (x0 == null) return; const dx = e.clientX - x0; x0 = null; back(); if (dx > max * 0.8) { buzz([40]); delivered(); } });
  th.addEventListener('pointercancel', () => { if (x0 == null) return; x0 = null; back(); }); // a call or a system gesture took the touch
  el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); delivered(); } });
})();
function delivered() {
  if (O.drop.restaurant) { const rest = O.drop; reset(); askCustomer(rest); return; }
  moment('done'); setBanner('door', 'Delivered', '');
}
$('pinYes').onclick = () => {
  const p = O.door && O.door.door; // the rider confirmed it: next time this door counts as sure
  if (p) try { localStorage.setItem('door:' + O.drop.label, JSON.stringify(p)); } catch (err) {}
  toast(p ? 'Thanks. Door saved on this phone.' : 'Thanks.'); setTimeout(reset, 1200);
};
$('movePin').onclick = () => {
  toast('Tap the map where the door is'); map.once('click', e => {
    const p = [e.lngLat.lng, e.lngLat.lat]; doorMk.setLngLat(p);
    try { const k = 'door:' + O.drop.label; localStorage.setItem(k, JSON.stringify(p)); } catch (err) {}
    toast('Door moved. Saved on this phone.'); setTimeout(reset, 1400);
  });
};

/* ---------- GPS ---------- */
const gps = { fix: null, acc: null, heading: null, t: 0 };
let gpsFix = null; // last position, used to start routes from where the rider is
if ('geolocation' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.geolocation.watchPosition(pos => {
    const c = pos.coords; gps.fix = gpsFix = [c.longitude, c.latitude]; gps.acc = c.accuracy; gps.t = pos.timestamp;
    gps.heading = (c.heading != null && !isNaN(c.heading) && (c.speed || 0) > 1.5) ? c.heading : null; // phone heading only while moving
  }, () => {}, { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 });
}
function keepAwake() { try { navigator.wakeLock && navigator.wakeLock.request('screen').catch(() => {}); } catch (e) {} }
keepAwake(); // the phone drops this lock whenever the screen locks or the app is hidden, so ask again on return
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') keepAwake(); });

moment('start');
addEventListener('resize', sizes);
// test hooks
window.__voordeur = { finish: () => delivered(), example: () => $('example').click(), start: () => $('start').click(), get order() { return O; },
  // test only: freeze the demo ride at a distance along the route
  rideAt: (s) => { $('start').click(); ride.gps = false; ride.s = s; ride.freeze = true; } };
