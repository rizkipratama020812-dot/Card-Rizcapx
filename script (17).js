// ====== DATA PROJECT SUPABASE ======
const SUPABASE_URL = 'https://uahwdmdltyeneaienwic.supabase.co';
const SUPABASE_KEY = 'sb_publishable_ufiFjIiaBqq-k2vK13LTfw_1iRD1Jg7';
// ===================================

// ===ENGINE START===
const COLORS = ['R','B','G','Y','P'];
const CNAME = {R:'Merah',B:'Biru',G:'Hijau',Y:'Kuning',P:'Ungu'};
const SPEC = {
  skip:{n:'Skip',p:15,g:'⊘'}, rev:{n:'Reverse',p:15,g:'⇄'}, d2:{n:'Draw 2',p:20,g:'+2'},
  shift:{n:'Color Shift',p:25,g:'✦'}, chaos:{n:'Chaos +4',p:40,g:'+4'},
  shield:{n:'Shield',p:30,g:'🛡',ex:1}, swap:{n:'Card Exchange',p:30,g:'⇆',ex:1},
  dbl:{n:'Double Move',p:30,g:'2×',ex:1}, mys:{n:'Mystery',p:30,g:'?',ex:1}
};
const TURN_MS = 30000, START_HAND = 7, LAST_BONUS = 20;
const RIZ_P = {easy:.55, normal:.85, hard:1};
const CATCH_P = {easy:.03, normal:.07, hard:.2};
const SAVE_P = {easy:.08, normal:.25, hard:.5};
const CATCH_DRAW = 3;
const BOT_NAMES = ['Nova','Blitz','Kiko','Raxa','Zuri','Juno','Vexa','Orin'];
const HUMAN_NAMES = ['Dimas','Salsa','Rafi','Nadia','Bagas','Putri','Fajar','Ayu','Reza','Intan','Yoga','Citra','Arya','Tasya','Bima','Laras','Kevin','Nabila','Gilang','Sinta','Andre','Keisha','Raka','Dinda'];

const isNum = v => /^\d$/.test(v);
const cardPts = c => isNum(c.v) ? +c.v : SPEC[c.v].p;
const cardName = c => c.c === 'X' ? SPEC[c.v].n : CNAME[c.c] + ' ' + (isNum(c.v) ? c.v : SPEC[c.v].n);
const glyph = c => isNum(c.v) ? c.v : SPEC[c.v].g;
const pIdx = (s, id) => s.players.findIndex(p => p.id === id);
const humans = s => s.players.filter(p => !p.bot);
const nameOf = (s, id) => { const p = s.players.find(p => p.id === id); return p ? p.name : '?'; };
const topCard = s => s.discard[s.discard.length - 1];

