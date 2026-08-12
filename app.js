/* ============================================================
   Noha Card Deck — app logic
   Structure:
     1.  Storage layer (device copy + Cloudflare shared sync) — to move
           somewhere else, re-implement Store / PhotoDB / Sync and nothing
           else; the UI never touches storage directly.
     2.  Audio (tiny WebAudio synth, mutable)
     3.  SVG helpers (category icons, mission stamp)
     4.  Screen router
     5.  Renderers: home, rules, categories, roulette, card, deck
     6.  Completion flow: confetti + celebration + photo prompt
     7.  Photo editor (drag / pinch / zoom crop into the frame)
     8.  Custom "New Mission" editor
     9.  Print completed cards
     10. Extras: share image, theme, reset, PWA
   ============================================================ */

'use strict';

/* ----------------------------------------------------------
   1. STORAGE
---------------------------------------------------------- */
const Store = {
  KEY: 'nohaDeck.v1',
  _cache: null,
  _default() {
    return {
      completed: {},   // id -> { date: ISO string, photo?: version }
      custom: {},      // id -> { num, title, steps[], notes }
      settings: { theme: 'auto', mute: false, rulesSeen: false },
      removed: [],     // ids deleted here, not yet applied to the shared deck
      rev: 0,          // last shared-deck revision this device has seen
      epoch: 0,        // which generation of the deck this is (Reset bumps it)
      dirty: false,    // has changes the server hasn't confirmed
      resetPending: false  // a Reset that still has to reach the server
    };
  },
  load() {
    if (this._cache) return this._cache;
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(this.KEY) || 'null'); } catch { /* corrupt */ }
    const st = Object.assign(this._default(), saved || {});
    /* settings gained keys over time — merge rather than replace wholesale */
    st.settings = Object.assign(this._default().settings, st.settings || {});
    if (!Array.isArray(st.removed)) st.removed = [];
    st.rev = Number(st.rev) || 0;
    st.epoch = Number(st.epoch) || 0;
    this._cache = st;
    return this._cache;
  },
  save(skipSync) {
    /* `dirty` is stored, not just held in memory: close the app before a
       push lands and the change must still be sent, not quietly dropped
       the next time we pull. */
    if (!skipSync) this._cache.dirty = true;
    try { localStorage.setItem(this.KEY, JSON.stringify(this._cache)); }
    catch (e) { toast('Storage full — photo may be too large'); }
    if (!skipSync) Sync.push();
  },
  /* Record a deletion so the shared deck drops it too. Without this a
     merge would simply hand the card back the next time we sync. */
  forget(id) {
    const st = this.load();
    if (!st.removed.includes(id)) st.removed.push(id);
  },
  reset() {
    this._cache = this._default();
    this.save(true);   // the caller pushes an explicit `replace`
  }
};

