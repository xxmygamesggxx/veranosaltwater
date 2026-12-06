// City layout: mainland grid + island connected by a suspension bridge
import * as THREE from 'three';
import { G, seeded, toWorld, clamp } from './game.js';
import { StaticWorld } from './physics.js';
import * as TX from './textures.js';
import { A, instanceModel, makeCarModel } from './assets.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildIslands, MARINAS } from './islands.js';
import { SOL, solIn, solHeight, solGround, solOnBlock, solArea, SOL_LAND_MIN, SOL_NODES, SOL_EDGES, SOL_LINKS, SOL_BLOCKS, SOL_BRIDGES, BEACH as SOL_BEACH, buildSolana, drawSolanaMap } from './metro.js';
import { CE, ceIn, ceNear, ceOnBlock, ceArea, ceDeckH, CE_NODES, CE_EDGES, CE_LINK, CE_BLOCKS, CE_BRIDGE, buildCeleste, drawCelesteMap } from './celeste.js';
import { ES, esIn, esHeight, esGround, esOnBlock, esArea, ES_LAND_MIN, ES_NODES, ES_EDGES, ES_BLOCKS, ES_BEACH, buildEsmeralda, drawEsmeraldaMap } from './esmeralda.js';
import { buildEsWest, drawEsWestMap, westArea } from './esmeraldawest.js';
import { buildEsCapital, drawEsCapitalMap } from './esmeraldacap.js';
import { buildEsVenues } from './esmeraldavenues.js';
import { drawEsWildMap, wildArea } from './esmeraldawilddata.js';
import { drawEsCoastMap } from './esmeraldacoastdata.js';
import { CSP, cspIn, cspOnBlock, cspArea, CSP_NODES, CSP_EDGES, CSP_LINK, CSP_BRIDGE, CSP_BLOCK, buildSkyPort, drawSkyPortMap } from './skyport.js';
import { BO, boIn, boHeight, boGround, boOnBlock, boArea, BO_LAND_MIN, BO_NODES, BO_EDGES, BO_BLOCKS, boExtraGround, buildBoreal, drawBorealMap } from './boreal.js';
import { PK, pkIn, pkHeight, pkGround, pkOnBlock, pkArea, pkOnSand, PK_LAND_MIN, PK_NODES, PK_EDGES, PK_LINK, PK_BLOCKS, PK_BRIDGE, pkExtraGround, buildMaravilla, drawParkMap } from './park.js';
import { buildBorealCity } from './borealcity.js';
import { CZ, czInBounds, czHeight, czGround, czOnBlock, czArea, LAND_MIN, CZ_NODES, CZ_EDGES, CZ_BRIDGE_NODE, CZ_BLOCKS, buildCeniza, drawCenizaMap } from './ceniza.js';

export const MX = [[-175, -147], [-133, -77], [-63, -7], [7, 63], [77, 133], [147, 175]];
export const IX = [[295, 323], [337, 393], [407, 435]];
export const IZ = [[-105, -77], [-63, -7], [7, 63], [77, 105]];
export const ROADS_M = [-140, -70, 0, 70, 140];
export const ML = { minX: -175, maxX: 175, minZ: -175, maxZ: 175 };
export const IL = { minX: 295, maxX: 435, minZ: -105, maxZ: 105 };
// Saltwater Point: reclaimed waterfront on the north shore of Saltwater Island (the island itself is built
// up edge to edge), home to the island's hospital, police, fire and EMS stations
export const IL_N = { minX: 298, maxX: 432, minZ: -168, maxZ: -105 };
// airport island, south of the mainland
export const AL = { minX: -210, maxX: 210, minZ: 300, maxZ: 490 };
export const RUNWAY = { x0: -190, x1: 190, z: 440, halfW: 16 };
// Sawgrass Key: the Everglades island south of the mainland (z < -300)
export const EL = { minX: -260, maxX: 260, minZ: -660, maxZ: -300 };
export const GL_TOWN = { minX: -260, maxX: 260, minZ: -372, maxZ: -300 };   // solid ground strip by the causeway
export const GL_SPINE = { minX: -8, maxX: 8, minZ: -612, maxZ: -372 };     // raised road across the swamp
export const GL_BEACH = { minX: -260, maxX: 260, minZ: -660, maxZ: -612 };  // Coral Beach
export const STRIP = { x0: 40, x1: 250, z: -340, halfW: 9 };                // Sawgrass airstrip
// a sand beach along the mainland's west shore
export const WBEACH = { minX: -215, maxX: -175, minZ: -175, maxZ: 175 };
export const HAMMOCKS = [];   // little swamp islands {x, z, r}
{
  const R = seeded(4242);
  let tries = 0;
  while (HAMMOCKS.length < 34 && tries++ < 2000) {
    const r = 6 + R() * 13, x = -245 + R() * 490, z = -592 + R() * 205;
    if (Math.abs(x) < 16 + r) continue;                        // keep the spine road clear
    if (z + r > -378 || z - r < -606) continue;
    if (HAMMOCKS.some((h) => Math.hypot(h.x - x, h.z - z) < h.r + r + 9)) continue;
    HAMMOCKS.push({ x, z, r });
  }
}
export const WATER_Y = -0.6;

// Bridges: `axis` is the direction of travel, deck from a0 to a1 along it, centred on c across it
export const BRIDGES = [
  { axis: 'x', a0: 175, a1: 295, c: 0, halfW: 7, h: 6.5, name: 'Verano Bridge' },
  { axis: 'z', a0: 175, a1: 300, c: 0, halfW: 7, h: 8, name: 'Skyway Bridge' },
  { axis: 'z', a0: -300, a1: -175, c: 0, halfW: 7, h: 7, name: 'Glades Causeway' },
  { axis: 'x', a0: 435, a1: 585, c: 0, halfW: 7, h: 9, name: 'Ceniza Bridge' },
  ...SOL_BRIDGES,
  CE_BRIDGE,
  CSP_BRIDGE,
  PK_BRIDGE,
];
// moving or temporary ground (cruise ship decks...): objects with h(x, z, y) -> height | null
export const EXTRA_GROUND = [];
const inR = (r, x, z) => x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ;
export const BR = { x0: 175, x1: 295, halfW: 7, h: 6.5 };
function deckH(b, along) {
  if (along <= b.a0 || along >= b.a1) return 0;
  if (b.deckFn) return b.deckFn(along);   // shaped decks (the Puente Maravilla meets two islands at their own levels)
  if (b === CE_BRIDGE) return ceDeckH(along);   // long, low causeway: ramps at the ends, flat in between
  return b.h * Math.sin(Math.PI * (along - b.a0) / (b.a1 - b.a0));
}
export function bridgeAt(x, z, margin = 0) {
  for (const b of BRIDGES) {
    const along = b.axis === 'x' ? x : z, cross = b.axis === 'x' ? z : x;
    if (along > b.a0 - margin && along < b.a1 + margin && Math.abs(cross - b.c) < b.halfW + 0.3) return b;
  }
  return null;
}
function deckAt(b, x, z) { return deckH(b, b.axis === 'x' ? x : z); }
export function bridgeH(x) { return deckH(BRIDGES[0], x); }
export function onBridge(x, z) { return !!bridgeAt(x, z, 0.5); }
export function landmass(x, z) {
  if (x >= ML.minX && x <= ML.maxX && z >= ML.minZ && z <= ML.maxZ) return 1;
  if (x >= IL.minX && x <= IL.maxX && z >= IL.minZ && z <= IL.maxZ) return 2;
  if (x >= IL_N.minX && x <= IL_N.maxX && z >= IL_N.minZ && z <= IL_N.maxZ) return 2;
  if (x >= AL.minX && x <= AL.maxX && z >= AL.minZ && z <= AL.maxZ) return 3;
  if (cspIn(x, z)) return 11;   // Celeste Sky Port (floating)
  if (boIn(x, z)) return boHeight(x, z) > BO_LAND_MIN ? 12 : 0;   // Isla Boreal
  if (pkIn(x, z)) return pkHeight(x, z) > PK_LAND_MIN ? 13 : 0;   // Isla Maravilla (the theme park)
  if (solIn(x, z)) {
    for (const d of DECKS) if (inR(d, x, z)) return 6;
    if (solHeight(x, z) > SOL_LAND_MIN) return 8;
  }
  if (x >= CZ.minX && x <= CZ.maxX && z >= CZ.minZ && z <= CZ.maxZ) {
    for (const d of DECKS) if (inR(d, x, z)) return 6;
    return czHeight(x, z) > LAND_MIN ? 7 : 0;
  }
  if (esIn(x, z)) {
    for (const d of DECKS) if (inR(d, x, z)) return 6;
    return esHeight(x, z) > ES_LAND_MIN ? 9 : 0;
  }
  if (ceIn(x, z)) {
    for (const d of DECKS) if (inR(d, x, z)) return 6;
    return 10;
  }
  if (z <= EL.maxZ && z >= EL.minZ && x >= EL.minX && x <= EL.maxX) {
    if (inR(GL_TOWN, x, z) || inR(GL_SPINE, x, z) || inR(GL_BEACH, x, z)) return 4;
    for (const h of HAMMOCKS) if ((x - h.x) ** 2 + (z - h.z) ** 2 < h.r * h.r) return 4;
    for (const d of DECKS) if (inR(d, x, z)) return 6;
    return 0;
  }
  if (inR(WBEACH, x, z)) return 5;
  for (const d of DECKS) if (inR(d, x, z)) return 6;
  return 0;
}
export const DECKS = [];   // wooden piers / docks over the water (walkable at y = 0.25)
export function onSand(x, z) { return inR(WBEACH, x, z) || inR(GL_BEACH, x, z) || inR(SOL_BEACH, x, z) || (inR(ES_BEACH, x, z) && esIn(x, z)) || (pkIn(x, z) && pkOnSand(x, z)); }
function inInt(v, arr) { for (const iv of arr) if (v >= iv[0] && v <= iv[1]) return true; return false; }
export function onBlock(x, z) {
  const m = landmass(x, z);
  if (m === 1) return inInt(x, MX) && inInt(z, MX);
  if (m === 2) return inInt(x, IX) && inInt(z, IZ);
  if (m === 7) return czOnBlock(x, z);
  if (m === 8) return solOnBlock(x, z);
  if (m === 9) return esOnBlock(x, z);
  if (m === 10) return ceOnBlock(x, z);
  if (m === 11) return cspOnBlock(x, z);
  if (m === 12) return boOnBlock(x, z);
  if (m === 13) return pkOnBlock(x, z);
  return false;
}
export function groundY(x, z, y = 0) {
  for (let i = 0; i < EXTRA_GROUND.length; i++) { const h = EXTRA_GROUND[i].h(x, z, y); if (h !== null) return h; }
  const b = bridgeAt(x, z);
  if (b) {
    const h = deckAt(b, x, z);
    if (y > h - 2.5) return h;
  }
  const lm = landmass(x, z);
  if (lm === 6) return y > -0.4 ? 0.25 : -9;
  if (lm === 7) return czGround(x, z, y);
  if (lm === 8) return solGround(x, z, y);
  if (lm === 9) return esGround(x, z, y);
  if (lm === 12) return boGround(x, z);
  if (lm === 13) return pkGround(x, z);
  if (lm) return onBlock(x, z) ? 0.15 : 0;
  return -9;
}
export function isWater(x, z, y = 0) {
  for (let i = 0; i < EXTRA_GROUND.length; i++) { const h = EXTRA_GROUND[i].h(x, z, y); if (h !== null && y > h - 2.5) return false; }
  const lm = landmass(x, z);
  if (lm === 6) return y < -0.4;   // under a pier is still water
  if (lm) return false;
  const b = bridgeAt(x, z, 0.5);
  if (b && y > deckAt(b, x, z) - 2.5) return false;
  return true;
}
export function isRoad(x, z) {
  // Saltwater Point's shore promenade is pavement, not street (so the island's blocks keep their old frontages)
  if (z > -112 && z < -105 && x >= IL_N.minX && x <= IL_N.maxX && Math.abs(x - 330) > 7 && Math.abs(x - 400) > 7) return false;
  return landmass(x, z) && !onBlock(x, z);
}

