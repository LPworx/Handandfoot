// UI for 1 human (seat 0) vs bots. Talks to the engine only through act().
import { newGame, act, isWild, teamOf, minimum, bookCounts, name, MELD_RANKS } from './engine.js';
import { botTurn } from './bot.js';
import { DEFS, faceSVG, BACK } from './cards.js';

document.body.insertAdjacentHTML('afterbegin', DEFS);
const $ = id => document.getElementById(id);
const ME = 0, KEY = 'hf-state-v1';
let st = load() || newGame();
let sel = new Set(), staged = [], note = '', botTimer = 0;

function load() { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { /* storage is full or blocked */ } };

const SEQ = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2', 'X'];
const ORDER = r => SEQ.indexOf(r);
const SUIT = { S: 0, H: 1, C: 2, D: 3, R: 4, B: 5 };
const sorted = h => h.slice().sort((a, b) => ORDER(a.r) - ORDER(b.r) || SUIT[a.s] - SUIT[b.s]);

function say(m) { note = m; }

function run(a) {
  const r = act(st, ME, a);
  if (!r.ok) { say(r.error); render(); return false; }
  sel.clear(); staged = []; say(r.passed || ''); save(); render(); schedule();
  return true;
}

function schedule() {
  clearTimeout(botTimer);
  if (st.phase === 'draw' || st.phase === 'play') {
    if (st.turn !== ME) botTimer = setTimeout(() => { botTurn(st, st.turn); save(); render(); schedule(); }, 550);
  }
}

// Selection to one play: one natural rank plus wilds.
function selPlay(rank) {
  const cards = st.players[ME].hand.filter(c => sel.has(c.id));
  const nat = [...new Set(cards.filter(c => !isWild(c)).map(c => c.r))];
  if (nat.length > 1) return { error: 'Select one rank at a time.' };
  const r = rank || nat[0];
  if (!r) return { error: 'Tap one of your melds to add wilds.' };
  if (!MELD_RANKS.includes(r)) return { error: `Cannot meld ${r}s.` };
  return { play: { rank: r, ids: cards.map(c => c.id) } };
}

function meld(rank) {
  const plays = staged.slice();
  if (sel.size) {
    const s = selPlay(rank);
    if (s.error) return say(s.error), render();
    plays.push(s.play);
  }
  if (!plays.length) return say('Select cards to meld.'), render();
  const r = act(st, ME, { type: 'meld', plays });
  if (r.ok) { sel.clear(); staged = []; say(''); save(); render(); schedule(); return; }
  if (r.error.startsWith('Need') && sel.size) {
    staged = plays; sel.clear();
    say(r.error + ' Staged. Add more, then Meld.');
  } else say(r.error);
  render();
}

function tapDiscard() {
  if (st.turn !== ME) return;
  if (st.phase === 'draw') {
    const top = st.discard.at(-1);
    const pair = st.players[ME].hand.filter(c => sel.has(c.id) && top && c.r === top.r).map(c => c.id);
    if (pair.length !== 2) return say(`To take the pile, select 2 ${top?.r ?? ''}s and tap it.`), render();
    run({ type: 'pickup', pair: pair.slice(0, 2), plays: staged });
  } else discardSel();
}

function discardSel() {
  if (sel.size !== 1) return say('Select 1 card to discard.'), render();
  run({ type: 'discard', id: [...sel][0] });
}

// Rendering ------------------------------------------------------------
function cardEl(c) { return `<div class="card" data-id="${c.id}">${faceSVG(c)}</div>`; }

function meldChips(t) {
  const m = st.teams[t].melds;
  return MELD_RANKS.filter(r => m[r]).map(r => {
    const cs = m[r], w = cs.filter(isWild).length;
    const cls = (w ? '' : ' clean') + (cs.length >= 7 ? ' book' : '');
    return `<div class="chip${cls}" data-rank="${r}">${r}<small>${cs.length}/7</small>${w ? `<span class="w">${'★'.repeat(w)}</span>` : ''}</div>`;
  }).join('');
}

function render() {
  const me = st.players[ME], my = st.turn === ME && (st.phase === 'draw' || st.phase === 'play');
  const b0 = bookCounts(st, 0), b1 = bookCounts(st, 1);
  $('top').innerHTML = `<span>Round <b>${st.round + 1}</b>/${st.rules.rounds} · Min <b>${minimum(st)}</b></span><span class="t0">Us ${st.totals[0]}</span><span class="t1">Them ${st.totals[1]}</span>`;
  $('opps').innerHTML = [1, 2, 3].map(i => {
    const p = st.players[i];
    return `<div class="opp${st.turn === i ? ' on' : ''}"><div class="n t${teamOf(i)}">${name(i)}</div>${p.hand.length} cards · ${p.inFoot ? 'in foot' : 'foot ' + p.foot.length}${p.red3 ? ` · ${p.red3}×red 3` : ''}</div>`;
  }).join('');
  $('m1').dataset.label = `Them · books ${b1.clean} clean ${b1.dirty} dirty · red 3s ${st.teams[1].red3}${st.teams[1].opened ? '' : ' · not open'}`;
  $('m0').dataset.label = `Us · books ${b0.clean} clean ${b0.dirty} dirty · red 3s ${st.teams[0].red3}${st.teams[0].opened ? '' : ' · not open'} · need ${st.rules.needClean}+${st.rules.needDirty} to go out`;
  $('m1').innerHTML = meldChips(1);
  $('m0').innerHTML = meldChips(0);
  $('stock').innerHTML = `<div class="card">${BACK}</div><span class="cnt">${st.stock.length}</span>`;
  const top = st.discard.at(-1);
  $('discard').innerHTML = (top ? cardEl(top) : '') + `<span class="cnt">${st.discard.length}</span>`;
  $('stock').classList.toggle('hot', my && st.phase === 'draw');
  $('discard').classList.toggle('hot', my && st.phase === 'play' && sel.size === 1);
  $('msg').textContent = note || (my ? (st.phase === 'draw' ? 'Draw from the stock, or select a pair and tap the pile.' : `Meld, then discard.${me.inFoot ? ' In foot.' : ''}`) : `${name(st.turn)} is playing…`);
  $('staged').innerHTML = staged.map(p => `<span>${p.rank} ×${p.ids.length}</span>`).join('');
  const stagedIds = new Set(staged.flatMap(p => p.ids));
  renderHand(sorted(me.hand).filter(c => !stagedIds.has(c.id)));
  $('bMeld').disabled = !(my && st.phase === 'play' && (sel.size || staged.length));
  $('bDiscard').disabled = !(my && st.phase === 'play' && sel.size === 1);
  if (st.phase === 'roundEnd' || st.phase === 'gameEnd') showScore();
}

