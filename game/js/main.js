// main.js — turn loop, pickups, objective, and screenshot staging.
import { generateWorld, changePass, tileAt, passable, regionAt, GEAR, GATE_GEAR } from './world.js';
import { makeRng } from './rng.js';
import {
  chooseIntent, enemyPhase, bumpAttack, brace, shove, throwStone,
  gearActive, nearestFoe, hurtPlayer, completeObjective, endRun,
} from './combat.js';
import { render } from './render.js';
import { keyAction } from './input.js';

const els = {};
for (const id of ['map', 'seed', 'region', 'quest', 'clue', 'vitals', 'gear', 'encounter', 'banner', 'log'])
  els[id] = document.getElementById(id);

function newState(seed) {
  const world = generateWorld(seed);
  const state = {
    seed, world, rng: makeRng(seed + ':play'),
    player: {
      x: world.start.x, y: world.start.y, hp: 12, maxHp: 12,
      focus: 1, stones: 2, gear: [], braced: false,
    },
    enemies: world.spawns.map((s) => ({ ...s, maxHp: s.hp, blind: 0, dead: false, intent: 'guard' })),
    turn: 0, kills: 0, region: 1, objectiveDone: false,
    pendingChange: false, over: false, won: false, outcome: '',
    log: ['The mountain calls. ' + world.quest.verb],
  };
  for (const foe of state.enemies) foe.intent = chooseIntent(state, foe);
  return state;
}

let state = newState(new URLSearchParams(location.search).get('seed') || 'NINTH-BELL-7');

function foeAt(x, y) {
  return state.enemies.find((e) => !e.dead && e.x === x && e.y === y);
}

function afterPlayerTurn() {
  state.turn++;
  state.region = regionAt(state.player.x, state.player.y);
  if (state.pendingChange) {
    state.pendingChange = false;
    const made = changePass(state.world, state.player);
    state.log.push('Avalanche tiles ' + made.avalanche + ', meltwater ' + made.flood + ', storm ' + made.storm + '.');
    for (const foe of state.enemies)
      if (!foe.dead && foe.region <= 6) foe.hp += 1;
  }
  enemyPhase(state);
  state.region = regionAt(state.player.x, state.player.y);
  render(state, els);
}

function pickupAt(x, y) {
  const idx = state.world.items.findIndex((i) => i.x === x && i.y === y);
  if (idx < 0) return;
  const item = state.world.items[idx];
  const p = state.player;
  if (item.gear) {
    if (p.gear.includes(item.kind)) return;
    if (p.gear.length >= 4) {
      state.log.push('Pack full (4/4). Press X to drop your last gear, then take the ' + GEAR[item.kind].name + '.');
      return;
    }
    p.gear.push(item.kind);
    state.log.push('Took ' + GEAR[item.kind].name + ' — opens: ' + GEAR[item.kind].opens + '; ' + GEAR[item.kind].active + '.');
  } else if (item.kind === 'herb') {
    p.hp = Math.min(p.maxHp, p.hp + 4);
    state.log.push('Ate mountain herb. HP ' + p.hp + '/' + p.maxHp + '.');
  } else {
    p.stones += 2;
    state.log.push('Picked up stones (o). Stones: ' + p.stones + '.');
  }
  state.world.items.splice(idx, 1);
}

function stepOnTile(x, y) {
  const t = tileAt(state.world, x, y);
  const p = state.player;
  if (t === '^') hurtPlayer(state, 1, 'Loose scree cuts you');
  if (t === 'w') hurtPlayer(state, 1, 'Meltwater soaks and chills you');
  if (t === ':' && !p.gear.includes('crampons') && p.focus > 0) {
    p.focus--;
    state.log.push('Deep snow drags at your boots. -1 Focus (crampons prevent this).');
  }
  if (t === 'S') {
    const nx = x + 1;
    if (passable(state.world, nx, y, new Set(p.gear)) && !foeAt(nx, y)) {
      p.x = nx;
      state.log.push('A storm gust shoves you east.');
    }
  }
  if (t === '*' && state.world.quest.kind === 'relic')
    completeObjective(state, 'You lift the Ninth Bell relic. It rings once, softly.');
  if (t === '&' && state.world.quest.kind === 'curse') {
    if (p.gear.includes('salt')) completeObjective(state, 'Ward Salt hisses on the curse stone. The curse breaks.');
    else hurtPlayer(state, 2, 'The curse stone bites bare hands — the clue said Ward Salt');
  }
  if (t === 'Y' && state.objectiveDone && !state.over)
    endRun(state, true, 'You return to the shrine. Quest complete: ' + state.world.quest.title + '.');
}

