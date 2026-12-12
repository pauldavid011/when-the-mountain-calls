// world.js — the seeded pass: nine regions in a climbing snake,
// gear-gated doors between them, one quest, and a changed way back.
import { makeRng, hashSeed } from './rng.js';

export const W = 48;
export const H = 27;
export const SECTOR_W = 16;
export const SECTOR_H = 9;

// Region numbers climb in a snake: bottom row 1-2-3, middle 6-5-4, top 7-8-9.
export const REGION_AT = [
  [7, 8, 9],
  [6, 5, 4],
  [1, 2, 3],
];
export const REGION_NAMES = {
  1: 'Shrine Foot', 2: 'Pine Shelf', 3: 'Ice Teeth',
  4: 'Lantern Dark', 5: 'Wind Bowl', 6: 'Goat Stairs',
  7: 'Chasm Lip', 8: 'Storm Gallery', 9: 'Ninth Bell',
};
export const GEAR = {
  crampons: { name: 'Crampons', glyph: 'c', opens: 'ice gate', active: 'sure-footed: no slide, no deep-snow drag' },
  lantern: { name: 'Lantern', glyph: 'l', opens: 'dark gate', active: '1 flash: blind nearby foes, cancel intent' },
  rope: { name: 'Rope', glyph: 'r', opens: 'chasm gate', active: 'pull a foe two tiles toward you' },
  axe: { name: 'Ice Axe', glyph: 'a', opens: 'nothing, it bites', active: 'heavy hit: +1 bump damage, shove wounds' },
  salt: { name: 'Ward Salt', glyph: 's', opens: 'curse and beast', active: 'breaks a curse; bites the beast' },
};
export const GATE_GEAR = { i: 'crampons', d: 'lantern', c: 'rope' };
export const QUESTS = [
  { kind: 'relic', title: 'Recover the Ninth Bell relic', verb: 'Take the relic (*) in Region 9, then return to the shrine (Y).' },
  { kind: 'curse', title: 'Break the pass curse', verb: 'Reach the curse stone (&) in Region 9 carrying Ward Salt, then return to the shrine (Y).' },
  { kind: 'beast', title: 'Drive out the bell beast', verb: 'Defeat the beast (B) in Region 9, then return to the shrine (Y).' },
];

export function regionAt(x, y) {
  const col = Math.min(2, Math.max(0, Math.floor(x / SECTOR_W)));
  const row = Math.min(2, Math.max(0, Math.floor(y / SECTOR_H)));
  return REGION_AT[row][col];
}
export function sectorOf(region) {
  for (let row = 0; row < 3; row++)
    for (let col = 0; col < 3; col++)
      if (REGION_AT[row][col] === region) return { col, row };
  return { col: 0, row: 2 };
}
export function tileAt(world, x, y) {
  if (x < 0 || y < 0 || x >= W || y >= H) return '#';
  return world.tiles[y][x];
}
export function setTile(world, x, y, ch) { world.tiles[y][x] = ch; }

const SOLID = new Set(['#', 'T', 'A']);
export function passable(world, x, y, gearSet) {
  const t = tileAt(world, x, y);
  if (SOLID.has(t)) return false;
  if (GATE_GEAR[t]) return gearSet.has(GATE_GEAR[t]);
  return true;
}

// Breadth-first reachability, used by generation, the changed pass,
// and the local gate tests that prove each gear door really gates.
export function reachable(world, from, gearSet) {
  const seen = new Set([from.x + ',' + from.y]);
  const queue = [from];
  while (queue.length) {
    const cur = queue.pop();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = cur.x + dx, y = cur.y + dy, key = x + ',' + y;
      if (!seen.has(key) && passable(world, x, y, gearSet)) {
        seen.add(key);
        queue.push({ x, y });
      }
    }
  }
  return seen;
}

function sectorCenter(region) {
  const { col, row } = sectorOf(region);
  return { x: col * SECTOR_W + 8, y: row * SECTOR_H + 4 };
}

// Door tile on the shared edge between two neighbouring regions.
function doorBetween(a, b) {
  const A = sectorOf(a), B = sectorOf(b);
  if (A.row === B.row) {
    const x = Math.max(A.col, B.col) * SECTOR_W;
    return { x, y: A.row * SECTOR_H + 4, vertical: true };
  }
  const y = Math.max(A.row, B.row) * SECTOR_H;
  return { x: A.col * SECTOR_W + 8, y, vertical: false };
}