/* Photos live in IndexedDB (localStorage is too small for images). */
const PhotoDB = {
  _db: null,
  open() {
    if (this._db) return Promise.resolve(this._db);
    return new Promise((res, rej) => {
      const rq = indexedDB.open('nohaDeckPhotos', 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore('photos');
      rq.onsuccess = () => { this._db = rq.result; res(this._db); };
      rq.onerror = () => rej(rq.error);
    });
  },
  async put(id, blob) {
    const db = await this.open();
    return new Promise((res, rej) => {
      const tx = db.transaction('photos', 'readwrite');
      tx.objectStore('photos').put(blob, id);
      tx.oncomplete = res; tx.onerror = () => rej(tx.error);
    });
  },
  async get(id) {
    const db = await this.open();
    return new Promise((res) => {
      const rq = db.transaction('photos').objectStore('photos').get(id);
      rq.onsuccess = () => res(rq.result || null);
      rq.onerror = () => res(null);
    });
  },
  async del(id) {
    const db = await this.open();
    return new Promise((res) => {
      const tx = db.transaction('photos', 'readwrite');
      tx.objectStore('photos').delete(id);
      tx.oncomplete = res; tx.onerror = res;
    });
  },
  async clear() {
    const db = await this.open();
    return new Promise((res) => {
      const tx = db.transaction('photos', 'readwrite');
      tx.objectStore('photos').clear();
      tx.oncomplete = res; tx.onerror = res;
    });
  }
};

/* ----------------------------------------------------------
   SHARED-DECK SYNC (Cloudflare Pages Functions)

   Progress + photos live on Cloudflare so both phones opening the same
   link see the same deck. The server merges per card id and hands back
   the authoritative state, which this device adopts verbatim — so a
   mission completed while offline survives coming back online instead
   of being overwritten by whatever the other phone pushed meanwhile.
   `rev` is a server-side counter, so the two devices' clocks never
   need to agree. Reset sends an explicit `replace`.

   Sync is a bonus, never a requirement: every card, setting and photo
   is written to this device first, so the deck works with no network
   at all (and from file://, where sync is switched off entirely).
---------------------------------------------------------- */
const Sync = {
  on() { return location.protocol !== 'file:'; },
  _t: null,
  _flushing: false,

  /* Take the server's state as truth. Returns true if anything changed. */
  adopt(remote) {
    const st = Store.load();
    const before = JSON.stringify([st.completed, st.custom]);
    const newEpoch = Number(remote.epoch) || 0;
    /* Someone reset the deck. Our photos belong to the old one. */
    if (newEpoch > st.epoch) PhotoDB.clear();
    st.completed = remote.completed || {};
    st.custom = remote.custom || {};
    st.rev = Number(remote.rev) || 0;
    st.epoch = newEpoch;
    st.removed = [];          // the server applied them
    Store.save(true);         // never echo the server's own state back
    return JSON.stringify([st.completed, st.custom]) !== before;
  },

  async pull() {
    if (!this.on()) return;
    const local = Store.load();
    /* A reset that never reached the server has to go first, or the pull
       below would hand the deck we just cleared straight back. */
    if (local.resetPending) return this.push({ replace: true, immediate: true });
    /* Unsent local work? Push it — the server merges and answers with
       the combined deck, which is strictly better than pulling first. */
    if (local.dirty) return this.push({ immediate: true });
    try {
      const r = await fetch('/api/state', { cache: 'no-store' });
      if (!r.ok) return;
      const remote = await r.json();
      if (!remote || typeof remote !== 'object') return;
      const st = Store.load();
      if ((Number(remote.rev) || 0) <= st.rev) return;
      const before = st.completed;
      if (this.adopt(remote)) {
        dropStalePhotos(before, remote.completed || {});
        refreshScreen();
      }
    } catch { /* offline — local copy still works */ }
    finally { this.flushPhotos(); }
  },

  async _send(options = {}) {
    const st = Store.load();
    const r = await fetch('/api/state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        completed: st.completed,
        custom: st.custom,
        removed: st.removed,
        epoch: st.epoch,
        replace: !!options.replace
      })
    });
    if (!r.ok) throw new Error('sync failed');
    const merged = await r.json();
    st.dirty = false;
    if (options.replace) st.resetPending = false;
    if (this.adopt(merged)) refreshScreen();
    this.flushPhotos();
  },

  push(options = {}) {
    if (!this.on()) return Promise.resolve();
    clearTimeout(this._t);
    if (options.immediate) {
      return this._send(options).catch(() => { toast('Offline — will sync when connected'); });
    }
    return new Promise(resolve => {
      this._t = setTimeout(async () => {
        try { await this._send(options); }
        catch { toast('Offline — will sync when connected'); }
        resolve();
      }, 500);
    });
  },

  /* Photos are saved to the device immediately and uploaded when we can.
     Anything still marked pending is retried on every sync tick. */
  async flushPhotos() {
    if (!this.on() || this._flushing) return;
    const st = Store.load();
    const pending = Object.keys(st.completed).filter(id => st.completed[id].photoPending);
    if (!pending.length) return;
    this._flushing = true;
    let changed = false;
    for (const id of pending) {
      const blob = await PhotoDB.get(id);
      if (!blob) { delete st.completed[id].photoPending; changed = true; continue; }
      try {
        await this.putPhoto(id, blob);
        delete st.completed[id].photoPending;
        changed = true;
      } catch { /* still offline — leave it pending */ }
    }
    this._flushing = false;
    if (changed) Store.save();
  },

  async putPhoto(id, blob) {
    const r = await fetch(`/api/photos/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'image/jpeg' },
      body: blob
    });
    if (!r.ok) throw new Error('upload failed');
  },
  async deletePhoto(id) {
    try {
      await fetch(`/api/photos/${encodeURIComponent(id)}`, { method: 'DELETE' });
    } catch { /* fine — the card is gone locally either way */ }
  }
};

/* re-render whatever screen is open after a remote update */
function refreshScreen() {
  /* never yank a half-written new mission out from under the writer */
  if (document.getElementById('nmTitle')) return;
  if (currentScreen === 'categories') renderCategories();
  else if (currentScreen === 'deckview') renderDeck();
  else if (currentScreen === 'home') renderHome();
  else if (currentScreen === 'card' && currentCardId) openCard(currentCardId, cardReturnTo);
}

/* In-memory cache of photo object-URLs so frames render instantly */
const photoURLs = {};

function forgetPhotoURL(id) {
  if (photoURLs[id]) { try { URL.revokeObjectURL(photoURLs[id]); } catch {} delete photoURLs[id]; }
}

/* The device copy is the fast path; the API is how the *other* phone's
   photos reach this one. */
async function photoURL(id) {
  if (photoURLs[id]) return photoURLs[id];
  const blob = await PhotoDB.get(id);
  if (blob) {
    photoURLs[id] = URL.createObjectURL(blob);
    return photoURLs[id];
  }
  const rec = Store.load().completed[id];
  if (Sync.on() && rec && rec.photo) return `/api/photos/${encodeURIComponent(id)}?v=${rec.photo}`;
  return null;
}

/* Keep the photo on this device *and* in the shared deck. Saving locally
   first means a failed upload costs a retry, never the photo. */
async function savePhoto(id, blob) {
  await PhotoDB.put(id, blob);
  forgetPhotoURL(id);
  const rec = Store.load().completed[id];
  if (rec) {
    rec.photo = Date.now();               // version, for cache-busting
    if (Sync.on()) rec.photoPending = true;
    Store.save();
  }
  await Sync.flushPhotos();
}

/* The other phone replaced a photo — drop our stale copy so the new one loads. */
function dropStalePhotos(before, after) {
  Object.keys(after).forEach(id => {
    const was = before[id];
    if (was && was.photo && after[id].photo && was.photo !== after[id].photo) {
      forgetPhotoURL(id);
      PhotoDB.del(id);
    }
  });
}

/* delete a photo everywhere it lives */
async function deletePhoto(id) {
  await PhotoDB.del(id);
  forgetPhotoURL(id);
  const rec = Store.load().completed[id];
  if (rec) { delete rec.photo; delete rec.photoPending; }
  if (Sync.on()) await Sync.deletePhoto(id);
}

/* ----------------------------------------------------------
   Deck helpers — base cards + user-created missions
---------------------------------------------------------- */
function customCards() {
  const st = Store.load();
  return Object.entries(st.custom).map(([id, c]) => ({
    id, num: c.num, cat: 'newmissions', title: c.title,
    steps: c.steps, notes: c.notes, isCustom: true
  })).sort((a, b) => a.num - b.num);
}
function fullDeck() { return BASE_DECK.concat(customCards()); }
function cardById(id) { return fullDeck().find(c => c.id === id); }
function cardsInCat(cat) {
  return cat === 'newmissions' ? customCards() : BASE_DECK.filter(c => c.cat === cat);
}
function isDone(id) { return !!Store.load().completed[id]; }
function playableTotal() { return fullDeck().length; }
function doneCount() {
  const done = Store.load().completed;
  return fullDeck().filter(c => done[c.id]).length;
}
function nextCustomNum() {
  const used = customCards().map(c => c.num);
  for (const n of NEW_MISSION_SLOTS) if (!used.includes(n)) return n;
  return Math.max(60, ...used) + 1;
}

/* ----------------------------------------------------------
   2. AUDIO — tiny synth, no assets needed, mutable
---------------------------------------------------------- */
const Sfx = {
  ctx: null,
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  },
  play(fn) {
    if (Store.load().settings.mute) return;
    const ctx = this.ensure();
    if (ctx) fn(ctx);
  },
  tick() { // roulette tick
    this.play(ctx => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'square'; o.frequency.value = 900 + Math.random() * 300;
      g.gain.setValueAtTime(.05, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(.0001, ctx.currentTime + .05);
      o.connect(g).connect(ctx.destination);
      o.start(); o.stop(ctx.currentTime + .06);
    });
  },
  tap() {
    this.play(ctx => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = 520;
      g.gain.setValueAtTime(.08, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(.0001, ctx.currentTime + .12);
      o.connect(g).connect(ctx.destination);
      o.start(); o.stop(ctx.currentTime + .13);
    });
  },
  tada() { // completion arpeggio
    this.play(ctx => {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'triangle'; o.frequency.value = f;
        const t = ctx.currentTime + i * .12;
        g.gain.setValueAtTime(.0001, t);
        g.gain.exponentialRampToValueAtTime(.16, t + .02);
        g.gain.exponentialRampToValueAtTime(.0001, t + .5);
        o.connect(g).connect(ctx.destination);
        o.start(t); o.stop(t + .55);
      });
    });
  }
};

/* ----------------------------------------------------------
   3. SVG helpers
---------------------------------------------------------- */
const ICONS = {
  mountain: '<path d="M4 34 L16 12 L22 22 L27 14 L38 34 Z" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/><path d="M14 16 l2.5 -4 l2.5 4 z" fill="currentColor"/>',
  coins: '<g fill="none" stroke="currentColor" stroke-width="2.4"><ellipse cx="16" cy="12" rx="9" ry="4"/><path d="M7 12 v14 c0 2.2 4 4 9 4 s9-1.8 9-4 V12 M7 19 c0 2.2 4 4 9 4 s9-1.8 9-4"/><ellipse cx="29" cy="24" rx="8" ry="3.6"/><path d="M21 24 v6 c0 2 3.6 3.6 8 3.6 s8-1.6 8-3.6 v-6"/></g>',
  dumbbell: '<g fill="currentColor"><rect x="4" y="15" width="7" height="12" rx="2"/><rect x="31" y="15" width="7" height="12" rx="2"/><rect x="9" y="12" width="6" height="18" rx="2"/><rect x="27" y="12" width="6" height="18" rx="2"/><rect x="14" y="19" width="14" height="4" rx="1.6"/></g>',
  bolt: '<path d="M24 4 L12 24 h8 L16 38 L30 17 h-8 Z" fill="currentColor"/>',
  bowl: '<g fill="currentColor"><path d="M6 20 h30 a15 12 0 0 1 -12 12 h-6 a15 12 0 0 1 -12 -12 z"/><rect x="18" y="30" width="8" height="3" rx="1"/><path d="M14 18 L34 6 l1.6 2 L18 18 Z"/><path d="M18 18 L36 10 l1 2.2 L21 18 Z"/></g>',
  lens: '<g fill="none" stroke="currentColor" stroke-width="3"><circle cx="24" cy="24" r="9"/><circle cx="11" cy="10" r="2.6" fill="currentColor" stroke="none"/></g>',
  camera: '<g fill="none" stroke="currentColor" stroke-width="2.4"><rect x="4" y="12" width="40" height="28" rx="6"/><circle cx="24" cy="26" r="8"/><circle cx="38" cy="18" r="1.8" fill="currentColor" stroke="none"/><path d="M15 12 l3-5 h12 l3 5"/></g>'
};
function iconSVG(name, cls = '') {
  const vb = name === 'camera' ? '0 0 48 48' : '0 0 42 42';
  return `<svg class="${cls}" viewBox="${vb}" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}

/* Circular MISSION stamp, matching the printed cards */
function stampSVG(num, color) {
  const nn = String(num).padStart(2, '0');
  return `
  <svg class="mc-stamp" viewBox="0 0 100 100" aria-hidden="true">
    <defs><path id="arc${num}" d="M 18 62 A 34 34 0 0 1 82 62"/></defs>
    <circle cx="50" cy="50" r="46" fill="none" stroke="${color}" stroke-width="3.4"/>
    <circle cx="50" cy="50" r="38" fill="none" stroke="${color}" stroke-width="1.8"/>
    <text fill="${color}" font-family="Jost, sans-serif" font-weight="600" font-size="15" letter-spacing="2.5">
      <textPath href="#arc${num}" startOffset="6%">MISSION</textPath>
    </text>
    <text x="50" y="72" text-anchor="middle" fill="${color}" font-family="Oswald, sans-serif" font-weight="700" font-size="22">${nn}</text>
  </svg>`;
}

/* ----------------------------------------------------------
   4. ROUTER
---------------------------------------------------------- */
const screens = ['home', 'rules', 'categories', 'roulette', 'card', 'deckview'];
let currentScreen = 'home';
function show(id) {
  screens.forEach(s => document.getElementById(s).classList.toggle('active', s === id));
  currentScreen = id;
  window.scrollTo({ top: 0 });
  if (id === 'home') renderHome();
  if (id === 'categories') renderCategories();
  if (id === 'deckview') renderDeck();
}
document.querySelectorAll('[data-nav]').forEach(b =>
  b.addEventListener('click', () => { Sfx.tap(); show(b.dataset.nav); }));

/* ----------------------------------------------------------
   Utilities
---------------------------------------------------------- */
function esc(s) {
  return String(s).replace(/[&<>"']/g, m =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}
function fmtDate(iso) {
  return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}
let toastTimer;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}
function confirmBox(title, text) {
  return new Promise(res => {
    const m = document.getElementById('confirmModal');
    document.getElementById('confirmTitle').textContent = title;
    document.getElementById('confirmText').textContent = text;
    m.classList.add('open');
    const yes = document.getElementById('btnConfirmYes');
    const no = document.getElementById('btnConfirmNo');
    const done = v => { m.classList.remove('open'); yes.onclick = no.onclick = null; res(v); };
    yes.onclick = () => done(true);
    no.onclick = () => done(false);
  });
}

/* ----------------------------------------------------------
   5. RENDERERS
---------------------------------------------------------- */
function renderHome() {
  document.getElementById('ownersName').textContent = DECK_OWNERS;
  document.getElementById('deckDate').textContent = DECK_DATE;
  document.getElementById('homeProgress').textContent =
    `MISSIONS COMPLETED: ${doneCount()} / ${playableTotal()}`;
}

function renderRules() {
  document.getElementById('introOwners').textContent = DECK_OWNERS;
  document.getElementById('introDate').textContent = DECK_DATE;
  const wrap = document.getElementById('rulesList');
  wrap.innerHTML = RULES.map((r, i) => {
    const parts = r.split(', it becomes');
    const main = parts.length > 1 ? parts[0] + ',' : r;
    const sub = parts.length > 1 ? 'it becomes' + parts[1] : '';
    return `<div class="rule-row"><span class="n">${i + 1}</span>
      <span class="t">${esc(main)}${sub ? `<small>${esc(sub)}</small>` : ''}</span></div>`;
  }).join('');
}

function renderCategories() {
  const st = Store.load();
  const grid = document.getElementById('catGrid');
  grid.innerHTML = Object.values(CATEGORIES).map(cat => {
    const cards = cardsInCat(cat.key);
    const done = cards.filter(c => isDone(c.id)).length;
    const count = cat.key === 'newmissions'
      ? `${cards.length} made` : `${done}/${cards.length}`;
    return `<button class="cat-card" data-cat="${cat.key}"
      style="background:${cat.color};color:${cat.text}">
      ${iconSVG(cat.icon, 'icon')}
      <span class="name">${cat.name}</span>
      <span class="tag">${esc(cat.tagline)}</span>
      <span class="count">${count}</span>
    </button>`;
  }).join('');
  grid.querySelectorAll('.cat-card').forEach(b =>
    b.addEventListener('click', () => { Sfx.tap(); enterCategory(b.dataset.cat); }));

  const total = playableTotal(), done = doneCount();
  document.getElementById('progText').textContent = `COMPLETED ${done} / ${total} · REMAINING ${total - done}`;
  document.getElementById('progPct').textContent = total ? Math.round(done / total * 100) + '%' : '0%';
  document.getElementById('progFill').style.width = total ? (done / total * 100) + '%' : '0%';

  document.getElementById('btnSound').textContent = 'Sound: ' + (st.settings.mute ? 'off' : 'on');
  document.getElementById('btnTheme').textContent =
    document.documentElement.dataset.theme === 'dark' ? 'Light mode' : 'Dark mode';
}

function enterCategory(catKey) {
  if (catKey === 'newmissions') {
    const defined = customCards();
    const remaining = defined.filter(c => !isDone(c.id));
    if (!defined.length) { openNewMissionEditor(); return; }
    if (!remaining.length) { show('deckview'); setFilter('all'); toast('All your missions are done — write another!'); return; }
    startRoulette(catKey, remaining);
    return;
  }
  const cards = cardsInCat(catKey);
  const eligible = cards.filter(c => !isDone(c.id) || c.reusable);
  if (!eligible.length) {
    toast('All ' + CATEGORIES[catKey].name + ' missions completed! 🎉');
    return;
  }
  startRoulette(catKey, eligible);
}

/* ----------------------------------------------------------
   ROULETTE — shuffle animation → random pick → flip reveal
---------------------------------------------------------- */
let spinning = false;
function startRoulette(catKey, eligible) {
  const cat = CATEGORIES[catKey];
  show('roulette');
  document.getElementById('rouletteCat').textContent = cat.name;
  const stage = document.getElementById('rouletteStage');
  const flash = document.getElementById('spinFlash');
  const note = document.getElementById('spinNote');
  note.textContent = 'SHUFFLING THE DECK…';
  flash.textContent = '';

  /* build a small stack of card backs + main card */
  stage.innerHTML = '';
  for (let i = 2; i >= 0; i--) {
    const ghost = document.createElement('div');
    ghost.className = 'spin-card deck-ghost';
    ghost.style.transform = `translate(${(i + 1) * 8}px, ${(i + 1) * 8}px) rotate(${(i + 1) * 2.4}deg)`;
    ghost.innerHTML = cardBackFace();
    stage.appendChild(ghost);
  }
  const main = document.createElement('div');
  main.className = 'spin-card main';
  main.innerHTML = `<div class="face back">${cardBackInner()}</div><div class="face front" id="spinFront"></div>`;
  main.style.transition = 'transform .8s cubic-bezier(.2,.9,.3,1.1)';
  stage.appendChild(main);
  stage.classList.add('shuffling');

  /* the winner — equal chance among eligible */
  const winner = eligible[Math.floor(Math.random() * eligible.length)];

  /* flash titles at an accelerating→decelerating rhythm */
  spinning = true;
  const titles = shuffleArr(eligible.map(c => c.title));
  let i = 0, delay = 70;
  const totalMs = 2600 + Math.random() * 700;
  const t0 = performance.now();
  (function cycle() {
    if (!spinning || currentScreen !== 'roulette') return;
    flash.textContent = titles[i % titles.length];
    Sfx.tick();
    i++;
    const elapsed = performance.now() - t0;
    if (elapsed >= totalMs) { reveal(); return; }
    delay = 60 + Math.pow(elapsed / totalMs, 2.4) * 320; // decelerate
    setTimeout(cycle, delay);
  })();

  function reveal() {
    spinning = false;
    stage.classList.remove('shuffling');
    flash.textContent = '';
    note.textContent = 'YOUR MISSION…';
    /* put a mini preview on the front face, then flip */
    document.getElementById('spinFront').innerHTML = miniFront(winner);
    main.style.transform = 'rotateY(180deg)';
    Sfx.tada();
    /* if you hit Back during the reveal, stay where you went */
    setTimeout(() => {
      if (currentScreen === 'roulette') openCard(winner.id, 'categories');
    }, 1400);
  }
}
function shuffleArr(a) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function cardBackInner() {
  return `<svg viewBox="0 0 60 60" style="width:46px;margin-bottom:16px" aria-hidden="true">
      <path d="M30 6 L33.5 26.5 L54 30 L33.5 33.5 L30 54 L26.5 33.5 L6 30 L26.5 26.5 Z" fill="#EFE9DA"/></svg>
    <div class="mono">Let’s make<br>MORE<br>MEMORIES</div>
    <svg viewBox="0 0 80 80" style="width:44px;margin-top:16px" aria-hidden="true">
      <g fill="none" stroke="#CBA96D" stroke-width="2.6"><circle cx="40" cy="40" r="28"/>
      <ellipse cx="40" cy="40" rx="13" ry="28"/><path d="M12 40 H68 M15 27 H65 M15 53 H65"/></g></svg>`;
}
function cardBackFace() {
  return `<div class="face back" style="position:absolute;inset:0">${cardBackInner()}</div>`;
}
function miniFront(card) {
  const cat = CATEGORIES[card.cat];
  return `<div style="width:100%;text-align:left">
    <div style="display:flex;justify-content:space-between;font-family:var(--font-ui);font-weight:600;letter-spacing:.2em;font-size:11px">
      <span>${cat.name}</span><span>${String(card.num).padStart(2, '0')}</span></div>
    <div style="height:2px;background:var(--red);margin:6px 0 14px"></div>
    <div style="font-family:var(--font-display);font-weight:700;font-size:22px;line-height:1.15;text-transform:uppercase">${esc(card.title)}</div>
  </div>`;
}

/* ----------------------------------------------------------
   CARD VIEW
---------------------------------------------------------- */
let currentCardId = null;
let cardReturnTo = 'categories';

async function openCard(id, returnTo) {
  currentCardId = id;
  cardReturnTo = returnTo || 'categories';
  const card = cardById(id);
  if (!card) { show('categories'); return; }
  const cat = CATEGORIES[card.cat];
  const done = Store.load().completed[id];

  show('card');
  document.getElementById('cardScreenTitle').textContent = cat.name;
  document.getElementById('cardBack').onclick = () => { Sfx.tap(); show(cardReturnTo); };

  const url = done ? await photoURL(id) : null;

  const wrap = document.getElementById('missionWrap');
  wrap.innerHTML = `
  <div class="mission-card" id="missionCard">
    <div class="inner-line"></div>
    <div class="mc-head"><span>${cat.name}</span><span class="num">${String(card.num).padStart(2, '0')}</span></div>
    <div class="mc-rule"></div>
    <div class="mc-title">${esc(card.title)}</div>
    <div class="mc-steps">${card.steps.map(s => `<div class="mc-step">${esc(s)}</div>`).join('')}</div>
    ${card.notes ? `<div class="mc-steps" style="margin-top:-8px"><div class="mc-step" style="font-size:14px;color:var(--ink-soft)">${esc(card.notes)}</div></div>` : ''}
    <div class="frame" id="cardFrame" title="Add memory photo">
      <span class="corner tl"></span><span class="corner tr"></span>
      <span class="corner bl"></span><span class="corner br"></span>
      ${url
        ? `<img class="photo" src="${url}" alt="memory photo"><span class="edit-hint">Change</span>`
        : `<div class="placeholder">${iconSVG('camera')}<span>your photo goes here</span></div>`}
    </div>
    <div class="mc-footer">
      ${card.reusable ? '<span class="reusable-note">This card can be used more than once</span>' : '<span></span>'}
      ${stampSVG(card.num, cat.stamp)}
    </div>
    ${done ? `<div class="completed-date">✓ COMPLETED · ${fmtDate(done.date)}</div>` : ''}
  </div>`;

  document.getElementById('cardFrame').onclick = () => {
    Sfx.tap();
    if (!isDone(id)) { toast('Complete the mission first, then add the memory 📷'); return; }
    openPhotoSource();
  };

  const actions = document.getElementById('cardActions');
  actions.innerHTML = `
    <button class="btn btn-complete ${done ? 'done' : ''}" id="btnComplete">
      ${done ? '✓ Mission completed' : 'Complete Mission'}</button>
    <div class="row">
      ${done ? '<button class="btn" id="btnShare">Share as image</button>' : ''}
      ${card.isCustom ? '<button class="btn" id="btnEditCustom">Edit mission</button>' : ''}
      ${done ? '<button class="btn" id="btnUndo">Mark not done</button>' : ''}
    </div>`;

  document.getElementById('btnComplete').onclick = () => {
    if (isDone(id)) { openPhotoSource(); return; }
    completeMission(id);
  };
  const shareBtn = document.getElementById('btnShare');
  if (shareBtn) shareBtn.onclick = () => shareCard(id);
  const editBtn = document.getElementById('btnEditCustom');
  if (editBtn) editBtn.onclick = () => openNewMissionEditor(id);
  const undoBtn = document.getElementById('btnUndo');
  if (undoBtn) undoBtn.onclick = async () => {
    if (!(await confirmBox('Mark as not done?', 'The card returns to the roulette. The photo will be removed.'))) return;
    await deletePhoto(id);
    delete Store.load().completed[id];
    Store.forget(id);
    Store.save();
    openCard(id, cardReturnTo);
  };
}

/* ----------------------------------------------------------
   6. COMPLETION — confetti, sound, then photo prompt
---------------------------------------------------------- */
function completeMission(id) {
  const st = Store.load();
  st.completed[id] = { date: new Date().toISOString() };
  Store.save();
  celebrate();
  setTimeout(() => {
    openCard(id, cardReturnTo);
    setTimeout(openPhotoSource, 450);
  }, 2100);
}

function celebrate() {
  Sfx.tada();
  const ov = document.getElementById('celebrateOverlay');
  const subs = ['CORE MEMORY UNLOCKED', 'STORY COLLECTED', 'EVIDENCE TIME 📷', 'POOR DECISIONS = GOOD STORIES', 'THAT’S ONE FOR THE WALL'];
  document.getElementById('celebrateSub').textContent = subs[Math.floor(Math.random() * subs.length)];
  ov.classList.add('show');
  runConfetti(2200);
  if (navigator.vibrate) navigator.vibrate([60, 40, 120]);
  setTimeout(() => ov.classList.remove('show'), 2100);
}

/* lightweight canvas confetti */
function runConfetti(duration) {
  const cv = document.getElementById('confettiCanvas');
  const ctx = cv.getContext('2d');
  cv.width = innerWidth * devicePixelRatio;
  cv.height = innerHeight * devicePixelRatio;
  ctx.scale(devicePixelRatio, devicePixelRatio);
  cv.style.display = 'block';
  const colors = ['#C0392B', '#6F7D45', '#CBA96D', '#F2E092', '#C25B33', '#EFE9DA'];
  const parts = Array.from({ length: 160 }, () => ({
    x: Math.random() * innerWidth,
    y: -20 - Math.random() * innerHeight * .4,
    w: 6 + Math.random() * 7, h: 8 + Math.random() * 8,
    vx: -1.6 + Math.random() * 3.2,
    vy: 2.2 + Math.random() * 3.4,
    rot: Math.random() * Math.PI, vr: -.16 + Math.random() * .32,
    c: colors[Math.floor(Math.random() * colors.length)]
  }));
  const t0 = performance.now();
  (function frame(t) {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    parts.forEach(p => {
      p.x += p.vx; p.y += p.vy; p.vy += .045; p.rot += p.vr;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    });
    if (t - t0 < duration + 1200) requestAnimationFrame(frame);
    else { cv.style.display = 'none'; ctx.clearRect(0, 0, innerWidth, innerHeight); }
  })(t0);
}

/* ----------------------------------------------------------
   7. PHOTO — source picker + drag/zoom editor
---------------------------------------------------------- */
const FRAME_W = 1000, FRAME_H = 700; // exported crop, 10:7 like the printed frame
const srcModal = document.getElementById('photoSourceModal');
const edModal = document.getElementById('editorModal');
const fileCamera = document.getElementById('fileCamera');
const fileGallery = document.getElementById('fileGallery');

function openPhotoSource() { srcModal.classList.add('open'); }
document.getElementById('btnPhotoCancel').onclick = () => srcModal.classList.remove('open');
document.getElementById('btnCamera').onclick = () => { fileCamera.value = ''; fileCamera.click(); };
document.getElementById('btnGallery').onclick = () => { fileGallery.value = ''; fileGallery.click(); };
fileCamera.onchange = () => handleFile(fileCamera.files[0]);
fileGallery.onchange = () => handleFile(fileGallery.files[0]);

const editor = { img: null, scale: 1, minScale: 1, x: 0, y: 0 };

function handleFile(file) {
  if (!file) return;
  srcModal.classList.remove('open');
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => { URL.revokeObjectURL(url); openEditor(img); };
  img.onerror = () => { URL.revokeObjectURL(url); toast('Could not read that image'); };
  img.src = url;
}

const edCanvas = document.getElementById('editorCanvas');
const edCtx = edCanvas.getContext('2d');
edCanvas.width = FRAME_W; edCanvas.height = FRAME_H;

function openEditor(img) {
  editor.img = img;
  editor.minScale = Math.max(FRAME_W / img.width, FRAME_H / img.height);
  editor.scale = editor.minScale;
  editor.x = (FRAME_W - img.width * editor.scale) / 2;
  editor.y = (FRAME_H - img.height * editor.scale) / 2;
  const slider = document.getElementById('zoomSlider');
  slider.min = editor.minScale;
  slider.max = editor.minScale * 3;
  slider.step = editor.minScale / 100;
  slider.value = editor.scale;
  edModal.classList.add('open');
  drawEditor();
}
function clampEditor() {
  const w = editor.img.width * editor.scale, h = editor.img.height * editor.scale;
  editor.x = Math.min(0, Math.max(FRAME_W - w, editor.x));
  editor.y = Math.min(0, Math.max(FRAME_H - h, editor.y));
}
function drawEditor() {
  if (!editor.img) return;
  clampEditor();
  edCtx.fillStyle = '#DDD5C0';
  edCtx.fillRect(0, 0, FRAME_W, FRAME_H);
  edCtx.drawImage(editor.img, editor.x, editor.y,
    editor.img.width * editor.scale, editor.img.height * editor.scale);
}

/* pointer drag + pinch */
const pointers = new Map();
let pinchStart = null;
const stageEl = document.getElementById('editorStage');
stageEl.addEventListener('pointerdown', e => {
  stageEl.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinchStart = { dist: Math.hypot(a.x - b.x, a.y - b.y), scale: editor.scale };
  }
});
stageEl.addEventListener('pointermove', e => {
  if (!pointers.has(e.pointerId) || !editor.img) return;
  const prev = pointers.get(e.pointerId);
  const rect = stageEl.getBoundingClientRect();
  const k = FRAME_W / rect.width; // css px -> canvas px
  if (pointers.size === 1) {
    editor.x += (e.clientX - prev.x) * k;
    editor.y += (e.clientY - prev.y) * k;
    drawEditor();
  }
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2 && pinchStart) {
    const [a, b] = [...pointers.values()];
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    setZoom(pinchStart.scale * (dist / pinchStart.dist));
  }
});
['pointerup', 'pointercancel'].forEach(ev =>
  stageEl.addEventListener(ev, e => { pointers.delete(e.pointerId); if (pointers.size < 2) pinchStart = null; }));

document.getElementById('zoomSlider').addEventListener('input', e => setZoom(parseFloat(e.target.value)));
function setZoom(s) {
  if (!editor.img) return;
  s = Math.max(editor.minScale, Math.min(editor.minScale * 3, s));
  /* zoom around the frame centre */
  const cx = FRAME_W / 2, cy = FRAME_H / 2;
  editor.x = cx - (cx - editor.x) * (s / editor.scale);
  editor.y = cy - (cy - editor.y) * (s / editor.scale);
  editor.scale = s;
  document.getElementById('zoomSlider').value = s;
  drawEditor();
}

document.getElementById('btnEditorCancel').onclick = () => { edModal.classList.remove('open'); editor.img = null; };
document.getElementById('btnEditorSave').onclick = async () => {
  if (!editor.img || !currentCardId) return;
  drawEditor();
  edCanvas.toBlob(async blob => {
    if (!blob) { toast('Could not save photo'); return; }
    const id = currentCardId;
    try {
      await savePhoto(id, blob);
    } catch (e) {
      toast('Could not save that photo');
      return;
    }
    edModal.classList.remove('open');
    editor.img = null;
    toast(Store.load().completed[id] && Store.load().completed[id].photoPending
      ? 'Memory saved 🖼 — sharing when you\'re back online'
      : 'Memory saved 🖼');
    openCard(id, cardReturnTo);
  }, 'image/jpeg', .85);
};

/* ----------------------------------------------------------
   8. NEW MISSION editor (blank cards 57+)
---------------------------------------------------------- */
function openNewMissionEditor(editId) {
  const st = Store.load();
  const existing = editId ? st.custom[editId] : null;
  const num = existing ? existing.num : nextCustomNum();
  currentCardId = editId || null;
  cardReturnTo = currentScreen === 'card' ? cardReturnTo : currentScreen;

  show('card');
  document.getElementById('cardScreenTitle').textContent = 'NEW MISSIONS';
  document.getElementById('cardBack').onclick = () => { Sfx.tap(); show('categories'); };

  const wrap = document.getElementById('missionWrap');
  wrap.innerHTML = `
  <div class="mission-card">
    <div class="inner-line"></div>
    <div class="mc-head"><span>NEW MISSIONS</span><span class="num">${String(num).padStart(2, '0')}</span></div>
    <div class="mc-rule"></div>
    <div class="field-label">Mission title</div>
    <div style="margin:0 8px"><input class="mc-input title-input" id="nmTitle" maxlength="60"
      placeholder="MISSION TITLE." value="${existing ? esc(existing.title) : ''}"></div>
    <div class="field-label">Steps — one per line</div>
    <div style="margin:0 8px"><textarea class="mc-textarea steps-input" id="nmSteps"
      placeholder="Step one&#10;Step two&#10;Step three">${existing ? esc(existing.steps.join('\n')) : ''}</textarea></div>
    <div class="field-label">Notes (optional)</div>
    <div style="margin:0 8px 6px"><textarea class="mc-textarea notes-input" id="nmNotes"
      placeholder="anything else…">${existing && existing.notes ? esc(existing.notes) : ''}</textarea></div>
    <div class="frame" id="nmFrame" title="Memory photo">
      <span class="corner tl"></span><span class="corner tr"></span>
      <span class="corner bl"></span><span class="corner br"></span>
      <div class="placeholder">${iconSVG('camera')}<span>your photo goes here</span></div>
    </div>
    <div class="mc-footer"><span></span>${stampSVG(num, CATEGORIES.newmissions.stamp)}</div>
  </div>`;
  document.getElementById('nmFrame').onclick = () =>
    toast('Save the mission, complete it, then add the memory 📷');

  const actions = document.getElementById('cardActions');
  actions.innerHTML = `
    <button class="btn btn-complete" id="btnSaveMission">Save mission</button>
    <div class="row">
      ${existing ? '<button class="btn" id="btnDeleteMission">Delete mission</button>' : ''}
      <button class="btn" id="btnCancelMission">Cancel</button>
    </div>`;

  document.getElementById('btnSaveMission').onclick = () => {
    const title = document.getElementById('nmTitle').value.trim();
    const steps = document.getElementById('nmSteps').value.split('\n').map(s => s.trim()).filter(Boolean);
    const notes = document.getElementById('nmNotes').value.trim();
    if (!title) { toast('Give your mission a title'); return; }
    const id = editId || ('c' + num);
    st.custom[id] = { num, title: title.toUpperCase(), steps, notes };
    Store.save();
    Sfx.tada();
    toast('Mission added to the deck ✍️');
    openCard(id, 'categories');
  };
  document.getElementById('btnCancelMission').onclick = () =>
    show(editId ? 'card' : 'categories') || (editId && openCard(editId, cardReturnTo));
  const del = document.getElementById('btnDeleteMission');
  if (del) del.onclick = async () => {
    if (!(await confirmBox('Delete this mission?', 'It will be removed from the deck, along with its photo.'))) return;
    await deletePhoto(editId);
    delete st.custom[editId];
    delete st.completed[editId];
    Store.forget(editId);
    Store.save();
    show('categories');
  };
}

/* ----------------------------------------------------------
   DECK BROWSER — filter all / completed / remaining
---------------------------------------------------------- */
let deckFilter = 'all';
function setFilter(f) {
  deckFilter = f;
  document.querySelectorAll('#filterTabs .btn').forEach(b =>
    b.classList.toggle('on', b.dataset.filter === f));
  renderDeck();
}
document.querySelectorAll('#filterTabs .btn').forEach(b =>
  b.addEventListener('click', () => { Sfx.tap(); setFilter(b.dataset.filter); }));

async function renderDeck() {
  const grid = document.getElementById('miniGrid');
  const empty = document.getElementById('deckEmpty');
  let cards = fullDeck();
  if (deckFilter === 'done') cards = cards.filter(c => isDone(c.id));
  if (deckFilter === 'todo') cards = cards.filter(c => !isDone(c.id));

  const cells = await Promise.all(cards.map(async c => {
    const cat = CATEGORIES[c.cat];
    const done = Store.load().completed[c.id];
    const url = done ? await photoURL(c.id) : null;
    return `<button class="mini-card" data-id="${c.id}">
      <span class="cat"><span>${cat.name}</span><b>${String(c.num).padStart(2, '0')}</b></span>
      <span class="rule"></span>
      <span class="t">${esc(c.title)}</span>
      ${done ? `<span class="done-badge">✓ ${fmtDate(done.date)}</span>` : ''}
      ${url ? `<span class="thumb"><img src="${url}" alt=""></span>` : ''}
    </button>`;
  }));

  const addTile = (deckFilter !== 'done')
    ? `<button class="mini-card add-new" id="tileAddNew"><span class="plus">+</span><span>New mission</span></button>` : '';
  grid.innerHTML = cells.join('') + addTile;
  empty.style.display = cards.length ? 'none' : 'block';
  empty.textContent = deckFilter === 'done'
    ? 'NO COMPLETED MISSIONS YET. YALLA!' : 'NOTHING HERE.';

  grid.querySelectorAll('.mini-card[data-id]').forEach(b =>
    b.addEventListener('click', () => { Sfx.tap(); openCard(b.dataset.id, 'deckview'); }));
  const addBtn = document.getElementById('tileAddNew');
  if (addBtn) addBtn.addEventListener('click', () => { Sfx.tap(); openNewMissionEditor(); });
}

/* ----------------------------------------------------------
   9. PRINT — completed cards only, photo + date preserved
---------------------------------------------------------- */
async function printCompleted() {
  const done = fullDeck().filter(c => isDone(c.id));
  if (!done.length) { toast('No completed missions to print yet'); return; }
  const area = document.getElementById('printArea');
  const cardsHTML = await Promise.all(done.map(async c => {
    const cat = CATEGORIES[c.cat];
    const rec = Store.load().completed[c.id];
    const url = await photoURL(c.id);
    return `<div class="print-card">
      <div class="inner-line"></div>
      <div class="mc-head" style="font-family:'Jost',sans-serif;display:flex;justify-content:space-between"><span>${cat.name}</span><span>${String(c.num).padStart(2, '0')}</span></div>
      <div class="mc-rule"></div>
      <div class="mc-title" style="font-family:'Oswald',sans-serif;font-weight:700;text-transform:uppercase">${esc(c.title)}</div>
      <div>${c.steps.map(s => `<div class="mc-step" style="font-family:'Comic Neue',cursive;font-weight:700">* ${esc(s)}</div>`).join('')}</div>
      <div class="p-frame">${url ? `<img src="${url}">` : ''}</div>
      <div class="p-date">✓ COMPLETED · ${fmtDate(rec.date)}</div>
      ${stampSVG(c.num, cat.stamp)}
    </div>`;
  }));
  area.innerHTML = `<div class="print-grid">${cardsHTML.join('')}</div>`;
  /* give images a beat to decode, then print */
  setTimeout(() => window.print(), 350);
}
document.getElementById('btnPrint').addEventListener('click', printCompleted);

/* ----------------------------------------------------------
   10. SHARE completed card as an image
---------------------------------------------------------- */
async function shareCard(id) {
  const card = cardById(id);
  const cat = CATEGORIES[card.cat];
  const rec = Store.load().completed[id];
  const W = 900, H = 1260;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const x = cv.getContext('2d');

  // paper
  x.fillStyle = '#EFE9DA'; roundRect(x, 0, 0, W, H, 40); x.fill();
  x.strokeStyle = '#232018'; x.lineWidth = 4;
  roundRect(x, 28, 28, W - 56, H - 56, 26); x.stroke();

  // header
  x.fillStyle = '#232018';
  x.font = '600 34px Jost, sans-serif';
  x.textBaseline = 'alphabetic';
  drawSpaced(x, cat.name, 70, 110, 8);
  x.font = '700 40px Oswald, sans-serif';
  x.textAlign = 'right';
  x.fillText(String(card.num).padStart(2, '0'), W - 70, 112);
  x.textAlign = 'left';
  x.fillStyle = '#C0392B'; x.fillRect(70, 132, W - 140, 6);

  // title (wrapped)
  x.fillStyle = '#232018';
  x.font = '700 64px Oswald, sans-serif';
  let y = wrapText(x, card.title, 70, 220, W - 140, 72);

  // steps
  x.font = '700 34px "Comic Neue", cursive';
  card.steps.forEach(s => { y = wrapText(x, '* ' + s, 70, y + 14, W - 140, 44); });

  // photo frame
  const fy = Math.max(y + 30, 560), fh = 460;
  x.setLineDash([14, 10]);
  x.strokeStyle = '#232018'; x.lineWidth = 4;
  x.strokeRect(70, fy, W - 140, fh);
  x.setLineDash([]);
  const url = await photoURL(id);
  if (url) {
    const img = await loadImage(url);
    x.save(); x.beginPath(); x.rect(72, fy + 2, W - 144, fh - 4); x.clip();
    coverImage(x, img, 72, fy + 2, W - 144, fh - 4);
    x.restore();
  }
  // corners
  x.fillStyle = '#2E2A21';
  cornerTri(x, 70, fy, 44, 'tl'); cornerTri(x, W - 70, fy, 44, 'tr');
  cornerTri(x, 70, fy + fh, 44, 'bl'); cornerTri(x, W - 70, fy + fh, 44, 'br');

  // date + stamp
  x.fillStyle = '#C0392B';
  x.font = '26px "Special Elite", monospace';
  x.fillText('✓ COMPLETED · ' + fmtDate(rec.date), 70, fy + fh + 60);
  drawStampCanvas(x, W - 160, fy + fh + 30, 95, card.num, cat.stamp);

  cv.toBlob(async blob => {
    const file = new File([blob], `mission-${card.num}.png`, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: card.title }); return; } catch (e) { /* cancelled */ }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast('Image downloaded');
  }, 'image/png');
}
function roundRect(x, a, b, w, h, r) {
  x.beginPath();
  x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r);
  x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath();
}
function drawSpaced(x, text, a, b, sp) {
  let cx = a;
  for (const ch of text) { x.fillText(ch, cx, b); cx += x.measureText(ch).width + sp; }
}
function wrapText(x, text, a, b, maxW, lh) {
  const words = text.split(' ');
  let line = '', y = b;
  words.forEach(w => {
    const t = line ? line + ' ' + w : w;
    if (x.measureText(t).width > maxW && line) { x.fillText(line, a, y); line = w; y += lh; }
    else line = t;
  });
  if (line) { x.fillText(line, a, y); y += lh; }
  return y;
}
function cornerTri(x, a, b, s, pos) {
  x.beginPath();
  if (pos === 'tl') { x.moveTo(a, b); x.lineTo(a + s, b); x.lineTo(a, b + s); }
  if (pos === 'tr') { x.moveTo(a, b); x.lineTo(a - s, b); x.lineTo(a, b + s); }
  if (pos === 'bl') { x.moveTo(a, b); x.lineTo(a + s, b); x.lineTo(a, b - s); }
  if (pos === 'br') { x.moveTo(a, b); x.lineTo(a - s, b); x.lineTo(a, b - s); }
  x.closePath(); x.fill();
}
function drawStampCanvas(x, cx, cy, r, num, color) {
  x.save(); x.translate(cx, cy); x.rotate(-.14);
  x.strokeStyle = color; x.lineWidth = 5;
  x.beginPath(); x.arc(0, 0, r, 0, Math.PI * 2); x.stroke();
  x.lineWidth = 2.6;
  x.beginPath(); x.arc(0, 0, r - 16, 0, Math.PI * 2); x.stroke();
  x.fillStyle = color;
  x.font = '600 26px Jost, sans-serif'; x.textAlign = 'center';
  // arc text
  const word = 'MISSION';
  const arcR = r - 38;
  const total = 1.9;
  for (let i = 0; i < word.length; i++) {
    const ang = -total / 2 + total * (i / (word.length - 1)) - Math.PI / 2;
    x.save(); x.rotate(ang + Math.PI / 2); x.translate(0, -arcR - 12); x.fillText(word[i], 0, 0); x.restore();
  }
  x.font = '700 40px Oswald, sans-serif';
  x.fillText(String(num).padStart(2, '0'), 0, 42);
  x.restore(); x.textAlign = 'left';
}
function loadImage(src) {
  return new Promise((res, rej) => {
    const i = new Image();
    i.crossOrigin = 'anonymous'; // needed to draw cloud photos onto canvas
    i.onload = () => res(i); i.onerror = rej; i.src = src;
  });
}
function coverImage(x, img, dx, dy, dw, dh) {
  const s = Math.max(dw / img.width, dh / img.height);
  const w = img.width * s, h = img.height * s;
  x.drawImage(img, dx + (dw - w) / 2, dy + (dh - h) / 2, w, h);
}