function shuffle(a){ for (let i = a.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function defaultSettings(){ return {combo:true, exchange:true, shield:true, doubleMove:true, points:true, target:100, timer:false, chaos:false, fillAI:false, aiLevel:'normal'}; }
function log(s, m){ s.log = (s.log || []).concat(m).slice(-10); }
function ev(s, o){ s.evn = (s.evn || 0) + 1; s.evs = (s.evs || []).concat({n: s.evn, ...o}).slice(-12); }
function fx(s, t, c){ s.fx = {n: ((s.fx && s.fx.n) || 0) + 1, t, c: c || null}; }

function buildDeck(st){
  const d = []; let id = 0;
  const add = (c, v, k = 1) => { for (let i = 0; i < k; i++) d.push({id: id++, c, v}); };
  for (const c of COLORS){
    add(c, '0');
    for (let n = 1; n <= 9; n++) add(c, String(n), 2);
    add(c, 'skip', 2); add(c, 'rev', 2); add(c, 'd2', 2);
    if (st.shield) add(c, 'shield');
    if (st.exchange) add(c, 'swap');
    if (st.doubleMove) add(c, 'dbl');
    add(c, 'mys', st.chaos ? 2 : 1);
  }
  add('X', 'shift', 4);
  add('X', 'chaos', st.chaos ? 8 : 4);
  return shuffle(d);
}

function canPlay(s, c){
  if (s.extra && s.extra.type === 'num') return c.v === s.extra.v;
  if (c.c === 'X') return true;
  return c.c === s.color || c.v === topCard(s).v;
}
function nextIdx(s, from, step){ const n = s.players.length; return (((from + s.dir * step) % n) + n) % n; }

function drawN(s, pid, k){
  let got = 0;
  for (let i = 0; i < k; i++){
    if (!s.deck.length){
      if (s.discard.length <= 1) break;
      const t = s.discard.pop();
      s.deck = shuffle(s.discard);
      s.discard = [t];
    }
    s.hands[pid].push(s.deck.pop());
    got++;
  }
  if (got){ s.riz[pid] = false; if (s.rizVuln && s.rizVuln.pid === pid) s.rizVuln = null; ev(s, {t: 'draw', pid, k: got}); }
  return got;
}

function newRound(s, startIdx){
  s.deck = buildDeck(s.settings);
  s.hands = {};
  for (const p of s.players){ s.hands[p.id] = s.deck.splice(0, START_HAND); p.shield = false; }
  let t;
  for (let i = 0; i < 500; i++){ t = s.deck.shift(); if (isNum(t.v)) break; s.deck.push(t); }
  s.discard = [t]; s.color = t.c; s.dir = 1;
  s.turn = (startIdx != null && startIdx >= 0) ? startIdx : Math.floor(Math.random() * s.players.length);
  s.turnNo = 1; s.drawn = null; s.extra = null; s.riz = {}; s.lack = {}; s.rizVuln = null; s.chain = {};
  s.status = 'playing'; s.lastRound = null; s.endAt = null; s.roundAt = Date.now();
  s.deadline = s.settings.timer ? Date.now() + TURN_MS : null;
  log(s, `Ronde ${s.round} dimulai · kartu awal ${cardName(t)}`);
  fx(s, 'RONDE ' + s.round); ev(s, {t: 'deal'});
}

function startMatch(s){
  if (s.settings.fillAI){
    const used = new Set(s.players.map(p => p.name));
    const dz = !!s.settings.disguise;
    const pool = shuffle((dz ? HUMAN_NAMES : BOT_NAMES).filter(n => !used.has(n)));
    while (s.players.length < 4)
      s.players.push({id: 'bot-' + Math.random().toString(36).slice(2, 9), name: pool.pop() || 'Player', bot: s.settings.aiLevel || 'normal', disguise: dz, score: 0, shield: false});
  }
  for (const p of s.players){ p.score = 0; p.shield = false; }
  s.round = 1; s.winner = null; s.matchId = Math.random().toString(36).slice(2, 10); s.log = [];
  newRound(s);
}

function attack(s, ti){
  const t = s.players[ti];
  if (t.shield){ t.shield = false; log(s, `🛡 ${t.name} menangkis serangan`); fx(s, 'DITANGKIS 🛡', null); ev(s, {t: 'block', pid: t.id}); return false; }
  return true;
}

function advance(s, step){
  const prev = s.players[s.turn];
  s.turn = nextIdx(s, s.turn, step);
  s.turnNo++; s.drawn = null; s.extra = null;
  if (s.rizVuln && s.turnNo > s.rizVuln.t) s.rizVuln = null;
  if (s.hands[prev.id].length === 1 && !s.riz[prev.id]) s.rizVuln = {pid: prev.id, t: s.turnNo, at: Date.now()};
  s.deadline = s.settings.timer ? Date.now() + TURN_MS : null;
}

function winRound(s, pi, card){
  const w = s.players[pi]; let gained = 0, bonus = 0;
  if (s.settings.points){
    for (const p of s.players) if (p.id !== w.id) for (const c of s.hands[p.id]) gained += cardPts(c);
    if (s.settings.combo && !isNum(card.v)) bonus = LAST_BONUS;
    w.score += gained + bonus;
  }
  s.lastRound = {pid: w.id, gained, bonus};
  s.extra = null; s.drawn = null; s.deadline = null; s.rizVuln = null; s.endAt = Date.now();
  log(s, `🏆 ${w.name} menang ronde ${s.round}${s.settings.points ? ` (+${gained + bonus} poin)` : ''}`);
  if (!s.settings.points || w.score >= s.settings.target){ s.status = 'finished'; s.winner = w.id; fx(s, '🏆 ' + w.name.toUpperCase()); }
  else { s.status = 'roundover'; fx(s, 'RONDE SELESAI'); }
}

function doPlay(s, pid, cardId, o = {}){
  if (s.status !== 'playing') return 'Ronde belum berjalan';
  const pi = pIdx(s, pid);
  if (s.turn !== pi) return 'Belum giliran kamu';
  const hand = s.hands[pid];
  const i = hand.findIndex(c => c.id === cardId);
  if (i < 0) return 'Kartu tidak ditemukan';
  const card = hand[i];
  if (s.drawn != null && s.drawn !== cardId) return 'Mainkan kartu yang baru diambil, atau Lewati';
  if (!canPlay(s, card)) return 'Kartu tidak cocok';
  if (card.c === 'X' && !COLORS.includes(o.color)) return 'Pilih warna dulu';
  let ti = -1;
  if (card.v === 'swap'){ ti = pIdx(s, o.target); if (ti < 0 || ti === pi) return 'Pilih pemain untuk ditukar'; }

  const prevExtra = s.extra;
  hand.splice(i, 1);
  s.discard.push(card);
  s.color = card.c === 'X' ? o.color : card.c;
  s.drawn = null; s.extra = null;
  const me = s.players[pi];
  if (s.lack && s.lack[pid] === s.color) delete s.lack[pid];
  log(s, `${me.name} ▸ ${cardName(card)}${card.c === 'X' ? ' → ' + CNAME[o.color] : ''}`);
  ev(s, {t: 'play', pid, card: {id: card.id, c: card.c, v: card.v}});

  if (s.settings.combo && s.settings.points){
    const ch = s.chain[pid] || {c: null, n: 0};
    const col = card.c === 'X' ? null : card.c;
    if (col && ch.c === col) ch.n++; else { ch.c = col; ch.n = col ? 1 : 0; }
    if (ch.n >= 3){ me.score += 1; ch.n = 0; ch.c = null; log(s, `🔗 ${me.name} Color Chain +1 poin`); fx(s, 'COLOR CHAIN +1', col); }
    s.chain[pid] = ch;
  }

  if (!hand.length){ winRound(s, pi, card); return; }
  if (hand.length > 1) s.riz[pid] = false;

  const n = s.players.length;
  const nx = nextIdx(s, s.turn, 1);
  const nxName = s.players[nx].name;
  let step = 1;
  switch (card.v){
    case 'skip':
      if (attack(s, nx)){ step = 2; log(s, `${nxName} dilewati`); fx(s, 'SKIP!', card.c); } break;
    case 'rev':
      s.dir *= -1; fx(s, 'REVERSE', card.c);
      if (n === 2 && attack(s, nextIdx(s, s.turn, 1))) step = 2;
      break;
    case 'd2':
      if (attack(s, nx)){ drawN(s, s.players[nx].id, 2); step = 2; log(s, `${nxName} ambil 2 kartu`); fx(s, '+2', card.c); } break;
    case 'chaos':
      if (attack(s, nx)){ drawN(s, s.players[nx].id, 4); step = 2; log(s, `${nxName} ambil 4 kartu`); fx(s, 'CHAOS +4', o.color); } break;
    case 'mys':
      if (attack(s, nx)){ const k = 1 + Math.floor(Math.random() * 3); drawN(s, s.players[nx].id, k); log(s, `❓ Mystery: ${nxName} ambil ${k} kartu`); fx(s, `MYSTERY +${k}`, card.c); } break;
    case 'shield':
      me.shield = true; fx(s, 'SHIELD AKTIF 🛡', card.c); break;
    case 'swap': {
      const t = s.players[ti];
      if (attack(s, ti)){
        const tmp = s.hands[pid]; s.hands[pid] = s.hands[t.id]; s.hands[t.id] = tmp;
        s.riz[pid] = false; s.riz[t.id] = false;
        if (s.rizVuln && (s.rizVuln.pid === t.id || s.rizVuln.pid === pid)) s.rizVuln = null;
        log(s, `⇆ ${me.name} tukar kartu dengan ${t.name}`); fx(s, 'TUKAR KARTU', card.c);
      }
      break;
    }
    case 'dbl':
      s.extra = {type: 'any'}; fx(s, 'DOUBLE MOVE', card.c); break;
    default:
      if (s.settings.combo && !prevExtra && hand.some(c => c.v === card.v)) s.extra = {type: 'num', v: card.v};
  }
  if (s.extra){
    if (s.settings.timer) s.deadline = Math.max(s.deadline || 0, Date.now() + 15000);
    return;
  }
  advance(s, step);
}

function doDraw(s, pid){
  if (s.status !== 'playing') return 'Ronde belum berjalan';
  if (s.players[s.turn].id !== pid) return 'Belum giliran kamu';
  if (s.extra) return 'Mainkan kartu combo atau tekan Selesai';
  if (s.drawn != null) return 'Kamu sudah ambil kartu';
  if (!drawN(s, pid, 1)){ log(s, `${nameOf(s, pid)} lewat (dek habis)`); advance(s, 1); return; }
  s.lack = s.lack || {}; s.lack[pid] = s.color;
  const hand = s.hands[pid], c = hand[hand.length - 1];
  if (canPlay(s, c)){ s.drawn = c.id; log(s, `${nameOf(s, pid)} ambil 1 kartu`); }
  else { log(s, `${nameOf(s, pid)} ambil 1 kartu & lewat`); advance(s, 1); }
}

function doPass(s, pid){
  if (s.status !== 'playing') return 'Ronde belum berjalan';
  if (s.players[s.turn].id !== pid) return 'Belum giliran kamu';
  if (s.drawn == null && !s.extra) return 'Ambil kartu dulu';
  log(s, `${nameOf(s, pid)} ${s.extra ? 'selesai' : 'lewat'}`);
  advance(s, 1);
}

function doRiz(s, pid){
  if (s.status !== 'playing') return 'skip';
  const h = s.hands[pid];
  if (!h || !h.length || h.length > 2) return 'RIZ! hanya saat kartu tinggal 1 (atau 2 sebelum main)';
  if (s.riz[pid]) return 'skip';
  s.riz[pid] = true;
  if (s.rizVuln && s.rizVuln.pid === pid) s.rizVuln = null;
  log(s, `📣 ${nameOf(s, pid)} teriak RIZ!`); fx(s, 'RIZ!', 'R'); ev(s, {t: 'riz', pid});
}

function doCatch(s, pid, tid, quiet){
  const v = s.rizVuln, no = m => quiet ? 'skip' : m;
  if (s.status !== 'playing') return 'skip';
  if (pIdx(s, pid) < 0 || pid === tid) return 'skip';
  if (!v || v.pid !== tid) return no('Dia sudah menekan RIZ!');
  if (s.turnNo !== v.t || s.hands[tid].length !== 1 || s.riz[tid]){ s.rizVuln = null; return no('Terlambat, dia sudah aman'); }
  s.rizVuln = null;
  drawN(s, tid, CATCH_DRAW);
  log(s, `🫵 ${nameOf(s, pid)} menangkap ${nameOf(s, tid)} yang lupa RIZ! (+${CATCH_DRAW} kartu)`);
  fx(s, `TERTANGKAP! +${CATCH_DRAW}`, 'P'); ev(s, {t: 'catch', pid, tid});
}

function doTimeout(s, turnNo){
  if (s.status !== 'playing' || s.turnNo !== turnNo || !s.deadline || Date.now() < s.deadline) return 'skip';
  const p = s.players[s.turn];
  if (s.drawn == null && !s.extra) drawN(s, p.id, 1);
  log(s, `⏱ Waktu ${p.name} habis`);
  advance(s, 1);
}

function nextRound(s){
  if (s.status !== 'roundover') return 'skip';
  const wi = pIdx(s, s.lastRound.pid);
  s.round++;
  newRound(s, wi);
}

// ---- AI ----
function botPick(s, pid, lv, valid){
  if (lv === 'easy') return {card: valid[Math.floor(Math.random() * valid.length)], score: 1};
  const hand = s.hands[pid], my = hand.length, me = s.players[pIdx(s, pid)];
  const nx = s.players[nextIdx(s, s.turn, 1)], nc = s.hands[nx.id].length;
  const others = s.players.filter(p => p.id !== pid);
  const minOpp = Math.min(...others.map(p => s.hands[p.id].length));
  const cc = {}; for (const c of hand) if (c.c !== 'X') cc[c.c] = (cc[c.c] || 0) + 1;
  const hard = lv === 'hard';
  let best = null;
  for (const c of valid){
    const v = c.v; let sc;
    if (isNum(v)){
      sc = 10 + (cc[c.c] || 0) * 1.5 + (+v) * (s.settings.points ? .4 : .1);
      if (s.settings.combo && !s.extra && hand.some(o => o !== c && o.v === v)) sc += 5;
    } else if (v === 'skip' || v === 'd2' || v === 'mys'){
      sc = 9 + (v === 'd2' ? 2 : 0) + (nc <= 3 ? 18 : 0) + (cc[c.c] || 0); if (nx.shield) sc -= 12;
    } else if (v === 'rev'){
      sc = 9 + (cc[c.c] || 0);
      if (s.players.length === 2 && nc <= 3) sc += 15;
      else if (s.hands[s.players[nextIdx(s, s.turn, -1)].id].length < nc) sc -= 3;
    } else if (v === 'chaos'){
      sc = nc <= 3 ? 30 : 8; if (nx.shield) sc -= 20;
    } else if (v === 'shift'){
      sc = 6;
    } else if (v === 'shield'){
      sc = me.shield ? -5 : (minOpp <= 3 ? 12 : 7);
    } else if (v === 'swap'){
      const t = botTarget(s, pid, lv), tp = s.players[pIdx(s, t)], tc = s.hands[t].length;
      sc = tc < my - 1 ? 22 + (my - 1 - tc) * 3 : -40; if (tp.shield) sc -= 30;
    } else if (v === 'dbl'){
      sc = hand.length > 1 ? 13 : 1;
    }
    if (hard && s.settings.combo && s.settings.points && my === 2){
      const other = hand.find(o => o !== c);
      if (other && !isNum(other.v) && isNum(v)) sc += 8;
    }
    if (hard && s.lack && s.lack[nx.id]){
      const L = s.lack[nx.id];
      if (c.c === L && L !== s.color) sc += 7;
      if (c.c !== 'X' && c.c !== L && s.color === L) sc -= 5;
    }
    if (s.settings.points && minOpp <= 2) sc += cardPts(c) / 6;
    sc += Math.random() * 6;
    if (!best || sc > best.score) best = {card: c, score: sc};
  }
  return best;
}
function botColor(s, pid, lv, card){
  if (lv === 'easy') return COLORS[Math.floor(Math.random() * 5)];
  const cc = {}; for (const c of s.hands[pid]) if (c !== card && c.c !== 'X') cc[c.c] = (cc[c.c] || 0) + 1;
  const L = lv === 'hard' && s.lack ? s.lack[s.players[nextIdx(s, s.turn, 1)].id] : null;
  let best = null, bs = -1;
  for (const c of COLORS){ const v = (cc[c] || 0) + (c === L ? 1.5 : 0); if (v > bs && (cc[c] || c === L)){ bs = v; best = c; } }
  return best || COLORS[Math.floor(Math.random() * 5)];
}
function botTarget(s, pid, lv){
  const others = s.players.filter(p => p.id !== pid);
  if (lv === 'easy') return others[Math.floor(Math.random() * others.length)].id;
  const pool = others.filter(p => !p.shield).length ? others.filter(p => !p.shield) : others;
  return pool.reduce((a, p) => s.hands[p.id].length < s.hands[a.id].length ? p : a).id;
}
function botAct(s, pid, lv){
  const hand = s.hands[pid];
  const valid = hand.filter(c => canPlay(s, c) && (s.drawn == null || s.drawn === c.id));
  const lazy = lv === 'easy' && Math.random() < .25;
  const mid = s.extra || s.drawn != null;
  if (mid){ if (!valid.length || lazy) return doPass(s, pid); }
  else if (!valid.length) return doDraw(s, pid);
  const b = botPick(s, pid, lv, valid);
  if (b.score < 0) return mid ? doPass(s, pid) : doDraw(s, pid);
  const c = b.card, o = {};
  if (hand.length === 2 && !s.riz[pid] && Math.random() < RIZ_P[lv]) doRiz(s, pid);
  if (c.c === 'X') o.color = botColor(s, pid, lv, c);
  if (c.v === 'swap') o.target = botTarget(s, pid, lv);
  return doPlay(s, pid, c.id, o);
}
function botKey(s){
  const cur = s.players[s.turn];
  return [s.turnNo, s.turn, s.drawn, s.extra ? s.extra.type + s.extra.v : '', s.hands[cur.id].length].join('|');
}
function botStep(s, key, lv){
  if (s.status !== 'playing' || botKey(s) !== key) return 'skip';
  const r = botAct(s, s.players[s.turn].id, lv);
  return r || undefined;
}
// ===ENGINE END===

// ================= UI =================
const $ = id => document.getElementById(id);
const store = {
  get(k){ try { return localStorage.getItem(k); } catch(e){ return null; } },
  set(k, v){ try { localStorage.setItem(k, v); } catch(e){} },
  del(k){ try { localStorage.removeItem(k); } catch(e){} }
};
const clone = o => JSON.parse(JSON.stringify(o));
const esc = t => String(t).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'p' + Math.random().toString(36).slice(2) + Date.now().toString(36));
const MODE_NAME = {ai:'Vs AI', private:'Private Room', casual:'Casual', ranked:'Ranked'};
const LEVEL_NAME = {easy:'Mudah', normal:'Normal', hard:'Sulit'};
const AVC = ['#ff4d6d','#2f7bff','#13b26b','#f59e0b','#8f45ff','#ff7a1a','#0aa5b8','#e0389b'];
const COLOR_ORDER = 'RBGYPX';
const VAL_ORDER = ['0','1','2','3','4','5','6','7','8','9','skip','rev','d2','mys','shield','swap','dbl','shift','chaos'];
const NEXT_ROUND_MS = 10000, DELETE_MS = 20000, OFFLINE_GRACE = 30000, MM_WAIT = 5000;
const QUICK = ['GG 🔥','Hahaha 😂','Cepetan dong ⏳','Awas ya 😤','Nice! 👏','Maaf 🙏','Hoki banget 🍀'];
const BOT_REPLY = ['Hehe 😁','Awas kamu ya!','GG 🔥','Santai dulu 😎','Wkwk 😂','Siap!','Belum tentu 😏'];
const isPublic = s => s && (s.mode === 'casual' || s.mode === 'ranked');

let sb = null;
try { if (window.supabase && !SUPABASE_URL.includes('XXXX')) sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY); } catch(e){ sb = null; }

const me = {id: store.get('rz_pid') || uid(), name: store.get('rz_name') || ''};
store.set('rz_pid', me.id);

