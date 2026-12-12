// render.js — one glance: map left, seed/quest/clue/gear/choice right.
import { W, H, tileAt, regionAt, REGION_NAMES, GEAR } from './world.js';
import { INTENT_TEXT, threatenedTiles, nearestFoe } from './combat.js';

const TILE_CLASS = {
  '#': 'rock', T: 'pine', '~': 'ice', ':': 'snow', '^': 'scree',
  ',': 'drift', '=': 'door', i: 'gate-ice', d: 'gate-dark', c: 'gate-chasm',
  Y: 'shrine', '*': 'relic', '&': 'curse', A: 'avalanche', w: 'flood', S: 'storm',
};
const TILE_LABEL = {
  i: 'I', d: 'D', c: 'C',
};

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
}

export function render(state, els) {
  const threatened = new Set();
  for (const foe of state.enemies)
    if (!foe.dead)
      for (const t of threatenedTiles(state, foe)) threatened.add(t.x + ',' + t.y);
  const foeGlyph = new Map();
  for (const foe of state.enemies)
    if (!foe.dead) foeGlyph.set(foe.x + ',' + foe.y, foe);
  const itemGlyph = new Map();
  for (const item of state.world.items)
    itemGlyph.set(item.x + ',' + item.y, item.gear ? GEAR[item.kind].glyph : item.kind === 'herb' ? '+' : 'o');

  let html = '';
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const key = x + ',' + y;
      let ch = tileAt(state.world, x, y);
      let cls = TILE_CLASS[ch] || 'floor';
      if (itemGlyph.has(key) && ch === '.') { ch = itemGlyph.get(key); cls = 'item'; }
      if (foeGlyph.has(key)) { ch = foeGlyph.get(key).glyph; cls = 'foe'; }
      if (state.player.x === x && state.player.y === y) { ch = '@'; cls = 'player'; }
      else if (threatened.has(key) && ch === '.') { ch = '!'; cls = 'threat'; }
      else if (TILE_LABEL[ch]) ch = TILE_LABEL[ch];
      const here = regionAt(x, y) === state.region ? ' here' : '';
      html += '<span class="' + cls + here + '">' + esc(ch) + '</span>';
    }
    html += '\n';
  }
  els.map.innerHTML = html;

  const p = state.player;
  els.seed.textContent = 'Seed ' + state.seed + ' · Turn ' + state.turn;
  els.region.textContent = 'Region ' + state.region + ' of 9 — ' + REGION_NAMES[state.region];
  els.quest.textContent = 'Quest: ' + state.world.quest.title +
    (state.objectiveDone ? ' — objective done, RETURN to shrine Y' : '');
  els.clue.textContent = state.world.clue;
  els.vitals.textContent = 'HP ' + Math.max(0, p.hp) + '/' + p.maxHp +
    ' · Focus ' + p.focus + '/3 · Stones ' + p.stones + ' · Foes driven off ' + state.kills;
  els.gear.innerHTML = '<b>Pack ' + p.gear.length + '/4</b> ' +
    (p.gear.length
      ? p.gear.map((g, i) => (i + 1) + ' ' + GEAR[g].name + ' (' + GEAR[g].opens + ')').join(' · ')
      : 'empty — gear on the ground is a letter; walk over it') +
    '<br><span class="dim">Gates: I ice needs Crampons · D dark needs Lantern · C chasm needs Rope</span>';

  const foe = nearestFoe(state);
  if (state.over) {
    els.encounter.innerHTML = '<b>RUN OVER</b><br>' + esc(state.outcome) +
      '<br>Turns ' + state.turn + ' · HP ' + Math.max(0, p.hp) + '/' + p.maxHp +
      ' · Foes driven off ' + state.kills + '<br>Press R to run this seed again, N for a new seed.';
  } else if (foe && Math.abs(foe.x - p.x) + Math.abs(foe.y - p.y) <= 5) {
    const d = Math.abs(foe.x - p.x) + Math.abs(foe.y - p.y);
    els.encounter.innerHTML =
      '<b>Encounter: ' + esc(foe.name) + ' (' + foe.glyph + ') HP ' + foe.hp + ', ' + d + ' tiles away</b><br>' +
      'Intent: <span class="threat-text">' + INTENT_TEXT[foe.intent] + '</span> (! = threatened tiles)<br>' +
      'Choose: <b>move</b> off the ! tiles · <b>bump</b> to hit · <b>B</b> Brace (+Focus, halve hit) · ' +
      '<b>F</b> Shove (1 Focus, into rock/hazard) · <b>T</b> Throw stone (interrupt) · ' +
      '<b>1-4</b> gear active (lantern flash / rope pull / axe heavy)';
  } else {
    els.encounter.innerHTML = '<b>No foe near.</b> Follow the regions 1 to 9; ' +
      'every foe telegraphs its intent before it acts, so an ordinary fight is a choice, not a dice roll.';
  }
  els.banner.textContent = state.world.changed
    ? 'THE PASS HAS CHANGED — avalanche A, meltwater w, storm S. Get back to the shrine.'
    : 'Nine regions climb in a snake: 1-2-3, 6-5-4, 7-8-9. You are the @.';
  els.log.innerHTML = state.log.slice(-6).map((l) => '<div>' + esc(l) + '</div>').join('');
}
