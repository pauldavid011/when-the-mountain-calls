// combat.js — ordinary encounters as a readable choice.
// Every foe telegraphs its next intent; the player answers with
// position, Brace, a Focus Shove, a thrown stone, or gear.
import { tileAt, passable } from './world.js';

export const INTENT_TEXT = {
  strike: 'STRIKE: hits you if you stay beside it',
  charge: 'CHARGE: rushes two tiles toward you, then hits',
  guard: 'GUARD: takes half damage, then strikes harder',
  spit: 'SPIT: shoots along its row or column',
  stalk: 'STALK: closes in, no hit this turn',
};

const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

export function chooseIntent(state, foe) {
  const d = dist(state.player, foe);
  if (foe.blind > 0) return 'stalk';
  if (foe.kind === 'sprite' && d <= 4 && (foe.x === state.player.x || foe.y === state.player.y))
    return 'spit';
  if (d === 1) return state.rng.chance(0.25) ? 'guard' : 'strike';
  if (d <= 3 && (foe.kind === 'hound' || foe.kind === 'beast' || foe.kind === 'goat'))
    return 'charge';
  if (d <= 5) return 'stalk';
  return 'guard';
}

// Tiles the foe threatens next turn, drawn as ! on the map.
export function threatenedTiles(state, foe) {
  const p = state.player;
  const tiles = [];
  if (foe.intent === 'strike' || foe.intent === 'guard') {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
      tiles.push({ x: foe.x + dx, y: foe.y + dy });
  } else if (foe.intent === 'charge') {
    let { x, y } = foe;
    for (let step = 0; step < 2; step++) {
      if (Math.abs(p.x - x) >= Math.abs(p.y - y)) x += Math.sign(p.x - x);
      else y += Math.sign(p.y - y);
      tiles.push({ x, y });
    }
  } else if (foe.intent === 'spit') {
    const dx = Math.sign(p.x - foe.x), dy = Math.sign(p.y - foe.y);
    for (let step = 1; step <= 4; step++)
      tiles.push({ x: foe.x + dx * step, y: foe.y + dy * step });
  }
  return tiles;
}

export function hurtPlayer(state, amount, why) {
  const p = state.player;
  let dealt = amount;
  if (p.braced) dealt = Math.max(0, Math.ceil(amount / 2));
  p.hp -= dealt;
  state.log.push(why + ' for ' + dealt + (p.braced ? ' (braced)' : '') + '. HP ' + Math.max(0, p.hp) + '/' + p.maxHp + '.');
  if (p.hp <= 0) endRun(state, false, 'Death ends the run in Region ' + state.region + '.');
  return dealt;
}

export function hurtFoe(state, foe, amount, why) {
  let dealt = amount;
  if (foe.intent === 'guard') dealt = Math.max(1, Math.ceil(amount / 2));
  if (foe.beast && state.player.gear.includes('salt')) dealt += 1;
  foe.hp -= dealt;
  state.log.push(why + ' hits the ' + foe.name + ' for ' + dealt + ' (HP ' + Math.max(0, foe.hp) + ').');
  if (foe.hp <= 0) {
    foe.dead = true;
    state.kills++;
    state.player.focus = Math.min(3, state.player.focus + 1);
    state.log.push('The ' + foe.name + ' is driven off. +1 Focus.');
    if (foe.beast) completeObjective(state, 'The bell beast flees over the ridge.');
  }
  return dealt;
}

export function endRun(state, won, outcome) {
  state.over = true;
  state.won = won;
  state.outcome = outcome;
  state.log.push(outcome);
}

export function completeObjective(state, line) {
  if (state.objectiveDone) return;
  state.objectiveDone = true;
  state.log.push(line);
  state.log.push('The pass changes behind you: avalanche, meltwater, storm. Return to the shrine (Y) in Region 1.');
  state.pendingChange = true;
}

function foeAt(state, x, y) {
  return state.enemies.find((e) => !e.dead && e.x === x && e.y === y);
}

function stepToward(state, foe, steps) {
  const p = state.player;
  for (let i = 0; i < steps; i++) {
    const options = [[1, 0], [-1, 0], [0, 1], [0, -1]]
      .map(([dx, dy]) => ({ x: foe.x + dx, y: foe.y + dy }))
      .filter((t) => passable(state.world, t.x, t.y, new Set(state.player.gear)))
      .filter((t) => !foeAt(state, t.x, t.y) && !(t.x === p.x && t.y === p.y))
      .sort((a, b) => dist(a, p) - dist(b, p));
    if (!options.length || dist(options[0], p) >= dist(foe, p)) break;
    foe.x = options[0].x;
    foe.y = options[0].y;
  }
}