function move(dx, dy) {
  const p = state.player;
  const nx = p.x + dx, ny = p.y + dy;
  const foe = foeAt(nx, ny);
  if (foe) { bumpAttack(state, foe); afterPlayerTurn(); return; }
  const t = tileAt(state.world, nx, ny);
  // No corner-cutting: a diagonal needs both side tiles open, so a
  // gear gate in a seam can never be slipped around diagonally.
  const cornerCut = dx !== 0 && dy !== 0 &&
    (!passable(state.world, p.x + dx, p.y, new Set(p.gear)) ||
     !passable(state.world, p.x, p.y + dy, new Set(p.gear)));
  if (cornerCut || !passable(state.world, nx, ny, new Set(p.gear))) {
    if (GATE_GEAR[t])
      state.log.push('A ' + GEAR[GATE_GEAR[t]].opens + ' bars the way. You need ' + GEAR[GATE_GEAR[t]].name + ' — the true clue named it.');
    else state.log.push('Rock and pine block that step.');
    render(state, els);
    return;
  }
  p.x = nx; p.y = ny;
  pickupAt(nx, ny);
  stepOnTile(nx, ny);
  // Ice slides you one more tile unless crampons bite.
  if (tileAt(state.world, p.x, p.y) === '~' && !p.gear.includes('crampons')) {
    const sx = p.x + dx, sy = p.y + dy;
    if (passable(state.world, sx, sy, new Set(p.gear)) && !foeAt(sx, sy)) {
      p.x = sx; p.y = sy;
      state.log.push('Ice slides you one tile further. Crampons would hold.');
      pickupAt(sx, sy);
      stepOnTile(sx, sy);
    }
  }
  afterPlayerTurn();
}

function act(action) {
  if (!action) return;
  if (action.type === 'restart') { state = newState(state.seed); render(state, els); return; }
  if (action.type === 'newseed') {
    state = newState('PASS-' + Math.floor(Math.random() * 90000 + 10000));
    render(state, els);
    return;
  }
  if (state.over) return;
  const foe = nearestFoe(state);
  let spent = false;
  if (action.type === 'move') { move(action.dx, action.dy); return; }
  else if (action.type === 'brace') spent = brace(state);
  else if (action.type === 'wait') { state.log.push('You wait and watch intents.'); spent = true; }
  else if (action.type === 'shove') {
    const target = state.enemies.find((e) => !e.dead &&
      Math.abs(e.x - state.player.x) + Math.abs(e.y - state.player.y) === 1);
    spent = target ? shove(state, target)
      : (state.log.push('Shove needs a foe beside you.'), false);
  } else if (action.type === 'throw') spent = foe ? throwStone(state, foe) : false;
  else if (action.type === 'gear') {
    const kind = state.player.gear[action.index];
    spent = kind ? gearActive(state, kind, foe)
      : (state.log.push('No gear in that pack slot.'), false);
  } else if (action.type === 'drop') {
    const kind = state.player.gear.pop();
    if (kind) {
      state.world.items.push({ x: state.player.x, y: state.player.y, kind, gear: true });
      state.log.push('Dropped ' + GEAR[kind].name + ' at your feet. Pack ' + state.player.gear.length + '/4.');
    }
    render(state, els);
    return;
  }
  if (spent) afterPlayerTurn();
  else render(state, els);
}

document.addEventListener('keydown', (event) => {
  const action = keyAction(event);
  if (action) { event.preventDefault(); act(action); }
});

// Screenshot staging: real renders of this same game code, with the
// run placed at the moment each screenshot must prove.
function stageShot(name) {
  const p = state.player;
  if (name === 'start') {
    state.log = ['Seed ' + state.seed + ' sets one quest. Read the true clue, then climb regions 1 to 9.'];
  } else if (name === 'cover') {
    p.x = 24; p.y = 13; p.hp = 9; p.focus = 2; p.stones = 3;
    p.gear = ['crampons', 'lantern', 'axe'];
    state.turn = 47;
    state.enemies = state.enemies.filter((e) => e.region >= 5);
    const hound = state.enemies.find((e) => e.kind === 'hound') || state.enemies[0];
    Object.assign(hound, { x: 25, y: 13, hp: 4, intent: 'strike', dead: false });
    const sprite = state.enemies.find((e) => e !== hound);
    if (sprite) Object.assign(sprite, { kind: 'sprite', glyph: 'e', name: 'ice sprite', x: 21, y: 13, hp: 3, intent: 'spit', dead: false });
    state.log = [
      'Region 5, Wind Bowl. The hound telegraphs STRIKE; the sprite lines up SPIT along your row.',
      'Brace and take half, shove the hound onto scree, throw a stone to interrupt, or step off every ! tile.',
    ];
  } else if (name === 'return') {
    p.gear = ['crampons', 'lantern', 'rope', 'salt'];
    p.hp = 8; p.focus = 2; p.stones = 2; state.turn = 96;
    p.x = 8; p.y = 13;
    state.objectiveDone = true;
    const made = changePass(state.world, p);
    state.log = [
      'Objective done in Region 9. The pass changed: avalanche ' + made.avalanche +
        ' tiles, meltwater ' + made.flood + ', storm ' + made.storm + '.',
      'The way back is not the way up. Reach the shrine (Y) in Region 1.',
    ];
  } else if (name === 'end') {
    p.gear = ['crampons', 'lantern', 'rope'];
    p.x = state.world.shrine.x; p.y = state.world.shrine.y;
    p.hp = 6; state.turn = 121; state.kills = 7; state.objectiveDone = true;
    endRun(state, true, 'You return to the shrine. Quest complete: ' + state.world.quest.title + '.');
  }
  state.region = regionAt(p.x, p.y);
  render(state, els);
}

const shot = new URLSearchParams(location.search).get('shot');
if (shot) stageShot(shot);
else render(state, els);
