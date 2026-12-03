// Door, floor and request tests. Run: node tests/door.test.mjs  (no browser or internet needed)
import { floorGuess, wgs2rd, findDoor, sideOf, toLngLat, getJSON } from '../js/door.js';

let failed = 0;
const ok = (cond, name) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); if (!cond) failed++; };
const plain = { addition: '', letter: '' };

// Floor from the customer's note: Dutch and English, the ways people really write it
for (const [note, floor] of [
  ['2 hoog', 2], ['2-hoog', 2], ['3 hoog achter', 3], ['1e verdieping', 1], ['10e verdieping', 10], ['2e etage', 2],
  ['tweede verdieping', 2], ['3rd floor', 3], ['floor 2', 2], ['begane grond', 0], ['ground floor', 0],
  ['Bell 11a-1, first floor', 1], ['bel 3x, 1e verdieping', 1],
]) {
  const g = floorGuess(plain, note);
  ok(g && g.floor === floor && g.sure, `note "${note}" -> floor ${floor}` + (g && g.floor === floor ? '' : ` (got ${JSON.stringify(g)})`));
}
ok(floorGuess(plain, 'leave at the door') === null, 'a note without a floor gives no floor');

// Floor from the address: only ever "likely"
ok(floorGuess({ addition: 'II', letter: '' }, '')?.floor === 2 && !floorGuess({ addition: 'II', letter: '' }, '').sure, 'addition II -> floor 2, likely');
ok(floorGuess({ addition: '2 hoog', letter: '' }, '')?.floor === 2, 'addition "2 hoog" -> floor 2, likely');
ok(floorGuess({ addition: '', letter: 'a' }, '')?.floor === 1, 'letter a -> floor 1, likely');
ok(floorGuess({ addition: 'bis', letter: '' }, '') === null, 'addition "bis" gives no floor');
ok(floorGuess({ addition: '', letter: 'a' }, '2 hoog').floor === 2, 'the note wins over the address');

// Dutch RD grid: the Amersfoort reference point must land on its known coordinates
const [x, y] = wgs2rd(52.15517440, 5.38720621);
ok(Math.abs(x - 155000) < 1 && Math.abs(y - 463000) < 1, `RD reference point (${x.toFixed(1)}, ${y.toFixed(1)})`);

// Door on the wall that faces the address street. A 10 x 10 m house, street 8 m south of it, riding east.
const O = [6.5665, 53.2194];
const sq = [[-5, -5], [5, -5], [5, 5], [-5, 5], [-5, -5]].map(([a, b]) => toLngLat(a, b, O));
const parts = [{ geometry: { type: 'Polygon', coordinates: [sq] }, properties: { id: 'h', h: 9 } }];
const street = [[-60, -13], [60, -13]].map(([a, b]) => toLngLat(a, b, O));
const routeLine = [[-60, -13], [-30, -13], [-10, -13], [0, -13]].map(([a, b]) => toLngLat(a, b, O));
const d = findDoor({ point: O }, parts, routeLine, [street]);
ok(!!d && d.byStreet, 'a door is found on the street side');
ok(!!d && d.door[1] < O[1], 'the door is on the south wall, the one facing the street');
ok(!!d && Math.abs(d.facing - 180) < 1, `the door faces south (${d && d.facing.toFixed(0)}°)`);
ok(!!d && sideOf(routeLine, d.door) === 'left', 'riding east with the house to the north: door on the left');
ok(findDoor({ point: O }, [], routeLine, [street]) === null, 'no building data: no door, not a made-up one');

// Requests give up instead of hanging (a hung re-route used to block every later re-route)
globalThis.fetch = (url, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))));
const t0 = Date.now();
const r = await getJSON('https://example.invalid/slow', {}, 200).then(() => 'resolved', e => e.message);
ok(r === 'aborted' && Date.now() - t0 < 1000, `a hanging request gives up after its time limit (${Date.now() - t0} ms)`);
globalThis.fetch = async () => ({ ok: false, status: 503, json: async () => ({}) });
ok(await getJSON('https://example.invalid/down').then(() => false, e => /503/.test(e.message)), 'a server error is an error, not empty data');

console.log(failed ? `\n${failed} test(s) failed` : '\nAll tests passed');
process.exit(failed ? 1 : 0);