export function areaName(x, z) {
  const br = bridgeAt(x, z);
  if (br && (br.axis === 'x' ? x : z) > br.a0) return br.name;
  const m = landmass(x, z);
  if (m === 8 || (m === 6 && solIn(x, z) && z > 120 && !czInBounds(x, z)) || (m === 0 && solIn(x, z) && z > 120 && (x < -260 || x > 260 || z > 520) && (!czInBounds(x, z) || z > 470))) return solArea(x, z);
  if (m === 7 || (czInBounds(x, z) && x > 590)) return czArea(x, z);
  if ((m === 9 || m === 6) && esIn(x, z)) { const wa = westArea(x, z) || wildArea(x, z); if (wa) return wa; }
  if (m === 9 || ((m === 0 || m === 6) && esIn(x, z))) return esArea(x, z);
  if (m === 11) return cspArea(x, z);
  if (m === 13 || (m === 0 && x > PK.minX - 150 && x < PK.maxX + 60 && z > PK.minZ - 150 && z < PK.maxZ + 100)) return pkArea(x, z);
  if (m === 12 || (m === 0 && x > BO.minX - 150 && x < BO.maxX + 150 && z < BO.maxZ + 120)) return boArea(x, z);
  if (m === 0 && x > CSP.minX - 150 && x < CSP.maxX + 100 && z > CSP.minZ - 150 && z < 50) return 'Celeste Sound';
  if (m === 10 || ((m === 0 || m === 6) && ceNear(x, z, 120))) return ceArea(x, z);
  if (m === 2) return 'Saltwater Island';
  if (m === 3) return Math.abs(z - RUNWAY.z) < RUNWAY.halfW + 4 ? 'Runway 09' : 'Verano International';
  if (m === 5) return 'Westgate Beach';
  if (z < -295 && x > EL.minX - 40 && x < EL.maxX + 40 && z > EL.minZ - 60) {
    if (inR(GL_BEACH, x, z) || z < GL_BEACH.maxZ) return 'Coral Beach';
    if (inR(GL_TOWN, x, z)) return Math.abs(z - STRIP.z) < STRIP.halfW + 3 && x > STRIP.x0 ? 'Sawgrass Airstrip' : 'Sawgrass Landing';
    return 'The Everglades';
  }
  if (m === 0 && x > 1025 && x < 2700 && z > -2800 && z < -1000) return Math.abs(x - (1950 + 120 * Math.sin(z / 300))) < 260 && z > -2650 && z < -1100 ? 'Fosa Boreal' : 'Mar Boreal';   // the sea floor off Isla Boreal (submarines.js)
  if (m === 0) return 'Verano Bay';
  if (Math.abs(x) < 70 && Math.abs(z) < 70) return 'Downtown';
  if (x < -70) return z < 0 ? 'Westgate' : 'Old Town';
  if (x > 70) return z < 0 ? 'Harbor Row' : 'Marina';
  return z < 0 ? 'Midtown North' : 'Southside';
}

// ---------------------------------------------------------------- road graph
export const nodes = [];
const nodeKey = new Map();
function addNode(x, z) { const i = nodes.length; nodes.push({ x, z, nb: [], i }); nodeKey.set(x + ',' + z, i); return i; }
function link(a, b, hw) { nodes[a].nb.push(b); nodes[b].nb.push(a); if (hw) EDGE_HW.set(Math.min(a, b) + ':' + Math.max(a, b), hw); }
const EDGE_HW = new Map();   // half widths given by the island data (Ceniza, Esmeralda)
// How far (m) a point is inside a road's surface: > 0 on the road, < 0 off it. Half widths come from the island
// data where given, otherwise they are measured once from the blocks beside each street (the road ends where
// the kerb / block begins). Used to keep props, aprons and stops off the carriageway.
let RB = null;
function roadIndex() {
  RB = new Map();
  for (const n of nodes) for (const j of n.nb) {
    if (j < n.i) continue;
    const a = n, b = nodes[j], len = Math.hypot(b.x - a.x, b.z - a.z) || 1, ux = (b.x - a.x) / len, uz = (b.z - a.z) / len;
    let hw = EDGE_HW.get(n.i + ':' + j);
    if (!hw) {
      hw = 6;
      let m = 99;
      for (const f of [0.3, 0.5, 0.7]) {
        const cx = a.x + (b.x - a.x) * f, cz = a.z + (b.z - a.z) * f;
        for (const s of [-1, 1]) for (let o = 3; o <= 12; o += 0.5) { const x = cx - uz * o * s, z = cz + ux * o * s; if (onBlock(x, z) || (!landmass(x, z) && !bridgeAt(x, z))) { m = Math.min(m, o); break; } }   // (a bridge deck is still road)
      }
      if (m < 99) hw = Math.max(3.5, m - 0.25);
    }
    const r = hw + 2;
    for (let cx = Math.floor((Math.min(a.x, b.x) - r) / 40); cx <= Math.floor((Math.max(a.x, b.x) + r) / 40); cx++)
      for (let cz = Math.floor((Math.min(a.z, b.z) - r) / 40); cz <= Math.floor((Math.max(a.z, b.z) + r) / 40); cz++) {
        const k = cx * 100000 + cz; (RB.get(k) || RB.set(k, []).get(k)).push([a.x, a.z, b.x, b.z, hw]);
      }
  }
}
// After everything is built: decorative models (palms, trees, stalls, poles) left standing on a carriageway are
// hidden and their colliders dropped. Road paint (flat planes) and boxes (kerbs, bridge parts) are left alone.
export function clearRoadProps(scene) {
  const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), spots = [];
  let hidden = 0;
  scene.traverse((o) => {
    if (!o.isInstancedMesh || !o.geometry || o.geometry.type !== 'BufferGeometry') return;
    o.updateMatrixWorld(true);
    let changed = false;
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, m4); m4.premultiply(o.matrixWorld);
      const x = m4.elements[12], y = m4.elements[13], z = m4.elements[14];
      if (roadInto(x, z) < 0.8) continue;
      if (bridgeAt(x, z)) continue;
      if (Math.abs(y - groundY(x, z, y + 1)) > 1.5) continue;
      o.setMatrixAt(i, zero); changed = true; hidden++; spots.push([x, z]);
    }
    if (changed) { o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere && o.computeBoundingSphere(); }
  });
  let freed = 0;
  for (const b of [...G.static.boxes]) {
    if (!b.prop || b.maxX - b.minX > 3 || b.maxZ - b.minZ > 3) continue;
    const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
    if (roadInto(cx, cz) < 0.8 || bridgeAt(cx, cz)) continue;
    G.static.remove(b); freed++;
  }
  G.roadPropsCleared = { hidden, freed, spots };
}
export function roadInto(x, z) {
  if (!RB) roadIndex();
  let best = -99;
  const list = RB.get(Math.floor(x / 40) * 100000 + Math.floor(z / 40));
  if (list) for (const [ax, az, bx, bz, hw] of list) {
    const vx = bx - ax, vz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz || 1)));
    const v = hw - Math.hypot(x - ax - vx * t, z - az - vz * t); if (v > best) best = v;
  }
  return best;
}
function buildGraph() {
  for (const x of ROADS_M) for (const z of ROADS_M) addNode(x, z);
  for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
    const a = nodeKey.get(ROADS_M[i] + ',' + ROADS_M[j]);
    if (i < 4) link(a, nodeKey.get(ROADS_M[i + 1] + ',' + ROADS_M[j]));
    if (j < 4) link(a, nodeKey.get(ROADS_M[i] + ',' + ROADS_M[j + 1]));
  }
  const ix = [330, 400], iz = [-70, 0, 70];
  for (const x of ix) for (const z of iz) addNode(x, z);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) {
    const a = nodeKey.get(ix[i] + ',' + iz[j]);
    if (i < 1) link(a, nodeKey.get(ix[i + 1] + ',' + iz[j]));
    if (j < 2) link(a, nodeKey.get(ix[i] + ',' + iz[j + 1]));
  }
  link(nodeKey.get('140,0'), nodeKey.get('330,0'));
  // airport: avenue x=0 continues over the Skyway Bridge to the terminal road
  const a0 = addNode(0, 330), aw = addNode(-130, 330), ae = addNode(130, 330);
  link(nodeKey.get('0,140'), a0); link(a0, aw); link(a0, ae);
  // Sawgrass Key: over the Glades Causeway, a town road east-west, the swamp spine south to the beach
  const g0 = addNode(0, -330), gw = addNode(-200, -330), gs = addNode(0, -490), gb = addNode(0, -625);
  const gbw = addNode(-200, -625), gbe = addNode(200, -625);
  link(nodeKey.get('0,-140'), g0); link(g0, gw); link(g0, gs); link(gs, gb); link(gb, gbw); link(gb, gbe);
  // Cayo Ceniza: over the Ceniza Bridge from Saltwater Island's z=0 street
  const cz = {};
  for (const n of CZ_NODES) { cz[n.k] = addNode(n.x, n.z); nodes[cz[n.k]].cz = true; }
  for (const [a, b, w] of CZ_EDGES) link(cz[a], cz[b], w);
  link(nodeKey.get('400,0'), cz[CZ_BRIDGE_NODE]);
  // Gran Solana: the city grid + park roads, joined by the Westway, Eastway and Solana bridges
  const sol = {};
  for (const n of SOL_NODES) { sol[n.k] = addNode(n.x, n.z); nodes[sol[n.k]].sol = true; if (n.park) nodes[sol[n.k]].park = true; }
  for (const [a, b] of SOL_EDGES) link(sol[a], sol[b]);
  if (SOL_LINKS.west) link(nodeKey.get('-140,140'), sol[SOL_LINKS.west]);
  if (SOL_LINKS.east) link(nodeKey.get('140,140'), sol[SOL_LINKS.east]);
  // Isla Esmeralda: its own road network, no bridge (ferry / plane / boat). Flagged cz: terrain roads with their own paint.
  const es = {};
  for (const n of ES_NODES) { es[n.k] = addNode(n.x, n.z); nodes[es[n.k]].cz = true; nodes[es[n.k]].es = true; }
  for (const [a, b, w] of ES_EDGES) link(es[a], es[b], w);
  // Ciudad Celeste: a city grid over the Celeste Sea Bridge from Westwood's z=440 street
  const ce = {};
  for (const n of CE_NODES) { ce[n.k] = addNode(n.x, n.z); nodes[ce[n.k]].ce = true; }
  for (const [a, b] of CE_EDGES) link(ce[a], ce[b]);
  if (nodeKey.has('-790,440')) link(nodeKey.get('-790,440'), ce[CE_LINK]);
  // Celeste Sky Port: over the Sky Port Bridge from the city's x = -2310 avenue
  const csp = {};
  for (const n of CSP_NODES) { csp[n.k] = addNode(n.x, n.z); nodes[csp[n.k]].csp = true; }
  // Isla Boreal: its own roads (ferry only). Flagged cz: terrain roads with their own paint.
  const bo = {};
  for (const n of BO_NODES) { bo[n.k] = addNode(n.x, n.z); nodes[bo[n.k]].cz = true; nodes[bo[n.k]].bo = true; }
  for (const [a, b, w] of BO_EDGES) link(bo[a], bo[b], w);
  // Isla Maravilla: its roads, joined to Isla Boreal's over the Puente Maravilla
  const pk = {};
  for (const n of PK_NODES) { pk[n.k] = addNode(n.x, n.z); nodes[pk[n.k]].cz = true; nodes[pk[n.k]].pk = true; }
  for (const [a, b, w] of PK_EDGES) link(pk[a], pk[b], w);
  if (pk[PK_LINK[0]] !== undefined && bo[PK_LINK[1]] !== undefined) link(pk[PK_LINK[0]], bo[PK_LINK[1]], 9);
  for (const [a, b] of CSP_EDGES) link(csp[a], csp[b]);
  if (nodeKey.has(CSP_LINK[0])) link(nodeKey.get(CSP_LINK[0]), csp[CSP_LINK[1]]);
  // Saltwater Point waterfront road: the two north-south streets run on to it
  if (nodeKey.has('330,-70') && nodeKey.has('400,-70')) {
    const pw = addNode(306, -120), pa = addNode(330, -120), pb = addNode(400, -120), pe = addNode(424, -120);
    link(nodeKey.get('330,-70'), pa); link(nodeKey.get('400,-70'), pb); link(pw, pa); link(pa, pb); link(pb, pe);
  }
  const as1 = addNode(200, 330), as2 = addNode(200, 470);
  link(ae, as1); link(as1, as2);
  if (SOL_LINKS.south) link(as2, sol[SOL_LINKS.south]);
}
export function nearestNode(x, z) {
  let best = 0, bd = Infinity;
  for (const n of nodes) { const d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < bd) { bd = d; best = n.i; } }
  return best;
}
export function findPath(a, b) {
  if (a === b) return [a];
  const prev = new Array(nodes.length).fill(-1);
  prev[a] = a;
  const q = [a];
  while (q.length) {
    const c = q.shift();
    if (c === b) break;
    for (const n of nodes[c].nb) if (prev[n] < 0) { prev[n] = c; q.push(n); }
  }
  if (prev[b] < 0) return [a];
  const path = [];
  for (let c = b; c !== a; c = prev[c]) path.push(c);
  path.push(a);
  return path.reverse();
}
// lane helpers: right of travel direction d=(dx,dz) is (-dz, dx)
export function laneEnd(a, b, off = 10) {
  const A_ = nodes[a], B_ = nodes[b];
  const len = Math.hypot(B_.x - A_.x, B_.z - A_.z), dx = (B_.x - A_.x) / len, dz = (B_.z - A_.z) / len;
  return [B_.x - dx * off - dz * 3.5, B_.z - dz * off + dx * 3.5];
}
export function laneStart(b, c, off = 10) {
  const B_ = nodes[b], C_ = nodes[c];
  const len = Math.hypot(C_.x - B_.x, C_.z - B_.z), dx = (C_.x - B_.x) / len, dz = (C_.z - B_.z) / len;
  return [B_.x + dx * off - dz * 3.5, B_.z + dz * off + dx * 3.5];
}

