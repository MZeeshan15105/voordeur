// MapLibre style: public map data only, in our calm palette.
// BGT street surfaces (PDOK) appear from zoom 17; OpenFreeMap fills the rest.
import { SETTINGS } from './settings.js?v=2612031800';
const NOTO = ['Noto Sans Regular'];
const NOTO_B = ['Noto Sans Bold'];

export function buildStyle(c) {
  const wegdeel = (f) => ['==', ['get', 'functie'], f];
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sprite: 'https://tiles.openfreemap.org/sprites/ofm_f384/ofm',
    sources: {
      ofm: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
      bgt: {
        type: 'vector',
        tiles: ['https://api.pdok.nl/kadaster/bgt/ogc/v1/tiles/WebMercatorQuad/{z}/{y}/{x}?f=mvt'],
        minzoom: 17, maxzoom: 17,
        attribution: 'BGT © PDOK'
      },
      buildings: { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, maxzoom: 16, tolerance: 0.5, buffer: 32, attribution: '3DBAG © TU Delft / 3DGI' },
      dest: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
      route: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } }
    },
    layers: [
      { id: 'land', type: 'background', paint: { 'background-color': c.land } },

      // OpenFreeMap base (all zooms)
      { id: 'ofm-grass', type: 'fill', source: 'ofm', 'source-layer': 'landcover',
        filter: ['in', ['get', 'class'], ['literal', ['grass', 'wood', 'farmland']]], paint: { 'fill-color': c.grass } },
      { id: 'ofm-park', type: 'fill', source: 'ofm', 'source-layer': 'park', paint: { 'fill-color': c.grass } },
      { id: 'ofm-water', type: 'fill', source: 'ofm', 'source-layer': 'water', paint: { 'fill-color': c.water } },
      { id: 'ofm-road-case', type: 'line', source: 'ofm', 'source-layer': 'transportation', maxzoom: 17.4,
        filter: ['in', ['get', 'class'], ['literal', ['primary', 'secondary', 'tertiary', 'minor', 'service', 'trunk']]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': c.roadEdge, 'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 12, 1.5, 16, 9, 17.4, 18] } },
      { id: 'ofm-road', type: 'line', source: 'ofm', 'source-layer': 'transportation', maxzoom: 17.4,
        filter: ['in', ['get', 'class'], ['literal', ['primary', 'secondary', 'tertiary', 'minor', 'service', 'trunk']]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': c.road, 'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 12, 0.8, 16, 7, 17.4, 15] } },
      { id: 'ofm-cycle', type: 'line', source: 'ofm', 'source-layer': 'transportation', maxzoom: 17.4, minzoom: 14,
        filter: ['all', ['==', ['get', 'class'], 'path'], ['==', ['get', 'subclass'], 'cycleway']],
        layout: { 'line-cap': 'round' },
        paint: { 'line-color': c.cycle, 'line-width': ['interpolate', ['linear'], ['zoom'], 14, 1, 17, 4] } },

      // BGT real surfaces (zoom 17+), drawn over the base
      { id: 'bgt-green', type: 'fill', source: 'bgt', 'source-layer': 'begroeidterreindeel', paint: { 'fill-color': c.grass } },
      { id: 'bgt-yard', type: 'fill', source: 'bgt', 'source-layer': 'onbegroeidterreindeel',
        paint: { 'fill-color': ['match', ['get', 'fysiek_voorkomen'], 'erf', c.yard, 'onverhard', c.bare, c.foot] } },
      { id: 'bgt-water', type: 'fill', source: 'bgt', 'source-layer': 'waterdeel', paint: { 'fill-color': c.water } },
      { id: 'bgt-road', type: 'fill', source: 'bgt', 'source-layer': 'wegdeel',
        filter: ['any', ['in', 'rijbaan', ['get', 'functie']], wegdeel('transitie'), wegdeel('inrit'), wegdeel('woonerf'), wegdeel('OV-baan')],
        paint: { 'fill-color': ['case', ['==', ['get', 'fysiek_voorkomen'], 'open verharding'], c.brick, c.road] } },
      { id: 'bgt-parking', type: 'fill', source: 'bgt', 'source-layer': 'wegdeel', filter: wegdeel('parkeervlak'), paint: { 'fill-color': c.parking } },
      { id: 'bgt-foot', type: 'fill', source: 'bgt', 'source-layer': 'wegdeel',
        filter: ['any', ['in', 'voetpad', ['get', 'functie']], wegdeel('voetgangersgebied')], paint: { 'fill-color': c.foot } },
      { id: 'bgt-cycle', type: 'fill', source: 'bgt', 'source-layer': 'wegdeel', filter: wegdeel('fietspad'), paint: { 'fill-color': c.cycle } },
      { id: 'bgt-bump', type: 'fill', source: 'bgt', 'source-layer': 'wegdeel', minzoom: 18,
        filter: ['==', ['get', 'plus_functie'], 'verkeersdrempel'], paint: { 'fill-color': c.bump } },
      { id: 'bgt-kerb', type: 'line', source: 'bgt', 'source-layer': 'wegdeel', minzoom: 17.5,
        filter: ['any', ['in', 'voetpad', ['get', 'functie']]], paint: { 'line-color': c.kerb, 'line-width': 1 } },
      { id: 'bgt-bridge', type: 'fill', source: 'bgt', 'source-layer': 'overbruggingsdeel', paint: { 'fill-color': c.bridge } },
      { id: 'bgt-wall', type: 'line', source: 'bgt', 'source-layer': 'scheiding', paint: { 'line-color': c.wall, 'line-width': 1.5 } },

      // Buildings: real 3DBAG heights
      { id: 'bld', type: 'fill-extrusion', source: 'buildings', minzoom: 14.5,
        paint: { 'fill-extrusion-color': c.building, 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-base': 0,
          'fill-extrusion-opacity': ['interpolate', ['linear'], ['zoom'], 14.5, 0, 15, 1], 'fill-extrusion-vertical-gradient': true } },
      // Destination building, split so the delivery floor shows as a green band
      { id: 'dest', type: 'fill-extrusion', source: 'dest', filter: ['==', ['get', 'part'], 'body'],
        paint: { 'fill-extrusion-color': c.dest, 'fill-extrusion-height': ['get', 'top'], 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-vertical-gradient': true } },
      { id: 'dest-floor', type: 'fill-extrusion', source: 'dest', filter: ['==', ['get', 'part'], 'floor'],
        paint: { 'fill-extrusion-color': c.destFloor, 'fill-extrusion-height': ['get', 'top'], 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-opacity': 0.92 } },

      // Route drawn after the buildings so it stays visible in narrow streets
      { id: 'route-case', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': c.routeCase, 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 13, 6, 17, 14, 20, 30] } },
      { id: 'route', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': c.route, 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 13, 4, 17, 9, 20, 20] } },

      // Labels
      // House numbers on every building, like the white tiles on Dutch walls; only when zoomed in to the street
      ...(SETTINGS.houseNumbers ? [{ id: 'house-numbers', type: 'symbol', source: 'ofm', 'source-layer': 'housenumber', minzoom: 17.5,
        layout: { 'text-field': ['get', 'housenumber'], 'text-font': NOTO_B, 'text-size': ['interpolate', ['linear'], ['zoom'], 17.5, 11, 19, 14],
          'text-padding': 2, 'text-allow-overlap': false },
        paint: { 'text-color': c.houseNo, 'text-halo-color': c.labelHalo, 'text-halo-width': 1.5 } }] : []),
      { id: 'poi', type: 'symbol', source: 'ofm', 'source-layer': 'poi', minzoom: 16.5,
        filter: ['in', ['get', 'class'], ['literal', ['restaurant', 'fast_food', 'cafe', 'bar', 'shop', 'grocery', 'bakery']]],
        layout: { 'icon-image': ['concat', ['get', 'class'], '_11'], 'text-field': ['get', 'name'], 'text-font': NOTO, 'text-size': SETTINGS.bigLabels ? 13 : 11,
          'text-offset': [0, 1.1], 'text-anchor': 'top', 'text-optional': true },
        paint: { 'text-color': c.poi, 'text-halo-color': c.labelHalo, 'text-halo-width': 1.2 } },
      { id: 'street-names', type: 'symbol', source: 'ofm', 'source-layer': 'transportation_name', minzoom: 14,
        layout: { 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': NOTO,
          'text-size': SETTINGS.bigLabels ? ['interpolate', ['linear'], ['zoom'], 14, 12, 17, 15, 19, 17] : ['interpolate', ['linear'], ['zoom'], 14, 10, 18, 12.5], 'text-max-angle': 30, 'symbol-spacing': 420, 'text-letter-spacing': 0.02 },
        paint: { 'text-color': c.label, 'text-halo-color': c.labelHalo, 'text-halo-width': 1.4 } }
    ]
  };
}

// Recolour the live map without reloading it
export function applyColours(map, c) {
  const set = (id, prop, v) => { if (map.getLayer(id)) map.setPaintProperty(id, prop, v); };
  set('land', 'background-color', c.land);
  ['ofm-grass', 'ofm-park', 'bgt-green'].forEach(id => set(id, 'fill-color', c.grass));
  ['ofm-water', 'bgt-water'].forEach(id => set(id, 'fill-color', c.water));
  set('ofm-road-case', 'line-color', c.roadEdge); set('ofm-road', 'line-color', c.road); set('ofm-cycle', 'line-color', c.cycle);
  set('bgt-yard', 'fill-color', ['match', ['get', 'fysiek_voorkomen'], 'erf', c.yard, 'onverhard', c.bare, c.foot]);
  set('bgt-road', 'fill-color', ['case', ['==', ['get', 'fysiek_voorkomen'], 'open verharding'], c.brick, c.road]);
  set('bgt-parking', 'fill-color', c.parking); set('bgt-foot', 'fill-color', c.foot); set('bgt-cycle', 'fill-color', c.cycle);
  set('bgt-bump', 'fill-color', c.bump); set('bgt-kerb', 'line-color', c.kerb); set('bgt-bridge', 'fill-color', c.bridge); set('bgt-wall', 'line-color', c.wall);
  set('route-case', 'line-color', c.routeCase); set('route', 'line-color', c.route);
  set('bld', 'fill-extrusion-color', c.building); set('dest', 'fill-extrusion-color', c.dest); set('dest-floor', 'fill-extrusion-color', c.destFloor);
  ['poi', 'street-names', 'house-numbers'].forEach(id => set(id, 'text-halo-color', c.labelHalo));
  set('house-numbers', 'text-color', c.houseNo);
  set('poi', 'text-color', c.poi); set('street-names', 'text-color', c.label);
}