let view = 'menu';
let S = null, isLocal = false, room = null, version = 0, channel = null, pollT = null;
let online = new Set(), offlineSince = {}, msgs = [], unread = 0, chatOpen = false, bubbles = {};
let lastFx = null, wasMyTurn = false, pending = null, lastDelta = null, lastEvN = null, lastEndKey = null, landing = null, opt = null, lastTickSec = null, animBusy = 0;
let sched = {key: null, t: null, at: 0}, lastTimeoutTry = null, lastNextTry = null, deleteSent = false, lastCatchRoll = 0, roomClosed = false;
let mm = {start: 0, count: null, lastJoin: 0, fired: false};
let gch = null, gOnline = null, gPlaying = 0, lastTrack = null;
let aiCfg = {level: 'normal', bots: 3, settings: defaultSettings()};
try { const saved = JSON.parse(store.get('rz_ai') || 'null'); if (saved) aiCfg = {...aiCfg, ...saved, settings: {...defaultSettings(), ...saved.settings}}; } catch(e){}

function avc(id){ let h = 0; for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) | 0; return AVC[Math.abs(h) % AVC.length]; }
function initial(p){ return esc(((p.name || '?').trim()[0] || '?').toUpperCase()); }
function avFace(p){ return p.bot && !p.disguise ? '🤖' : initial(p); }
let toastT;
function toast(m){ const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2400); }
function showFx(t, c){ const el = $('fx'); el.textContent = t; el.style.setProperty('--fxc', c ? `var(--${c})` : '#7a0010'); el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); }
function openModal(id){ $(id).classList.add('on'); }
function closeModal(id){ $(id).classList.remove('on'); }
function show(id){ for (const el of document.querySelectorAll('.screen')) el.classList.toggle('on', el.id === id); }
function rating(){ return +(store.get('rz_rating') || 1000); }
function tier(r){ return r < 900 ? '🥉 Bronze' : r < 1100 ? '🥈 Silver' : r < 1300 ? '🥇 Gold' : r < 1500 ? '💠 Platinum' : '💎 Diamond'; }

function cardHTML(c, cls = '', attr = ''){
  const g = glyph(c), ex = SPEC[c.v] && SPEC[c.v].ex;
  const k = isNum(c.v) ? c.v : (c.v === 'shield' ? '⛨' : g);
  return `<div class="card ${c.c}${ex ? ' ex' : ''} ${cls}" ${attr}><span class="pt"></span><span class="lf"></span><span class="k">${k}</span><span class="g">${g}</span><span class="k b">${k}</span>${ex ? '<span class="exb">EX</span>' : ''}</div>`;
}
const backHTML = (cls = '') => `<div class="card bk ${cls}"><span class="lf"></span><span class="g">RZ</span></div>`;
const cardSort = (a, b) => COLOR_ORDER.indexOf(a.c) - COLOR_ORDER.indexOf(b.c) || VAL_ORDER.indexOf(a.v) - VAL_ORDER.indexOf(b.v);

// ================= SUARA: efek + musik (WebAudio, tanpa file audio) =================
const Snd = (() => {
  let ctx = null, master = null, sfxG = null, musG = null, noiseB = null, timer = null, mode = 'menu', step = 0, nextT = 0;
  const st = {sfx: store.get('rz_sfx') !== '0', music: store.get('rz_music') !== '0'};
  const MUS_VOL = .17;
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

  function init(){
    if (ctx) return ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = .9; master.connect(ctx.destination);
      sfxG = ctx.createGain(); sfxG.gain.value = .6; sfxG.connect(master);
      musG = ctx.createGain(); musG.gain.value = st.music ? MUS_VOL : 0; musG.connect(master);
      noiseB = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseB.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch(e){ ctx = null; }
    return ctx;
  }
  function tone(f, d, o = {}){
    if (!ctx) return;
    const t = ctx.currentTime + Math.max(0, o.delay || 0);
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(f, t);
    if (o.slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f * o.slide), t + d);
    const v = o.vol == null ? .3 : o.vol, a = o.attack || .005;
    g.gain.setValueAtTime(.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + a);
    g.gain.exponentialRampToValueAtTime(.0001, t + d);
    osc.connect(g); g.connect(o.out || sfxG);
    osc.start(t); osc.stop(t + d + .05);
  }
  function noise(d, o = {}){
    if (!ctx) return;
    const t = ctx.currentTime + Math.max(0, o.delay || 0);
    const src = ctx.createBufferSource(); src.buffer = noiseB;
    const f = ctx.createBiquadFilter(); f.type = o.type || 'highpass'; f.frequency.value = o.freq || 2000; f.Q.value = o.q || .7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(o.vol == null ? .3 : o.vol, t);
    g.gain.exponentialRampToValueAtTime(.0001, t + d);
    src.connect(f); f.connect(g); g.connect(o.out || sfxG);
    src.start(t, Math.random() * .5); src.stop(t + d + .03);
  }

  const FX = {
    click(){ tone(660, .06, {type: 'triangle', vol: .16}); },
    err(){ tone(190, .16, {type: 'square', vol: .13, slide: .6}); },
    play(){ noise(.07, {freq: 1800, vol: .4}); tone(230, .1, {type: 'triangle', vol: .3, slide: .6}); },
    draw(){ noise(.09, {freq: 1300, type: 'bandpass', q: 1.2, vol: .3}); tone(520, .07, {type: 'sine', vol: .1, slide: 1.4}); },
    deal(){ noise(.045, {freq: 2600, vol: .18}); },
    shuffle(){ for (let i = 0; i < 7; i++) noise(.06, {freq: 1500 + i * 150, type: 'bandpass', vol: .22, delay: i * .045}); },
    turn(){ tone(784, .12, {type: 'triangle', vol: .22}); tone(1047, .18, {type: 'triangle', vol: .22, delay: .1}); },
    tick(){ tone(1200, .04, {type: 'square', vol: .09}); },
    skip(){ tone(420, .14, {type: 'sawtooth', vol: .13, slide: .4}); },
    rev(){ tone(300, .12, {type: 'triangle', vol: .2, slide: 2}); tone(600, .14, {type: 'triangle', vol: .2, delay: .1, slide: .5}); },
    attack(){ tone(230, .26, {type: 'sawtooth', vol: .17, slide: .5}); tone(110, .3, {type: 'square', vol: .14, slide: .5, delay: .05}); noise(.2, {freq: 700, type: 'lowpass', vol: .3}); },
    shift(){ [523, 659, 784, 988].forEach((f, i) => tone(f, .12, {vol: .2, delay: i * .06})); },
    shield(){ tone(880, .3, {type: 'triangle', vol: .2, slide: 1.5}); tone(1320, .35, {vol: .14, delay: .05}); },
    block(){ tone(1000, .08, {type: 'square', vol: .16}); tone(1500, .25, {type: 'triangle', vol: .2, delay: .05, slide: .6}); noise(.1, {freq: 3000, vol: .25}); },
    swap(){ tone(400, .15, {vol: .2, slide: 2}); tone(800, .15, {vol: .2, delay: .12, slide: .5}); },
    dbl(){ tone(660, .08, {type: 'square', vol: .14}); tone(880, .1, {type: 'square', vol: .14, delay: .09}); },
    riz(){ [523, 659, 784, 1047].forEach((f, i) => tone(f, .14, {type: 'square', vol: .16, delay: i * .07})); },
    catch(){ for (let i = 0; i < 3; i++){ tone(880, .1, {type: 'square', vol: .2, delay: i * .14}); tone(660, .1, {type: 'square', vol: .2, delay: i * .14 + .07}); } },
    pop(){ tone(700, .08, {vol: .2, slide: 1.6}); },
    win(){ [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, .22, {type: 'triangle', vol: .25, delay: i * .11})); tone(1568, .6, {type: 'triangle', vol: .22, delay: .6}); },
    lose(){ [392, 349, 330, 262].forEach((f, i) => tone(f, .28, {type: 'triangle', vol: .22, delay: i * .18})); }
  };
  function play(n){
    if (!st.sfx || !ctx || ctx.state !== 'running') return;
    const f = FX[n]; if (f) try { f(); } catch(e){}
  }

  // ---- musik ----
  const CH = [[48, 52, 55, 60], [45, 48, 52, 57], [41, 45, 48, 53], [43, 47, 50, 55]];
  const MEL = [[72, 0, 76, 0, 79, 76, 72, 0], [69, 0, 72, 0, 76, 72, 69, 0], [65, 0, 69, 0, 72, 69, 65, 0], [67, 0, 71, 74, 71, 0, 67, 0]];
  function sched(){
    if (!ctx || !st.music || ctx.state !== 'running') return;
    const game = mode === 'game', sd = 60 / (game ? 126 : 94) / 4;
    if (nextT < ctx.currentTime - .5) nextT = ctx.currentTime + .05;
    while (nextT < ctx.currentTime + .3){
      const i = step % 64, bar = i >> 4, s16 = i & 15, ch = CH[bar], d = nextT - ctx.currentTime, o = {out: musG, delay: d};
      if (s16 === 0 || s16 === 8 || (game && (s16 === 6 || s16 === 14))) tone(mtof(ch[0]), sd * 3.2, {...o, type: 'triangle', vol: .55});
      if (game){
        if (s16 % 2 === 0) tone(mtof(ch[(s16 >> 1) % 4] + 12), sd * 1.5, {...o, type: 'square', vol: .06});
        if (s16 === 0 || s16 === 8 || s16 === 10) tone(130, .14, {...o, vol: .8, slide: .3});
        if (s16 === 4 || s16 === 12) noise(.12, {out: musG, delay: d, freq: 1800, type: 'bandpass', vol: .35});
        if (s16 % 2 === 0) noise(.04, {out: musG, delay: d, freq: 7500, vol: .1});
      } else if (s16 % 4 === 0){
        tone(mtof(ch[(s16 >> 2) % 4] + 12), sd * 3.5, {...o, type: 'sine', vol: .18});
      }
      if (s16 % 2 === 0){
        const m = MEL[bar][s16 >> 1];
        if (m) tone(mtof(m), sd * 3.4, {...o, type: game ? 'square' : 'triangle', vol: game ? .07 : .22});
      }
      step++; nextT += sd;
    }
  }
  function startMus(){ if (!ctx || timer) return; nextT = ctx.currentTime + .08; step = 0; timer = setInterval(sched, 60); }
  function stopMus(){ clearInterval(timer); timer = null; }

  function resume(){
    const c = init(); if (!c) return;
    if (c.state === 'suspended') c.resume().catch(() => {});
    if (st.music) startMus();
  }
  function setMusic(on){
    st.music = on; store.set('rz_music', on ? '1' : '0');
    if (!ctx) return;
    musG.gain.setTargetAtTime(on ? MUS_VOL : 0, ctx.currentTime, .12);
    if (on) startMus(); else stopMus();
  }
  function setSfx(on){ st.sfx = on; store.set('rz_sfx', on ? '1' : '0'); }
  function setMode(m){ if (m !== mode){ mode = m; step = (step + 15) & ~15; } }
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend().catch(() => {});
    else ctx.resume().catch(() => {});
  });
  return {st, play, resume, setMusic, setSfx, setMode};
})();

