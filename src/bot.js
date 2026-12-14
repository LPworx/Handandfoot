// Greedy bot. Acts only through engine.act, so it can never break the rules.
import { act, isWild, teamOf, value, MELD_RANKS, canGoOut, bookCounts } from './engine.js';

// Meld as many of ids as the rules allow, dropping cards from the end.
function tryMeld(st, pi, rank, ids) {
  for (let k = ids.length; k >= 1; k--) if (act(st, pi, { type: 'meld', plays: [{ rank, ids: ids.slice(0, k) }] }).ok) return k;
  return 0;
}

const groups = hand => {
  const g = {};
  for (const c of hand) if (!isWild(c) && MELD_RANKS.includes(c.r)) (g[c.r] ||= []).push(c);
  return g;
};

// Plays that open from hand alone (or after pile pickup with excluded ids).
function openingPlays(hand, exclude = new Set()) {
  const h = hand.filter(c => !exclude.has(c.id));
  const g = groups(h);
  const wilds = h.filter(isWild).sort((a, b) => value(a) - value(b));
  const plays = [];
  for (const [r, cs] of Object.entries(g)) if (cs.length >= 3) plays.push({ rank: r, ids: cs.slice(0, 7).map(c => c.id) });
  for (const [r, cs] of Object.entries(g)) {
    if (cs.length === 2 && wilds.length) plays.push({ rank: r, ids: [cs[0].id, cs[1].id, wilds.shift().id] });
  }
  return plays;
}

export function botTurn(st, pi) {
  const p = st.players[pi], t = teamOf(pi), team = st.teams[t];
  // 1. Draw or take the pile.
  const top = st.discard[st.discard.length - 1];
  let took = false;
  if (top && !isWild(top) && top.r !== '3') {
    const pair = p.hand.filter(c => c.r === top.r).slice(0, 2);
    // Near going out, 6 more cards from the pile only slow the bot down.
    if (pair.length === 2 && !(p.inFoot && canGoOut(st, t))) {
      const ex = new Set(pair.map(c => c.id));
      const plays = team.opened ? [] : openingPlays(p.hand, ex).filter(pl => pl.rank !== top.r);
      took = act(st, pi, { type: 'pickup', pair: pair.map(c => c.id), plays }).ok;
    }
  }
  if (!took) act(st, pi, { type: 'draw' });
  if (st.phase !== 'play') return;

  // 2. Meld.
  if (!team.opened) {
    const plays = openingPlays(p.hand);
    if (plays.length) act(st, pi, { type: 'meld', plays });
  }
  if (team.opened) {
    for (let pass = 0; pass < 3 && st.phase === 'play'; pass++) {
      const R = st.rules, books = bookCounts(st, t);
      const goOut = canGoOut(st, t);
      const push = p.inFoot || goOut;
      // Naturals: largest legal chunk, so the keep-2 rule trims instead of blocking.
      for (const [r, cs] of Object.entries(groups(p.hand))) {
        if (st.phase !== 'play') return;
        const have = team.melds[r]?.length || 0;
        if (have >= 7 || (!have && cs.length < 3)) continue;
        tryMeld(st, pi, r, cs.slice(0, 7 - have).map(c => c.id));
      }
      // Wilds: dirty melds first, then clean melds not needed for clean books.
      const cleanLeft = Math.max(0, R.needClean - books.clean);
      for (const w of p.hand.filter(isWild)) {
        if (st.phase !== 'play') return;
        const open = Object.entries(team.melds).filter(([, cs]) => cs.length < 7);
        const clean = open.filter(([, cs]) => !cs.some(isWild)).sort((a, b) => b[1].length - a[1].length);
        const spare = new Set(clean.slice(cleanLeft).map(([r]) => r));
        const target = open
          .filter(([r, cs]) => cs.filter(isWild).length < R.maxWilds && (cs.some(isWild) || spare.has(r)))
          .filter(([, cs]) => cs.length >= 4 || push)
          .sort((a, b) => b[1].length - a[1].length)[0];
        if (target) act(st, pi, { type: 'meld', plays: [{ rank: target[0], ids: [w.id] }] });
      }
      // Pair plus wild starts a dirty meld when a dirty book is still needed or when going out.
      if (push || books.dirty < R.needDirty) {
        for (const [r, cs] of Object.entries(groups(p.hand))) {
          if (st.phase !== 'play') return;
          const w = p.hand.find(isWild);
          if (!w) break;
          if (!team.melds[r] && cs.length === 2) act(st, pi, { type: 'meld', plays: [{ rank: r, ids: [cs[0].id, cs[1].id, w.id] }] });
        }
      }
    }
  }
  if (st.phase !== 'play') return;

  // 3. Discard.
  const g = groups(p.hand);
  const score = c => {
    if (c.r === '3') return c.s === 'S' || c.s === 'C' ? -100 : 0;
    if (isWild(c)) return 1000 + value(c);
    const m = team.melds[c.r]?.length || 0;
    if (m >= 7 || !MELD_RANKS.includes(c.r)) return -50; // dead card: its book is closed
    let s = (g[c.r]?.length || 0) * 30 + value(c);
    if (m) s += 200;
    return s;
  };
  const order = p.hand.slice().sort((a, b) => score(a) - score(b));
  for (const c of order) if (act(st, pi, { type: 'discard', id: c.id }).ok) return;
}