// ---------------------------------------------------------------- blocks / sidewalk rings
export const blocks = [];
export function blockAt(x, z) {
  for (const b of blocks) if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) return b;
  return null;
}
export function ringPoint(b, s) {
  const r = b.ring;
  s = ((s % r.len) + r.len) % r.len;
  const w = r.x1 - r.x0, h = r.z1 - r.z0;
  if (s < w) return [r.x0 + s, r.z0]; s -= w;
  if (s < h) return [r.x1, r.z0 + s]; s -= h;
  if (s < w) return [r.x1 - s, r.z1]; s -= w;
  return [r.x0, r.z1 - s];
}
export function nearestRingS(b, x, z) {
  const r = b.ring, w = r.x1 - r.x0, h = r.z1 - r.z0;
  const c = [
    [clamp(x - r.x0, 0, w), Math.abs(z - r.z0) + Math.max(0, r.x0 - x, x - r.x1)],
    [w + clamp(z - r.z0, 0, h), Math.abs(x - r.x1) + Math.max(0, r.z0 - z, z - r.z1)],
    [w + h + clamp(r.x1 - x, 0, w), Math.abs(z - r.z1) + Math.max(0, r.x0 - x, x - r.x1)],
    [2 * w + h + clamp(r.z1 - z, 0, h), Math.abs(x - r.x0) + Math.max(0, r.z0 - z, z - r.z1)],
  ];
  c.sort((p, q) => p[1] - q[1]);
  return c[0][0];
}

// ---------------------------------------------------------------- shop catalogue
export const SHOPINFO = {
  gun: { title: 'IRON SIGHTS', sub: 'GUNS  •  AMMO  •  ARMOR', bg: '#1d1d1f', fg: '#e8402a', wall: '#5b5148', awning: null,
    items: [
      { name: 'Pistol (+36 rounds)', price: 400, kind: 'weapon', value: 'pistol' },
      { name: 'Vector SMG (+96 rounds)', price: 1400, kind: 'weapon', value: 'smg' },
      { name: 'Pump Shotgun (+24 shells)', price: 1600, kind: 'weapon', value: 'shotgun' },
      { name: 'Assault Rifle (+90 rounds)', price: 1800, kind: 'weapon', value: 'rifle' },
      { name: 'Sniper Rifle (+20 rounds)', price: 4500, kind: 'weapon', value: 'sniper' },
      { name: 'Grenades x5', price: 750, kind: 'weapon', value: 'grenade' },
      { name: 'Combat knife', price: 120, kind: 'weapon', value: 'knife' },
      { name: 'Baseball bat', price: 80, kind: 'weapon', value: 'bat' },
      { name: 'Body armor', price: 300, kind: 'armor' },
      { name: 'Ammo for everything you own', price: 0, kind: 'ammoall', tag: 'PER GUN', note: 'a full refill per gun' },
    ] },
  mart: { title: 'QWIK-STOP', sub: '24/7  GROCERY & SNACKS', bg: '#0d6b3a', fg: '#ffffff', wall: '#e6e1d3', awning: 0x0d6b3a,
    items: [
      { name: 'Candy bar (+15 HP)', price: 4, kind: 'heal', value: 15 },
      { name: 'Energy drink (+25 HP)', price: 8, kind: 'heal', value: 25 },
      { name: 'Scratch lottery ticket', price: 20, kind: 'lottery' },
    ] },
  liquor: { title: 'BOTTLE KING', sub: 'LIQUOR  •  WINE  •  BEER', bg: '#4a1020', fg: '#f2c14e', wall: '#cdbfa8', awning: 0x6a1528,
    items: [
      { name: 'Soda (+10 HP)', price: 3, kind: 'heal', value: 10 },
      { name: 'Beef jerky (+20 HP)', price: 7, kind: 'heal', value: 20 },
      { name: 'Scratch lottery ticket', price: 20, kind: 'lottery' },
    ] },
  pharmacy: { title: 'WELLWAY', sub: 'PHARMACY', bg: '#f4f4f0', fg: '#14894a', wall: '#f2f2ee', awning: 0x14894a,
    items: [
      { name: 'Painkillers (+40 HP)', price: 25, kind: 'heal', value: 40 },
      { name: 'First aid kit (full HP)', price: 60, kind: 'heal', value: 100 },
    ] },
  burger: { title: 'BIG BUN', sub: 'BURGERS  •  FRIES  •  SHAKES', bg: '#d9381e', fg: '#ffd23f', wall: '#f0d9b5', awning: 0xd9381e,
    items: [
      { name: 'Fries (+20 HP)', price: 5, kind: 'heal', value: 20 },
      { name: 'Double Bun meal (+60 HP)', price: 14, kind: 'heal', value: 60 },
    ] },
  clothes: { title: 'THREADS', sub: 'CLOTHING CO.', bg: '#222831', fg: '#f5f5f5', wall: '#e9e4f0', awning: 0x393e46,
    items: [
      { name: 'New outfit (random)', price: 120, kind: 'outfit' },
    ] },
  // the dealership's menu is filled in by cars.js (it depends on what you own)
  cars: { title: 'VELOCE MOTORS', sub: 'NEW CARS  •  DELIVERED TO THE CURB', bg: '#2b1a4a', fg: '#f0d46a', wall: '#ece9f2', awning: 0x3b2470,
    greet: ['Welcome to Veloce! Looking for something fast?', 'Every car on the lot comes with a full tank.', 'Test drives are for people with jobs. You buying?'],
    items: [] },
};

// ---------------------------------------------------------------- materials
const M = {};
function makeMaterials() {
  M.asphalt = new THREE.MeshStandardMaterial({ map: TX.asphalt(), roughness: 0.93 });
  M.sidewalk = new THREE.MeshStandardMaterial({ map: TX.sidewalk(), roughness: 0.85 });
  M.concrete = new THREE.MeshStandardMaterial({ map: TX.concrete(), roughness: 0.9 });
  M.grass = new THREE.MeshStandardMaterial({ map: TX.grass(), roughness: 1 });
  M.roof = new THREE.MeshStandardMaterial({ map: TX.roof(), roughness: 0.95 });
  M.facades = TX.FACADES.map((st) => {
    const f = TX.facade(st);
    return new THREE.MeshStandardMaterial({ map: f.map, roughnessMap: f.rough, roughness: 1, metalness: 0.2 });
  });
  M.floor = new THREE.MeshStandardMaterial({ map: TX.interiorFloor(), roughness: 0.35 });
  const ce = TX.ceiling();
  M.ceiling = new THREE.MeshStandardMaterial({ map: ce.map, emissive: 0xffffff, emissiveMap: ce.emissive, emissiveIntensity: 2.5 });
  M.glass = new THREE.MeshPhysicalMaterial({ color: 0x9fb4c4, transparent: true, opacity: 0.22, roughness: 0.03, metalness: 0.6, depthWrite: false });
  M.dark = new THREE.MeshStandardMaterial({ color: 0x1b1c1f, roughness: 0.5, metalness: 0.4 });
  M.yellow = new THREE.MeshStandardMaterial({ color: 0xd9b23a, roughness: 0.7 });
  M.white = new THREE.MeshStandardMaterial({ color: 0xe8e8e2, roughness: 0.7 });
  M.ac = new THREE.MeshStandardMaterial({ color: 0x9a9c9e, roughness: 0.6, metalness: 0.5 });
  M.steel = new THREE.MeshStandardMaterial({ color: 0x8c1c10, roughness: 0.45, metalness: 0.7 });
  M.water = new THREE.MeshStandardMaterial({ color: 0x0f3442, roughness: 0.08, metalness: 0.25, normalMap: TX.waterNormal(), normalScale: new THREE.Vector2(0.6, 0.6) });
  M.water.normalMap.repeat.set(300, 300);
  M.table = new THREE.MeshStandardMaterial({ color: 0xc23b22, roughness: 0.4 });
}
export { M as WORLD_MATS, boxGeo, mesh };

function boxGeo(w, h, d, tile = [8, 8], topTile) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    const [fw, fh] = dims[f];
    const t = (f === 2 || f === 3) ? (topTile || tile) : tile;
    for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * fw / t[0], uv.getY(i) * fh / t[1]); }
  }
  return g;
}
function mesh(geo, mat, x, y, z, parent, cast = true) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = cast; m.receiveShadow = true;
  parent.add(m);
  return m;
}

// ---------------------------------------------------------------- build
export const parkedSpots = [];
export const spawnPoints = {};
export const lotList = [];
export const shopLights = [];
const ANG = { '+z': 0, '+x': Math.PI / 2, '-z': Math.PI, '-x': -Math.PI / 2 };