function renderAudioUI(){
  $('btnSfx').classList.toggle('off', !Snd.st.sfx);
  $('btnMus').classList.toggle('off', !Snd.st.music);
  $('btnSfx').textContent = Snd.st.sfx ? '🔊' : '🔇';
  $('mSfx').textContent = '🔊 Efek suara: ' + (Snd.st.sfx ? 'ON' : 'OFF');
  $('mMus').textContent = '🎵 Musik: ' + (Snd.st.music ? 'ON' : 'OFF');
}
function toggleSfx(){ Snd.resume(); Snd.setSfx(!Snd.st.sfx); renderAudioUI(); if (Snd.st.sfx) setTimeout(() => Snd.play('click'), 30); }
function toggleMusic(){ Snd.resume(); Snd.setMusic(!Snd.st.music); renderAudioUI(); }
document.addEventListener('pointerdown', e => {
  Snd.resume();
  const b = e.target.closest && e.target.closest('button');
  if (b && !b.disabled && b.id !== 'btnSfx') Snd.play('click');
}, {passive: true});

// ================= ANIMASI KARTU =================
const holdIds = new Set();   // kartu di tangan yang disembunyikan sampai kartu terbang mendarat
const Anim = (() => {
  const q = s => document.querySelector(s);
  const rectOf = el => { if (!el) return null; const r = el.getBoundingClientRect(); return (r.width || r.height) ? r : null; };
  const seatAv = pid => pid === me.id ? rectOf(q('#meSeat .av')) : rectOf(q(`.seat[data-pid="${pid}"] .av`));
  const handCard = cid => rectOf(q(`.hc[data-cid="${cid}"] .card`));
  function handDest(){
    const h = rectOf($('hand')); if (!h) return null;
    const w = parseFloat(getComputedStyle($('hand')).getPropertyValue('--hcw')) || 66;
    return {left: h.left + h.width / 2 - w / 2, top: h.bottom - 16 - w * 1.5, width: w, height: w * 1.5};
  }
  // terbang dari rect `from` ke rect `to` (lebar kartu akhir = to.width * s1)
  function fly(html, from, to, o = {}){
    const w = to.width, s1 = o.s1 || 1;
    const el = document.createElement('div');
    el.className = 'fly'; el.style.width = w + 'px'; el.style.height = w * 1.5 + 'px'; el.style.setProperty('--cw', w + 'px');
    el.innerHTML = html;
        document.body.appendChild(el);
    const cx = r => r.left + r.width / 2 - w / 2, cy = r => r.top + r.height / 2 - w * .75;
    const x0 = cx(from), y0 = cy(from), x1 = cx(to), y1 = cy(to);
    const s0 = Math.max(.25, Math.min(1.3, from.width / w));
    const r0 = o.r0 == null ? (Math.random() * 30 - 15) : o.r0, r1 = o.r1 == null ? (Math.random() * 24 - 12) : o.r1;
    const arc = o.arc == null ? 40 : o.arc;
    const kf = [
      {transform: `perspective(700px) translate(${x0}px,${y0}px) scale(${s0}) rotate(${r0}deg) rotateX(0deg)`, opacity: 1},
      {transform: `perspective(700px) translate(${(x0 + x1) / 2}px,${(y0 + y1) / 2 - arc}px) scale(${Math.max(s0, s1) * 1.12}) rotate(${(r0 + r1) / 2}deg) rotateX(${(o.tilt || 0) / 2}deg)`, opacity: 1, offset: .55},
      {transform: `perspective(700px) translate(${x1}px,${y1}px) scale(${s1}) rotate(${r1}deg) rotateX(${o.tilt || 0}deg)`, opacity: o.fade ? 0 : 1}
    ];
    let a;
    try { el.style.transform = kf[0].transform; a = el.animate(kf, {duration: o.dur || 380, delay: o.delay || 0, easing: 'cubic-bezier(.22,.8,.3,1)', fill: 'both'}); } catch(e){ el.remove(); return {el: null, done: Promise.resolve()}; }
    setTimeout(() => { try{ a.cancel(); }catch(e){} el.remove(); }, (o.delay || 0) + (o.dur || 380) + 1500);
    const done = new Promise(res => { a.onfinish = res; a.oncancel = res; });
    if (!o.keep) done.then(() => el.remove());
    if (o.delay) el.style.visibility = 'hidden', setTimeout(() => { el.style.visibility = ''; }, o.delay);
    return {el, done};
  }
  function play(e, delay){
    if (opt && opt.id === e.card.id && e.pid === me.id){ dropOpt(e.card.id); Snd.play('play'); special(e); return; }
    const to = rectOf($('discard')); if (!to) return;
    const from = e.pid === me.id ? (handCard(e.card.id) || seatAv(me.id)) : seatAv(e.pid);
    if (!from) return;
    landing = e.card.id;
    const f = fly(cardHTML(e.card), from, to, {dur: 420, delay, tilt: 24});
    setTimeout(() => Snd.play('play'), (delay || 0) + 300);
    setTimeout(() => special(e, 0), (delay || 0) + 380);
    const fin = () => {
      if (landing === e.card.id) landing = null;
      const d = $('discard'), t = d && d.lastElementChild;
      if (t) t.style.opacity = '';
      if (d){ d.classList.remove('land'); void d.offsetWidth; d.classList.add('land'); }
    };
    f.done.then(fin); setTimeout(fin, (delay || 0) + 900);
  }
  function special(e){
    const v = e.card.v;
    const m = {skip: 'skip', rev: 'rev', d2: 'attack', chaos: 'attack', mys: 'attack', shift: 'shift', shield: 'shield', swap: 'swap', dbl: 'dbl'}[v];
    if (m) Snd.play(m);
  }
  const release = id => { holdIds.delete(id); const el = q(`.hc[data-cid="${id}"]`); if (el) el.style.visibility = ''; };
  // kartu diambil: terbang LAMBAT dari dek ke tangan / profil
  const DRAW_DUR = 900, DRAW_GAP = 320, DEAL_DUR = 800, DEAL_GAP = 110;
  function draw(e, delay){
    const from = rectOf($('drawPile')); if (!from) return;
    const me_ = e.pid === me.id;
    const to = me_ ? handDest() : seatAv(e.pid); if (!to) return;
    const k = Math.min(e.k, 4);
    animBusy = Math.max(animBusy, Date.now() + (delay || 0) + k * DRAW_GAP + DRAW_DUR);
    let ids = [];
    if (me_){ ids = (S.hands[me.id] || []).slice(-e.k).map(c => c.id); ids.forEach(id => holdIds.add(id)); setTimeout(() => ids.forEach(release), (delay || 0) + k * DRAW_GAP + DRAW_DUR + 4000); }
    for (let i = 0; i < k; i++){
      const dl = (delay || 0) + i * DRAW_GAP;
      fly(backHTML(), from, to, {dur: DRAW_DUR, delay: dl, s1: me_ ? 1 : .5, fade: !me_, arc: 60, tilt: 0});
      setTimeout(() => Snd.play('draw'), dl + 200);
      setTimeout(() => Snd.play('deal'), dl + DRAW_DUR - 120);
      if (me_) setTimeout(() => { if (i === k - 1) ids.slice(i).forEach(release); else release(ids[i]); }, dl + DRAW_DUR);
    }
  }
  // dealing: tahan kartu di tangan sampai kartu terbang mendarat
  function dealHold(){ (S.hands[me.id] || []).forEach(c => holdIds.add(c.id)); setTimeout(() => (S.hands[me.id] || []).forEach(c => release(c.id)), 9000); }
  function deal(){
    const from = rectOf($('drawPile'));
    const mine = (S.hands[me.id] || []).map(c => c.id);
    if (!from || !S){ mine.forEach(release); return; }
    Snd.play('shuffle');
    const ids = S.players.map(p => p.id);
    let n = 0, last = 0;
    for (let r = 0; r < 7; r++) for (const pid of ids){
      const me_ = pid === me.id, to = me_ ? handDest() : seatAv(pid);
      if (!to){ if (me_ && mine[r] != null) release(mine[r]); continue; }
      const dl = 500 + n * DEAL_GAP;
      fly(backHTML(), from, to, {dur: DEAL_DUR, delay: dl, s1: me_ ? 1 : .45, fade: !me_, arc: 40, r0: 0, r1: 0});
      if (n % 2 === 0) setTimeout(() => Snd.play('deal'), dl + 250);
      if (me_ && mine[r] != null){ const id = mine[r]; setTimeout(() => release(id), dl + DEAL_DUR); }
      last = dl + DEAL_DUR; n++;
    }
    animBusy = Math.max(animBusy, Date.now() + last + 300);
    setTimeout(() => mine.forEach(release), last + 300);
  }
  function optimistic(cid){
    const from = handCard(cid), to = rectOf($('discard'));
    if (!from || !to || document.hidden) return;
    const c = (S.hands[me.id] || []).find(x => x.id === cid); if (!c) return;
    const hc = q(`.hc[data-cid="${cid}"]`); if (hc) hc.style.visibility = 'hidden';
    const f = fly(cardHTML(c), from, to, {dur: 320, keep: true});
    opt = {id: cid, el: f.el};
    setTimeout(() => dropOpt(cid), 2500);
  }
  function dropOpt(cid){
    if (opt && opt.id === cid){ if (opt.el) opt.el.remove(); opt = null; }
    const hc = q(`.hc[data-cid="${cid}"]`); if (hc) hc.style.visibility = '';
  }
  return {play, draw, deal, dealHold, optimistic, dropOpt, fly};
})();

// proses event dari state (animasi + suara) — dipanggil SEBELUM render supaya posisi lama masih ada di layar
function handleEvents(){
  if (!S) return;
  if (lastEvN == null){ lastEvN = S.evn || 0; return; }
  const fresh = (S.evs || []).filter(e => e.n > lastEvN);
  if (!fresh.length) return;
  lastEvN = fresh[fresh.length - 1].n;
  if (document.hidden || S.status === 'lobby') return;
  let delay = 0;
  for (const e of fresh.slice(-6)){
    if (e.t === 'play'){ Anim.play(e, delay); delay += 330; }
    else if (e.t === 'draw'){ Anim.draw(e, delay); delay += 320; }
    else if (e.t === 'deal'){ Anim.dealHold(); setTimeout(() => Anim.deal(), 90); }
    else if (e.t === 'riz'){ setTimeout(() => Snd.play('riz'), delay); }
    else if (e.t === 'catch'){ setTimeout(() => Snd.play('catch'), delay); }
    else if (e.t === 'block'){ setTimeout(() => Snd.play('block'), delay + 200); }
  }
}

// ---------- pemain online (global) ----------
function startGlobalPresence(){
  if (!sb) return renderOnline();
  try {
    gch = sb.channel('rz-online', {config: {presence: {key: me.id}}})
      .on('presence', {event: 'sync'}, () => {
        const st = gch.presenceState(), keys = Object.keys(st);
        gOnline = keys.length;
        gPlaying = keys.filter(k => (st[k] || []).some(m => m.st === 'game')).length;
        renderOnline();
      })
      .subscribe(x => { if (x === 'SUBSCRIBED'){ lastTrack = null; trackGlobal(); } });
  } catch(e){}
}
function trackGlobal(){
  if (!gch) return;
  const st = S && S.status !== 'lobby' ? 'game' : 'menu';
  if (st === lastTrack) return;
  lastTrack = st;
  try { gch.track({st}); } catch(e){}
}
function renderOnline(){
  const pill = $('onlinePill');
  if (!sb){ pill.classList.add('off'); $('onlineTxt').textContent = 'Mode offline'; return; }
  pill.classList.remove('off');
  $('onlineTxt').textContent = gOnline == null ? 'Menghubungkan…' : `${gOnline} pemain online${gPlaying ? ` · ${gPlaying} sedang main` : ''}`;
}