// One enemy phase: execute telegraphed intents, then telegraph anew.
export function enemyPhase(state) {
  const p = state.player;
  for (const foe of state.enemies) {
    if (foe.dead || state.over) continue;
    if (dist(foe, p) > 7) { foe.intent = 'guard'; continue; }
    if (foe.blind > 0) {
      foe.blind--;
      state.log.push('The ' + foe.name + ' blinks in lantern glare and loses its turn.');
      foe.intent = chooseIntent(state, foe);
      continue;
    }
    if (foe.intent === 'strike' && dist(foe, p) === 1)
      hurtPlayer(state, foe.dmg + (foe.charged ? 1 : 0), 'The ' + foe.name + ' strikes');
    else if (foe.intent === 'charge') {
      stepToward(state, foe, 2);
      if (dist(foe, p) === 1) hurtPlayer(state, foe.dmg, 'The ' + foe.name + ' charges into you');
    } else if (foe.intent === 'spit' && (foe.x === p.x || foe.y === p.y) && dist(foe, p) <= 4)
      hurtPlayer(state, foe.dmg, 'The ' + foe.name + ' spits ice');
    else if (foe.intent === 'stalk') stepToward(state, foe, 1);
    foe.charged = foe.intent === 'guard';
    foe.intent = chooseIntent(state, foe);
  }
  p.braced = false;
}

// Player verbs. Each returns true when it spends the turn.
export function bumpAttack(state, foe) {
  const dmg = state.player.gear.includes('axe') ? 3 : 2;
  hurtFoe(state, foe, dmg, 'Your ' + (dmg === 3 ? 'ice axe' : 'staff'));
  return true;
}

export function brace(state) {
  state.player.braced = true;
  state.player.focus = Math.min(3, state.player.focus + 1);
  state.log.push('You brace behind your pack. Next hit halved, +1 Focus (' + state.player.focus + '/3).');
  return true;
}

export function shove(state, foe) {
  const p = state.player;
  if (p.focus < 1) { state.log.push('Shove needs 1 Focus. Brace (B) or finish a foe to gain it.'); return false; }
  p.focus--;
  const dx = Math.sign(foe.x - p.x), dy = Math.sign(foe.y - p.y);
  let moved = 0;
  for (let i = 0; i < 2; i++) {
    const nx = foe.x + dx, ny = foe.y + dy;
    const t = tileAt(state.world, nx, ny);
    if (t === 'c' || t === '^' || t === 'w') {
      foe.x = nx; foe.y = ny; moved++;
      hurtFoe(state, foe, 3, 'The shove into ' + (t === 'c' ? 'the chasm edge' : 'bad ground'));
      break;
    }
    if (!passable(state.world, nx, ny, new Set(p.gear)) || foeAt(state, nx, ny)) {
      hurtFoe(state, foe, 2, 'The shove into rock');
      break;
    }
    foe.x = nx; foe.y = ny; moved++;
  }
  if (moved === 2 && !foe.dead) {
    hurtFoe(state, foe, p.gear.includes('axe') ? 2 : 1, 'The shove');
    foe.intent = 'stalk';
  }
  state.log.push('Focus left: ' + p.focus + '/3. The ' + foe.name + ' must close in again.');
  return true;
}

export function throwStone(state, foe) {
  const p = state.player;
  if (p.stones < 1) { state.log.push('No stones left. Pick up (o) more.'); return false; }
  if (dist(p, foe) > 4) { state.log.push('Too far to throw (range 4).'); return false; }
  p.stones--;
  hurtFoe(state, foe, 2, 'Your thrown stone');
  if (!foe.dead) {
    foe.intent = 'stalk';
    state.log.push('The stone interrupts its intent. Stones left: ' + p.stones + '.');
  }
  return true;
}

export function gearActive(state, kind, foe) {
  const p = state.player;
  if (kind === 'lantern') {
    let hit = 0;
    for (const e of state.enemies)
      if (!e.dead && dist(e, p) <= 2) { e.blind = 1; e.intent = 'stalk'; hit++; }
    state.log.push(hit ? 'Lantern flash: ' + hit + ' foe(s) blinded, intents cancelled.'
      : 'Lantern flash finds no foe within two tiles.');
    return hit > 0;
  }
  if (kind === 'rope') {
    if (!foe || dist(p, foe) > 4 || dist(p, foe) < 2) {
      state.log.push('Rope pull needs a foe two to four tiles away.'); return false;
    }
    const dx = Math.sign(p.x - foe.x), dy = Math.sign(p.y - foe.y);
    for (let i = 0; i < 2 && dist(p, foe) > 1; i++) {
      const nx = foe.x + dx, ny = foe.y + dy;
      if (!passable(state.world, nx, ny, new Set(p.gear)) || foeAt(state, nx, ny)) break;
      foe.x = nx; foe.y = ny;
    }
    foe.intent = 'stalk';
    state.log.push('You rope-pull the ' + foe.name + ' onto your ground. Its intent is spent.');
    return true;
  }
  if (kind === 'axe') {
    if (!foe || dist(p, foe) !== 1) { state.log.push('Axe heavy needs a foe beside you.'); return false; }
    if (p.focus < 2) { state.log.push('Axe heavy needs 2 Focus.'); return false; }
    p.focus -= 2;
    hurtFoe(state, foe, 5, 'Your two-handed axe swing');
    return true;
  }
  state.log.push('That gear works by being carried, not swung.');
  return false;
}

export function nearestFoe(state) {
  const alive = state.enemies.filter((e) => !e.dead);
  alive.sort((a, b) => dist(a, state.player) - dist(b, state.player));
  return alive[0] || null;
}