export function buildWorld(scene) {
  const R = seeded(1337);
  G.static = new StaticWorld(16);
  G.shops = [];
  makeMaterials();
  buildGraph();

  // land masses
  for (const L of [ML, IL, AL, IL_N]) {
    const w = L.maxX - L.minX, d = L.maxZ - L.minZ;
    const m = mesh(boxGeo(w, 10, d, [8, 8]), [M.concrete, M.concrete, M.asphalt, M.concrete, M.concrete, M.concrete],
      (L.minX + L.maxX) / 2, -5, (L.minZ + L.maxZ) / 2, scene, false);
    m.receiveShadow = true;
  }
  // water
  const water = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), M.water);
  water.rotation.x = -Math.PI / 2; water.position.y = WATER_Y;
  scene.add(water);
  G.water = water;

  // blocks
  const mk = (xs, zs, island) => {
    for (const [x0, x1] of xs) for (const [z0, z1] of zs) {
      const b = { minX: x0, maxX: x1, minZ: z0, maxZ: z1, island, road: {}, lots: [] };
      b.cx = (x0 + x1) / 2; b.cz = (z0 + z1) / 2;
      b.ring = { x0: x0 + 2, x1: x1 - 2, z0: z0 + 2, z1: z1 - 2 };
      b.ring.len = 2 * (b.ring.x1 - b.ring.x0) + 2 * (b.ring.z1 - b.ring.z0);
      blocks.push(b);
    }
  };
  mk(MX, MX, false);
  mk(IX, IZ, true);
  const nMain = blocks.length;
  for (const b of blocks.slice(0, nMain)) {
    b.road['+x'] = isRoad(b.maxX + 3, b.cz);
    b.road['-x'] = isRoad(b.minX - 3, b.cz);
    b.road['+z'] = isRoad(b.cx, b.maxZ + 3);
    b.road['-z'] = isRoad(b.cx, b.minZ - 3);
    const w = b.maxX - b.minX, d = b.maxZ - b.minZ;
    mesh(boxGeo(w, 0.15, d, [4, 4]), [M.concrete, M.concrete, M.sidewalk, M.concrete, M.concrete, M.concrete], b.cx, 0.075, b.cz, scene, false);
    // lots
    const ix0 = b.minX + 4, ix1 = b.maxX - 4, iz0 = b.minZ + 4, iz1 = b.maxZ - 4;
    const nx = Math.max(1, Math.round((ix1 - ix0) / 24)), nz = Math.max(1, Math.round((iz1 - iz0) / 24));
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const lot = {
        minX: ix0 + (ix1 - ix0) * i / nx, maxX: ix0 + (ix1 - ix0) * (i + 1) / nx,
        minZ: iz0 + (iz1 - iz0) * j / nz, maxZ: iz0 + (iz1 - iz0) * (j + 1) / nz,
        block: b, fronts: [], type: null,
      };
      lot.cx = (lot.minX + lot.maxX) / 2; lot.cz = (lot.minZ + lot.maxZ) / 2;
      if (i === 0 && b.road['-x']) lot.fronts.push('-x');
      if (i === nx - 1 && b.road['+x']) lot.fronts.push('+x');
      if (j === 0 && b.road['-z']) lot.fronts.push('-z');
      if (j === nz - 1 && b.road['+z']) lot.fronts.push('+z');
      lot.front = lot.fronts.length ? lot.fronts[Math.floor(R() * lot.fronts.length)] : null;
      b.lots.push(lot);
      lotList.push(lot);
    }
  }

  // assign lot types
  const targets = [['gun', 20, -20], ['police', 100, -100], ['hospital', -100, 100], ['gun', -100, -40], ['gun', 365, 35],
    ['burger', 35, 35], ['mart', -35, 20], ['pharmacy', 30, 100], ['clothes', -30, -100], ['liquor', 100, 30],
    ['mart', 365, -35], ['burger', -100, -100], ['mart', 100, 100], ['liquor', -100, 30], ['pharmacy', 365, 80],
    ['clothes', 100, -35], ['burger', 30, -100], ['mart', -160, 0],
    ['cars', -35, -35], ['garage', 35, 30], ['garage', -100, 60], ['garage', 365, -80]];
  for (const [type, tx, tz] of targets) {
    let best = null, bd = Infinity;
    for (const l of lotList) {
      if (l.type || !l.front) continue;
      const w = l.maxX - l.minX, d = l.maxZ - l.minZ;
      if (Math.min(w, d) < 18) continue;
      const dd = (l.cx - tx) ** 2 + (l.cz - tz) ** 2;
      if (dd < bd) { bd = dd; best = l; }
    }
    if (best) best.type = type;
  }
  for (const l of lotList) {
    if (l.type) continue;
    const b = l.block;
    const outerCorner = (b.maxX - b.minX) < 30 && (b.maxZ - b.minZ) < 30;
    const r = R();
    if (outerCorner) l.type = 'park';
    else if (!l.front) l.type = r < 0.15 ? 'park' : 'tower';
    else if (r < 0.08) l.type = 'parking';
    else if (r < 0.15) l.type = 'park';
    else l.type = 'tower';
  }

  // build lots
  for (const l of lotList) {
    if (l.type === 'tower') buildTower(scene, l, R);
    else if (l.type === 'park') buildPark(scene, l, R);
    else if (l.type === 'parking') buildParking(scene, l, R);
    else if (l.type === 'police' || l.type === 'hospital') buildTower(scene, l, R, l.type);
    else if (l.type === 'garage') buildGarage(scene, l, R);
    else buildShop(scene, l, l.type, R);
  }

  // Gran Solana's city blocks join the sidewalk network (peds, lamps, trees, traffic lights)
  for (const r of SOL_BLOCKS) {
    const b = { minX: r.minX, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ, island: 'sol', sol: true, district: r.district, road: { '+x': true, '-x': true, '+z': true, '-z': true }, lots: [] };
    b.cx = (r.minX + r.maxX) / 2; b.cz = (r.minZ + r.maxZ) / 2;
    b.ring = { x0: r.minX + 2, x1: r.maxX - 2, z0: r.minZ + 2, z1: r.maxZ - 2 };
    b.ring.len = 2 * (b.ring.x1 - b.ring.x0) + 2 * (b.ring.z1 - b.ring.z0);
    blocks.push(b);
  }
  // Ciudad Celeste's blocks too (its towers are built by celeste.js)
  for (const r of CE_BLOCKS) {
    const b = { minX: r.minX, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ, island: 'ce', district: r.district, road: { '+x': true, '-x': true, '+z': true, '-z': true }, lots: [] };
    b.cx = (r.minX + r.maxX) / 2; b.cz = (r.minZ + r.maxZ) / 2;
    b.ring = { x0: r.minX + 2, x1: r.maxX - 2, z0: r.minZ + 2, z1: r.maxZ - 2 };
    b.ring.len = 2 * (b.ring.x1 - b.ring.x0) + 2 * (b.ring.z1 - b.ring.z0);
    blocks.push(b);
  }
  buildTowerDoors(scene);
  buildStreetProps(scene, R);
  buildMarkings(scene);
  buildBarriers(scene);
  for (const b of BRIDGES) if (!b.custom) buildBridge(scene, b);
  buildAirport(scene, R);
  buildIslands(scene, M);
  buildCeniza(scene, M, { mesh, boxGeo, DECKS, MARINAS });
  buildSolana(scene, M, { mesh, boxGeo, DECKS });
  buildEsmeralda(scene, M, { mesh, boxGeo, DECKS, MARINAS });
  buildEsWest(scene, M, { mesh, DECKS, MARINAS });
  buildEsCapital(scene, M, { mesh, boxGeo });
  buildEsVenues(scene, M, { mesh, boxGeo, parkedSpots });
  buildCeleste(scene, M, { mesh, boxGeo });
  buildSkyPort(scene, M, { mesh, boxGeo, parkedSpots });
  buildBoreal(scene, M, { mesh, boxGeo });
  buildBorealCity(scene, M, { mesh, boxGeo, parkedSpots });
  buildMaravilla(scene, M, { mesh, boxGeo, parkedSpots });
  if (G.buildParkWorld) G.buildParkWorld(scene, M, { mesh, boxGeo, parkedSpots });   // parkbuild.js (registered by main.js's imports, like borealski)
  if (G.buildBorealSki) G.buildBorealSki(scene, M, { mesh, boxGeo, parkedSpots });   // (registered by borealski.js, which main.js imports: importing it here would loop the module graph)
  EXTRA_GROUND.push(boExtraGround);
  EXTRA_GROUND.push(pkExtraGround);
  {
    const r = CSP_BLOCK, b = { minX: r.minX, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ, island: 'csp', district: 'Celeste Sky Port', road: { '+x': false, '-x': false, '+z': true, '-z': false }, lots: [] };
    b.cx = (r.minX + r.maxX) / 2; b.cz = (r.minZ + r.maxZ) / 2;
    b.ring = { x0: r.minX + 2, x1: r.maxX - 2, z0: r.minZ + 2, z1: r.maxZ - 2 };
    b.ring.len = 2 * (b.ring.x1 - b.ring.x0) + 2 * (b.ring.z1 - b.ring.z0);
    blocks.push(b);
    mesh(boxGeo(r.maxX - r.minX, 0.15, r.maxZ - r.minZ, [4, 4]), [M.concrete, M.concrete, M.sidewalk, M.concrete, M.concrete, M.concrete], b.cx, 0.075, b.cz, scene, false);
  }
  if (G.ceDeck) EXTRA_GROUND.push(G.ceDeck);
  for (const r of ES_BLOCKS) {
    const b = { minX: r.minX, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ, island: 'es', road: { '+x': true, '-x': true, '+z': true, '-z': true }, lots: [] };
    b.cx = (r.minX + r.maxX) / 2; b.cz = (r.minZ + r.maxZ) / 2;
    b.ring = { x0: r.minX + 2, x1: r.maxX - 2, z0: r.minZ + 2, z1: r.maxZ - 2 };
    b.ring.len = 2 * (b.ring.x1 - b.ring.x0) + 2 * (b.ring.z1 - b.ring.z0);
    blocks.push(b);
  }
  for (const r of PK_BLOCKS) {
    if (r.park || r.lot) continue;   // the park itself is walked by its visitors (parklife.js), not the street population
    const b = { minX: r.minX, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ, island: 'pk', district: 'Isla Maravilla', road: { '+x': true, '-x': true, '+z': true, '-z': true }, lots: [] };
    b.cx = (r.minX + r.maxX) / 2; b.cz = (r.minZ + r.maxZ) / 2;
    b.ring = { x0: r.minX + 2, x1: r.maxX - 2, z0: r.minZ + 2, z1: r.maxZ - 2 };
    b.ring.len = 2 * (b.ring.x1 - b.ring.x0) + 2 * (b.ring.z1 - b.ring.z0);
    blocks.push(b);
  }
  for (const r of BO_BLOCKS) {
    const b = { minX: r.minX, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ, island: 'bo', district: r.village ? 'Villa Nieve' : 'Puerto Aurora', road: { '+x': true, '-x': true, '+z': true, '-z': true }, lots: [] };
    b.cx = (r.minX + r.maxX) / 2; b.cz = (r.minZ + r.maxZ) / 2;
    b.ring = { x0: r.minX + 2, x1: r.maxX - 2, z0: r.minZ + 2, z1: r.maxZ - 2 };
    b.ring.len = 2 * (b.ring.x1 - b.ring.x0) + 2 * (b.ring.z1 - b.ring.z0);
    blocks.push(b);
  }
  for (const r of CZ_BLOCKS) {
    const b = { ...r, island: 'cz', road: { '+x': true, '-x': true, '+z': true, '-z': true }, lots: [], cz: true };
    b.cx = (r.minX + r.maxX) / 2; b.cz = (r.minZ + r.maxZ) / 2;
    b.ring = { x0: r.minX + 2, x1: r.maxX - 2, z0: r.minZ + 2, z1: r.maxZ - 2 };
    b.ring.len = 2 * (b.ring.x1 - b.ring.x0) + 2 * (b.ring.z1 - b.ring.z0);
    blocks.push(b);
  }
  buildMinimap();
  batchStatic(scene);

  // the player starts on the sidewalk outside Veloce Motors, facing the showroom
  const start = G.shops.find((s) => s.type === 'cars') || G.shops.find((s) => s.type === 'gun');
  spawnPoints.player = start ? [start.door.out[0], start.door.out[1], start.angle + Math.PI] : [10, -10, 0];
}

function lotFrame(l) {
  const a = ANG[l.front || '+z'];
  const spanX = l.maxX - l.minX, spanZ = l.maxZ - l.minZ;
  const rot90 = l.front === '+x' || l.front === '-x';
  return { a, W: rot90 ? spanZ : spanX, D: rot90 ? spanX : spanZ, cx: l.cx, cz: l.cz };
}
function addCol(f, x0, x1, z0, z1, y0, y1, extra) {
  const pts = [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].map(([x, z]) => toWorld(f.cx, f.cz, f.a, x, z));
  const b = {
    minX: Math.min(...pts.map((p) => p[0])), maxX: Math.max(...pts.map((p) => p[0])),
    minZ: Math.min(...pts.map((p) => p[1])), maxZ: Math.max(...pts.map((p) => p[1])),
    minY: y0 + 0.15, maxY: y1 + 0.15,
  };
  if (extra) Object.assign(b, extra);
  return G.static.add(b);
}