// ---------- commit (local / online) ----------
function commit(fn){
  if (!S) return Promise.resolve(false);
  if (isLocal){
    const s = clone(S);
    const e = fn(s);
    if (e){ if (e !== 'skip') toast(e); return Promise.resolve(false); }
    S = s; onState(); return Promise.resolve(true);
  }
  return mutate(fn);
}
let mq = Promise.resolve();
function mutate(fn, code = room, quiet = false){
  const p = mq.then(() => _mutate(fn, code, quiet));
  mq = p.catch(() => {});
  return p;
}
function derive(s){ return {mode: s.mode, status: s.status, is_public: isPublic(s), player_count: humans(s).length}; }
async function _mutate(fn, code, quiet){
  if (!sb || !code) return false;
  for (let i = 0; i < 6; i++){
    const {data, error} = await sb.from('rooms').select('state,version').eq('code', code).maybeSingle();
    if (error){ if (!quiet) toast(error.message); return false; }
    if (!data){ if (!quiet) toast('Room tidak ditemukan'); return false; }
    const s = clone(data.state);
    const e = fn(s);
    if (e){ if (e !== 'skip' && !quiet) toast(e); return false; }
    const {data: upd, error: e2} = await sb.from('rooms')
      .update({state: s, version: data.version + 1, ...derive(s)})
      .eq('code', code).eq('version', data.version).select('state,version');
    if (e2){ if (!quiet) toast(e2.message); return false; }
    if (upd && upd.length){ if (code === room) apply(upd[0]); return true; }
  }
  if (!quiet) toast('Server sibuk, coba lagi');
  return false;
}
function apply(row){
  if (!row || !row.state || roomClosed) return;
  if (S && row.version <= version) return;
  version = row.version; S = row.state;
  onState();
}
function onState(){
  if (!S) return render();
  if (!isLocal && pIdx(S, me.id) < 0){ toast('Kamu tidak ada di room ini'); goMenu(); return; }
  if (S.fx && S.fx.n !== lastFx){ if (lastFx !== null) showFx(S.fx.t, S.fx.c); lastFx = S.fx.n; }
  handleEvents();
  const mt = S.status === 'playing' && S.players[S.turn].id === me.id;
  if (mt && !wasMyTurn){ Snd.play('turn'); try { navigator.vibrate && navigator.vibrate(35); } catch(e){} }
  wasMyTurn = mt;
  if (S.status === 'finished') applyRanked();
  if (S.status === 'roundover' || S.status === 'finished'){
    const key = (S.matchId || '') + ':' + S.round + ':' + S.status;
    if (key !== lastEndKey){
      lastEndKey = key;
      const won = S.status === 'finished' ? S.winner === me.id : (S.lastRound && S.lastRound.pid === me.id);
      setTimeout(() => Snd.play(won ? 'win' : 'lose'), 700);
    }
  }
  render();
}
function applyRanked(){
  if (S.mode !== 'ranked' || !S.matchId || store.get('rz_rated') === S.matchId) return;
  const n = S.players.length, win = S.winner === me.id;
  lastDelta = win ? 10 + 10 * (n - 1) : -10;
  store.set('rz_rating', Math.max(0, rating() + lastDelta));
  store.set('rz_rated', S.matchId);
}

// ---------- room online ----------
function randCode(){ const ch = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 5; i++) s += ch[Math.floor(Math.random() * ch.length)]; return s; }
function needName(){
  const n = $('nameIn').value.trim().slice(0, 12);
  if (!n){ toast('Ketik namamu dulu ✏️'); $('nameIn').focus(); return false; }
  me.name = n; store.set('rz_name', n); return true;
}
function needSb(){ if (!sb){ toast('Tidak tersambung ke server (cek internet)'); return false; } return true; }
function go(v){ view = v; render(); }
function openMode(m){
  if (!needName()) return;
  if (m === 'ai') return go('ai');
  if (!needSb()) return;
  if (m === 'private') return go('private');
  quickMatch(m);
}
function cleanup(){ if (sb) sb.rpc('cleanup_stale_rooms').then(() => {}, () => {}); }

async function createRoom(m){
  if (!needName() || !needSb()) return;
  cleanup();
  const st = defaultSettings();
  if (m !== 'private'){ st.timer = true; st.fillAI = true; st.disguise = true; }
  if (m === 'casual') st.aiLevel = 'normal';
  if (m === 'ranked'){ st.points = false; st.chaos = false; st.aiLevel = 'hard'; }
  const s = {v: 3, mode: m, status: 'lobby', hostId: me.id, players: [{id: me.id, name: me.name, bot: null, score: 0, shield: false}], settings: st, log: []};
  for (let i = 0; i < 6; i++){
    const code = randCode();
    const {error} = await sb.from('rooms').insert({code, state: s, version: 1, ...derive(s)});
    if (!error){ await enterRoom(code); return true; }
    if (error.code !== '23505'){ toast('Gagal membuat room: ' + error.message); return false; }
  }
  toast('Gagal membuat room, coba lagi'); return false;
}
function joinFn(s){
  const p = s.players.find(p => p.id === me.id);
  if (p){ p.bot = null; p.disguise = false; p.name = me.name; return; }
  if (s.status !== 'lobby') return 'Pertandingan sudah dimulai';
  if (humans(s).length >= 4) return 'Room penuh (maks 4 pemain)';
  s.players.push({id: me.id, name: me.name, bot: null, score: 0, shield: false});
}
async function joinCode(code, quiet){
  const ok = await mutate(joinFn, code, quiet);
  if (ok) await enterRoom(code);
  return ok;
}
function joinFromInput(){
  if (!needName() || !needSb()) return;
  const code = $('codeIn').value.trim().toUpperCase();
  if (code.length < 5) return toast('Masukkan 5 huruf kode room');
  joinCode(code, false);
}
async function quickMatch(m){
  toast(`Mencari pertandingan ${MODE_NAME[m]}…`);
  cleanup();
  const {data, error} = await sb.from('rooms').select('code').eq('is_public', true).eq('mode', m).eq('status', 'lobby').lt('player_count', 4).order('created_at').limit(5);
  if (error){ toast(error.message); return; }
  for (const r of data || []) if (await joinCode(r.code, true)) return;
  await createRoom(m);
}

function stopSync(){
  if (channel && sb){ try { sb.removeChannel(channel); } catch(e){} }
  channel = null; clearInterval(pollT);
  clearTimeout(sched.t); sched = {key: null, t: null, at: 0};
}
async function enterRoom(code){
  stopSync();
  isLocal = false; room = code; S = null; version = 0; msgs = []; unread = 0; bubbles = {};
  roomClosed = false; deleteSent = false; lastFx = null; lastEvN = null; lastEndKey = null; landing = null; online = new Set(); offlineSince = {};
  mm = {start: Date.now(), count: null, lastJoin: 0, fired: false};
  store.set('rz_room', code);
  channel = sb.channel('rz-' + code, {config: {presence: {key: me.id}}})
    .on('postgres_changes', {event: 'UPDATE', schema: 'public', table: 'rooms', filter: 'code=eq.' + code}, p => apply(p.new))
    .on('postgres_changes', {event: 'DELETE', schema: 'public', table: 'rooms'}, p => { if (p.old && p.old.code === code) roomGone(); })
    .on('postgres_changes', {event: 'INSERT', schema: 'public', table: 'messages', filter: 'room_code=eq.' + code}, p => addMsg(p.new, true))
    .on('presence', {event: 'sync'}, syncPresence)
    .subscribe(st => { if (st === 'SUBSCRIBED') channel.track({name: me.name}); });
  pollT = setInterval(() => { fetchRoom(); loadMsgs(true); }, 4000);
  await fetchRoom();
  loadMsgs(false);
}
async function fetchRoom(){
  if (!room || roomClosed) return;
  const {data, error} = await sb.from('rooms').select('state,version').eq('code', room).maybeSingle();
  if (error) return;
  if (data) apply(data); else roomGone();
}
function roomGone(){
  if (!room || roomClosed) return;
  const keep = S && S.status === 'finished';
  stopSync(); store.del('rz_room'); roomClosed = true;
  if (!keep){ S = null; room = null; toast('Room sudah ditutup'); view = 'menu'; }
  render();
}
function syncPresence(){
  if (!channel) return;
  online = new Set(Object.keys(channel.presenceState()));
  const now = Date.now();
  if (S) for (const p of humans(S)){ if (online.has(p.id)) delete offlineSince[p.id]; else if (!offlineSince[p.id]) offlineSince[p.id] = now; }
  render();
}
function goMenu(){
  stopSync();
  S = null; room = null; isLocal = false; roomClosed = false; msgs = []; unread = 0; bubbles = {}; lastEvN = null; landing = null;
  store.del('rz_room');
  for (const id of ['m-color','m-target','m-round','m-end','m-menu']) closeModal(id);
  closeChat(); view = 'menu'; render();
}
async function leave(){
  if (isLocal){ if (S && S.status === 'playing' && !confirm('Keluar dari pertandingan?')) return; return goMenu(); }
  if (!room || roomClosed || !S) return goMenu();
  const code = room;
  if (S.status === 'playing' || S.status === 'roundover'){
    if (!confirm('Keluar? Posisimu akan digantikan AI.' + (S.mode === 'ranked' ? ' Rating -15.' : ''))) return;
    if (S.mode === 'ranked' && store.get('rz_rated') !== S.matchId){ store.set('rz_rating', Math.max(0, rating() - 15)); store.set('rz_rated', S.matchId); }
  }
  if (S.status !== 'finished'){
    await mutate(s => {
      const i = pIdx(s, me.id); if (i < 0) return 'skip';
      if (s.status === 'lobby') s.players.splice(i, 1);
      else if (s.status === 'finished') return 'skip';
      else {
        const p = s.players[i]; p.bot = 'normal';
        if (isPublic(s)) p.disguise = true; else p.name = p.name.replace(/ \(AI\)$/, '') + ' (AI)';
      }
      if (s.hostId === me.id){ const h = humans(s)[0]; if (h) s.hostId = h.id; }
    }, code, true);
    if (S && humans(S).length === 0) await sb.rpc('delete_room', {p_code: code});
  }
  goMenu();
}
function canStart(s){ const h = humans(s).length; return isPublic(s) ? h >= 1 : (h >= 2 || (s.settings.fillAI && h >= 1)); }
function startOnline(){
  return mutate(s => {
    if (s.hostId !== me.id) return 'Hanya host yang bisa memulai';
    if (s.status !== 'lobby') return 'skip';
    if (!canStart(s)) return 'Butuh 2 pemain, atau aktifkan "Isi slot kosong dengan AI"';
    if (isPublic(s)){ s.settings.fillAI = true; s.settings.disguise = true; }
    startMatch(s);
  });
}
function rematch(){
  if (isLocal) return startLocal();
  if (S && isPublic(S)){ const m = S.mode; goMenu(); return quickMatch(m); }
  if (roomClosed) return toast('Room sudah dihapus, buat room baru ya');
  mutate(s => {
    if (s.status !== 'finished') return 'skip';
    if (s.hostId !== me.id) return 'Hanya host';
    s.players = humans(s).map(p => ({...p, score: 0, shield: false}));
    s.status = 'lobby'; s.log = []; s.winner = null;
  });
}