function renderHand(cards) {
  const box = $('hand'), W = box.clientWidth, H = box.clientHeight;
  const n = cards.length || 1;
  let cw = Math.min(84, W / 4.2), step, rows, per;
  for (;;) {
    const minStep = cw * 0.34;
    per = Math.max(1, Math.floor((W - cw) / minStep) + 1);
    rows = Math.ceil(n / per);
    const ch = cw * 1.4, rowStep = ch * 0.5;
    if (rows === 1 || ch + (rows - 1) * rowStep + 16 <= H || cw < 44) break;
    cw *= 0.92;
  }
  per = Math.ceil(n / rows);
  step = per > 1 ? Math.min(cw * 0.9, (W - cw) / (per - 1)) : 0;
  const ch = cw * 1.4, rowStep = ch * 0.5;
  box.innerHTML = cards.map((c, i) => {
    const row = Math.floor(i / per), col = i % per;
    return `<div class="card${sel.has(c.id) ? ' sel' : ''}" data-id="${c.id}" style="left:${col * step}px;top:${14 + row * rowStep}px;width:${cw}px;height:${ch}px;z-index:${i}">${faceSVG(c)}</div>`;
  }).join('');
}

function showScore() {
  const s = st.lastScore, o = $('overlay');
  const row = (k, l) => `<tr><td>${l}</td><td>${s[0][k]}</td><td>${s[1][k]}</td></tr>`;
  const end = st.phase === 'gameEnd';
  const win = st.totals[0] === st.totals[1] ? 'Tie game.' : st.totals[0] > st.totals[1] ? 'Your team wins.' : 'Their team wins.';
  o.innerHTML = `<div class="panel"><h2>${end ? win : `Round ${st.round + 1} over`}</h2><p>${st.log.at(-1)}</p>
<table><tr><th></th><th>Us</th><th>Them</th></tr>${row('books', 'Books')}${row('melded', 'Melded cards')}${row('red3', 'Red 3s')}${row('out', 'Going out')}
<tr><td>Cards left</td><td>-${s[0].penalty}</td><td>-${s[1].penalty}</td></tr>${row('total', 'Round')}
<tr><th>Game total</th><th>${st.totals[0]}</th><th>${st.totals[1]}</th></tr></table>
<button id="bNext">${end ? 'New game' : 'Next round'}</button></div>`;
  o.hidden = false;
  $('bNext').onclick = () => {
    o.hidden = true;
    if (end) st = newGame(); else act(st, ME, { type: 'next' });
    save(); render(); schedule();
  };
}

function menu() {
  const o = $('overlay');
  o.innerHTML = `<div class="panel"><h2>Hand and Foot</h2>
<p>Tap cards to select. Meld lays them down. Tap one of your melds to add selected cards to it. To take the pile, select 2 matching naturals, then tap the pile. Partner sits across. Wilds: 2s and Jokers (★ on a meld).</p>
<p style="font-size:12px">${st.log.slice(-6).join('<br>')}</p>
<button id="bNew">New game</button><button id="bClose">Close</button></div>`;
  o.hidden = false;
  $('bNew').onclick = () => { if (confirm('Start a new game?')) { st = newGame(); sel.clear(); staged = []; o.hidden = true; save(); render(); schedule(); } };
  $('bClose').onclick = () => { o.hidden = true; };
}

// Events ---------------------------------------------------------------
$('hand').addEventListener('click', e => {
  const el = e.target.closest('.card');
  if (!el) return;
  const id = +el.dataset.id;
  sel.has(id) ? sel.delete(id) : sel.add(id);
  say(''); render();
});
$('m0').addEventListener('click', e => {
  const chip = e.target.closest('.chip');
  if (chip && sel.size && st.turn === ME && st.phase === 'play') meld(chip.dataset.rank);
});
$('stock').onclick = () => { if (st.turn === ME && st.phase === 'draw') run({ type: 'draw' }); };
$('discard').onclick = tapDiscard;
$('bMeld').onclick = () => meld();
$('bDiscard').onclick = discardSel;
$('bClear').onclick = () => { sel.clear(); staged = []; say(''); render(); };
$('bMenu').onclick = menu;
addEventListener('resize', render);

render();
schedule();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