const TOWER_DOORS = [];
function buildTowerDoors(scene) {
  if (!TOWER_DOORS.length) return;
  const n = TOWER_DOORS.length, dummy = new THREE.Object3D(), unit = new THREE.BoxGeometry(1, 1, 1);
  const glass = new THREE.MeshStandardMaterial({ color: 0x1b2733, roughness: 0.06, metalness: 0.8, emissive: 0x3a3020, emissiveIntensity: 0.35 });
  const frame = new THREE.MeshStandardMaterial({ color: 0x9aa1a8, roughness: 0.35, metalness: 0.7 });
  const canopy = new THREE.MeshStandardMaterial({ color: 0x2b2f34, roughness: 0.5, metalness: 0.4 });
  const strip = new THREE.MeshStandardMaterial({ color: 0xfff1cf, emissive: 0xffe2a8, emissiveIntensity: 0.9 });
  const parts = [[glass, (d) => [0, 1.75, d.face + 0.06, d.w, 3.2, 0.12]], [frame, (d) => [0, 3.55, d.face + 0.1, d.w + 0.8, 0.4, 0.2]],
    [frame, (d) => [-d.w / 2 - 0.25, 1.75, d.face + 0.1, 0.4, 3.6, 0.2]], [frame, (d) => [d.w / 2 + 0.25, 1.75, d.face + 0.1, 0.4, 3.6, 0.2]],
    [frame, (d) => [0, 1.75, d.face + 0.1, 0.12, 3.2, 0.16]], [canopy, (d) => [0, 4.1, d.face + 1.4, d.w + 2.4, 0.3, 2.8]],
    [strip, (d) => [0, 3.92, d.face + 2.75, d.w + 2.2, 0.12, 0.08]]];
  for (const [mat, fn] of parts) {
    const im = new THREE.InstancedMesh(unit, mat, n);
    TOWER_DOORS.forEach((d, i) => {
      const [lx, ly, lz, sx, sy, sz] = fn(d);
      const c = Math.cos(d.a), s = Math.sin(d.a);
      dummy.position.set(d.x + lx * c + lz * s, 0.15 + ly, d.z - lx * s + lz * c);
      dummy.rotation.set(0, d.a, 0); dummy.scale.set(sx, sy, sz); dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    });
    im.castShadow = mat === canopy; im.receiveShadow = true; scene.add(im);
  }
}

function buildTower(scene, l, R, special) {
  const f = lotFrame(l);
  const w = l.maxX - l.minX - 1, d = l.maxZ - l.minZ - 1;
  const dist = Math.hypot(l.cx, l.cz);
  let h = l.block.island ? 8 + R() * 16 : 10 + R() * (12 + 55 * Math.exp(-dist / 110));
  if (special) h = 16;
  h = Math.round(h / 3.5) * 3.5 + 0.5;
  const fac = special === 'police' ? M.facades[2] : special === 'hospital' ? M.facades[5] : M.facades[Math.floor(R() * M.facades.length)];
  mesh(boxGeo(w, h, d, [7, 7], [8, 8]), [fac, fac, M.roof, M.roof, fac, fac], l.cx, 0.15 + h / 2, l.cz, scene);
  G.static.add({ minX: l.cx - w / 2, maxX: l.cx + w / 2, minZ: l.cz - d / 2, maxZ: l.cz + d / 2, minY: 0, maxY: h + 0.15 });
  if (h > 30 && R() < 0.5) {
    const h2 = h * 0.3;
    mesh(boxGeo(w * 0.65, h2, d * 0.65, [7, 7]), [fac, fac, M.roof, M.roof, fac, fac], l.cx, 0.15 + h + h2 / 2, l.cz, scene);
  }
  mesh(new THREE.BoxGeometry(2.5, 1.5, 2), M.ac, l.cx + (R() - 0.5) * w * 0.5, 0.15 + h + 0.75, l.cz + (R() - 0.5) * d * 0.5, scene);
  // street-facing lobby entrance (glass doors, frame, canopy, lit address strip), instanced in buildTowerDoors
  if (l.front && !special) TOWER_DOORS.push({ x: f.cx, z: f.cz, a: f.a, face: f.D / 2 - 0.5, w: Math.min(6, f.W - 4), tall: h > 30 });
  if (special && l.front) {
    const sg = new THREE.Group();
    sg.position.set(f.cx, 0.15, f.cz); sg.rotation.y = f.a; scene.add(sg);
    const t = special === 'police' ? TX.sign('POLICE', 'VERANO PD  •  CENTRAL PRECINCT', '#13274f', '#ffffff') : TX.sign('HOSPITAL', 'ST. MARGARET MEDICAL  •  EMERGENCY', '#ffffff', '#c0161b');
    const sm = new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.4 });
    mesh(new THREE.PlaneGeometry(Math.min(14, f.W - 3), 2.6), sm, 0, 5, f.D / 2 - 0.45, sg, false);
    const door = new THREE.MeshStandardMaterial({ color: 0x223040, roughness: 0.1, metalness: 0.6 });
    mesh(new THREE.BoxGeometry(5, 3.2, 0.1), door, 0, 1.6, f.D / 2 - 0.45, sg, false);
    const sp = toWorld(f.cx, f.cz, f.a, 0, f.D / 2 + 2.5);
    spawnPoints[special] = [sp[0], sp[1], f.a];
    if (special === 'police') {
      const ps = toWorld(f.cx, f.cz, f.a, 0, f.D / 2 + 7);
      spawnPoints.policeCars = [[...ps, f.a + Math.PI / 2]];
    }
  }
}

function buildPark(scene, l, R) {
  const w = l.maxX - l.minX, d = l.maxZ - l.minZ;
  const g = new THREE.Mesh(boxGeo(w, 0.05, d, [6, 6]), M.grass);
  g.position.set(l.cx, 0.17, l.cz); g.receiveShadow = true; scene.add(g);
  l.trees = [];
  for (let i = 0; i < 4; i++) {
    const x = l.minX + 2 + R() * (w - 4), z = l.minZ + 2 + R() * (d - 4);
    l.trees.push({ x, y: 0.15, z, rot: R() * 6, scale: 0.9 + R() * 0.6 });
  }
  l.benches = [{ x: l.cx, y: 0.15, z: l.cz + 2, rot: Math.PI }, { x: l.cx + 3, y: 0.15, z: l.cz - 3, rot: Math.PI / 2 }];
}

function buildParking(scene, l, R) {
  const f = lotFrame(l);
  const w = l.maxX - l.minX, d = l.maxZ - l.minZ;
  const g = new THREE.Mesh(boxGeo(w, 0.04, d, [8, 8]), M.asphalt);
  g.position.set(l.cx, 0.16, l.cz); g.receiveShadow = true; scene.add(g);
  const n = Math.floor((f.W - 4) / 4.2);
  for (let k = 0; k <= n; k++) {
    const lx = -f.W / 2 + 2 + k * 4.2;
    const p = toWorld(f.cx, f.cz, f.a, lx, -1);
    const line = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 5.5), M.white);
    line.rotation.set(-Math.PI / 2, 0, -f.a); line.position.set(p[0], 0.185, p[1]); scene.add(line);
    if (k < n && R() < 0.75) {
      const c = toWorld(f.cx, f.cz, f.a, lx + 2.1, -1);
      parkedSpots.push([c[0], c[1], f.a + (R() < 0.5 ? 0 : Math.PI)]);
    }
  }
}

function buildShop(scene, l, type, R) {
  const info = SHOPINFO[type];
  const f = lotFrame(l);
  const { W, D } = f;
  const g = new THREE.Group();
  g.position.set(f.cx, 0.15, f.cz); g.rotation.y = f.a; scene.add(g);
  const H = 9 + R() * 12, ih = 4.6;
  const rw = Math.min(16, W - 3), rd = Math.min(12, D - 4);
  const hw = W / 2 - 0.5, hd = D / 2 - 0.5;
  const zf = hd, zb = zf - rd, xl = -rw / 2, xr = rw / 2;
  const fac = M.facades[Math.floor(R() * M.facades.length)];
  const facs = [fac, fac, M.roof, M.roof, fac, fac];
  // structure
  mesh(boxGeo(W - 1, H - ih, D - 1, [7, 7], [8, 8]), facs, 0, ih + (H - ih) / 2, 0, g);
  addCol(f, -hw, hw, -hd, hd, ih, H);
  if (zb + hd > 0.2) { const dd = zb + hd; mesh(boxGeo(W - 1, ih, dd, [7, 7]), facs, 0, ih / 2, -hd + dd / 2, g); addCol(f, -hw, hw, -hd, zb, 0, ih); }
  const sw = hw - xr;
  if (sw > 0.2) {
    mesh(boxGeo(sw, ih, rd, [7, 7]), facs, xr + sw / 2, ih / 2, zb + rd / 2, g); addCol(f, xr, hw, zb, zf, 0, ih);
    mesh(boxGeo(sw, ih, rd, [7, 7]), facs, xl - sw / 2, ih / 2, zb + rd / 2, g); addCol(f, -hw, xl, zb, zf, 0, ih);
  }
  // interior
  const wallMat = new THREE.MeshStandardMaterial({ map: TX.interiorWall(info.wall), roughness: 0.9 });
  wallMat.map.repeat.set(rw / 4, 1);
  const back = mesh(new THREE.PlaneGeometry(rw, ih), wallMat, 0, ih / 2, zb + 0.02, g, false);
  const lw = mesh(new THREE.PlaneGeometry(rd, ih), wallMat, xl + 0.02, ih / 2, zb + rd / 2, g, false); lw.rotation.y = Math.PI / 2;
  const rwm = mesh(new THREE.PlaneGeometry(rd, ih), wallMat, xr - 0.02, ih / 2, zb + rd / 2, g, false); rwm.rotation.y = -Math.PI / 2;
  const floor = mesh(new THREE.PlaneGeometry(rw, rd), M.floor, 0, 0.012, zb + rd / 2, g, false); floor.rotation.x = -Math.PI / 2;
  M.floor.map.repeat.set(4, 4);
  const ceil = mesh(new THREE.PlaneGeometry(rw, rd), M.ceiling, 0, ih - 0.02, zb + rd / 2, g, false); ceil.rotation.x = Math.PI / 2;
  // storefront
  const gl = -1.3 - xl;
  mesh(new THREE.BoxGeometry(gl, 3.3, 0.06), M.glass, xl + gl / 2, 1.65, zf - 0.05, g, false);
  mesh(new THREE.BoxGeometry(gl, 3.3, 0.06), M.glass, -xl - gl / 2, 1.65, zf - 0.05, g, false);
  addCol(f, xl, -1.3, zf - 0.25, zf + 0.15, 0, ih, { noRay: false });
  addCol(f, 1.3, xr, zf - 0.25, zf + 0.15, 0, ih);
  for (const px of [-1.35, 1.35, xl + 0.15, xr - 0.15]) mesh(new THREE.BoxGeometry(0.22, 3.3, 0.25), M.dark, px, 1.65, zf - 0.08, g);
  mesh(new THREE.BoxGeometry(rw, 0.25, 0.3), M.dark, 0, 0.12, zf - 0.08, g).scale.x = 1;
  mesh(new THREE.BoxGeometry(rw + 0.2, ih - 3.3, 0.35), M.dark, 0, 3.3 + (ih - 3.3) / 2, zf - 0.12, g);
  const st = TX.sign(info.title, info.sub, info.bg, info.fg);
  const sm = new THREE.MeshStandardMaterial({ map: st, emissive: 0xffffff, emissiveMap: st, emissiveIntensity: 0.45, roughness: 0.4 });
  mesh(new THREE.PlaneGeometry(rw - 0.5, 1.1), sm, 0, 3.95, zf + 0.06, g, false);
  if (info.awning) {
    const aw = A.awning.clone(true);
    aw.position.set(0, 3.25, zf + 0.05);
    aw.scale.x = Math.min(rw - 1, 9) / 6;
    const am = new THREE.MeshStandardMaterial({ color: info.awning, roughness: 0.85 });
    aw.traverse((o) => { if (o.isMesh && o.material.name === 'Awning') o.material = am; });
    g.add(aw);
  }
  // props
  const prop = (tpl, x, z, rot = 0) => { const o = tpl.clone(true); o.position.set(x, 0, z); o.rotation.y = rot; g.add(o); return o; };
  const L = (x, z) => toWorld(f.cx, f.cz, f.a, x, z);
  const counterX = -rw / 4, counterZ = zb + 2.6;
  prop(A.counter, counterX, counterZ, 0);
  addCol(f, counterX - 1.55, counterX + 1.55, counterZ - 0.42, counterZ + 0.42, 0, 1.1);
  const shop = {
    type, info, angle: f.a, block: l.block,
    door: { out: L(0, zf + 2.5), in: L(0, zf - 1.6) },
    counter: L(counterX + 0.6, counterZ + 1.05),
    clerkPos: L(counterX + 0.6, zb + 1.4),
    shelves: [], racks: [], inside: [],
    light: [...L(0, zb + rd / 2), ih - 0.6 + 0.15],
    robbedUntil: 0, alarmUntil: 0,
  };
  const cornersW = [[xl, zb], [xr, zf]].map(([x, z]) => L(x, z));
  shop.room = { minX: Math.min(cornersW[0][0], cornersW[1][0]), maxX: Math.max(cornersW[0][0], cornersW[1][0]), minZ: Math.min(cornersW[0][1], cornersW[1][1]), maxZ: Math.max(cornersW[0][1], cornersW[1][1]) };
  if (type === 'gun') {
    prop(A.gunrack, rw / 4, zb + 0.08, 0);
    addCol(f, rw / 4 - 1.5, rw / 4 + 1.5, zb, zb + 0.25, 0, 3);
    shop.racks.push(L(rw / 4, zb + 1.1));
    const rz = zb + rd / 2 + 0.5;
    prop(A.gunrack, xr - 0.08, rz, -Math.PI / 2);
    addCol(f, xr - 0.25, xr, rz - 1.5, rz + 1.5, 0, 3);
    shop.racks.push(L(xr - 1.1, rz));
    shop.inside.push(L(rw / 4, zb + 2.4), L(0, zb + 6), L(xr - 2, rz + 2));
  } else if (type === 'cars') {
    // showroom: two cars on display, bought cars are delivered to the street out front
    const show = [['sports', 0xc79a1b, zb + 4.3], ['suv', 0x1d4d2b, zb + 8.2]];
    for (const [asset, col, cz] of show) {
      const cm = makeCarModel(false, col, asset);
      cm.root.position.set(rw / 4, 0, cz); cm.root.rotation.y = Math.PI / 2 + 0.25;
      cm.root.traverse((o) => { if (o.isMesh) o.userData.noBatch = true; });
      g.add(cm.root);
      addCol(f, rw / 4 - 2.4, rw / 4 + 2.4, cz - 1.15, cz + 1.15, 0, 1.5);
    }
    shop.inside.push(L(0, zb + 6), L(-rw / 4, zb + 7));
    const spot = L(0, zf + 8);
    shop.carSpot = [spot[0], spot[1], f.a - Math.PI / 2];
  } else if (type === 'burger') {
    for (const [tx, tz] of [[rw / 4, zb + 4], [rw / 4, zb + 7.5], [-rw / 4, zb + 7]]) {
      mesh(new THREE.BoxGeometry(1.4, 0.06, 1.4), M.table, tx, 0.75, tz, g);
      mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.75, 8), M.dark, tx, 0.37, tz, g);
      addCol(f, tx - 0.7, tx + 0.7, tz - 0.7, tz + 0.7, 0, 0.8);
      shop.inside.push(L(tx + 1.3, tz));
    }
    prop(A.fridge, xr - 0.4, zb + 2.5, -Math.PI / 2);
    addCol(f, xr - 0.8, xr, zb + 1.75, zb + 3.25, 0, 2);
    shop.shelves.push(L(xr - 1.4, zb + 2.5));
  } else {
    for (const sz of [zb + 3.2, zb + 6.6]) {
      prop(A.shelf, rw / 4, sz, 0);
      addCol(f, rw / 4 - 1.22, rw / 4 + 1.22, sz - 0.05, sz + 0.52, 0, 1.9);
      shop.shelves.push(L(rw / 4, sz + 1.1));
    }
    const fz = zb + rd - 3.5;
    prop(A.fridge, xr - 0.4, fz, -Math.PI / 2);
    addCol(f, xr - 0.8, xr, fz - 0.75, fz + 0.75, 0, 2);
    shop.shelves.push(L(xr - 1.4, fz));
    shop.inside.push(L(rw / 4, zb + 5), L(-rw / 4, zb + 5.5), L(0, zb + 8.5));
  }
  shop.doorS = nearestRingS(l.block, shop.door.out[0], shop.door.out[1]);
  G.shops.push(shop);
  shopLights.push(shop);
}

