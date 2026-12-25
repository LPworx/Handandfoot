// Hand and Foot rules engine. Pure logic, no DOM. See RULES.md.
// State is plain JSON so it can be sent over a network later.

export const RULES = {
  decks: 5, handSize: 11, footSize: 11, pileTake: 7, rounds: 4,
  minimums: [50, 90, 120, 150], needClean: 2, needDirty: 2,
  maxWilds: 3, bookSize: 7, cleanBook: 500, dirtyBook: 300,
  red3: 100, goOutBonus: 100,
};

export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const MELD_RANKS = ['4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const SUITS = ['S', 'H', 'D', 'C'];

export const isWild = c => c.r === '2' || c.r === 'X';
export const isRed3 = c => c.r === '3' && (c.s === 'H' || c.s === 'D');
export const isBlack3 = c => c.r === '3' && (c.s === 'S' || c.s === 'C');
export const teamOf = p => p % 2;

export function value(c) {
  if (c.r === 'X') return 50;
  if (c.r === '2' || c.r === 'A') return 20;
  if (c.r === '3') return isRed3(c) ? 100 : 5;
  if (['8', '9', '10', 'J', 'Q', 'K'].includes(c.r)) return 10;
  return 5;
}

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildDeck(n) {
  const out = [];
  let id = 0;
  for (let d = 0; d < n; d++) {
    for (const s of SUITS) for (const r of RANKS) out.push({ id: id++, r, s });
    out.push({ id: id++, r: 'X', s: 'R' }, { id: id++, r: 'X', s: 'B' });
  }
  return out;
}

export function newGame(opts = {}) {
  const rules = { ...RULES, ...(opts.rules || {}) };
  const st = {
    rules, seed: opts.seed ?? (Math.random() * 2 ** 32) >>> 0,
    round: 0, dealer: 3, totals: [0, 0], history: [], phase: 'idle', log: [],
  };
  startRound(st);
  return st;
}

export function startRound(st) {
  const R = st.rules;
  const rand = rng(st.seed + st.round * 7919);
  const deck = buildDeck(R.decks);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  st.players = [0, 1, 2, 3].map(() => ({ hand: [], foot: [], inFoot: false, red3: 0 }));
  st.teams = [0, 1].map(() => ({ melds: {}, opened: false, red3: 0 }));
  for (let i = 0; i < R.handSize; i++) for (const p of st.players) p.hand.push(deck.pop());
  for (let i = 0; i < R.footSize; i++) for (const p of st.players) p.foot.push(deck.pop());
  // Turn up a natural non-3 to start the pile; bury others.
  let top = deck.pop();
  while (isWild(top) || top.r === '3') { deck.unshift(top); top = deck.pop(); }
  st.stock = deck;
  st.discard = [top];
  st.dealer = (st.dealer + 1) % 4;
  st.turn = (st.dealer + 1) % 4;
  st.phase = 'draw';
  st.wentOut = null;
  st.lastScore = null;
  st.players.forEach((p, i) => layRed3s(st, i));
  log(st, `Round ${st.round + 1}. Minimum meld ${minimum(st)}.`);
}

export const minimum = st => st.rules.minimums[Math.min(st.round, st.rules.minimums.length - 1)];

function log(st, msg) { st.log.push(msg); if (st.log.length > 60) st.log.shift(); }

function layRed3s(st, pi) {
  const p = st.players[pi];
  let found = true;
  while (found) {
    found = false;
    for (let i = p.hand.length - 1; i >= 0; i--) {
      if (isRed3(p.hand[i])) {
        p.hand.splice(i, 1);
        p.red3++;
        st.teams[teamOf(pi)].red3++;
        if (st.stock.length) { p.hand.push(st.stock.pop()); found = true; }
      }
    }
  }
}

export function meldInfo(cards) {
  const w = cards.filter(isWild).length;
  return { n: cards.length - w, w, size: cards.length };
}
export const isBook = (st, cards) => cards.length >= st.rules.bookSize;
export const isClean = cards => !cards.some(isWild);

export function bookCounts(st, t) {
  let clean = 0, dirty = 0;
  for (const cards of Object.values(st.teams[t].melds)) {
    if (isBook(st, cards)) isClean(cards) ? clean++ : dirty++;
  }
  return { clean, dirty };
}

export function canGoOut(st, t, melds = st.teams[t].melds) {
  let clean = 0, dirty = 0;
  for (const cards of Object.values(melds)) {
    if (cards.length >= st.rules.bookSize) isClean(cards) ? clean++ : dirty++;
  }
  return clean >= st.rules.needClean && dirty >= st.rules.needDirty;
}

// plays: [{ rank, ids }]. Validates against a hand without mutating.
// Returns { ok, error, melds (new team melds), used (Set of ids), points }.
export function checkPlays(st, pi, plays, extra = []) {
  const R = st.rules;
  const p = st.players[pi], team = st.teams[teamOf(pi)];
  const pool = [...p.hand, ...extra];
  const byId = new Map(pool.map(c => [c.id, c]));
  const used = new Set();
  const melds = {};
  for (const k in team.melds) melds[k] = team.melds[k].slice();
  let points = 0;
  for (const play of plays) {
    const rank = play.rank;
    if (!MELD_RANKS.includes(rank)) return { ok: false, error: `Cannot meld ${rank}s.` };
    const cards = [];
    for (const id of play.ids) {
      const c = byId.get(id);
      if (!c || used.has(id)) return { ok: false, error: 'Card not in hand.' };
      if (!isWild(c) && c.r !== rank) return { ok: false, error: `Mixed ranks in a ${rank} meld.` };
      used.add(id);
      cards.push(c);
    }
    const before = melds[rank] || [];
    if (before.length >= R.bookSize) return { ok: false, error: `${rank} book is closed.` };
    const after = before.concat(cards);
    const { n, w, size } = meldInfo(after);
    if (size < 3) return { ok: false, error: `A meld needs at least 3 cards.` };
    if (size > R.bookSize) return { ok: false, error: `A meld holds at most ${R.bookSize}.` };
    if (n < 2) return { ok: false, error: 'A meld needs 2 natural cards.' };
    if (w >= n) return { ok: false, error: 'Naturals must outnumber wilds.' };
    if (w > R.maxWilds) return { ok: false, error: `At most ${R.maxWilds} wilds per meld.` };
    melds[rank] = after;
    points += cards.reduce((a, c) => a + value(c), 0);
  }
  return { ok: true, melds, used, points };
}

function err(error) { return { ok: false, error }; }

// The one entry point. action: {type:'draw'|'pickup'|'meld'|'discard'|'next', ...}
export function act(st, pi, a) {
  if (a.type === 'next') {
    if (st.phase !== 'roundEnd') return err('Round not over.');
    st.round++;
    startRound(st);
    return { ok: true };
  }
  if (st.turn !== pi) return err('Not your turn.');
  const p = st.players[pi], t = teamOf(pi), team = st.teams[t];
  const R = st.rules;

  if (a.type === 'draw') {
    if (st.phase !== 'draw') return err('Already drew.');
    if (st.stock.length < 2) { endRound(st, null); return { ok: true }; }
    p.hand.push(st.stock.pop(), st.stock.pop());
    layRed3s(st, pi);
    st.phase = 'play';
    return { ok: true };
  }

  if (a.type === 'pickup') {
    if (st.phase !== 'draw') return err('Already drew.');
    const top = st.discard[st.discard.length - 1];
    if (!top) return err('Pile is empty.');
    if (top.r === '3') return err('A 3 blocks the pile.');
    if (isWild(top)) return err('Cannot take a wild.');
    const pair = (a.pair || []).map(id => p.hand.find(c => c.id === id));
    if (pair.length !== 2 || pair.some(c => !c || c.r !== top.r)) return err(`Select 2 natural ${top.r}s.`);
    if ((team.melds[top.r] || []).length >= R.bookSize) return err(`${top.r} book is closed.`);
    const plays = [{ rank: top.r, ids: [top.id, ...a.pair] }, ...(a.plays || [])];
    const chk = checkPlays(st, pi, plays, [top]);
    if (!chk.ok) return chk;
    if (!team.opened && chk.points < minimum(st)) return err(`Need ${minimum(st)} points to open, have ${chk.points}.`);
    const left = p.hand.length - (chk.used.size - 1);
    if (p.inFoot && left < 1 && !canGoOut(st, t, chk.melds)) return err('Keep a card to discard.');
    // Apply.
    const take = st.discard.splice(Math.max(0, st.discard.length - R.pileTake));
    take.pop(); // top card goes to the meld
    p.hand = p.hand.filter(c => !chk.used.has(c.id)).concat(take);
    team.melds = chk.melds;
    team.opened = true;
    st.phase = 'play';
    log(st, `${name(pi)} took the pile (${take.length + 1} cards).`);
    afterMeld(st, pi);
    return { ok: true };
  }

  if (a.type === 'meld') {
    if (st.phase !== 'play') return err('Draw first.');
    if (!a.plays?.length) return err('Nothing to meld.');
    const chk = checkPlays(st, pi, a.plays);
    if (!chk.ok) return chk;
    if (!team.opened && chk.points < minimum(st)) return err(`Need ${minimum(st)} points to open, have ${chk.points}.`);
    const left = p.hand.length - chk.used.size;
    const out = canGoOut(st, t, chk.melds);
    if (p.inFoot && !out && left < 2) return err('Keep 2 cards until your team can go out.');
    if (p.inFoot && out && left === 1 && isWild(p.hand.find(c => !chk.used.has(c.id)))) return err('Cannot go out on a wild.');
    p.hand = p.hand.filter(c => !chk.used.has(c.id));
    team.melds = chk.melds;
    team.opened = true;
    afterMeld(st, pi);
    return { ok: true };
  }

  if (a.type === 'discard') {
    if (st.phase !== 'play') return err('Draw first.');
    const i = p.hand.findIndex(c => c.id === a.id);
    if (i < 0) return err('Card not in hand.');
    const c = p.hand[i];
    // A last card that may not be discarded stays in hand and the turn passes, so play never locks up.
    if (p.hand.length === 1 && p.inFoot && (!canGoOut(st, t) || isWild(c))) {
      st.turn = (st.turn + 1) % 4;
      st.phase = 'draw';
      log(st, `${name(pi)} kept the last card.`);
      return { ok: true, passed: isWild(c) ? 'You cannot go out on a wild, so you kept it.' : 'Your team cannot go out yet, so you kept your last card.' };
    }
    p.hand.splice(i, 1);
    st.discard.push(c);
    if (!p.hand.length) {
      if (p.inFoot) { endRound(st, pi); return { ok: true }; }
      pickFoot(st, pi);
    }
    st.turn = (st.turn + 1) % 4;
    st.phase = 'draw';
    return { ok: true };
  }
  return err('Unknown action.');
}

function afterMeld(st, pi) {
  const p = st.players[pi];
  if (p.hand.length) return;
  if (p.inFoot) endRound(st, pi);
  else pickFoot(st, pi);
}

function pickFoot(st, pi) {
  const p = st.players[pi];
  p.hand = p.foot;
  p.foot = [];
  p.inFoot = true;
  layRed3s(st, pi);
  log(st, `${name(pi)} picked up the foot.`);
}

export const name = pi => ['You', 'West', 'Partner', 'East'][pi];

export function scoreTeam(st, t) {
  const R = st.rules, team = st.teams[t];
  let books = 0, melded = 0, penalty = 0;
  for (const cards of Object.values(team.melds)) {
    if (isBook(st, cards)) books += isClean(cards) ? R.cleanBook : R.dirtyBook;
    melded += cards.reduce((a, c) => a + value(c), 0);
  }
  for (let pi = t; pi < 4; pi += 2) {
    const p = st.players[pi];
    for (const c of [...p.hand, ...p.foot]) penalty += isRed3(c) ? R.red3 : value(c);
  }
  const red3 = team.red3 * R.red3;
  const out = st.wentOut !== null && teamOf(st.wentOut) === t ? R.goOutBonus : 0;
  return { books, melded, red3, out, penalty, total: books + melded + red3 + out - penalty };
}

function endRound(st, outPi) {
  st.wentOut = outPi;
  const s = [scoreTeam(st, 0), scoreTeam(st, 1)];
  st.totals = st.totals.map((v, t) => v + s[t].total);
  st.lastScore = s;
  st.history.push([s[0].total, s[1].total]);
  st.phase = st.round + 1 >= st.rules.rounds ? 'gameEnd' : 'roundEnd';
  log(st, outPi === null ? 'Stock ran out.' : `${name(outPi)} went out.`);
}

// Redacted copy for one seat, for future online play.
export function view(st, pi) {
  const v = structuredClone(st);
  v.players.forEach((p, i) => {
    if (i !== pi) p.hand = p.hand.length;
    p.foot = p.foot.length;
  });
  v.stock = v.stock.length;
  delete v.seed;
  return v;
}