// ---------- chat ----------
function addMsg(m, live){
  if (!m || msgs.some(x => x.id === m.id)) return;
  msgs.push(m); msgs.sort((a, b) => a.id - b.id);
  if (live){
    bubbles[m.player_id] = {t: m.body, at: Date.now()};
    if (m.player_id !== me.id) Snd.play('pop');
    setTimeout(render, 4600);
    if (!chatOpen && m.player_id !== me.id) unread++;
  }
  renderChat(); render();
}
async function loadMsgs(live){
  if (!sb || !room || roomClosed) return;
  const last = msgs.length ? msgs[msgs.length - 1].id : 0;
  const {data} = await sb.from('messages').select('*').eq('room_code', room).gt('id', last).order('id', {ascending: false}).limit(50);
  if (data) for (const m of data.reverse()) addMsg(m, live);
}
let lastSend = 0, localMsgId = 1;
async function sendChat(text){
  const inp = $('chatIn'), fromInput = !text;
  text = String(text || inp.value).trim().slice(0, 200);
  if (!text) return;
  if (Date.now() - lastSend < 700) return toast('Pelan-pelan 😅');
  lastSend = Date.now();
  if (fromInput) inp.value = '';
  if (isLocal || !room){
    if (!S) return;
    addMsg({id: localMsgId++, player_id: me.id, name: me.name, body: text}, true);
    const bots = S.players.filter(p => p.bot);
    if (bots.length && Math.random() < .55){
      const b = bots[Math.floor(Math.random() * bots.length)];
      setTimeout(() => { if (S && isLocal) addMsg({id: localMsgId++, player_id: b.id, name: b.name, body: BOT_REPLY[Math.floor(Math.random() * BOT_REPLY.length)]}, true); }, 900 + Math.random() * 1200);
    }
    return;
  }
  if (roomClosed) return;
  const {error} = await sb.from('messages').insert({room_code: room, player_id: me.id, name: me.name, body: text});
  if (error) toast('Pesan gagal terkirim');
  else loadMsgs(true);
}
function openChat(){ chatOpen = true; unread = 0; $('chat').classList.add('on'); renderChat(); render(); setTimeout(() => $('chatIn').focus(), 250); }
function closeChat(){ chatOpen = false; $('chat').classList.remove('on'); }
function renderChat(){
  const el = $('msgs');
  el.innerHTML = msgs.length ? msgs.map(m => `<div class="msg${m.player_id === me.id ? ' mine' : ''}">${m.player_id === me.id ? '' : `<i>${esc(m.name)}</i>`}${esc(m.body)}</div>`).join('')
    : `<p class="center small mute">Belum ada pesan.${isLocal ? '' : ' Obrolan dihapus otomatis saat pertandingan selesai.'}</p>`;
  el.scrollTop = el.scrollHeight;
}

// ---------- Vs AI lokal ----------
function startLocal(){
  for (const id of ['m-round','m-end']) closeModal(id);
  stopSync();
  store.set('rz_ai', JSON.stringify(aiCfg));
  const pool = shuffle(BOT_NAMES.slice());
  const players = [{id: me.id, name: me.name || 'Kamu', bot: null, score: 0, shield: false}];
  for (let i = 0; i < aiCfg.bots; i++) players.push({id: 'bot-' + i, name: pool[i], bot: aiCfg.level, score: 0, shield: false});
  const s = {v: 3, mode: 'ai', status: 'lobby', hostId: me.id, players, settings: {...aiCfg.settings, fillAI: false, disguise: false}, log: []};
  startMatch(s);
  isLocal = true; room = null; roomClosed = false; lastFx = -1; lastEvN = 0; lastEndKey = null; landing = null; msgs = []; unread = 0; bubbles = {}; S = s; onState();
}

// ---------- aksi pemain ----------
function myTurn(){ return S && S.status === 'playing' && S.players[S.turn].id === me.id; }
function onCard(id){
  if (!S || S.status !== 'playing') return;
  const bad = m => { Snd.play('err'); toast(m); };
  if (!myTurn()) return bad('Belum giliranmu');
  const c = S.hands[me.id].find(x => x.id === id); if (!c) return;
  if (S.drawn != null && S.drawn !== id) return bad('Mainkan kartu yang baru diambil, atau Lewati');
  if (!canPlay(S, c)) return bad(S.extra && S.extra.type === 'num' ? `Double Number: harus angka ${S.extra.v}` : 'Kartu tidak cocok');
  pending = {id, color: null, target: null};
  if (c.c === 'X') return openModal('m-color');
  if (c.v === 'swap') return openTarget();
  finishPlay();
}
function openTarget(){
  const others = S.players.filter(p => p.id !== me.id);
  $('targetList').innerHTML = others.map(p => `<button onclick="pickTarget('${p.id}')"><div class="av" style="--avc:${avc(p.id)}">${avFace(p)}</div><div class="grow"><b>${esc(p.name)}</b><div class="small mute">${S.hands[p.id].length} kartu${p.shield ? ' · 🛡 punya Shield' : ''}</div></div></button>`).join('');
  openModal('m-target');
}
function chooseColor(c){ if (!pending) return; pending.color = c; closeModal('m-color'); finishPlay(); }
function pickTarget(pid){ if (!pending) return; pending.target = pid; closeModal('m-target'); finishPlay(); }
function cancelPlay(){ pending = null; closeModal('m-color'); closeModal('m-target'); }
function finishPlay(){
  const p = pending; pending = null; if (!p) return;
  if (!isLocal && room) Anim.optimistic(p.id);
  commit(s => doPlay(s, me.id, p.id, {color: p.color, target: p.target})).then(ok => { if (!ok) Anim.dropOpt(p.id); });
}
function onDraw(){ if (myTurn() && S.drawn == null && !S.extra) commit(s => doDraw(s, me.id)); }
function onPass(){ commit(s => doPass(s, me.id)); }
function onRiz(){ commit(s => doRiz(s, me.id)); }
function onSeat(pid){
  if (!S || S.status !== 'playing' || pid === me.id) return;
  const v = S.rizVuln;
  if (v && v.pid === pid && S.turnNo === v.t && (S.hands[pid] || []).length === 1 && !S.riz[pid]){ commit(s => doCatch(s, me.id, pid)); return; }
  Snd.play('err');
  toast((S.hands[pid] || []).length === 1 ? 'Dia sudah menekan RIZ!' : 'Belum ada yang lupa RIZ');
}
function onNextRound(){ commit(nextRound); }

// ---------- loop: bot, timer, matchmaking, hapus data ----------
function amAuthority(){
  if (isLocal) return true;
  if (!S || roomClosed) return false;
  const hs = humans(S).filter(p => online.has(p.id));
  if (!hs.length) return S.hostId === me.id;
  const host = hs.find(p => p.id === S.hostId);
  return (host || hs[0]).id === me.id;
}
function mmDue(){ return Math.max(mm.start + MM_WAIT, (mm.lastJoin || 0) + 2000); }
function tick(){
  if (!S) return;
  updateTimers();
  const now = Date.now();
  if (S.status === 'lobby' && !isLocal && isPublic(S)){
    const hc = humans(S).length;
    if (mm.count !== hc){ if (mm.count != null && hc > mm.count) mm.lastJoin = now; mm.count = hc; }
    if (S.hostId === me.id && !mm.fired && now >= mmDue()){ mm.fired = true; startOnline().then(ok => { if (!ok) mm.fired = false; }); }
    renderSearch();
    return;
  }
  if (!amAuthority()) return;
  if (S.status === 'playing'){
    const cur = S.players[S.turn];
    let lv = cur.bot, delay = 800 + Math.random() * 900;
    if (!lv && !isLocal && online.size && !online.has(cur.id) && offlineSince[cur.id] && now - offlineSince[cur.id] > OFFLINE_GRACE){ lv = 'normal'; delay = 1200; }
    if (lv && now >= animBusy){
      const key = botKey(S);
      if (sched.key !== key || now - sched.at > 7000){
        clearTimeout(sched.t);
        sched = {key, at: now, t: setTimeout(() => commit(s => botStep(s, key, lv)), delay)};
      }
    }
    if (S.deadline && now > S.deadline + 1200 && lastTimeoutTry !== S.turnNo){ lastTimeoutTry = S.turnNo; const tn = S.turnNo; commit(s => doTimeout(s, tn)); }
    const v = S.rizVuln;
    if (v && now - (v.at || 0) > 1000 && now - lastCatchRoll > 500){
      lastCatchRoll = now;
      const tgt = S.players.find(p => p.id === v.pid);
      if (tgt && tgt.bot && Math.random() < (SAVE_P[tgt.bot] || .25)) commit(s => doRiz(s, v.pid));
      else {
        const bots = S.players.filter(p => p.bot && p.id !== v.pid);
        if (bots.length){ const b = bots[Math.floor(Math.random() * bots.length)]; if (Math.random() < (CATCH_P[b.bot] || .07)) commit(s => doCatch(s, b.id, v.pid, true)); }
      }
    }
  } else if (S.status === 'roundover'){
    if (S.endAt && now - S.endAt > NEXT_ROUND_MS && lastNextTry !== S.round){ lastNextTry = S.round; commit(nextRound); }
  } else if (S.status === 'finished' && !isLocal && !deleteSent && S.endAt && now - S.endAt > DELETE_MS){
    deleteSent = true; sb.rpc('delete_room', {p_code: room}).then(() => {}, () => {});
  }
}
function fmt(sec){ sec = Math.max(0, Math.floor(sec)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); }
function updateTimers(){
  if (!S) return;
  const playing = S.status === 'playing';
  const p = playing && S.deadline ? Math.max(0, Math.min(1, (S.deadline - Date.now()) / TURN_MS)) : 1;
  document.querySelectorAll('.ring').forEach(el => el.style.setProperty('--p', p * 100));
  const tp = $('timerPill');
  if (playing && S.deadline){
    const left = (S.deadline - Date.now()) / 1000; tp.textContent = '⏱ ' + fmt(left); tp.classList.toggle('warn', left < 10 && myTurn());
    const sec = Math.ceil(left);
    if (myTurn() && sec <= 5 && sec > 0 && sec !== lastTickSec){ lastTickSec = sec; Snd.play('tick'); }
  }
  else { tp.textContent = '⏱ ' + fmt((Date.now() - (S.roundAt || Date.now())) / 1000); tp.classList.remove('warn'); }
  if (S.status === 'roundover' && $('rcd')) $('rcd').textContent = Math.max(0, Math.ceil((NEXT_ROUND_MS - (Date.now() - S.endAt)) / 1000));
  if (S.status === 'finished' && !isLocal && $('dcd')) $('dcd').textContent = roomClosed ? 'Data room & obrolan sudah dihapus.' : `Data room & obrolan dihapus dalam ${Math.max(0, Math.ceil((DELETE_MS - (Date.now() - S.endAt)) / 1000))} detik.`;
}