// Body shop: an open service bay cars can drive into (repairs, respray, upgrades)
function buildGarage(scene, l, R) {
  const f = lotFrame(l);
  const { W, D } = f;
  const g = new THREE.Group();
  g.position.set(f.cx, 0.15, f.cz); g.rotation.y = f.a; scene.add(g);
  const L = (x, z) => toWorld(f.cx, f.cz, f.a, x, z);
  const hw = W / 2 - 0.5, hd = D / 2 - 0.5;
  const bw = 7.5, bd = Math.min(12, D - 6), bh = 4.6, H = 8 + R() * 6;
  const zb = hd - bd;
  const fac = M.facades[Math.floor(R() * M.facades.length)];
  const facs = [fac, fac, M.roof, M.roof, fac, fac];
  // forecourt + bay floor
  const pad = mesh(boxGeo(W - 1, 0.03, D - 1, [8, 8]), M.asphalt, 0, 0.015, 0, g, false); pad.receiveShadow = true;
  // side buildings
  const sw = hw - bw / 2 - 0.3;
  for (const s of [-1, 1]) {
    const cx = s * (bw / 2 + 0.3 + sw / 2);
    mesh(boxGeo(sw, H, D - 1, [7, 7], [8, 8]), facs, cx, H / 2, 0, g);
    addCol(f, cx - sw / 2, cx + sw / 2, -hd, hd, 0, H);
  }
  // building behind the bay + bay roof
  const backD = zb + hd;
  if (backD > 0.3) { mesh(boxGeo(bw + 0.6, H, backD, [7, 7]), facs, 0, H / 2, -hd + backD / 2, g); addCol(f, -bw / 2 - 0.3, bw / 2 + 0.3, -hd, zb, 0, H); }
  mesh(boxGeo(bw + 0.6, H - bh, bd, [7, 7]), facs, 0, bh + (H - bh) / 2, zb + bd / 2, g);
  // bay interior: walls, lights, tool benches
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xd8d4cc, roughness: 0.9 });
  const bl = mesh(new THREE.PlaneGeometry(bd, bh), wallMat, -bw / 2 + 0.01, bh / 2, zb + bd / 2, g, false); bl.rotation.y = Math.PI / 2;
  const br = mesh(new THREE.PlaneGeometry(bd, bh), wallMat, bw / 2 - 0.01, bh / 2, zb + bd / 2, g, false); br.rotation.y = -Math.PI / 2;
  mesh(new THREE.PlaneGeometry(bw, bh), wallMat, 0, bh / 2, zb + 0.01, g, false);
  const ceil = mesh(new THREE.PlaneGeometry(bw, bd), M.ceiling, 0, bh - 0.02, zb + bd / 2, g, false); ceil.rotation.x = Math.PI / 2;
  const stripe = new THREE.MeshStandardMaterial({ color: 0xe8b13a, roughness: 0.6 });
  for (const s of [-1, 1]) {
    const line = mesh(new THREE.PlaneGeometry(0.25, bd), stripe, s * (bw / 2 - 0.6), 0.035, zb + bd / 2, g, false); line.rotation.x = -Math.PI / 2;
    mesh(new THREE.BoxGeometry(0.6, 0.9, 2.4), M.steel, s * (bw / 2 - 0.3), 0.45, zb + 2, g);
  }
  // sign over the opening
  const st = TX.sign('QUICKFIX AUTO', 'REPAIR  •  PAINT  •  TUNING', '#1a1a1a', '#ff9a1f');
  const sm = new THREE.MeshStandardMaterial({ map: st, emissive: 0xffffff, emissiveMap: st, emissiveIntensity: 0.5, roughness: 0.4 });
  mesh(new THREE.PlaneGeometry(bw + 0.4, 1.3), sm, 0, bh + 0.8, hd + 0.02, g, false);
  const garage = {
    angle: f.a,
    bay: L(0, zb + bd / 2),
    entry: L(0, hd + 3),
    room: (() => { const a = L(-bw / 2, zb), b = L(bw / 2, hd); return { minX: Math.min(a[0], b[0]), maxX: Math.max(a[0], b[0]), minZ: Math.min(a[1], b[1]), maxZ: Math.max(a[1], b[1]) }; })(),
    light: [...L(0, zb + bd / 2), bh - 0.5 + 0.15],
  };
  (G.garages || (G.garages = [])).push(garage);
  shopLights.push(garage);
}

function buildStreetProps(scene, R) {
  const lamps = [], trees = [], hydrants = [], benches = [], lights = [];
  const doors = G.shops.map((s) => s.door.out).concat((G.garages || []).map((g) => g.entry), TOWER_DOORS.map((d) => toWorld(d.x, d.z, d.a, 0, d.face + 2)));
  const nearDoor = (x, z) => doors.some((d) => Math.hypot(d[0] - x, d[1] - z) < 5);
  const solid = (x, z, r) => G.static.add({ minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r, minY: 0, maxY: 6, prop: true });
  for (const b of blocks) {
    const sides = [
      ['+x', (t) => [b.maxX - 0.8, t], b.minZ, b.maxZ, Math.PI / 2, (t, i) => [b.maxX - i, t]],
      ['-x', (t) => [b.minX + 0.8, t], b.minZ, b.maxZ, -Math.PI / 2, (t, i) => [b.minX + i, t]],
      ['+z', (t) => [t, b.maxZ - 0.8], b.minX, b.maxX, 0, (t, i) => [t, b.maxZ - i]],
      ['-z', (t) => [t, b.minZ + 0.8], b.minX, b.maxX, Math.PI, (t, i) => [t, b.minZ + i]],
    ];
    for (const [side, pos, a0, a1, rot, at] of sides) {
      if (!b.road[side]) continue;
      for (let t = a0 + 6; t < a1 - 5; t += 24) {
        const [x, z] = pos(t);
        if (!nearDoor(x, z)) { lamps.push({ x, y: 0.15, z, rot }); solid(x, z, 0.18); }
        const [tx, tz] = at(t + 12, 1.0);
        if (t + 12 < a1 - 5 && R() < 0.6 && !nearDoor(tx, tz)) { trees.push({ x: tx, y: 0.15, z: tz, rot: R() * 6, scale: 0.8 + R() * 0.4 }); solid(tx, tz, 0.22); }
        if (R() < 0.15) { const [hx, hz] = at(t + 5, 0.7); if (!nearDoor(hx, hz)) { hydrants.push({ x: hx, y: 0.15, z: hz, rot: 0 }); solid(hx, hz, 0.15); } }
        // (the bench must stay on this block's sidewalk: near the corner t + 17 would be out in the cross street)
        if (R() < 0.12) { const [bx, bz] = at(t + 17, 3.3); if (t + 17 < a1 - 2 && !nearDoor(bx, bz)) { benches.push({ x: bx, y: 0.15, z: bz, rot: rot + Math.PI }); } }
      }
    }
  }
  for (const l of lotList) {
    if (l.trees) for (const t of l.trees) { trees.push(t); solid(t.x, t.z, 0.25); }
    if (l.benches) benches.push(...l.benches);
  }
  for (const n of nodes) {
    if (n.cz || n.park) continue;
    for (const [ox, oz, rot] of [[8.6, 8.6, -Math.PI / 2], [-8.6, -8.6, Math.PI / 2]]) {
      const x = n.x + ox, z = n.z + oz;
      if (onBlock(x, z)) { lights.push({ x, y: 0.15, z, rot }); solid(x, z, 0.15); }
    }
  }
  instanceModel(scene, A.streetlamp, lamps);
  instanceModel(scene, A.tree, trees);
  instanceModel(scene, A.hydrant, hydrants);
  instanceModel(scene, A.bench, benches);
  instanceModel(scene, A.trafficlight, lights);
  G.lampPositions = lamps;
}

