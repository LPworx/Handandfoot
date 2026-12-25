import assert from 'node:assert/strict';
import test from 'node:test';
import { act, newGame } from '../src/engine.js';
import { botTurn } from '../src/bot.js';

let id = 1000;
const card = (r, s = 'S') => ({ id: id++, r, s });

function inFoot(hand) {
  const st = newGame({ seed: 5 });
  Object.assign(st, { turn: 0, phase: 'draw' });
  st.teams[0].opened = true;
  Object.assign(st.players[0], { hand, foot: [], inFoot: true });
  return st;
}

test('taking a one card pile cannot leave a player stuck on the last card', () => {
  const pair = [card('9'), card('9', 'H')], last = card('K');
  const st = inFoot([...pair, last]);
  st.discard = [card('9', 'D')];
  assert.ok(act(st, 0, { type: 'pickup', pair: pair.map(c => c.id) }).ok);
  const r = act(st, 0, { type: 'discard', id: last.id });
  assert.ok(r.ok && r.passed);
  assert.deepEqual([st.turn, st.phase, st.players[0].hand.length], [1, 'draw', 1]);
});

test('red 3s from an empty stock cannot leave a player stuck', () => {
  const last = card('K');
  const st = inFoot([last]);
  st.stock = [card('3', 'H'), card('3', 'D')];
  act(st, 0, { type: 'draw' });
  assert.ok(act(st, 0, { type: 'discard', id: last.id }).passed);
  assert.equal(st.turn, 1);
});

test('bots finish 100 games', () => {
  for (let seed = 0; seed < 100; seed++) {
    const st = newGame({ seed });
    for (let n = 0; n < 4000 && st.phase !== 'gameEnd'; n++) {
      if (st.phase === 'roundEnd') act(st, 0, { type: 'next' }); else botTurn(st, st.turn);
    }
    assert.equal(st.phase, 'gameEnd');
  }
});