export function generateWorld(seedText) {
  const rng = makeRng(seedText);
  const quest = QUESTS[hashSeed(seedText) % 3];
  const tiles = [];
  for (let y = 0; y < H; y++) {
    const row = [];
    for (let x = 0; x < W; x++) {
      const edge = x === 0 || y === 0 || x === W - 1 || y === H - 1;
      const seamX = x % SECTOR_W === 0;
      const seamY = y % SECTOR_H === 0;
      row.push(edge || seamX || seamY ? '#' : '.');
    }
    tiles.push(row);
  }
  const world = { seed: seedText, quest, tiles, items: [], spawns: [], changed: false };
  const doors = {};
  const doorKind = { '2-3': 'i', '4-5': 'd', '6-7': 'c' };
  for (let r = 1; r < 9; r++) {
    const d = doorBetween(r, r + 1);
    const kind = doorKind[r + '-' + (r + 1)] || '=';
    setTile(world, d.x, d.y, kind);
    // A one-tile landing on each side keeps the door readable.
    if (d.vertical) { setTile(world, d.x - 1, d.y, '.'); setTile(world, d.x + 1, d.y, '.'); }
    else { setTile(world, d.x, d.y - 1, '.'); setTile(world, d.x, d.y + 1, '.'); }
    doors[r + '-' + (r + 1)] = { ...d, kind };
  }
  world.doors = doors;
  world.start = { x: 3, y: H - 3 };
  world.shrine = { x: 2, y: H - 3 };
  setTile(world, world.shrine.x, world.shrine.y, 'Y');
  const target = sectorCenter(9);
  world.target = { x: target.x + 3, y: target.y };
  setTile(world, world.target.x, world.target.y,
    quest.kind === 'relic' ? '*' : quest.kind === 'curse' ? '&' : '.');

  const gearSpots = [
    ['crampons', 2], ['axe', 3], ['lantern', 4],
    ['salt', 5], ['rope', 6],
  ];
  for (const [kind, region] of gearSpots) {
    const c = sectorCenter(region);
    const spot = { x: c.x - 4, y: c.y + 2 };
    world.items.push({ ...spot, kind, gear: true });
  }
  for (const region of [2, 7]) {
    const c = sectorCenter(region);
    world.items.push({ x: c.x + 4, y: c.y - 2, kind: 'herb', gear: false });
  }
  for (let region = 1; region <= 9; region++) {
    const c = sectorCenter(region);
    world.items.push({ x: c.x + rng.range(-5, 5), y: c.y + rng.range(-2, 2), kind: 'stones', gear: false });
  }

  // Scatter terrain, keeping every key point reachable with all gear.
  const keyPoints = [world.start, world.target,
    ...world.items.map((i) => ({ x: i.x, y: i.y })),
    ...Object.values(doors).map((d) => ({ x: d.x, y: d.y }))];
  const allGear = new Set(Object.keys(GEAR));
  const terrain = ['T', '#', '~', ':', '^', ',', ',', '.'];
  for (let tries = 0; tries < 900; tries++) {
    const x = rng.range(1, W - 2), y = rng.range(1, H - 2);
    if (tileAt(world, x, y) !== '.') continue;
    if (keyPoints.some((p) => Math.abs(p.x - x) + Math.abs(p.y - y) < 2)) continue;
    const ch = rng.pick(terrain);
    if (ch === '.') continue;
    setTile(world, x, y, ch);
    // Only solid terrain can cut a route, so only it needs the proof.
    if (SOLID.has(ch)) {
      const seen = reachable(world, world.start, allGear);
      if (!keyPoints.every((p) => seen.has(p.x + ',' + p.y))) setTile(world, x, y, '.');
    }
  }

  const kinds = [
    { kind: 'goat', glyph: 'g', name: 'rock goat', hp: 3, dmg: 1 },
    { kind: 'hound', glyph: 'h', name: 'pass hound', hp: 4, dmg: 2 },
    { kind: 'sprite', glyph: 'e', name: 'ice sprite', hp: 3, dmg: 1 },
    { kind: 'warden', glyph: 'W', name: 'bell warden', hp: 6, dmg: 2 },
  ];
  for (let region = 2; region <= 9; region++) {
    const count = region < 5 ? 1 : 2;
    for (let i = 0; i < count; i++) {
      const c = sectorCenter(region);
      const base = kinds[Math.min(kinds.length - 1, Math.floor((region - 2) / 2))];
      world.spawns.push({
        ...base, hp: base.hp + (region > 6 ? 1 : 0),
        x: c.x + rng.range(-5, 5), y: c.y + rng.range(-2, 2), region,
      });
    }
  }
  if (quest.kind === 'beast') {
    world.spawns.push({
      kind: 'beast', glyph: 'B', name: 'bell beast', hp: 10, dmg: 3,
      x: world.target.x, y: world.target.y, region: 9, beast: true,
    });
  }
  world.clue = clueFor(quest);
  return world;
}

function clueFor(quest) {
  const gates = 'Crampons for the ice gate (2-3), a lantern for the dark gate (4-5), a rope for the chasm gate (6-7).';
  if (quest.kind === 'relic')
    return 'True clue: the relic (*) waits in Region 9, the Ninth Bell. ' + gates + ' The pack holds four: choose what else earns its place.';
  if (quest.kind === 'curse')
    return 'True clue: the curse stone (&) stands in Region 9 and only Ward Salt from Region 5 breaks it. ' + gates;
  return 'True clue: the bell beast (B) dens in Region 9; Ward Salt from Region 5 bites it. ' + gates;
}

// After the objective the pass changes behind you: avalanche narrows
// Regions 3 and 6, meltwater floods Region 2, storm tiles rake Region 8.
// Every change is kept only if the shrine stays reachable with all gear.
export function changePass(world, playerPos) {
  const rng = makeRng(world.seed + ':changed');
  const allGear = new Set(Object.keys(GEAR));
  const shrineKey = world.shrine.x + ',' + world.shrine.y;
  const tryTiles = (region, ch, count) => {
    const { col, row } = sectorOf(region);
    let placed = 0;
    for (let tries = 0; tries < 200 && placed < count; tries++) {
      const x = col * SECTOR_W + rng.range(1, SECTOR_W - 2);
      const y = row * SECTOR_H + rng.range(1, SECTOR_H - 2);
      if (tileAt(world, x, y) !== '.') continue;
      if (Math.abs(playerPos.x - x) + Math.abs(playerPos.y - y) < 3) continue;
      const before = tileAt(world, x, y);
      setTile(world, x, y, ch);
      const seen = reachable(world, playerPos, allGear);
      if (seen.has(shrineKey)) placed++;
      else setTile(world, x, y, before);
    }
    return placed;
  };
  const avalanche = tryTiles(3, 'A', 7) + tryTiles(6, 'A', 7);
  const flood = tryTiles(2, 'w', 6);
  const storm = tryTiles(8, 'S', 6);
  world.changed = true;
  return { avalanche, flood, storm };
}