/* ----------------------------------------------------------
   Extras: surprise, theme, sound, reset, dares
---------------------------------------------------------- */
document.getElementById('btnSurprise').addEventListener('click', () => {
  Sfx.tap();
  /* pick a category weighted by its remaining cards, then spin */
  const pool = [];
  Object.keys(CATEGORIES).forEach(k => {
    if (k === 'newmissions') {
      customCards().filter(c => !isDone(c.id)).forEach(() => pool.push(k));
    } else {
      cardsInCat(k).filter(c => !isDone(c.id) || c.reusable).forEach(() => pool.push(k));
    }
  });
  if (!pool.length) { toast('Every single mission is complete. Legends. 🏆'); return; }
  enterCategory(pool[Math.floor(Math.random() * pool.length)]);
});

document.getElementById('btnTheme').addEventListener('click', () => {
  Sfx.tap();
  const html = document.documentElement;
  const next = html.dataset.theme === 'dark' ? 'light' : 'dark';
  html.dataset.theme = next;
  Store.load().settings.theme = next;
  Store.save(true);
  renderCategories();
});

document.getElementById('btnSound').addEventListener('click', () => {
  const st = Store.load();
  st.settings.mute = !st.settings.mute;
  Store.save(true);
  renderCategories();
  if (!st.settings.mute) Sfx.tap();
});