function buildMarkings(scene) {
  const dashes = [], stripes = [];
  const done = new Set();
  for (const n of nodes) for (const m of n.nb) {
    const k = Math.min(n.i, m) + ':' + Math.max(n.i, m);
    if (done.has(k)) continue; done.add(k);
    const o = nodes[m];
    if (n.cz && o.cz) continue;   // Ceniza roads draw their own paint on the terrain
    if (n.cz || o.cz) {           // the Saltwater -> Ceniza link: paint only up to the end of the bridge
      const len = Math.hypot(o.x - n.x, o.z - n.z), dx = (o.x - n.x) / len, dz = (o.z - n.z) / len;
      for (let t = 12; t < len - 12; t += 6) {
        const x = n.x + dx * t, z = n.z + dz * t;
        const br = bridgeAt(x, z);
        if (!br && x > 430) continue;
        const y = br ? deckAt(br, x, z) + 0.03 : 0.02;
        const slope = br ? (deckAt(br, x + dx, z + dz) - deckAt(br, x - dx, z - dz)) / 2 : 0;
        dashes.push({ x, y, z, rot: Math.atan2(dx, dz), pitch: -Math.atan(slope) });
      }
      continue;
    }
    const len = Math.hypot(o.x - n.x, o.z - n.z), dx = (o.x - n.x) / len, dz = (o.z - n.z) / len;
    for (let t = 12; t < len - 12; t += 6) {
      const x = n.x + dx * t, z = n.z + dz * t;
      const br = bridgeAt(x, z);
      const y = br ? deckAt(br, x, z) + 0.03 : 0.02;
      const slope = br ? (deckAt(br, x + dx, z + dz) - deckAt(br, x - dx, z - dz)) / 2 : 0;
      dashes.push({ x, y, z, rot: Math.atan2(dx, dz), pitch: -Math.atan(slope) });
    }
  }
  for (const n of nodes) for (const m of n.nb) {
    const o = nodes[m];
    if (n.cz) continue;
    const len = Math.hypot(o.x - n.x, o.z - n.z), dx = (o.x - n.x) / len, dz = (o.z - n.z) / len;
    for (let s = -5.5; s <= 5.5; s += 1.4) {
      const x = n.x + dx * 9 - dz * s, z = n.z + dz * 9 + dx * s;
      if (roadInto(x, z) < 0.35) continue;   // narrow roads get a narrower crossing (no paint on the verge)
      stripes.push({ x, y: 0.02, z, rot: Math.atan2(dx, dz) });
    }
  }
  const put = (geo, mat, list) => {
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    list.forEach((d, i) => {
      e.set(d.pitch || 0, d.rot, 0, 'YXZ'); q.setFromEuler(e);
      m4.compose(new THREE.Vector3(d.x, d.y, d.z), q, new THREE.Vector3(1, 1, 1));
      im.setMatrixAt(i, m4);
    });
    im.receiveShadow = true;
    scene.add(im);
  };
  const dg = new THREE.PlaneGeometry(0.18, 3); dg.rotateX(-Math.PI / 2);
  const sg = new THREE.PlaneGeometry(0.55, 3); sg.rotateX(-Math.PI / 2);
  put(dg, M.yellow, dashes);
  put(sg, M.white, stripes);
}

function buildBarriers(scene) {
  const list = [];
  for (const r of ROADS_M) {
    if (r !== 0) list.push([r, -174.4, 'x']); // x=0 continues onto the Glades Causeway
    // the west shore opens onto Westgate Beach: no barriers there
    if (r !== 0) list.push([r, 174.4, 'x']); // x=0 continues onto the Skyway Bridge
    if (r !== 0) list.push([174.4, r, 'z']);
  }
  for (const x of [330, 400]) list.push([x, 104.4, 'x']);   // the north ends run on to Saltwater Point
  for (const z of [-70, 0, 70]) { if (z !== 0) list.push([434.4, z, 'z'], [295.6, z, 'z']); }   // z=0 runs on over the Ceniza Bridge
  const geoX = new THREE.BoxGeometry(14, 0.9, 0.6), geoZ = new THREE.BoxGeometry(0.6, 0.9, 14);
  const mat = new THREE.MeshStandardMaterial({ color: 0xb8b4aa, roughness: 0.85 });
  for (const [x, z, ax] of list) {
    if (bridgeAt(x, z, 4)) continue; // a bridge starts here (e.g. Eastway at z=140): keep the road open
    mesh(ax === 'x' ? geoX : geoZ, mat, x, 0.45, z, scene);
    if (ax === 'x') G.static.add({ minX: x - 7, maxX: x + 7, minZ: z - 0.3, maxZ: z + 0.3, minY: 0, maxY: 0.9 });
    else G.static.add({ minX: x - 0.3, maxX: x + 0.3, minZ: z - 7, maxZ: z + 7, minY: 0, maxY: 0.9 });
  }
}

function buildBridge(scene, b) {
  // built in a local frame where x runs along the deck and z across it, then placed
  const N = 60, x0 = b.a0, x1 = b.a1, hw = b.halfW;
  const bridgeH = (a) => deckH(b, a);
  const root = new THREE.Group();
  if (b.axis === 'z') { root.rotation.y = -Math.PI / 2; root.position.set(b.c, 0, 0); } else root.position.set(0, 0, b.c);
  scene.add(root);
  const toW = (u, v) => (b.axis === 'z' ? [b.c - v, u] : [u, b.c + v]); // local (along, across) -> world (x, z)
  scene = root;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const x = x0 + (x1 - x0) * i / N, y = bridgeH(x) + 0.02;
    pos.push(x, y, -hw, x, y, hw);
    uv.push(x / 8, 0, x / 8, (2 * hw) / 8);
    if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.computeVertexNormals();
  const deck = new THREE.Mesh(geo, M.asphalt); deck.receiveShadow = true; scene.add(deck);
  // girder segments, rails
  const segs = [], posts = [], rails = [];
  for (let i = 0; i < N; i++) {
    const xa = x0 + (x1 - x0) * i / N, xb = x0 + (x1 - x0) * (i + 1) / N;
    const ya = bridgeH(xa), yb = bridgeH(xb);
    const len = Math.hypot(xb - xa, yb - ya), ang = Math.atan2(yb - ya, xb - xa);
    segs.push({ x: (xa + xb) / 2, y: (ya + yb) / 2 - 0.7, z: 0, len, ang, sy: 1.35, sz: 2 * hw + 1.2 });
    for (const z of [-hw - 0.2, hw + 0.2]) rails.push({ x: (xa + xb) / 2, y: (ya + yb) / 2 + 1.05, z, len, ang, sy: 0.12, sz: 0.12 });
  }
  for (let x = x0 + 1; x < x1; x += 3) for (const z of [-hw - 0.2, hw + 0.2]) posts.push({ x, y: bridgeH(x) + 0.55, z, len: 0.14, ang: 0, sy: 1.1, sz: 0.14 });
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const put = (list, mat) => {
    const im = new THREE.InstancedMesh(unitBox, mat, list.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
    list.forEach((s, i) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), s.ang);
      m4.compose(new THREE.Vector3(s.x, s.y, s.z), q, new THREE.Vector3(s.len, s.sy, s.sz));
      im.setMatrixAt(i, m4);
    });
    im.castShadow = true; im.receiveShadow = true; scene.add(im);
  };
  put(segs, M.concrete);
  put(rails, M.steel);
  put(posts, M.steel);
  for (const z of [-hw - 0.2, hw + 0.2]) {
    for (let x = x0 - 2; x < x1 + 2; x += 10) {
      const [ax, az] = toW(x, z - 0.25), [bx, bz] = toW(x + 10.5, z + 0.25);
      G.static.add({ minX: Math.min(ax, bx), maxX: Math.max(ax, bx), minZ: Math.min(az, bz), maxZ: Math.max(az, bz), minY: -30, maxY: 40, rail: true, noRay: true });
    }
  }
  // towers
  const t1 = x0 + 30, t2 = x1 - 30, mid = (t1 + t2) / 2, half = (t2 - t1) / 2;
  for (const tx of [t1, t2]) {
    const t = A.bridgetower.clone(true);
    t.position.set(tx, 0, 0); t.rotation.y = Math.PI / 2; scene.add(t);
  }
  // main cables + hangers
  const cableY = (x) => {
    if (x < t1) return 0.8 + 35.2 * (x - x0) / 30;
    if (x > t2) return 0.8 + 35.2 * (x1 - x) / 30;
    return 9.5 + 26.5 * ((x - mid) / half) ** 2;
  };
  const hangers = [];
  for (const z of [-9.2, 9.2]) {
    const pts = [];
    for (let x = x0; x <= x1; x += 2.5) pts.push(new THREE.Vector3(x, cableY(x) + 0.5, z));
    const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, 0.28, 8), M.steel);
    tube.castShadow = true; scene.add(tube);
    for (let x = x0 + 3; x < x1 - 2; x += 5) {
      const top = cableY(x) + 0.5, bot = bridgeH(x) + 0.2;
      if (top - bot > 1) hangers.push({ x, y: (top + bot) / 2, z, len: 0.07, ang: 0, sy: top - bot, sz: 0.07 });
    }
  }
  put(hangers, M.steel);
}

