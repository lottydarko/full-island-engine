// Dumps the world geometry (land polygons, roads, metro loop, stations)
// from the live map data so scripts/render-tactical-map.py can draw the
// in-game tactical map from the same numbers the simulation runs on.
// Run: ./node_modules/.bin/tsx scripts/dump-map-geometry.mts
import {
  ISLAND_POLY,
  MAINLAND_POLY,
  SECTOR4_HIGHLAND_POLY,
  ISLAND2_POLY,
  ISLAND3_STARGATE_POLY,
  ISLAND4_ELYSIA_POLY,
  LIGHTHOUSE_ROCK_CENTER,
  LIGHTHOUSE_ROCK_RADIUS,
  ROADS,
  METRO_LOOP_POINTS,
  METRO_STATIONS,
} from '../src/sim/mapData';
import * as fs from 'fs';

const data = {
  polys: {
    island: ISLAND_POLY,
    mainland: MAINLAND_POLY,
    sector4: SECTOR4_HIGHLAND_POLY,
    island2: ISLAND2_POLY,
    island3: ISLAND3_STARGATE_POLY,
    island4: ISLAND4_ELYSIA_POLY,
  },
  lighthouse: { c: LIGHTHOUSE_ROCK_CENTER, r: LIGHTHOUSE_ROCK_RADIUS },
  roads: ROADS.map((r) => ({ points: r.points, width: r.width, kind: r.kind })),
  metro: METRO_LOOP_POINTS,
  stations: METRO_STATIONS.map((s) => ({ code: s.code, name: s.name, x: s.x, z: s.z })),
};
fs.writeFileSync('/tmp/map-geometry.json', JSON.stringify(data));
console.log('wrote /tmp/map-geometry.json');