document.getElementById('btnReset').addEventListener('click', async () => {
  if (!(await confirmBox('Reset all progress?', 'Completed cards, photos and custom missions will be erased. This cannot be undone.'))) return;
  const oldIds = Object.keys(Store.load().completed);
  const theme = Store.load().settings.theme;
  const mute = Store.load().settings.mute;
  const epoch = Store.load().epoch;
  Store.reset();
  /* keep the preferences a reset isn't about */
  Object.assign(Store.load().settings, { theme, mute, rulesSeen: true });
  /* Remember the reset until the server confirms it. Otherwise a failed
     upload leaves the old deck live and the next pull restores it. */
  Store.load().epoch = epoch;
  Store.load().resetPending = true;
  Store.save(true);
  await PhotoDB.clear();
  Object.keys(photoURLs).forEach(forgetPhotoURL);
  show('home');
  /* `replace` wipes the shared deck and retires every other copy of it */
  await Sync.push({ replace: true, immediate: true });
  if (Sync.on()) await Promise.all(oldIds.map(id => Sync.deletePhoto(id)));
  toast(Store.load().resetPending
    ? 'Deck cleared here — the shared deck clears when you’re back online'
    : 'Fresh deck. Let’s go again 🔄');
});

document.getElementById('btnDares').addEventListener('click', () => {
  Sfx.tap();
  const dare = DARES[Math.floor(Math.random() * DARES.length)];
  toast('🎯 RANDOM DARE: ' + dare);
});

