// input.js — keyboard turns only; every key is one decision.
export function keyAction(event) {
  const k = event.key;
  const moves = {
    ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
    w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0],
    k: [0, -1], j: [0, 1], h: [-1, 0], l: [1, 0],
    y: [-1, -1], u: [1, -1], b: [-1, 1], n: [1, 1],
  };
  if (moves[k]) return { type: 'move', dx: moves[k][0], dy: moves[k][1] };
  if (k === 'B') return { type: 'brace' };
  if (k === 'f' || k === 'F') return { type: 'shove' };
  if (k === 't' || k === 'T') return { type: 'throw' };
  if (k === 'x' || k === 'X') return { type: 'drop' };
  if (k === '.') return { type: 'wait' };
  if (k === 'R') return { type: 'restart' };
  if (k === 'N') return { type: 'newseed' };
  if (/^[1-4]$/.test(k)) return { type: 'gear', index: Number(k) - 1 };
  return null;
}
