# Voordeur

Bike delivery map for Groningen that takes the rider to the exact door: which side of the street, the house number, every bell behind the front door and the likely floor.

MIBM Professional Product prototype (Hanze University of Applied Sciences). Example orders only; no customer data.

**Data:** PDOK BGT (street surfaces) and BAG (addresses), 3DBAG (building heights and floors, TU Delft / 3DGI), OpenFreeMap / OpenStreetMap (base map, names), OSRM bike routing (FOSSGIS).

**Run:** open the GitHub Pages site on a phone. All colours live in `js/theme.js`.

**Test:** `node tests/door.test.mjs` checks the floor guesser, the door finder and request time limits (no browser or internet needed). The map library (MapLibre GL 4.7.1) is kept in `vendor/`, so the app no longer depends on a CDN.

## Switching changes off
Open `js/settings.js`. Each change has one line there: set it to `false` (or change the number), save, push. The live app picks it up within about a minute.