/* Start button: rules first time, categories afterwards */
document.getElementById('btnStart').addEventListener('click', () => {
  Sfx.tap();
  const st = Store.load();
  if (!st.settings.rulesSeen) { show('rules'); return; }
  show('categories');
});
document.getElementById('btnRulesGo').addEventListener('click', () => {
  Sfx.tada();
  const st = Store.load();
  st.settings.rulesSeen = true;
  Store.save(true);
  show('categories');
});

/* ----------------------------------------------------------
   Init + PWA
---------------------------------------------------------- */
(function init() {
  const st = Store.load();
  /* 'auto' follows the phone, so the button label always matches what you see */
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const theme = st.settings.theme === 'auto' ? (prefersDark ? 'dark' : 'light') : st.settings.theme;
  document.documentElement.dataset.theme = theme;
  renderRules();
  renderHome();
  show('home');
  /* shared-deck sync: pull on open, on return to the app, and every 45s */
  Sync.pull();
  window.addEventListener('focus', () => Sync.pull());
  window.addEventListener('online', () => Sync.pull());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) Sync.pull(); });
  setInterval(() => { if (!document.hidden) Sync.pull(); }, 45000);
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    const swUrl = 'sw.js?v=5';
    navigator.serviceWorker.getRegistrations()
      .then(regs => Promise.all(regs
        .filter(reg => !reg.active || !reg.active.scriptURL.includes(swUrl))
        .map(reg => reg.unregister())))
      .then(() => navigator.serviceWorker.register(swUrl))
      .catch(() => {});
  }
})();