// ---------- render ----------
function renderSettings(elId, st, editable, showFill, onChange){
  const rows = [
    ['combo', 'Combo System', 'Double Number, Color Chain, Last Card Bonus'],
    ['exchange', 'Card Exchange', 'Kartu tukar seluruh kartu dengan pemain lain'],
    ['shield', 'Shield', 'Kartu penangkis 1 serangan'],
    ['doubleMove', 'Double Move', 'Kartu untuk main 1 kartu tambahan'],
    ['points', 'Sistem Poin', 'Beberapa ronde sampai target poin'],
    ['timer', 'Batas Waktu 30 Detik', 'Waktu habis = ambil 1 kartu & lewat'],
    ['chaos', 'Chaos Mode', 'Chaos +4 & Mystery jadi 2× lebih banyak']
  ];
  if (showFill) rows.push(['fillAI', 'Isi Slot Kosong dengan AI', 'Kursi kosong diisi bot saat mulai']);
  const dis = editable ? '' : 'disabled';
  let h = rows.map(([k, t, d]) => `<div class="tg"><div><b>${t}</b><small>${d}</small></div><label class="sw"><input type="checkbox" data-k="${k}" ${st[k] ? 'checked' : ''} ${dis}><span></span></label></div>`).join('');
  if (st.points) h += `<div class="tg"><div><b>Target Poin</b></div><select class="sel" data-k="target" ${dis}>${[[100,'Casual · 100'],[200,'Normal · 200'],[300,'Kompetitif · 300']].map(([v, l]) => `<option value="${v}" ${st.target === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`;
  if (showFill && st.fillAI) h += `<div class="tg"><div><b>Level AI pengisi</b></div><select class="sel" data-k="aiLevel" ${dis}>${Object.entries(LEVEL_NAME).map(([v, l]) => `<option value="${v}" ${st.aiLevel === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`;
  const el = $(elId);
  el.innerHTML = h;
  el.onchange = e => {
    const k = e.target.dataset.k; if (!k) return;
    const v = e.target.type === 'checkbox' ? e.target.checked : (k === 'target' ? +e.target.value : e.target.value);
    onChange(k, v);
  };
}
function render(){
  Snd.setMode(S && S.status !== 'lobby' ? 'game' : 'menu');
  if (S && S.status !== 'lobby'){ show('s-game'); renderGame(); renderModals(); }
  else if (S){ show('s-lobby'); renderLobby(); closeModal('m-round'); closeModal('m-end'); }
  else {
    for (const id of ['m-round','m-end','m-menu']) closeModal(id);
    show(view === 'ai' ? 's-ai' : view === 'private' ? 's-private' : 's-menu');
    if (view === 'menu') renderMenu();
    if (view === 'ai') renderAi();
  }
  $('chatFab').classList.toggle('unread', unread > 0);
  $('chatDot').textContent = unread; $('chatDotL').textContent = unread;
  $('chatDotL').style.display = unread ? '' : 'none';
  if (!S && chatOpen) closeChat();
  trackGlobal();
}
function renderMenu(){
  if (document.activeElement !== $('nameIn')) $('nameIn').value = me.name;
  const r = rating();
  $('ratingChip').textContent = `${tier(r)} · ${r}`;
  $('profAv').style.setProperty('--avc', avc(me.id));
  $('profAv').textContent = (me.name.trim()[0] || '?').toUpperCase();
  renderOnline();
}
function renderAi(){
  $('aiLevel').innerHTML = Object.entries(LEVEL_NAME).map(([v, l]) => `<button class="${aiCfg.level === v ? 'on' : ''}" onclick="aiCfg.level='${v}';renderAi()">${l}</button>`).join('');
  $('aiBots').innerHTML = [1, 2, 3].map(n => `<button class="${aiCfg.bots === n ? 'on' : ''}" onclick="aiCfg.bots=${n};renderAi()">${n} lawan</button>`).join('');
  renderSettings('aiSet', aiCfg.settings, true, false, (k, v) => { aiCfg.settings[k] = v; store.set('rz_ai', JSON.stringify(aiCfg)); renderAi(); });
}
function slotsHTML(s, emptyTxt){
  let h = '';
  for (let i = 0; i < 4; i++){
    const p = s.players[i];
    if (p){
      const off = online.size > 0 && !online.has(p.id);
      h += `<div class="slot"><div class="av" style="--avc:${avc(p.id)}">${initial(p)}</div><div class="grow"><div class="nm">${esc(p.name)}${p.id === s.hostId && !isPublic(s) ? ' 👑' : ''}</div><div class="small mute">${p.id === me.id ? 'kamu' : off ? 'offline' : 'siap'}</div></div></div>`;
    } else h += `<div class="slot empty">${emptyTxt}</div>`;
  }
  return h;
}
function renderSearch(){
  if (!S || S.status !== 'lobby' || !isPublic(S)) return;
  const hc = humans(S).length, host = S.hostId === me.id;
  if (host){
    const left = Math.max(0, Math.ceil((mmDue() - Date.now()) / 1000));
    $('searchTxt').textContent = hc > 1 ? 'LAWAN DITEMUKAN!' : 'MENCARI LAWAN…';
    $('searchCd').textContent = left > 0 ? left : '🎴';
    $('searchSub').textContent = left > 0 ? 'Pertandingan dimulai otomatis' : 'Menyiapkan meja…';
  } else {
    $('searchTxt').textContent = 'LAWAN DITEMUKAN!';
    $('searchCd').textContent = '🎴';
    $('searchSub').textContent = 'Menunggu meja siap…';
  }
}
function renderLobby(){
  const s = S, host = s.hostId === me.id, hs = humans(s), pub = isPublic(s);
  $('lobbyMode').textContent = MODE_NAME[s.mode] + (pub ? (s.mode === 'ranked' ? ' · ' + tier(rating()) : ' · Target ' + s.settings.target) : '');
  $('lobbySearch').style.display = pub ? '' : 'none';
  $('lobbyPrivate').style.display = pub ? 'none' : '';
  $('lobbySetWrap').style.display = pub ? 'none' : '';
  $('radarAv').style.setProperty('--avc', avc(me.id));
  $('radarAv').textContent = (me.name.trim()[0] || '?').toUpperCase();
  $('lobbyCode').textContent = room;
  $('lobbyCount').textContent = pub ? 'PEMAIN DI MEJA' : `PEMAIN ${hs.length}/4`;
  $('lobbySlots').innerHTML = slotsHTML(s, pub ? 'Mencari…' : (s.settings.fillAI ? '🤖 Diisi AI' : 'Menunggu…'));
  if (pub){ renderSearch(); $('startBtn').style.display = 'none'; $('startHint').textContent = ''; return; }
  $('lobbyNote').textContent = host ? 'Kamu host — atur peraturan sebelum mulai.' : 'Hanya host yang bisa mengubah pengaturan.';
  renderSettings('lobbySet', s.settings, host, true, (k, v) => mutate(st => { if (st.hostId !== me.id || st.status !== 'lobby') return 'skip'; st.settings[k] = v; }));
  $('startBtn').style.display = host ? '' : 'none';
  $('startBtn').disabled = !canStart(s);
  $('startHint').textContent = host ? (canStart(s) ? '' : 'Menunggu pemain lain, atau aktifkan "Isi slot kosong dengan AI".') : 'Menunggu host memulai…';
}
function bubbleHTML(pid){ const b = bubbles[pid]; return b && Date.now() - b.at < 4500 ? `<div class="bubble">${esc(b.t)}</div>` : ''; }
function isVuln(pid){
  const v = S && S.rizVuln;
  return !!(v && S.status === 'playing' && v.pid === pid && S.turnNo === v.t && (S.hands[pid] || []).length === 1 && !S.riz[pid]);
}
function seatHTML(p, pos, isTurn){
  const s = S, cnt = (s.hands[p.id] || []).length;
  const off = !isLocal && !p.bot && online.size > 0 && !online.has(p.id);
  const vuln = isVuln(p.id);
  const fanN = Math.min(cnt, pos === 'top' ? 9 : 7);
  let fan = '';
  for (let i = 0; i < fanN; i++) fan += backHTML(`" style="transform:rotate(${(i - (fanN - 1) / 2) * 6}deg)`);
  return `<div class="seat ${pos}${isTurn ? ' turn' : ''}${off ? ' off' : ''}${vuln ? ' vuln' : ''}" data-pid="${p.id}">
    <div class="who" onclick="onSeat('${p.id}')">${bubbleHTML(p.id)}
      <div class="av" style="--avc:${avc(p.id)}"><i class="ring"></i>${avFace(p)}${p.shield ? '<b class="bdg sh">🛡</b>' : ''}${s.riz && s.riz[p.id] ? '<b class="bdg rz">RIZ!</b>' : ''}<b class="bdg ct">${cnt}</b></div>
      <div class="plate">${vuln ? '👆 TAP!' : esc(p.name) + (s.settings.points ? ' · ' + p.score : '')}</div>
    </div>
    <div class="fan">${fan}</div></div>`;
}
function layoutHand(hand, mine){
  const el = $('hand'), inner = $('handIn');
  const W = el.clientWidth || 360;
  const land = window.innerWidth > window.innerHeight;
  let cw = land ? (innerHeight < 560 ? Math.max(48, Math.round(innerHeight * .15)) : Math.min(122, Math.round(innerHeight * .13))) : (W < 380 ? 62 : W < 520 ? 72 : W < 800 ? 90 : 104);
  if (!land && innerHeight > 800 && W < 520) cw = Math.min(84, Math.round(W * .2));
  $('s-game').style.setProperty('--hh', Math.round(cw * 1.5 + 36) + 'px');
  el.style.setProperty('--hcw', cw + 'px');
  const n = hand.length, pad = 20;
  let step = n > 1 ? Math.min(cw * .72, (W - cw - pad * 2) / (n - 1)) : 0;
  step = Math.max(step, 26);
  const total = n ? step * (n - 1) + cw : 0;
  const scroll = total + pad * 2 > W;
  inner.style.width = scroll ? (total + pad * 2) + 'px' : '100%';
  const start = scroll ? pad : (W - total) / 2;
  const spread = scroll ? 0 : Math.min(26, n * 3.5);
  const sl = el.scrollLeft;
  inner.innerHTML = hand.map((c, i) => {
    const t = n > 1 ? i / (n - 1) - .5 : 0;
    const ok = mine && canPlay(S, c) && (S.drawn == null || S.drawn === c.id);
    const cls = (mine ? (ok ? 'ok' : 'no') : '') + (S.drawn === c.id ? ' nw' : '');
    return `<div class="hc ${cls}" data-cid="${c.id}" style="${holdIds.has(c.id) ? 'visibility:hidden;' : ''}left:${start + i * step}px;--r:${(t * spread).toFixed(1)}deg;--y:${(t * t * spread * .6).toFixed(1)}px;z-index:${i}" onclick="onCard(${c.id})">${cardHTML(c)}</div>`;
  }).join('');
  el.scrollLeft = sl;
}
function renderGame(){
  const s = S, n = s.players.length, myI = pIdx(s, me.id), cur = s.players[s.turn];
  const playing = s.status === 'playing', mine = playing && cur.id === me.id;
  const hand = (s.hands[me.id] || []).slice().sort(cardSort), mp = s.players[myI], meVuln = isVuln(me.id);
  $('gInfo').textContent = `${MODE_NAME[s.mode]} · Ronde ${s.round}${s.settings.points ? ` · Target ${s.settings.target}` : ''}${isLocal ? ' · AI ' + LEVEL_NAME[(s.players.find(p => p.bot) || {}).bot || 'normal'] : (s.mode === 'private' ? ' · ' + room : '')}`;

  const opps = []; for (let k = 1; k < n; k++) opps.push(s.players[(myI + k) % n]);
  const pos = opps.length === 1 ? ['top'] : opps.length === 2 ? ['left', 'right'] : ['left', 'top', 'right'];
  $('seats').innerHTML = opps.map((p, i) => seatHTML(p, pos[i], playing && p.id === cur.id)).join('');

  $('s-game').style.setProperty('--cur', `var(--${s.color})`);
  $('drawPile').innerHTML = backHTML() + backHTML() + backHTML() + `<span class="pc">${s.deck.length}</span>`;
  $('drawPile').classList.toggle('can', mine && s.drawn == null && !s.extra);
  $('discard').innerHTML = s.discard.slice(-3).map((c, i, arr) => `<div class="dc" style="transform:rotate(${((c.id * 37) % 34) - 17}deg) translate(${((c.id * 13) % 9) - 4}px,${((c.id * 7) % 9) - 4}px)${landing === c.id && i === arr.length - 1 ? ';opacity:0' : ''}">${cardHTML(c)}</div>`).join('');
  $('dirRing').classList.toggle('ccw', s.dir !== 1);
  $('cchip').innerHTML = `<i></i>${CNAME[s.color]} ${s.dir === 1 ? '⟳' : '⟲'}`;

  let bn = '';
  if (playing && s.extra){ const who = mine ? 'Kamu' : cur.name; bn = s.extra.type === 'num' ? `🔗 Double Number: ${who} boleh main angka ${s.extra.v} lagi` : `⚡ Double Move: ${who} boleh main 1 kartu lagi`; }
  else if (mine && s.drawn != null) bn = 'Kartu baru bisa dimainkan — mainkan atau LEWATI';
  else if (meVuln) bn = '⚠ Kartumu tinggal 1 — tekan RIZ! sekarang!';
  else if (mine) bn = '🎯 Giliranmu!';
  else if (playing) bn = '';
  $('banner').style.display = bn ? '' : 'none';
  $('banner').textContent = bn;
  $('feed').textContent = (s.log || []).slice(-1)[0] || '';

  $('meSeat').className = 'meseat' + (mine ? ' turn' : '') + (meVuln ? ' vuln' : '');
  $('meSeat').innerHTML = `${bubbleHTML(me.id)}<div class="av" style="--avc:${avc(me.id)}"><i class="ring"></i>${initial(mp)}${mp.shield ? '<b class="bdg sh">🛡</b>' : ''}${s.riz[me.id] ? '<b class="bdg rz">RIZ!</b>' : ''}<b class="bdg ct">${hand.length}</b></div><div class="plate">${esc(mp.name)}${s.settings.points ? ' · ' + mp.score : ''}</div>`;

  $('drawBtn').disabled = !(mine && s.drawn == null && !s.extra);
  $('passBtn').disabled = !(mine && (s.drawn != null || !!s.extra));
  $('passBtn').textContent = mine && s.extra ? 'SELESAI' : 'LEWATI';
  $('rizBtn').disabled = !(playing && hand.length > 0 && hand.length <= 2 && !s.riz[me.id]);
  $('rizBtn').classList.toggle('urgent', meVuln);

  layoutHand(hand, mine);
  if (!playing){ closeModal('m-color'); closeModal('m-target'); pending = null; }
  updateTimers();
}
function scoreboard(s){
  return s.players.slice().sort((a, b) => b.score - a.score).map(p =>
    `<div class="score${p.id === (s.winner || (s.lastRound && s.lastRound.pid)) ? ' w' : ''}"><span>${p.bot && !p.disguise ? '🤖 ' : ''}${esc(p.name)}${p.id === me.id ? ' (kamu)' : ''}</span><span>${p.score} poin</span></div>`).join('');
}
function renderModals(){
  const s = S;
  if (s.status === 'roundover'){
    const lr = s.lastRound, w = nameOf(s, lr.pid), canGo = isLocal || s.hostId === me.id;
    $('roundBox').innerHTML = `<div class="big">🎉</div><h2 class="h">${lr.pid === me.id ? 'Kamu' : esc(w)} menang ronde ${s.round}!</h2>
      <p class="center small">+${lr.gained} poin dari kartu lawan${lr.bonus ? ` · +${lr.bonus} Last Card Bonus` : ''}</p>
      ${scoreboard(s)}
      <p class="center small mute">Target ${s.settings.target} poin · ronde berikutnya dalam <b id="rcd"></b> detik</p>
      ${canGo ? '<button class="btn full" onclick="onNextRound()">▶ RONDE BERIKUTNYA</button>' : ''}`;
    openModal('m-round');
  } else closeModal('m-round');

  if (s.status === 'finished'){
    const win = s.winner === me.id, host = s.hostId === me.id, pub = isPublic(s);
    let rk = '';
    if (s.mode === 'ranked' && lastDelta != null){ const r = rating(); rk = `<p class="center"><span class="chip">${tier(r)} · ${r} (${lastDelta > 0 ? '+' : ''}${lastDelta})</span></p>`; }
    const again = isLocal ? '🔁 MAIN LAGI' : pub ? '🔁 CARI LAWAN LAGI' : (host && !roomClosed ? '🔁 MAIN LAGI' : '');
    $('endBox').innerHTML = `<div class="big">${win ? '🏆' : '🎴'}</div><h2 class="h">${win ? 'KAMU JUARA!' : esc(nameOf(s, s.winner)) + ' juara!'}</h2>
      ${s.settings.points ? scoreboard(s) : ''}${rk}
      ${isLocal ? '' : '<p class="center small mute" id="dcd"></p>'}
      <div class="stack2">
        ${again ? `<button class="btn full" onclick="rematch()">${again}</button>` : ''}
        ${!isLocal && !pub && !host && !roomClosed ? '<p class="center small mute">Host bisa memulai ulang di room yang sama.</p>' : ''}
        <button class="btn ghost full" onclick="goMenu()">Kembali ke Menu</button>
      </div>`;
    openModal('m-end');
    updateTimers();
  } else closeModal('m-end');
}

// ---------- mulai ----------
(function hero(){
  const cs = [{c:'R',v:'7'},{c:'B',v:'rev'},{c:'X',v:'chaos'},{c:'G',v:'shield'},{c:'Y',v:'2'}];
  $('heroCards').innerHTML = cs.map((c, i) => cardHTML(c, '', `style="transform:rotate(${(i - 2) * 16}deg) translateY(${Math.abs(i - 2) * 6}px)"`)).join('');
})();
$('quick').innerHTML = QUICK.map(q => `<button onclick="sendChat('${q}')">${q}</button>`).join('');
$('chatIn').addEventListener('keydown', e => { if (e.key === 'Enter') sendChat(); });
$('codeIn').addEventListener('keydown', e => { if (e.key === 'Enter') joinFromInput(); });
$('nameIn').addEventListener('input', () => { const n = $('nameIn').value.trim().slice(0, 12); me.name = n; store.set('rz_name', n); $('profAv').textContent = (n[0] || '?').toUpperCase(); });
window.addEventListener('resize', () => { if (S && S.status !== 'lobby') renderGame(); });
renderAudioUI();
setInterval(tick, 500);
cleanup();
startGlobalPresence();
if (sb && store.get('rz_room')) enterRoom(store.get('rz_room')); else render();


/* ===== aturan bergambar ===== */
(function(){
  const C = (c, v, w = 44, cls = '') => `<span class="rc ${cls}" style="--w:${w}px">${cardHTML({c, v, id: 'r'}, '')}</span>`;
  const T = (c, v, name, desc) => `<div class="rt">${C(c, v, 46)}<div><b>${name}</b><small>${desc}</small></div></div>`;
  const P = (c, v, pt) => `<div class="rp">${C(c, v, 40)}<b>${pt}</b></div>`;
  const arrow = '<i class="ra">➜</i>';
  const sec = (t, body) => `<section class="rs"><h4>${t}</h4>${body}</section>`;
  const el = document.getElementById('rulesBody'); if (!el) return;
  el.innerHTML =
  sec('🎯 Tujuan', `<div class="rrow">${C('R','3',30)}${C('B','7',30)}${C('G','1',30)}${C('Y','5',30)}${C('P','skip',30)}${arrow}<span class="rbig">0 kartu<br>🏆 MENANG</span></div><p>2–4 pemain, masing-masing mulai dengan <b>7 kartu</b>. Habiskan kartumu paling dulu!</p>`) +
  sec('🃏 Cara main', `<div class="rrow"><div class="rcol">${C('R','8',54)}<small>kartu terakhir</small></div>${arrow}<div class="rrow2"><div class="rcol">${C('R','3',44)}<small class="ok">✔ warna sama</small></div><div class="rcol">${C('B','8',44)}<small class="ok">✔ angka sama</small></div><div class="rcol">${C('G','2',44,'dim')}<small class="no">✘ beda</small></div></div></div>
    <div class="rrow"><div class="rcol">${backHTML().replace('class="card','style="--cw:44px" class="card')}<small>AMBIL</small></div>${arrow}<span class="rtxt">Tak punya kartu cocok? Ambil 1 kartu. Kalau cocok boleh langsung dimainkan, kalau tidak giliran lewat.</span></div>`) +
  sec('📣 RIZ!', `<div class="rrow"><div class="rcol">${C('R','4',40)}<small>sisa 1 kartu</small></div>${arrow}<span class="rzb">RIZ!</span></div>
    <div class="rrow"><span class="rtap">👆 TAP profil</span>${arrow}<div class="rrow2">${backHTML().replace('class="card','style="--cw:30px" class="card')}${backHTML().replace('class="card','style="--cw:30px" class="card')}${backHTML().replace('class="card','style="--cw:30px" class="card')}</div><b class="rbig">+3</b></div>
    <p>Lupa tekan RIZ? Pemain lain bisa menekan profilmu yang berkedip merah — kamu langsung ambil <b>3 kartu</b>.</p>`) +
  sec('⚡ Kartu spesial', `<div class="rg">${T('R','skip','Skip','Lawan berikutnya dilewati')}${T('B','rev','Reverse','Arah putaran dibalik')}${T('G','d2','Draw 2','Lawan ambil 2 & dilewati')}${T('X','shift','Color Shift','Pilih warna bebas')}${T('X','chaos','Chaos +4','Lawan ambil 4, pilih warna')}</div>`) +
  sec('⭐ Kartu eksklusif (pita EX)', `<div class="rg">${T('Y','shield','Shield','Tangkis 1 serangan')}${T('P','swap','Card Exchange','Tukar semua kartu')}${T('B','dbl','Double Move','Main 1 kartu tambahan')}${T('G','mys','Mystery','Lawan ambil 1–3 acak')}</div>`) +
  sec('🔥 Combo', `<div class="rrow"><div class="rrow2">${C('R','5',38)}${C('B','5',38)}</div>${arrow}<span class="rtxt"><b>Double Number</b> — main lagi kartu dengan angka sama.</span></div>
    <div class="rrow"><div class="rrow2">${C('G','2',34)}${C('G','7',34)}${C('G','4',34)}</div>${arrow}<span class="rtxt"><b>Color Chain</b> — 3 warna sama berturut-turut = <b>+1 poin</b>.</span></div>
    <div class="rrow"><div class="rrow2">${C('X','chaos',38)}</div>${arrow}<span class="rtxt"><b>Last Card Bonus</b> — menang dengan kartu spesial = <b>+20 poin</b>.</span></div>`) +
  sec('🏅 Poin kartu lawan', `<div class="rg3">${P('R','7','= angka')}${P('B','skip','15')}${P('G','d2','20')}${P('X','shift','25')}${P('X','chaos','40')}${P('Y','shield','30')}</div><p>Pemenang ronde mendapat total poin kartu sisa lawan. Target: <b>Casual 100 · Normal 200 · Kompetitif 300</b>.</p>`) +
  sec('🎮 Mode', `<div class="rg"><div class="rt"><span class="rico">⚡</span><div><b>Casual & Ranked</b><small>Cari lawan 5 detik, kursi kosong diisi pemain lain/AI. Ranked: semua kartu aktif, 1 ronde, timer 30 dtk.</small></div></div><div class="rt"><span class="rico">🔑</span><div><b>Private Room</b><small>Main bareng teman pakai kode, atur peraturan sendiri.</small></div></div><div class="rt"><span class="rico">🤖</span><div><b>Vs AI</b><small>Latihan lawan komputer: Easy, Normal, Hard.</small></div></div><div class="rt"><span class="rico">🌪</span><div><b>Chaos Mode</b><small>Kartu Chaos +4 & Mystery jadi 2× lipat.</small></div></div></div>`);
})();