// ---------------------------------------------------------------- airport island
export const AIRPORT = { hangars: [], planeSpots: [], heliSpots: [], terminal: null, tower: null };
function buildAirport(scene, R) {
  const box = (w, h, d, mat, x, y, z, col = true, cast = true) => {
    const m = mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z, scene, cast);
    if (col) G.static.add({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, minY: y - h / 2, maxY: y + h / 2 });
    return m;
  };
  const concrete = new THREE.MeshStandardMaterial({ map: TX.concrete(), roughness: 0.92, color: 0xd8d6d0 });
  concrete.map.repeat.set(40, 10);
  const runwayMat = new THREE.MeshStandardMaterial({ map: TX.asphalt(), roughness: 0.95, color: 0x6e6e70 });
  runwayMat.map.repeat.set(60, 5);
  // apron + taxiway pad, runway
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(400, 86), concrete);
  apron.rotation.x = -Math.PI / 2; apron.position.set(0, 0.012, 381); apron.receiveShadow = true; scene.add(apron);
  const rw = new THREE.Mesh(new THREE.PlaneGeometry(RUNWAY.x1 - RUNWAY.x0, RUNWAY.halfW * 2), runwayMat);
  rw.rotation.x = -Math.PI / 2; rw.position.set(0, 0.016, RUNWAY.z); rw.receiveShadow = true; scene.add(rw);
  // runway paint: centreline dashes, edge lines, threshold bars
  const paint = [];
  for (let x = RUNWAY.x0 + 30; x < RUNWAY.x1 - 30; x += 16) paint.push([x, RUNWAY.z, 8, 0.6]);
  for (const s of [-1, 1]) paint.push([0, RUNWAY.z + s * (RUNWAY.halfW - 1), RUNWAY.x1 - RUNWAY.x0 - 4, 0.5]);
  for (const end of [RUNWAY.x0 + 8, RUNWAY.x1 - 8]) for (let k = -5; k <= 5; k++) if (k) paint.push([end, RUNWAY.z + k * 2.6, 14, 1.2]);
  const pm = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), M.white, paint.length);
  const m4 = new THREE.Matrix4();
  paint.forEach(([x, z, w, d], i) => { m4.makeScale(w, 1, d); m4.setPosition(x, 0.022, z); pm.setMatrixAt(i, m4); });
  pm.receiveShadow = true; scene.add(pm);
  // edge lights
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xfff2c0, emissive: 0xffd980, emissiveIntensity: 3 });
  const lights = [];
  for (let x = RUNWAY.x0 + 2; x <= RUNWAY.x1 - 2; x += 12) for (const s of [-1, 1]) lights.push([x, RUNWAY.z + s * (RUNWAY.halfW + 0.8)]);
  const lm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.35, 0.3, 0.35), lightMat, lights.length);
  lights.forEach(([x, z], i) => { m4.makeTranslation(x, 0.15, z); lm.setMatrixAt(i, m4); });
  scene.add(lm);

  // terminal (faces the road at z=330)
  const fac = M.facades[3];
  box(100, 14, 16, fac, 72, 7, 311);
  const glassFront = mesh(new THREE.BoxGeometry(96, 9, 0.3), M.glass, 72, 4.5, 319.3, scene, false);
  glassFront.userData.noBatch = true;
  const ts = TX.sign('VERANO INTERNATIONAL', 'AIRPORT  •  DEPARTURES  •  ARRIVALS', '#0f2d4a', '#ffffff');
  const tsm = new THREE.MeshStandardMaterial({ map: ts, emissive: 0xffffff, emissiveMap: ts, emissiveIntensity: 0.45 });
  mesh(new THREE.PlaneGeometry(40, 4.5), tsm, 72, 11.5, 319.5, scene, false);
  box(100, 0.4, 6, M.dark, 72, 9.2, 322);    // canopy over the drop-off lane
  AIRPORT.terminal = [72, 322];
  // parking lot west of the entrance
  for (let x = -115; x <= -25; x += 4.5) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 5.5), M.white);
    line.rotation.x = -Math.PI / 2; line.position.set(x, 0.02, 315); scene.add(line);
    if (x < -25 && R() < 0.6) parkedSpots.push([x + 2.25, 315, R() < 0.5 ? 0 : Math.PI]);
  }
  // control tower
  const towerMat = new THREE.MeshStandardMaterial({ color: 0xcfcac0, roughness: 0.8 });
  mesh(new THREE.CylinderGeometry(2.6, 3.2, 30, 16), towerMat, 165, 15, 355, scene);
  G.static.add({ minX: 162, maxX: 168, minZ: 352, maxZ: 358, minY: 0, maxY: 36 });
  const cab = mesh(new THREE.CylinderGeometry(5.2, 4.2, 4.5, 16), M.glass, 165, 32.2, 355, scene, false); cab.userData.noBatch = true;
  mesh(new THREE.CylinderGeometry(5.8, 5.8, 0.6, 16), M.dark, 165, 34.8, 355, scene);
  mesh(new THREE.CylinderGeometry(0.15, 0.15, 5, 6), M.steel, 165, 37.6, 355, scene);
  AIRPORT.tower = [165, 355];

  // hangars, open toward the runway (+z)
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.6, metalness: 0.4 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x8b9298, roughness: 0.5, metalness: 0.55, side: THREE.DoubleSide });
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x5c5f63, roughness: 0.7 });
  const W = 26, D = 24, Hw = 6.5, z0 = 341, z1 = z0 + D;
  const hs = TX.sign('HANGAR', 'VERANO AVIATION SERVICES', '#26313b', '#f0c419');
  const hsm = new THREE.MeshStandardMaterial({ map: hs, emissive: 0xffffff, emissiveMap: hs, emissiveIntensity: 0.4 });
  [-160, -126, -92].forEach((hx, i) => {
    box(0.6, Hw, D, wallMat, hx - W / 2, Hw / 2, z0 + D / 2);
    box(0.6, Hw, D, wallMat, hx + W / 2, Hw / 2, z0 + D / 2);
    box(W, Hw + 5.5, 0.6, wallMat, hx, (Hw + 5.5) / 2, z0);
    const arch = new THREE.CylinderGeometry(W / 2 + 0.3, W / 2 + 0.3, D, 22, 1, true, -Math.PI / 2, Math.PI);
    arch.rotateX(-Math.PI / 2);
    const roof = mesh(arch, roofMat, hx, Hw, z0 + D / 2, scene);
    roof.scale.y = 0.45;
    G.static.add({ minX: hx - W / 2, maxX: hx + W / 2, minZ: z0, maxZ: z1, minY: Hw + 0.4, maxY: Hw + 6.5, noRay: false });
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(W, D), floorMat);
    fl.rotation.x = -Math.PI / 2; fl.position.set(hx, 0.02, z0 + D / 2); scene.add(fl);
    mesh(new THREE.PlaneGeometry(14, 2.2), hsm, hx, Hw + 3.2, z1 + 0.05, scene, false);
    AIRPORT.hangars.push({ x: hx, z0, z1, W });
    AIRPORT.planeSpots.push([hx, z0 + D / 2 + 1, 0]);
  });
  AIRPORT.planeSpots.push([60, 392, Math.PI / 2]);
  // helipads
  const padMat = new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.8 });
  const hTex = TX.sign('H', '', '#3a3d42', '#f0c419');
  const hMat = new THREE.MeshStandardMaterial({ map: hTex, roughness: 0.8, transparent: true });
  for (const [px, pz] of [[-30, 360], [5, 360], [115, 360]]) {
    const pad = new THREE.Mesh(new THREE.CircleGeometry(7, 32), padMat);
    pad.rotation.x = -Math.PI / 2; pad.position.set(px, 0.025, pz); scene.add(pad);
    const hl = new THREE.Mesh(new THREE.PlaneGeometry(9, 4.2), hMat);
    hl.rotation.x = -Math.PI / 2; hl.position.set(px, 0.03, pz); scene.add(hl);
    AIRPORT.heliSpots.push([px, pz, Math.PI]);
  }
  spawnPoints.airport = [0, 345, 0];
}

// ---------------------------------------------------------------- static batching
// Merge every static mesh that shares a material inside an 80m chunk into one mesh (far fewer draw calls)
function batchStatic(scene) {
  scene.updateMatrixWorld(true);
  const buckets = new Map(), victims = [];
  const wp = new THREE.Vector3();
  scene.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o === G.water || o.userData.noBatch) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (mats.some((m) => m.isShaderMaterial)) return;
    const src = o.geometry;
    if (!src.index) return;
    victims.push(o);
    wp.setFromMatrixPosition(o.matrixWorld);
    const ck = Math.floor(wp.x / 80) + ',' + Math.floor(wp.z / 80);
    const pieces = Array.isArray(o.material)
      ? src.groups.map((gr) => [o.material[gr.materialIndex], subGeo(src, gr)])
      : [[o.material, src]];
    for (const [mat, g0] of pieces) {
      const g = g0.clone();
      g.applyMatrix4(o.matrixWorld);
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      if (!g.attributes.normal) g.computeVertexNormals();
      g.clearGroups();
      const key = mat.uuid + '|' + ck;
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = { mat, geos: [], cast: false }));
      b.geos.push(g);
      b.cast = b.cast || o.castShadow;
    }
  });
  for (const o of victims) o.parent.remove(o);
  for (const b of buckets.values()) {
    const geo = mergeGeometries(b.geos, false);
    if (!geo) { console.warn('batch merge failed', b.mat.name); continue; }
    const m = new THREE.Mesh(geo, b.mat);
    m.castShadow = b.cast; m.receiveShadow = true;
    scene.add(m);
  }
}
function subGeo(src, gr) {
  const g = new THREE.BufferGeometry();
  for (const k in src.attributes) g.setAttribute(k, src.attributes[k]);
  g.setIndex(new THREE.BufferAttribute(src.index.array.slice(gr.start, gr.start + gr.count), 1));
  return g;
}

// ---------------------------------------------------------------- minimap base image
export const MAP = { x0: -2960, z0: -2830, x1: 1400, z1: 1530, s: 1.0 };   // reaches north to Isla Boreal (scale 1 px/m keeps the image size sane)
export let minimapCanvas = null;
function buildMinimap() {
  const W = Math.round((MAP.x1 - MAP.x0) * MAP.s), H = Math.round((MAP.z1 - MAP.z0) * MAP.s);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  const P = (wx, wz) => [(wx - MAP.x0) * MAP.s, (wz - MAP.z0) * MAP.s];
  x.fillStyle = '#2a5b78'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#555a61';
  for (const L of [ML, IL, AL, IL_N]) { const [a, b] = P(L.minX, L.minZ); x.fillRect(a, b, (L.maxX - L.minX) * MAP.s, (L.maxZ - L.minZ) * MAP.s); }
  for (const b of BRIDGES) {
    const r = b.axis === 'x' ? [b.a0, b.c - b.halfW, b.a1 - b.a0, b.halfW * 2] : [b.c - b.halfW, b.a0, b.halfW * 2, b.a1 - b.a0];
    const [bx, bz] = P(r[0], r[1]); x.fillRect(bx, bz, r[2] * MAP.s, r[3] * MAP.s);
  }
  // airport: apron, runway, hangars, terminal
  const rect = (col, x0, z0, w, d) => { x.fillStyle = col; const [a, b] = P(x0, z0); x.fillRect(a, b, w * MAP.s, d * MAP.s); };
  rect('#8d8b86', -200, 338, 400, 86);
  rect('#3c3d40', RUNWAY.x0, RUNWAY.z - RUNWAY.halfW, RUNWAY.x1 - RUNWAY.x0, RUNWAY.halfW * 2);
  x.fillStyle = '#ddd'; for (let rx = RUNWAY.x0 + 30; rx < RUNWAY.x1 - 30; rx += 16) { const [a, b] = P(rx, RUNWAY.z - 0.6); x.fillRect(a, b, 8 * MAP.s, 1.4); }
  for (const h of AIRPORT.hangars) rect('#6f767c', h.x - h.W / 2, h.z0, h.W, h.z1 - h.z0);
  // Sawgrass Key: murky swamp, hammocks, town, spine road, beach, airstrip; Westgate Beach
  rect('#3d5a4a', EL.minX, GL_BEACH.maxZ, EL.maxX - EL.minX, GL_TOWN.minZ - GL_BEACH.maxZ);
  for (const R_ of [GL_TOWN, GL_BEACH]) rect(R_ === GL_BEACH ? '#d9c690' : '#5f7d47', R_.minX, R_.minZ, R_.maxX - R_.minX, R_.maxZ - R_.minZ);
  rect('#d9c690', WBEACH.minX, WBEACH.minZ, WBEACH.maxX - WBEACH.minX, WBEACH.maxZ - WBEACH.minZ);
  x.fillStyle = '#4f7a39';
  for (const h of HAMMOCKS) { const [a, b] = P(h.x, h.z); x.beginPath(); x.arc(a, b, h.r * MAP.s, 0, 7); x.fill(); }
  rect('#555a61', GL_SPINE.minX, GL_SPINE.minZ, GL_SPINE.maxX - GL_SPINE.minX, GL_SPINE.maxZ - GL_SPINE.minZ);
  rect('#555a61', -207, -337, 214, 14); rect('#555a61', -7, -372, 14, 72); rect('#555a61', -207, -632, 414, 14);
  rect('#3c3d40', STRIP.x0, STRIP.z - STRIP.halfW, STRIP.x1 - STRIP.x0, STRIP.halfW * 2);
  if (G.islandMap) for (const [col, x0, z0, w, d] of G.islandMap) rect(col, x0, z0, w, d);
  drawCenizaMap(x, P, MAP.s);
  drawSolanaMap(x, P, MAP.s);
  drawEsmeraldaMap(x, P, MAP.s);
  drawEsWestMap(x, P, MAP.s);
  drawEsCapitalMap(x, P, MAP.s);
  drawEsWildMap(x, P, MAP.s);
  drawEsCoastMap(x, P, MAP.s);
  drawCelesteMap(x, P, MAP.s);
  drawSkyPortMap(x, P, MAP.s);
  drawBorealMap(x, P, MAP.s);
  drawParkMap(x, P, MAP.s);
  rect('#555a61', 193, 330, 14, 160);
  rect('#83807a', 22, 303, 100, 16);
  rect('#83807a', 162, 352, 6, 6);
  for (const b of blocks) { x.fillStyle = '#a9a59c'; const [a, d] = P(b.minX, b.minZ); x.fillRect(a, d, (b.maxX - b.minX) * MAP.s, (b.maxZ - b.minZ) * MAP.s); }
  for (const l of lotList) {
    x.fillStyle = l.type === 'park' ? '#4f7a39' : l.type === 'parking' ? '#6a6d72' : '#83807a';
    const [a, d] = P(l.minX + 0.5, l.minZ + 0.5); x.fillRect(a, d, (l.maxX - l.minX - 1) * MAP.s, (l.maxZ - l.minZ - 1) * MAP.s);
  }
  minimapCanvas = c;
}
