/* =========================================================
   THE FINALS TOOLBOX — app logic (vanilla JS, no build step)
   ========================================================= */
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const Cap = window.Capacitor;
  const Plugins = (Cap && Cap.Plugins) || {};
  const isNative = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (id, cls = '') => `<svg class="ic ${cls}"><use href="#${id}"/></svg>`;

  /* ---------------- storage ---------------- */
  const KEYS = { strats: 'tf.strategies.v1', settings: 'tf.settings.v1', steal: 'tf.steal.v1', draft: 'tf.draft.v1', matches: 'tf.matches.v1' };
  const Store = {
    get(k, def) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch (e) { return def; } },
    set(k, v) {
      const s = JSON.stringify(v);
      try { localStorage.setItem(k, s); } catch (e) { toast('Storage is full!'); }
      if (isNative && Plugins.Preferences) Plugins.Preferences.set({ key: k, value: s }).catch(() => {});
    },
    del(k) {
      localStorage.removeItem(k);
      if (isNative && Plugins.Preferences) Plugins.Preferences.remove({ key: k }).catch(() => {});
    },
    // On native builds, Preferences (SharedPreferences) is a durable mirror of localStorage.
    async restoreNative() {
      if (!isNative || !Plugins.Preferences) return;
      for (const k of Object.values(KEYS)) {
        if (localStorage.getItem(k) != null) continue;
        try { const r = await Plugins.Preferences.get({ key: k }); if (r && r.value) localStorage.setItem(k, r.value); } catch (e) {}
      }
    }
  };

  const DEFAULT_VISION = { provider: 'gemini', apiKey: '', model: 'gemini-2.5-flash', customUrl: '', playerName: '' };
  const DEFAULT_SETTINGS = { haptics: true, reduceMotion: false, compatInput: false, volume: 1, stealTarget: 6, perfectWindow: 0.05, matchFolded: false, vision: Object.assign({}, DEFAULT_VISION) };
  let S = Object.assign({}, DEFAULT_SETTINGS);
  let strats = [];
  let matches = [];
  let stealStats = { attempts: 0, perfects: 0, best: null, sumAbs: 0, history: [] };
  const saveSettings = () => Store.set(KEYS.settings, S);
  const saveStrats = () => Store.set(KEYS.strats, strats);
  const saveMatches = () => Store.set(KEYS.matches, matches);
  const saveSteal = () => Store.set(KEYS.steal, stealStats);

  /* ---------------- haptics ---------------- */
  const Haptic = {
    nat() { return isNative && Plugins.Haptics ? Plugins.Haptics : null; },
    vib(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) {} },
    impact(style, ms) {
      if (!S.haptics) return;
      const h = this.nat();
      if (h) h.impact({ style }).catch(() => this.vib(ms)); else this.vib(ms);
    },
    tap() { this.impact('LIGHT', 10); },
    medium() { this.impact('MEDIUM', 24); },
    heavy() { this.impact('HEAVY', 45); },
    long(ms = 500) {
      if (!S.haptics) return;
      const h = this.nat();
      if (h) h.vibrate({ duration: ms }).catch(() => this.vib(ms)); else this.vib(ms);
    },
    pattern(p) {
      if (!S.haptics) return;
      const h = this.nat();
      if (!h) return this.vib(p);
      let t = 0;
      p.forEach((d, i) => { if (i % 2 === 0) setTimeout(() => h.vibrate({ duration: d }).catch(() => {}), t); t += d; });
    },
    // Continuous "rumble" that matches the cashbox shake. level() returns 0..1 (intensity ramps up).
    _rumble: null,
    rumbleStart(level) {
      this.rumbleStop();
      if (!S.haptics) return;
      const h = this.nat();
      const lv = () => Math.min(1, Math.max(0, level ? level() : 0.3));
      if (h) {
        // native: rapid short pulses (~ matches the 0.12s shake cycle)
        const tick = () => { const l = lv(); h.vibrate({ duration: Math.round(40 + l * 50) }).catch(() => {}); };
        tick();
        this._rumble = setInterval(tick, 90);
      } else {
        // web: re-issue a pulse train every 600ms (pulses get longer & tighter as intensity grows)
        const tick = () => {
          const l = lv(); const on = Math.round(28 + l * 34), off = Math.round(32 - l * 18);
          const p = []; for (let i = 0; i < 10; i++) p.push(on, off);
          this.vib(p);
        };
        tick();
        this._rumble = setInterval(tick, 600);
      }
    },
    rumbleStop() {
      if (this._rumble) { clearInterval(this._rumble); this._rumble = null; }
      this.vib(0);
    }
  };

  /* ---------------- audio (embedded, offline) ---------------- */
  function b64ToBuf(b64) {
    const bin = atob(b64); const len = bin.length; const u8 = new Uint8Array(len);
    for (let i = 0; i < len; i++) u8[i] = bin.charCodeAt(i);
    return u8.buffer;
  }
  const Sfx = {
    ctx: null, master: null, buf: null, el: null, blobUrl: null, cur: null, started: false,
    init() {
      if (this.started) return;
      this.started = true;
      const raw = b64ToBuf(window.TF_MEDIA.steal);
      try {
        this.blobUrl = URL.createObjectURL(new Blob([raw], { type: window.TF_MEDIA.stealMime }));
        this.el = new Audio(this.blobUrl);
      } catch (e) {
        this.el = new Audio('data:' + window.TF_MEDIA.stealMime + ';base64,' + window.TF_MEDIA.steal);
      }
      this.el.loop = true; this.el.preload = 'auto'; this.el.volume = S.volume;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        try {
          this.ctx = new AC();
          this.master = this.ctx.createGain();
          this.master.gain.value = S.volume;
          this.master.connect(this.ctx.destination);
          const copy = raw.slice(0);
          const done = (b) => { this.buf = b; };
          const fail = () => { this.buf = null; };
          const p = this.ctx.decodeAudioData(copy, done, fail);
          if (p && p.then) p.then(done, fail);
        } catch (e) { this.buf = null; }
      }
    },
    unlock() {
      this.init();
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    },
    play() {
      this.stop(true);
      this.init();
      if (this.buf && this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        const src = this.ctx.createBufferSource();
        const g = this.ctx.createGain();
        src.buffer = this.buf; src.loop = true;
        src.connect(g); g.connect(this.master);
        src.start();
        this.cur = { src, g };
      } else if (this.el) {
        this.el.currentTime = 0; this.el.volume = S.volume;
        this.el.play().catch(() => {});
      }
    },
    stop(immediate) {
      if (this.cur) {
        const { src, g } = this.cur; this.cur = null;
        try {
          if (immediate) src.stop();
          else { const t = this.ctx.currentTime; g.gain.setValueAtTime(1, t); g.gain.linearRampToValueAtTime(0, t + 0.08); src.stop(t + 0.1); }
        } catch (e) {}
      }
      if (this.el && !this.el.paused) { this.el.pause(); try { this.el.currentTime = 0; } catch (e) {} }
    },
    setVolume(v) { if (this.master) this.master.gain.value = v; if (this.el) this.el.volume = v; }
  };

  /* ---------------- toast / modal ---------------- */
  let toastTimer;
  function toast(msg, ic = 'i-check') {
    const t = $('#toast');
    $('#toastText').textContent = msg;
    $('use', t).setAttribute('href', '#' + ic);
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2000);
  }

  let modalResolve = null;
  function modal({ title, text = '', input = false, value = '', placeholder = '', buttons = [] }) {
    const m = $('#modal');
    $('#modalTitle').textContent = title;
    $('#modalText').textContent = text;
    $('#modalText').classList.toggle('hidden', !text);
    const ta = $('#modalInput');
    ta.classList.toggle('hidden', !input);
    ta.value = value; ta.placeholder = placeholder;
    const acts = $('#modalActions');
    acts.innerHTML = '';
    buttons.forEach((b) => {
      const el = document.createElement('button');
      el.className = 'btn ' + (b.cls || '');
      el.textContent = b.label;
      el.addEventListener('click', () => {
        if (b.keepOpen) { b.onClick && b.onClick(ta.value, el); return; }
        closeModal(b.value === 'input' ? ta.value : b.value);
      });
      acts.appendChild(el);
    });
    m.classList.add('open');
    return new Promise((res) => { modalResolve = res; });
  }
  function closeModal(v = null) {
    $('#modal').classList.remove('open');
    const r = modalResolve; modalResolve = null;
    if (r) r(v);
  }
  const isModalOpen = () => $('#modal').classList.contains('open');
  $('#modalBackdrop').addEventListener('click', () => closeModal(null));
  const confirmBox = (title, text, okLabel = 'Delete', okCls = 'red') =>
    modal({ title, text, buttons: [{ label: 'Cancel', cls: 'plain', value: false }, { label: okLabel, cls: okCls, value: true }] });

  /* ---------------- ripple + global tap haptics ---------------- */
  document.addEventListener('pointerdown', (e) => {
    const host = e.target.closest('.tool-btn, .quick, .type-btn, .btn, .big-btn.loop, .opt-row, .chip-btn, .match-fold-bar, .match-more-btn');
    if (!host) return;
    const r = host.getBoundingClientRect();
    const size = Math.max(r.width, r.height);
    const sp = document.createElement('span');
    sp.className = 'ripple';
    sp.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - r.left - size / 2}px;top:${e.clientY - r.top - size / 2}px`;
    host.appendChild(sp);
    setTimeout(() => sp.remove(), 600);
  });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b && !b.hasAttribute('data-noh')) Haptic.tap();
    Sfx.unlock();
  }, true);
  ['touchend', 'pointerup', 'keydown'].forEach((ev) => document.addEventListener(ev, () => Sfx.unlock(), { passive: true }));

  /* =========================================================
     TABS
     ========================================================= */
  const TABS = ['home', 'tools', 'data', 'options'];
  let curTab = 'home';
  const viewEl = (t) => $(`.view[data-view="${t}"]`);

  function switchTab(t) {
    if (t === curTab) { viewEl(t).scrollTo({ top: 0, behavior: 'smooth' }); return; }
    const oi = TABS.indexOf(curTab), ni = TABS.indexOf(t);
    const oldV = viewEl(curTab), newV = viewEl(t);
    newV.style.transition = 'none';
    newV.classList.toggle('from-left', ni < oi);
    void newV.offsetWidth;
    newV.style.transition = '';
    oldV.classList.toggle('from-left', ni > oi);
    oldV.classList.remove('active');
    newV.classList.add('active');
    newV.scrollTop = 0;
    $$('.rise', newV).forEach((el) => { el.style.animation = 'none'; void el.offsetWidth; el.style.animation = ''; });
    curTab = t;
    $$('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === t));
    const tb = $(`.tab[data-tab="${t}"]`);
    tb.classList.remove('bump'); void tb.offsetWidth; tb.classList.add('bump');
    $('#tabIndicator').style.transform = `translateX(${ni * 100}%)`;
    $('#pageChip').textContent = t.toUpperCase();
    if (t === 'data') renderData();
    if (t === 'home') renderHome();
  }
  $$('.tab').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.tab)));

  /* =========================================================
     PAGE STACK (works with browser history + Android back)
     ========================================================= */
  const stack = [];
  const Pages = {
    randomizer: { el: $('#page-randomizer'), onOpen: () => Randomizer.open(), onClose: () => Randomizer.close() },
    type: { el: $('#sheet-type') },
    notebook: { el: $('#page-notebook'), onOpen: (c) => Notebook.open(c), onClose: () => Notebook.close(), guard: () => Notebook.dirty },
    steal: { el: $('#page-steal'), onOpen: () => Steal.enter(), onClose: () => Steal.leave() },
    match: { el: $('#sheet-match'), onOpen: () => MatchLog.openForm(), onClose: () => MatchLog.closeForm() },
    vision: { el: $('#sheet-vision'), onOpen: () => VisionUI.open(), onClose: () => VisionUI.close() }
  };
  function updateUnder() {
    $$('.page').forEach((p) => p.classList.remove('under'));
    const top = stack[stack.length - 1];
    if (!top || !Pages[top].el.classList.contains('page')) return;
    stack.slice(0, -1).forEach((id) => { if (Pages[id].el.classList.contains('page')) Pages[id].el.classList.add('under'); });
  }
  function openPage(id, ctx, opts = {}) {
    if (opts.replace && stack.length) {
      const old = stack.pop();
      hidePage(old);
      history.replaceState({ tf: stack.length + 1 }, '');
    } else {
      history.pushState({ tf: stack.length + 1 }, '');
    }
    stack.push(id);
    Pages[id].el.classList.add('open');
    if (Pages[id].onOpen) Pages[id].onOpen(ctx);
    updateUnder();
  }
  function hidePage(id) {
    const p = Pages[id];
    p.el.classList.remove('open');
    if (p.onClose) p.onClose();
  }
  function goBack() { if (stack.length) history.back(); }

  window.addEventListener('popstate', () => {
    if (isModalOpen()) { closeModal(null); if (stack.length) history.pushState({ tf: stack.length }, ''); return; }
    if (!stack.length) return;
    const id = stack[stack.length - 1];
    const p = Pages[id];
    if (p.guard && p.guard()) {
      history.pushState({ tf: stack.length }, '');
      modal({
        title: 'Discard changes?', text: 'Your unsaved strategy will be lost.',
        buttons: [{ label: 'Keep editing', cls: 'plain', value: false }, { label: 'Discard', cls: 'red', value: true }]
      }).then((ok) => { if (ok) { Notebook.dirty = false; Notebook.clearDraft(); history.back(); } });
      return;
    }
    stack.pop();
    hidePage(id);
    updateUnder();
  });

  document.addEventListener('click', (e) => {
    const back = e.target.closest('[data-back]');
    if (back) { goBack(); return; }
    const op = e.target.closest('[data-open]');
    if (op) {
      const what = op.dataset.open;
      if (what === 'strategy') openPage('type');
      else openPage(what);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (isModalOpen()) closeModal(null);
    else if (Notebook.editingLabel) Notebook.closeLabelBar();
    else goBack();
  });

  /* =========================================================
     STRATEGY TYPES
     ========================================================= */
  const TYPES = {
    attack: { label: 'Attack & Steal', color: 'var(--purple)', icon: 'i-attack' },
    defend: { label: 'Defend', color: 'var(--yellow)', icon: 'i-shield', dark: true },
    eliminate: { label: 'Eliminate', color: 'var(--red)', icon: 'i-crosshair' },
    others: { label: 'Others', color: 'var(--blue)', icon: 'i-bulb' }
  };
  const badgeHTML = (type) => {
    const t = TYPES[type] || TYPES.others;
    return `<span class="type-badge ${t.dark ? 'ink-dark' : ''}" style="--c:${t.color}">${icon(t.icon)}${esc(t.label)}</span>`;
  };
  $$('#sheet-type .type-btn').forEach((b) => b.addEventListener('click', () => {
    Haptic.medium();
    openPage('notebook', { type: b.dataset.type }, { replace: true });
  }));

  /* =========================================================
     SKETCH RENDERING (strokes stored as normalized vectors)
     ========================================================= */
  function drawStroke(ctx, s, W, ox = 0, oy = 0) {
    const p = s.p; if (!p || p.length < 2) return;
    ctx.globalCompositeOperation = s.e ? 'destination-out' : 'source-over';
    ctx.strokeStyle = ctx.fillStyle = s.c || '#000';
    ctx.lineWidth = Math.max(1, s.w * W);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const X = (i) => (p[i] - ox) * W, Y = (i) => (p[i + 1] - oy) * W;
    if (p.length === 2) { ctx.beginPath(); ctx.arc(X(0), Y(0), ctx.lineWidth / 2, 0, Math.PI * 2); ctx.fill(); return; }
    ctx.beginPath(); ctx.moveTo(X(0), Y(0));
    for (let i = 2; i < p.length - 2; i += 2) {
      const mx = (X(i) + X(i + 2)) / 2, my = (Y(i) + Y(i + 2)) / 2;
      ctx.quadraticCurveTo(X(i), Y(i), mx, my);
    }
    ctx.lineTo(X(p.length - 2), Y(p.length - 2));
    ctx.stroke();
  }
  const thumbCache = new Map();
  function sketchThumb(rec) {
    const strokes = (rec.sketch && rec.sketch.s) || [];
    const labels = (rec.sketch && rec.sketch.l) || [];
    if (!strokes.length && !labels.length) return null;
    const key = rec.id + ':' + rec.updated;
    if (thumbCache.has(key)) return thumbCache.get(key);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    strokes.forEach((s) => { if (s.e) return; for (let i = 0; i < s.p.length; i += 2) { x0 = Math.min(x0, s.p[i] - s.w); x1 = Math.max(x1, s.p[i] + s.w); y0 = Math.min(y0, s.p[i + 1] - s.w); y1 = Math.max(y1, s.p[i + 1] + s.w); } });
    labels.forEach((l) => {
      const estW = Math.min(0.62, 0.09 + String(l.text || '').length * 0.024);
      x0 = Math.min(x0, l.x - 0.04); x1 = Math.max(x1, l.x + estW);
      y0 = Math.min(y0, l.y - 0.055); y1 = Math.max(y1, l.y + 0.055);
    });
    if (x0 > x1) return null;
    const pad = 0.04; x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(1.15, x1 + pad); y1 += pad;
    const OUT = 640, scale = OUT / Math.max(0.3, x1 - x0);
    const c = document.createElement('canvas');
    c.width = Math.round(Math.max(0.3, x1 - x0) * scale);
    c.height = Math.round(Math.max(0.14, y1 - y0) * scale);
    const ctx = c.getContext('2d');
    strokes.forEach((s) => drawStroke(ctx, s, scale, x0, y0));
    const out = document.createElement('canvas'); out.width = c.width; out.height = c.height;
    const o = out.getContext('2d'); o.fillStyle = '#fff'; o.fillRect(0, 0, c.width, c.height); o.drawImage(c, 0, 0);
    if (labels.length) {
      o.font = '700 20px "Google Sans Flex", system-ui, sans-serif';
      o.textBaseline = 'middle';
      labels.forEach((l) => {
        const txt = String(l.text || '').trim();
        if (!txt) return;
        const col = safeColor(l.c || '') || '#1C0709';
        const tw = Math.min(out.width - 56, o.measureText(txt).width);
        const boxW = tw + 34, boxH = 34, cut = 8;
        const rawX = (l.x - x0) * scale - 12;
        const rawY = (l.y - y0) * scale - boxH / 2;
        const bx = Math.max(6, Math.min(out.width - boxW - 6, rawX));
        const by = Math.max(6, Math.min(out.height - boxH - 6, rawY));
        o.save();
        o.shadowColor = 'rgba(28,7,9,.16)'; o.shadowBlur = 8; o.shadowOffsetY = 3;
        o.beginPath();
        o.moveTo(bx, by);
        o.lineTo(bx + boxW, by);
        o.lineTo(bx + boxW, by + boxH - cut);
        o.lineTo(bx + boxW - cut, by + boxH);
        o.lineTo(bx, by + boxH);
        o.closePath();
        o.fillStyle = 'rgba(255,255,255,.95)';
        o.fill();
        o.restore();
        o.strokeStyle = col; o.lineWidth = 2.5;
        o.beginPath();
        o.moveTo(bx, by);
        o.lineTo(bx + boxW, by);
        o.lineTo(bx + boxW, by + boxH - cut);
        o.lineTo(bx + boxW - cut, by + boxH);
        o.lineTo(bx, by + boxH);
        o.closePath();
        o.stroke();
        o.fillStyle = col;
        o.beginPath(); o.arc(bx + 13, by + boxH / 2, 4.5, 0, Math.PI * 2); o.fill();
        o.fillText(txt, bx + 24, by + boxH / 2 + 0.5, out.width - 56);
      });
    }
    const url = out.toDataURL('image/png');
    thumbCache.set(key, url);
    return url;
  }

  /* =========================================================
     HOME
     ========================================================= */
  function fmtDate(ts) {
    const d = new Date(ts);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ' · ' + d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
  }
  let flashId = null;
  function hasSketchData(r) {
    return !!(r && r.sketch && ((r.sketch.s && r.sketch.s.length) || (r.sketch.l && r.sketch.l.length)));
  }
  function renderHome() {
    const list = strats.slice().sort((a, b) => b.updated - a.updated);
    $('#hsStrats').textContent = strats.length;
    $('#hsBest').textContent = stealStats.best == null ? '—' : '±' + stealStats.best.toFixed(2);
    $('#myStrategySection').classList.toggle('hidden', !list.length);
    $('#stratEmpty').classList.toggle('hidden', !!list.length);
    $('#stratCount').textContent = list.length;
    const box = $('#stratList');
    box.innerHTML = list.map((r, i) => {
      const t = TYPES[r.type] || TYPES.others;
      const hasSketch = hasSketchData(r);
      const strokes = (r.sketch && r.sketch.s) || [];
      const labels = (r.sketch && r.sketch.l) || [];
      const tagLabel = labels.length ? (strokes.length ? `Sketch +${labels.length}` : `${labels.length} note${labels.length === 1 ? '' : 's'}`) : 'Sketch';
      const fallback = labels.length ? esc(labels.map((l) => l.text).join(' · ')) : (hasSketch ? 'Sketch only — tap MORE to view.' : 'Empty note');
      const body = r.text ? r.html : fallback;
      return `<article class="card strat-card rise" style="--c:${t.color};--i:${Math.min(i, 8)}" data-id="${esc(r.id)}">
        <div class="strat-head">${badgeHTML(r.type)}${hasSketch ? `<span class="sketch-tag">${icon('i-pen')}${tagLabel}</span>` : ''}<span class="strat-date" style="margin-left:auto">${fmtDate(r.updated)}</span></div>
        <div class="strat-body clamped ${r.text ? '' : 'empty'}">${body}</div>
        <div class="sketch-slot"></div>
        <div class="strat-foot">
          <button class="chip-btn expand hidden" data-act="expand">${icon('i-down')}<span>More</span></button>
          <span class="spacer"></span>
          <button class="chip-btn" data-act="edit">${icon('i-edit')}Edit</button>
          <button class="chip-btn del" data-act="delete">${icon('i-trash')}Delete</button>
        </div></article>`;
    }).join('');
    requestAnimationFrame(() => {
      $$('.strat-card', box).forEach((card) => {
        const body = $('.strat-body', card);
        const lh = parseFloat(getComputedStyle(body).lineHeight) || 21;
        body.style.maxHeight = (lh * 2 + 1) + 'px';
        const rec = strats.find((s) => s.id === card.dataset.id);
        const over = body.scrollHeight > lh * 2 + 3;
        const hasSketch = hasSketchData(rec);
        if (over) body.style.webkitMaskImage = body.style.maskImage = 'linear-gradient(#000 55%, transparent)';
        $('.expand', card).classList.toggle('hidden', !(over || hasSketch));
        if (flashId && card.dataset.id === flashId) {
          card.animate([{ transform: 'scale(.94)', filter: 'brightness(1.4)' }, { transform: 'scale(1.02)' }, { transform: 'none' }], { duration: 600, easing: 'cubic-bezier(.34,1.56,.64,1)' });
        }
      });
      flashId = null;
    });
  }

  $('#stratList').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]'); if (!btn) return;
    const card = btn.closest('.strat-card');
    const rec = strats.find((s) => s.id === card.dataset.id); if (!rec) return;
    const act = btn.dataset.act;
    if (act === 'expand') {
      const body = $('.strat-body', card);
      const lh = parseFloat(getComputedStyle(body).lineHeight) || 21;
      const open = !btn.classList.contains('open');
      btn.classList.toggle('open', open);
      $('span', btn).textContent = open ? 'Less' : 'More';
      const slot = $('.sketch-slot', card);
      if (open) {
        body.style.maxHeight = body.scrollHeight + 'px';
        body.style.webkitMaskImage = body.style.maskImage = 'none';
        const url = sketchThumb(rec);
        if (url) slot.innerHTML = `<img class="strat-sketch" src="${url}" alt="Sketch">`;
        setTimeout(() => { if (btn.classList.contains('open')) body.style.maxHeight = 'none'; }, 380);
      } else {
        body.style.maxHeight = body.scrollHeight + 'px'; void body.offsetHeight;
        body.style.maxHeight = (lh * 2 + 1) + 'px';
        if (body.scrollHeight > lh * 2 + 3) body.style.webkitMaskImage = body.style.maskImage = 'linear-gradient(#000 55%, transparent)';
        slot.innerHTML = '';
      }
    } else if (act === 'edit') {
      openPage('notebook', { id: rec.id });
    } else if (act === 'delete') {
      Haptic.medium();
      const ok = await confirmBox('Delete strategy?', `"${TYPES[rec.type].label}" note will be removed permanently.`);
      if (!ok) return;
      Haptic.heavy();
      card.classList.add('removing');
      setTimeout(() => {
        strats = strats.filter((s) => s.id !== rec.id);
        saveStrats(); renderHome(); toast('Strategy deleted', 'i-trash');
      }, 380);
    }
  });

  /* =========================================================
     RANDOMIZER (user-provided HTML, loaded in a frame)
     ========================================================= */
  const Randomizer = {
    timer: null,
    open() {
      clearTimeout(this.timer);
      const wrap = $('#frameWrap');
      if ($('iframe', wrap)) return;
      const f = document.createElement('iframe');
      f.title = 'Weapon & Mode Randomizer';
      f.setAttribute('allow', 'autoplay');
      const loading = $('.frame-loading', wrap);
      const hideLoading = () => { if (loading) loading.style.display = 'none'; };
      f.addEventListener('load', hideLoading);
      setTimeout(hideLoading, 600); // never leave the "loading" label stuck
      // srcdoc: the page is embedded in the app, so it opens instantly and never depends on a file request
      if (window.TF_RANDOMIZER) f.srcdoc = window.TF_RANDOMIZER; else f.src = 'randomizer.html';
      wrap.appendChild(f);
    },
    close() {
      if (navigator.vibrate) { try { navigator.vibrate(0); } catch (e) {} }
      this.timer = setTimeout(() => { const f = $('#frameWrap iframe'); if (f) f.remove(); }, 450);
    }
  };

  /* =========================================================
     NOTEBOOK
     ========================================================= */
  const PENS = ['#1C0709', '#E8112D', '#1E7BFF', '#16A34A', '#7B3FF2', '#F08C00', '#E0399A'];
  const SIZES = [3, 6, 12];
  const editor = $('#noteEditor');
  const canvas = $('#sketchCanvas');
  const cctx = canvas.getContext('2d');
  const labelsLayer = $('#noteLabels');
  const labelBar = $('#labelBar');
  const labelInput = $('#labelInput');
  const labelDel = $('#labelDel');

  const Notebook = {
    id: null, type: 'attack', dirty: false, composing: false, hintTimer: null, mode: 'type', color: PENS[0], size: 1, eraser: false,
    strokes: [], labels: [], editingLabel: null, cur: null, range: null, W: 0, H: 0, dpr: 1, draftTimer: null,

    open(ctx) {
      const rec = ctx.id ? strats.find((s) => s.id === ctx.id) : null;
      const draft = ctx.draft || null;
      this.id = rec ? rec.id : (draft ? draft.id : null);
      this.type = rec ? rec.type : (draft ? draft.type : ctx.type);
      editor.innerHTML = draft ? draft.html : (rec ? rec.html : '');
      this.strokes = JSON.parse(JSON.stringify(draft ? (draft.strokes || []) : (rec && rec.sketch && rec.sketch.s ? rec.sketch.s : [])));
      this.labels = JSON.parse(JSON.stringify(draft ? (draft.labels || []) : (rec && rec.sketch && rec.sketch.l ? rec.sketch.l : [])));
      this.editingLabel = null;
      labelBar.classList.add('hidden');
      this.dirty = !!draft;
      this.eraser = false; this.color = PENS[0]; this.range = null;
      const t = TYPES[this.type] || TYPES.others;
      $('#noteBadge').outerHTML = `<span class="type-badge ${t.dark ? 'ink-dark' : ''}" id="noteBadge" style="--c:${t.color}">${icon(t.icon)}${esc(t.label)}</span>`;
      $('#paper').style.setProperty('--tc', t.color);
      this.applyCompat();
      this.setMode('type', true);
      this.resize();
      this.renderLabels();
      requestAnimationFrame(() => { this.resize(); this.renderLabels(); });
      this.hint();
    },
    applyCompat() {
      const on = !!S.compatInput;
      $('#paper').classList.toggle('compat', on);
      if (on) $('#noteInput').value = editor.textContent.replace(/\u200B/g, '');
    },
    textField() { return S.compatInput ? $('#noteInput') : editor; },
    close() {
      clearTimeout(this.draftTimer);
      this.closeLabelBar();
      editor.blur();
      $('#noteInput').blur();
      setTimeout(() => {
        if (!Pages.notebook.el.classList.contains('open')) {
          editor.innerHTML = ''; this.strokes = []; this.labels = []; labelsLayer.innerHTML = '';
        }
      }, 450);
    },
    markDirty() {
      this.dirty = true;
      if (!this.composing) {
        clearTimeout(this.hintTimer);
        this.hintTimer = setTimeout(() => { if (!this.composing) this.hint(); }, 80);
      }
      clearTimeout(this.draftTimer);
      const save = () => {
        if (this.composing) { this.draftTimer = setTimeout(save, 600); return; }
        Store.set(KEYS.draft, { id: this.id, type: this.type, html: sanitize(editor), strokes: this.strokes, labels: this.labels, ts: Date.now() });
      };
      this.draftTimer = setTimeout(save, 600);
    },
    clearDraft() { clearTimeout(this.draftTimer); Store.del(KEYS.draft); },
    hint() {
      const n = (S.compatInput ? ($('#noteInput').value || '') : (editor.innerText || '')).replace(/\u200b/g, '').trim().length;
      const sc = this.strokes.length;
      const lc = this.labels.length;
      const parts = [];
      if (n || this.mode === 'type') parts.push(`${n} chars`);
      if (sc || this.mode === 'draw') parts.push(`${sc} strokes`);
      if (lc || this.mode === 'label') parts.push(`${lc} labels`);
      $('#paperHint').textContent = this.mode === 'label' && !lc ? 'Tap canvas to add note · Drag to move' : parts.join(' · ');
      const tb = $('.mode-tabs button[data-mode="type"]');
      const db = $('.mode-tabs button[data-mode="draw"]');
      const lb = $('.mode-tabs button[data-mode="label"]');
      if (tb) tb.classList.toggle('has-data', n > 0);
      if (db) db.classList.toggle('has-data', sc > 0);
      if (lb) lb.classList.toggle('has-data', lc > 0);
    },
    setMode(m, silent) {
      if (this.mode === 'label' && m !== 'label') this.closeLabelBar();
      this.mode = m;
      $$('.mode-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.mode === m));
      $('#paper').classList.toggle('draw', m === 'draw');
      $('#paper').classList.toggle('label', m === 'label');
      if (m !== 'type') {
        this.eraser = false;
        editor.blur(); $('#noteInput').blur();
        requestAnimationFrame(() => { this.resize(); this.renderLabels(); });
      } else if (!silent) {
        this.textField().focus({ preventScroll: true });
      }
      this.renderPalette();
      this.hint();
      if (!silent) Haptic.tap();
    },
    renderPalette() {
      const pal = $('#palette');
      let h = PENS.map((c) => `<button class="pen ${!this.eraser && c === this.color ? 'on' : ''}" data-pen="${c}" data-noh style="--pc:${c}" aria-label="Pen ${c}"></button>`).join('');
      if (this.mode === 'draw') {
        h += '<span class="pal-sep"></span>';
        h += SIZES.map((s, i) => `<button class="size-dot ${i === this.size ? 'on' : ''}" data-size="${i}" data-noh><i style="width:${s + 4}px;height:${s + 4}px"></i></button>`).join('');
        h += `<button class="tool-sm ${this.eraser ? 'on' : ''}" data-tool="eraser" data-noh>${icon('i-eraser')}</button>`;
        h += `<button class="tool-sm" data-tool="undo" data-noh>${icon('i-undo')}</button>`;
        h += `<button class="tool-sm" data-tool="clear" data-noh>${icon('i-trash')}</button>`;
      } else if (this.mode === 'label') {
        h += '<span class="pal-sep"></span>';
        h += `<button class="tool-sm" data-tool="undo" data-noh aria-label="Undo label">${icon('i-undo')}</button>`;
        h += `<button class="tool-sm" data-tool="clear" data-noh aria-label="Clear labels">${icon('i-trash')}</button>`;
      }
      pal.innerHTML = h;
    },
    pickPen(c) {
      this.color = c; this.eraser = false;
      if (this.mode === 'type' && !S.compatInput) applyTextColor(c);
      if (this.mode === 'label' && this.editingLabel) {
        this.editingLabel.c = c;
        labelBar.style.borderColor = c;
        this.renderLabels();
      }
      this.renderPalette();
      Haptic.tap();
    },
    openLabelBar(info) {
      this.editingLabel = { id: info.id || null, x: info.x, y: info.y, c: info.c || this.color, text: info.text || '' };
      if (info.c && PENS.includes(info.c)) { this.color = info.c; this.renderPalette(); }
      labelInput.value = this.editingLabel.text;
      labelBar.style.borderColor = this.editingLabel.c;
      labelDel.classList.toggle('hidden', !this.editingLabel.id);
      labelBar.classList.remove('hidden');
      this.renderLabels();
      requestAnimationFrame(() => labelInput.focus({ preventScroll: true }));
    },
    closeLabelBar() {
      if (!this.editingLabel && labelBar.classList.contains('hidden')) return;
      this.editingLabel = null;
      labelInput.blur();
      labelBar.classList.add('hidden');
      this.renderLabels();
    },
    commitLabel() {
      const ed = this.editingLabel;
      if (!ed) return;
      const text = labelInput.value.trim();
      if (!text) {
        if (ed.id) { this.deleteLabel(); return; }
        this.closeLabelBar();
        return;
      }
      if (ed.id) {
        const rec = this.labels.find((l) => l.id === ed.id);
        if (rec) { rec.text = text; rec.c = ed.c; }
      } else {
        this.labels.push({
          id: 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
          x: +ed.x.toFixed(4),
          y: +ed.y.toFixed(4),
          text,
          c: ed.c
        });
      }
      this.editingLabel = null;
      labelInput.blur();
      labelBar.classList.add('hidden');
      this.renderLabels();
      this.markDirty();
      Haptic.medium();
    },
    deleteLabel() {
      const ed = this.editingLabel;
      if (!ed || !ed.id) return this.closeLabelBar();
      this.labels = this.labels.filter((l) => l.id !== ed.id);
      this.editingLabel = null;
      labelInput.blur();
      labelBar.classList.add('hidden');
      this.renderLabels();
      this.markDirty();
      Haptic.heavy();
    },
    renderLabels() {
      if (!this.W) { labelsLayer.innerHTML = ''; return; }
      const ed = this.editingLabel;
      const clampX = (nx) => Math.max(14, Math.min(this.W - 28, nx * this.W));
      const clampY = (ny) => Math.max(18, Math.min((this.H || this.W) - 18, ny * this.W));
      let html = this.labels.map((l) => {
        const isEd = ed && ed.id === l.id;
        const col = safeColor((isEd ? ed.c : l.c) || '') || PENS[0];
        const txt = isEd ? (labelInput.value.trim() || l.text) : l.text;
        return `<div class="note-label${isEd ? ' editing' : ''}" data-lid="${esc(l.id)}" style="left:${clampX(l.x).toFixed(1)}px;top:${clampY(l.y).toFixed(1)}px;--lc:${col}">${esc(txt)}</div>`;
      }).join('');
      if (ed && !ed.id) {
        const col = safeColor(ed.c || '') || PENS[0];
        const preview = labelInput.value.trim() || 'New note…';
        html += `<div class="note-label draft-pin" style="left:${clampX(ed.x).toFixed(1)}px;top:${clampY(ed.y).toFixed(1)}px;--lc:${col}">${esc(preview)}</div>`;
      }
      labelsLayer.innerHTML = html;
    },
    resize() {
      const wrap = $('#sketchWrap');
      const r = wrap.getBoundingClientRect();
      if (!r.width) return;
      this.dpr = Math.min(window.devicePixelRatio || 1, 3);
      this.W = r.width; this.H = r.height;
      canvas.width = Math.round(r.width * this.dpr); canvas.height = Math.round(r.height * this.dpr);
      canvas.style.width = r.width + 'px'; canvas.style.height = r.height + 'px';
      this.redraw();
    },
    redraw() {
      cctx.setTransform(1, 0, 0, 1, 0, 0);
      cctx.clearRect(0, 0, canvas.width, canvas.height);
      const Wp = this.W * this.dpr;
      this.strokes.forEach((s) => drawStroke(cctx, s, Wp));
      cctx.globalCompositeOperation = 'source-over';
    }
  };

  // keep caret/selection inside the editor so pen colors apply where the user is typing
  document.addEventListener('selectionchange', () => {
    const sel = window.getSelection();
    if (sel.rangeCount && editor.contains(sel.anchorNode)) Notebook.range = sel.getRangeAt(0).cloneRange();
  });
  function placeCaretAtEnd() {
    const r = document.createRange(); r.selectNodeContents(editor); r.collapse(false);
    const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
  }
  function applyTextColor(c) {
    editor.focus({ preventScroll: true });
    const sel = window.getSelection();
    if (Notebook.range && editor.contains(Notebook.range.commonAncestorContainer)) {
      sel.removeAllRanges(); sel.addRange(Notebook.range);
    } else {
      placeCaretAtEnd();
    }
    try { document.execCommand('styleWithCSS', false, true); } catch (e) {}
    if (sel.rangeCount && sel.isCollapsed) {
      const r = sel.getRangeAt(0);
      const sp = document.createElement('span');
      sp.style.color = c;
      const zw = document.createTextNode('\u200B');
      sp.appendChild(zw);
      r.insertNode(sp);
      const nr = document.createRange();
      nr.setStart(zw, 1); nr.collapse(true);
      sel.removeAllRanges(); sel.addRange(nr);
      Notebook.range = nr.cloneRange();
    } else {
      document.execCommand('foreColor', false, c);
    }
    editor.style.caretColor = c;
  }
  editor.addEventListener('input', () => Notebook.markDirty());
  editor.addEventListener('compositionstart', () => { Notebook.composing = true; });
  editor.addEventListener('compositionend', () => { Notebook.composing = false; Notebook.hint(); });
  // Surface the WebView build in OPTIONS so a failing device can report it.
  (() => {
    const el = $('#wvVer');
    const m = navigator.userAgent.match(/Chrome\/([\d.]+)/);
    if (el) el.textContent = 'WebView ' + (m ? m[1] : 'unknown');
  })();
  editor.addEventListener('focus', () => { if (Notebook.color) editor.style.caretColor = Notebook.color; });
  // Some WebView builds do not move focus into the contenteditable when the tap lands on
  // the paper padding or the left colour stripe. Focus explicitly on any paper tap.
  $('#paper').addEventListener('pointerup', (e) => {
    if (Notebook.mode !== 'type') return;
    if (S.compatInput) {
      const ta = $('#noteInput');
      if (e.target !== ta) ta.focus({ preventScroll: true });
      return;
    }
    if (e.target.closest && e.target.closest('#noteEditor')) return;
    editor.focus({ preventScroll: true });
    if (!editor.textContent.replace(/\u200B/g, '').trim()) placeCaretAtEnd();
  });
  // Compatibility textarea: mirror plain text into the editor so saving, drafts
  // and the home card keep working exactly as before.
  $('#noteInput').addEventListener('input', () => {
    editor.textContent = $('#noteInput').value;
    Notebook.markDirty();
  });
  editor.addEventListener('paste', (e) => {
    e.preventDefault();
    const text = (e.clipboardData || window.clipboardData).getData('text/plain');
    document.execCommand('insertText', false, text);
  });

  const pal = $('#palette');
  function palAction(target) {
    const pen = target.closest('[data-pen]');
    if (pen) return Notebook.pickPen(pen.dataset.pen);
    const sz = target.closest('[data-size]');
    if (sz) { Notebook.size = +sz.dataset.size; Notebook.eraser = false; Notebook.renderPalette(); return Haptic.tap(); }
    const tool = target.closest('[data-tool]');
    if (!tool) return;
    const t = tool.dataset.tool;
    if (t === 'eraser') { Notebook.eraser = !Notebook.eraser; Notebook.renderPalette(); Haptic.tap(); }
    if (t === 'undo') {
      if (Notebook.mode === 'label') {
        if (Notebook.labels.length) {
          const popped = Notebook.labels.pop();
          if (Notebook.editingLabel && Notebook.editingLabel.id === popped.id) Notebook.closeLabelBar();
          else Notebook.renderLabels();
          Notebook.markDirty(); Haptic.tap();
        } else Haptic.heavy();
        return;
      }
      if (Notebook.strokes.length) { Notebook.strokes.pop(); Notebook.redraw(); Notebook.markDirty(); Haptic.tap(); } else Haptic.heavy();
    }
    if (t === 'clear') {
      if (Notebook.mode === 'label') {
        if (!Notebook.labels.length) return Haptic.heavy();
        confirmBox('Clear labels?', 'All stroke notes on this page will be removed.', 'Clear').then((ok) => {
          if (ok) { Notebook.labels = []; Notebook.closeLabelBar(); Notebook.markDirty(); Haptic.medium(); }
        });
        return;
      }
      if (!Notebook.strokes.length) return Haptic.heavy();
      confirmBox('Clear sketch?', 'All strokes on this page will be erased.', 'Clear').then((ok) => {
        if (ok) { Notebook.strokes = []; Notebook.redraw(); Notebook.markDirty(); Haptic.medium(); }
      });
    }
  }
  // touchstart + preventDefault keeps the keyboard/caret in the editor while picking a color
  pal.addEventListener('touchstart', (e) => {
    if (Notebook.mode !== 'type' && !(Notebook.mode === 'label' && Notebook.editingLabel && e.target.closest('[data-pen]'))) return;
    e.preventDefault(); palAction(e.target);
  }, { passive: false });
  pal.addEventListener('mousedown', (e) => e.preventDefault());
  pal.addEventListener('click', (e) => palAction(e.target));

  $$('.mode-tabs button').forEach((b) => b.addEventListener('click', () => Notebook.setMode(b.dataset.mode)));
  window.addEventListener('resize', () => { if (Pages.notebook.el.classList.contains('open')) { Notebook.resize(); Notebook.renderLabels(); } });

  // stroke labels (pin, drag, tap to edit)
  let dragLbl = null;
  labelsLayer.addEventListener('pointerdown', (e) => {
    if (Notebook.mode !== 'label' || e.button > 0) return;
    const item = e.target.closest('.note-label[data-lid]');
    const N = Notebook;
    if (!N.W) N.resize();
    if (item) {
      e.preventDefault();
      e.stopPropagation();
      const l = N.labels.find((x) => x.id === item.dataset.lid);
      if (!l) return;
      try { item.setPointerCapture(e.pointerId); } catch (er) {}
      dragLbl = { el: item, l, pid: e.pointerId, sx: e.clientX, sy: e.clientY, ox: l.x, oy: l.y, moved: false };
      return;
    }
    if (e.target.closest('.note-label')) return;
    e.preventDefault();
    const r = labelsLayer.getBoundingClientRect();
    const px = Math.max(14, Math.min(r.width - 28, e.clientX - r.left));
    const py = Math.max(18, Math.min(r.height - 18, e.clientY - r.top));
    const nx = +(px / N.W).toFixed(4), ny = +(py / N.W).toFixed(4);
    if (N.editingLabel && labelInput.value.trim()) N.commitLabel();
    N.openLabelBar({ id: null, x: nx, y: ny, c: N.color, text: '' });
    Haptic.tap();
  });
  labelsLayer.addEventListener('pointermove', (e) => {
    if (!dragLbl || e.pointerId !== dragLbl.pid) return;
    const N = Notebook;
    const dx = e.clientX - dragLbl.sx, dy = e.clientY - dragLbl.sy;
    if (!dragLbl.moved && Math.hypot(dx, dy) > 6) {
      dragLbl.moved = true;
      if (N.editingLabel) {
        N.editingLabel = null;
        labelInput.blur();
        labelBar.classList.add('hidden');
        $$('.note-label.draft-pin', labelsLayer).forEach((x) => x.remove());
        $$('.note-label.editing', labelsLayer).forEach((x) => x.classList.remove('editing'));
      }
      dragLbl.el.classList.add('dragging');
      Haptic.tap();
    }
    if (!dragLbl.moved) return;
    const px = Math.max(14, Math.min(N.W - 28, dragLbl.ox * N.W + dx));
    const py = Math.max(18, Math.min((N.H || N.W) - 18, dragLbl.oy * N.W + dy));
    dragLbl.l.x = +(px / N.W).toFixed(4);
    dragLbl.l.y = +(py / N.W).toFixed(4);
    dragLbl.el.style.left = px.toFixed(1) + 'px';
    dragLbl.el.style.top = py.toFixed(1) + 'px';
  });
  const endDragLbl = (e) => {
    if (!dragLbl || e.pointerId !== dragLbl.pid) return;
    const d = dragLbl;
    dragLbl = null;
    d.el.classList.remove('dragging');
    if (d.moved) {
      Notebook.markDirty();
      Haptic.tap();
    } else {
      Notebook.openLabelBar({ id: d.l.id, x: d.l.x, y: d.l.y, c: d.l.c, text: d.l.text });
      Haptic.tap();
    }
  };
  labelsLayer.addEventListener('pointerup', endDragLbl);
  labelsLayer.addEventListener('pointercancel', endDragLbl);

  labelInput.addEventListener('input', () => {
    if (Notebook.editingLabel) Notebook.renderLabels();
  });
  labelInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); Notebook.commitLabel(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); Notebook.closeLabelBar(); }
  });
  $('#labelOk').addEventListener('click', () => Notebook.commitLabel());
  labelDel.addEventListener('click', () => Notebook.deleteLabel());

  // drawing
  let drawing = false, lastX = 0, lastY = 0;
  function ptr(e) { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left), (e.clientY - r.top)]; }
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch (er) {}
    const N = Notebook;
    if (!N.W) N.resize();
    const [x, y] = ptr(e);
    drawing = true; lastX = x; lastY = y;
    N.cur = { c: N.eraser ? '#000' : N.color, w: (N.eraser ? SIZES[N.size] * 3 : SIZES[N.size]) / N.W, e: N.eraser ? 1 : 0, p: [+(x / N.W).toFixed(4), +(y / N.W).toFixed(4)] };
    cctx.setTransform(N.dpr, 0, 0, N.dpr, 0, 0);
    cctx.globalCompositeOperation = N.eraser ? 'destination-out' : 'source-over';
    cctx.fillStyle = cctx.strokeStyle = N.cur.c;
    cctx.lineWidth = N.cur.w * N.W; cctx.lineCap = 'round'; cctx.lineJoin = 'round';
    cctx.beginPath(); cctx.arc(x, y, cctx.lineWidth / 2, 0, Math.PI * 2); cctx.fill();
    Haptic.tap();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    const N = Notebook;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    (evs.length ? evs : [e]).forEach((ev) => {
      const [x, y] = ptr(ev);
      if (Math.hypot(x - lastX, y - lastY) < 1.2) return;
      cctx.beginPath(); cctx.moveTo(lastX, lastY); cctx.lineTo(x, y); cctx.stroke();
      lastX = x; lastY = y;
      N.cur.p.push(+(x / N.W).toFixed(4), +(y / N.W).toFixed(4));
    });
  });
  const endDraw = () => {
    if (!drawing) return;
    drawing = false;
    const N = Notebook;
    if (N.cur) { N.strokes.push(N.cur); N.cur = null; N.redraw(); N.markDirty(); }
  };
  canvas.addEventListener('pointerup', endDraw);
  canvas.addEventListener('pointercancel', endDraw);

  // sanitize rich text (keeps line breaks + pen colors only)
  const safeColor = (c) => (/^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\))$/i.test(c.trim()) ? c.trim() : '');
  function sanitizeNode(node) {
    let out = '';
    node.childNodes.forEach((n) => {
      if (n.nodeType === 3) { out += esc(n.nodeValue.replace(/\u200b/g, '')); return; }
      if (n.nodeType !== 1) return;
      const tag = n.tagName;
      if (tag === 'BR') { out += '<br>'; return; }
      let inner = sanitizeNode(n);
      const color = safeColor((n.style && n.style.color) || (tag === 'FONT' && n.getAttribute('color')) || '');
      if (color && inner) inner = `<span style="color:${color}">${inner}</span>`;
      if (tag === 'DIV' || tag === 'P' || tag === 'LI') inner = `<div>${inner || '<br>'}</div>`;
      out += inner;
    });
    return out;
  }
  const sanitize = (el) => sanitizeNode(el);

  $('#saveNote').addEventListener('click', () => {
    const N = Notebook;
    if (N.editingLabel && labelInput.value.trim()) N.commitLabel();
    else N.closeLabelBar();
    const text = (editor.innerText || '').replace(/[\u00a0\u200b]/g, (m) => (m === '\u00a0' ? ' ' : '')).trim();
    const hasSketch = N.strokes.length || N.labels.length;
    if (!text && !hasSketch) {
      Haptic.heavy();
      $('#saveNote').animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-8px)' }, { transform: 'translateX(8px)' }, { transform: 'translateX(0)' }], { duration: 300 });
      return toast('Write or draw something first', 'i-info');
    }
    const now = Date.now();
    const sketchObj = hasSketch ? Object.assign({ s: N.strokes }, N.labels.length ? { l: N.labels } : {}) : null;
    const data = { type: N.type, html: text ? sanitize(editor) : '', text, sketch: sketchObj, updated: now };
    let rec = N.id ? strats.find((s) => s.id === N.id) : null;
    if (rec) Object.assign(rec, data);
    else { rec = Object.assign({ id: 's' + now.toString(36) + Math.random().toString(36).slice(2, 6), created: now }, data); strats.push(rec); }
    saveStrats();
    N.dirty = false; N.clearDraft();
    flashId = rec.id;
    Haptic.pattern([18, 70, 40]);
    toast(N.id ? 'Strategy updated' : 'Strategy saved to Home');
    history.back();
    if (stack.length <= 1) switchTab('home');
    renderHome();
  });

  /* =========================================================
     STEAL SFX & TIMER
     ========================================================= */
  const CIRC = 2 * Math.PI * 92;
  const Steal = {
    looping: false, holding: false, t0: 0, raf: 0, lastSec: 0,
    get target() { return +S.stealTarget || 6; },
    enter() {
      Sfx.unlock();
      const img = $('#cashbox');
      if (!img.src) img.src = window.TF_MEDIA.cashbox;
      $('#ringProg').style.strokeDasharray = CIRC;
      this.buildTicks();
      this.resetDisplay();
      this.renderStats();
    },
    leave() { if (this.holding) this.holdEnd(true); if (this.looping) this.stopLoop(true); },
    buildTicks() {
      const g = $('#ringTicks'); let h = '';
      for (let i = 0; i < this.target; i++) {
        const a = (i / this.target) * Math.PI * 2 - Math.PI / 2;
        h += `<line x1="${100 + Math.cos(a) * 78}" y1="${100 + Math.sin(a) * 78}" x2="${100 + Math.cos(a) * 84}" y2="${100 + Math.sin(a) * 84}"/>`;
      }
      g.innerHTML = h;
    },
    setRing(p, over) {
      $('#ringProg').style.strokeDashoffset = CIRC * (1 - Math.min(1, Math.max(0, p)));
      $('#ring').classList.toggle('over', !!over);
    },
    resetDisplay() {
      $('#timerNum').textContent = this.target.toFixed(2);
      $('#timerNum').classList.remove('over');
      $('#timerSub').textContent = 'Hold to steal';
      $('#holdFill').style.width = '0';
      this.setRing(0);
    },
    setActive(on) {
      const img = $('#cashbox');
      img.classList.remove('pop');
      img.classList.toggle('shake', on);
      img.style.setProperty('--amp', on ? (this.looping ? 1.3 : 1) : 1);
      $('#stealStage').classList.toggle('active', on);
      if (on) Haptic.rumbleStart(() => (this.holding ? Math.min(1, (performance.now() - this.t0) / 1000 / this.target) : 0.35));
      else Haptic.rumbleStop();
    },
    setAmp(p) { $('#cashbox').style.setProperty('--amp', (1 + p * 1.4).toFixed(2)); },
    startLoop() {
      if (this.holding) return;
      this.looping = true;
      Sfx.play();
      $('#loopBtn').classList.add('playing');
      $('#loopText').textContent = 'Stop SFX';
      $('#loopIcon use').setAttribute('href', '#i-stop');
      $('#timerSub').textContent = 'SFX looping';
      this.setActive(true);
      Haptic.medium();
    },
    stopLoop(silent) {
      this.looping = false;
      Sfx.stop();
      $('#loopBtn').classList.remove('playing');
      $('#loopText').textContent = 'Loop SFX';
      $('#loopIcon use').setAttribute('href', '#i-loop');
      if (!this.holding) { this.setActive(false); $('#timerSub').textContent = 'Hold to steal'; }
      if (!silent) Haptic.tap();
    },
    holdStart(e) {
      e.preventDefault();
      if (this.holding) return;
      try { $('#holdBtn').setPointerCapture(e.pointerId); } catch (err) {}
      if (this.looping) this.stopLoop(true);
      this.holding = true;
      this.t0 = performance.now();
      this.lastSec = 0;
      Sfx.play();
      this.setActive(true);
      $('#holdBtn').classList.add('pressed');
      $('#timerNum').classList.remove('over');
      $('#timerSub').textContent = 'Stealing…';
      Haptic.medium();
      const frame = () => {
        if (!this.holding) return;
        const el = (performance.now() - this.t0) / 1000;
        const rem = this.target - el;
        const num = $('#timerNum');
        if (rem >= 0) { num.textContent = rem.toFixed(2); this.setRing(el / this.target, false); }
        else { num.textContent = '+' + (-rem).toFixed(2); num.classList.add('over'); this.setRing(1, true); $('#timerSub').textContent = 'Release now!'; }
        $('#holdFill').style.width = Math.min(100, (el / this.target) * 100) + '%';
        this.setAmp(Math.min(1.2, el / this.target));
        const s = Math.floor(el);
        if (s > this.lastSec) {
          this.lastSec = s;
          if (s === this.target) { Haptic.rumbleStop(); Haptic.pattern([120, 60, 120]); setTimeout(() => { if (this.holding) Haptic.rumbleStart(() => 1); }, 320); }
        }
        this.raf = requestAnimationFrame(frame);
      };
      this.raf = requestAnimationFrame(frame);
    },
    holdEnd(silent) {
      if (!this.holding) return;
      this.holding = false;
      cancelAnimationFrame(this.raf);
      Sfx.stop();
      this.setActive(false);
      $('#holdBtn').classList.remove('pressed');
      if (silent === true) { this.resetDisplay(); return; }
      const el = (performance.now() - this.t0) / 1000;
      Haptic.long(500); // one long vibration on release
      const img = $('#cashbox');
      img.classList.remove('pop'); void img.offsetWidth; img.classList.add('pop');
      if (el < 0.04) { this.resetDisplay(); $('#timerSub').textContent = 'Hold longer!'; return; }
      const diff = el - this.target;
      const abs = Math.abs(diff);
      const perfect = abs <= S.perfectWindow + 1e-9;
      const num = $('#timerNum');
      num.classList.toggle('over', diff > 0);
      num.textContent = (diff >= 0 ? '+' : '−') + abs.toFixed(2) + 's';
      const label = perfect ? `★ PERFECT · ${el.toFixed(2)}s` : diff < 0 ? `${abs.toFixed(2)}s EARLY · ${el.toFixed(2)}s` : `${abs.toFixed(2)}s LATE · ${el.toFixed(2)}s`;
      $('#timerSub').innerHTML = `<span class="result-pop ${perfect ? 'perfect' : ''}">${label}</span>`;
      this.setRing(Math.min(1, el / this.target), diff > 0);
      // stats
      const st = stealStats;
      st.attempts++; st.sumAbs += abs;
      if (perfect) st.perfects++;
      const isBest = st.best == null || abs < st.best;
      if (isBest) st.best = abs;
      st.history.push(+diff.toFixed(3));
      if (st.history.length > 30) st.history.shift();
      saveSteal();
      this.renderStats();
      if (isBest && st.attempts > 1) setTimeout(() => toast('New best: ±' + abs.toFixed(2) + 's', 'i-star'), 500);
    },
    renderStats() {
      const st = stealStats;
      $('#stealStats').textContent = st.attempts
        ? `Attempts ${st.attempts} · Perfect ${st.perfects} · Best ±${st.best.toFixed(2)}s`
        : `Target ${this.target}s · Release as close to 0.00 as you can`;
    }
  };
  $('#loopBtn').addEventListener('click', () => (Steal.looping ? Steal.stopLoop() : Steal.startLoop()));
  const hold = $('#holdBtn');
  hold.setAttribute('data-noh', '');
  hold.addEventListener('pointerdown', (e) => Steal.holdStart(e));
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((ev) => hold.addEventListener(ev, () => Steal.holdEnd()));
  hold.addEventListener('contextmenu', (e) => e.preventDefault());
  $('#loopBtn').setAttribute('data-noh', '');
  document.addEventListener('visibilitychange', () => { if (document.hidden) { Steal.leave(); } });

  /* =========================================================
     DATA
     ========================================================= */
  const MODES = ['Quick Cash', 'Point Break', 'Team Deathmatch', 'Power Shift', 'Solo Showdown', 'Cashout', 'Ranked Cashout', 'Practice Range'];
  const MODE_ICONS = ['i-cashbox', 'i-target', 'i-crosshair', 'i-bolt', 'i-star', 'i-cashbox', 'i-flag', 'i-target'];
  const STD_MAPS = [
    'Monaco', 'Seoul', 'Skyway Stadium', 'Las Vegas', 'Las Vegas Stadium',
    'SYS$HORIZON', 'Kyoto', 'Fortune Stadium', 'Bernal', 'NOZOMI/CITADEL',
    'Fangwai City', 'Galaxy Estates'
  ];
  const EXCLUSIVE_MAPS = new Set(['ALFA ACTA P.E.A.C.E. Center', 'Starlight Hollow', 'Practice Range']);
  const MODE_MAPS = {
    'Quick Cash': STD_MAPS,
    'Cashout': STD_MAPS,
    'Ranked Cashout': STD_MAPS,
    'Team Deathmatch': [...STD_MAPS, 'ALFA ACTA P.E.A.C.E. Center', 'Starlight Hollow'],
    'Point Break': ['Starlight Hollow', 'NOZOMI/CITADEL', 'Las Vegas Stadium', 'Monaco', 'Bernal', 'SYS$HORIZON'],
    'Power Shift': ['Monaco', 'Seoul', 'Skyway Stadium', 'SYS$HORIZON', 'Kyoto', 'Bernal', 'NOZOMI/CITADEL'],
    'Solo Showdown': [...STD_MAPS, 'Mini-Mode Arena'],
    'Practice Range': ['Practice Range']
  };
  const CLASSES = [
    { name: 'Light', hp: 175, icon: 'i-bolt', desc: 'Fast, agile, hard to pin down', weapons: ['93R', 'ARN-220', 'Dagger', 'LH1', 'M11', 'M26 Matter', 'Recurve Bow', 'SH1900', 'SR-84', 'Sword', 'Throwing Knives', 'V9S', 'XP-54'] },
    { name: 'Medium', hp: 250, icon: 'i-hex', desc: 'Versatile all-rounder & support', weapons: ['AKM', 'CB-01 Repeater', 'Cerberus 12GA', 'Chimera XB', 'CL-40', 'Dual Blades', 'FAMAS', 'FCAR', 'Model 1887', 'P90', 'Pike-556', 'R.357', 'Riot Shield'] },
    { name: 'Heavy', hp: 325, icon: 'i-heavy', desc: 'Tanky, destructive, objective anchor', weapons: ['.50 Akimbo', 'BFR Titan', 'Flamethrower', 'KS-23', 'Lewis Gun', 'M134 Minigun', 'M60', 'MGL32', 'SA1216', 'ShAK-50', 'Sledgehammer', 'Spear'] }
  ];
  /* ---------- Match log ---------- */
  const MODE_COLORS = {
    'Quick Cash': 'var(--yellow)', 'Point Break': 'var(--blue)', 'Team Deathmatch': 'var(--red)', 'Power Shift': 'var(--purple)',
    'Solo Showdown': 'var(--blue)', 'Cashout': 'var(--yellow)', 'Ranked Cashout': 'var(--purple)', 'Practice Range': 'var(--green)'
  };
  const DARK_MODES = ['Quick Cash', 'Cashout'];
  const fmtNum = (n) => Number(n || 0).toLocaleString('en-US');
  const fmtCash = (n) => '$' + fmtNum(n);
  const clampInt = (v, max) => Math.max(0, Math.min(max, parseInt(v, 10) || 0));
  let matchFlashId = null;

  const MatchLog = {
    f: { mode: MODES[0], map: MODE_MAPS[MODES[0]][0], k: 0, r: 0, d: 0, cash: 0 },
    openForm() {
      this.f = { mode: MODES[0], map: MODE_MAPS[MODES[0]][0], k: 0, r: 0, d: 0, cash: 0 };
      this.renderModes();
      this.renderMaps(true);
      ['k', 'r', 'd'].forEach((x) => { $('#mf' + x.toUpperCase()).value = 0; });
      $('#mfCash').value = '';
      $('#saveMatch').classList.remove('shake-no');
      VisionUI.resetScanUI();
      VisionUI.syncLabels();
    },
    closeForm() { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); },
    renderModes() {
      $('#mfModes').innerHTML = MODES.map((m, i) =>
        `<button class="mode-chip ${m === this.f.mode ? 'on' : ''} ${DARK_MODES.includes(m) ? 'dk' : ''}" data-mode="${esc(m)}" style="--c:${MODE_COLORS[m]};--i:${i}">${esc(m)}</button>`).join('');
    },
    renderMaps(animate = false) {
      const list = MODE_MAPS[this.f.mode] || STD_MAPS;
      if (!list.includes(this.f.map)) this.f.map = list[0];
      const meta = this.f.mode === 'Solo Showdown'
        ? '12+ · Cut zones & mini arenas'
        : `${list.length} ${list.length === 1 ? 'map' : 'maps'}`;
      $('#mfMapMeta').textContent = meta;
      const box = $('#mfMaps');
      box.innerHTML = list.map((mp, i) => {
        const excl = EXCLUSIVE_MAPS.has(mp);
        const tag = excl ? '<em class="excl">EXCL</em>' : (mp === 'Mini-Mode Arena' ? '<em class="excl">MINI</em>' : '');
        return `<button class="map-chip ${mp === this.f.map ? 'on' : ''} ${animate ? 'anim' : ''}" data-map="${esc(mp)}" style="--i:${Math.min(i, 12)}">${icon('i-map')}<span>${esc(mp)}</span>${tag}</button>`;
      }).join('');
      if (animate) box.scrollTop = 0;
    },
    setStat(k, v) {
      this.f[k] = clampInt(v, 99);
      const el = $('#mf' + k.toUpperCase());
      el.value = this.f[k];
      el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
    },
    setCash(n) {
      this.f.cash = Math.max(0, Math.min(99999999, n));
      $('#mfCash').value = this.f.cash ? fmtNum(this.f.cash) : '';
    },
    save() {
      const f = this.f;
      const rec = { id: 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), ts: Date.now(), mode: f.mode, map: f.map, k: f.k, r: f.r, d: f.d, cash: f.cash };
      matches.push(rec); saveMatches();
      matchFlashId = rec.id;
      if (S.matchFolded) { S.matchFolded = false; saveSettings(); }
      Haptic.pattern([18, 70, 40]);
      toast('Match record saved');
      history.back();
      renderMatches();
    }
  };
  $('#mfModes').addEventListener('click', (e) => {
    const b = e.target.closest('[data-mode]'); if (!b) return;
    if (MatchLog.f.mode === b.dataset.mode) return;
    MatchLog.f.mode = b.dataset.mode;
    MatchLog.renderModes();
    MatchLog.renderMaps(true);
  });
  $('#mfMaps').addEventListener('click', (e) => {
    const b = e.target.closest('[data-map]'); if (!b) return;
    MatchLog.f.map = b.dataset.map;
    MatchLog.renderMaps(false);
  });
  $('#sheet-match').addEventListener('click', (e) => {
    const st = e.target.closest('[data-step]');
    if (st) { MatchLog.setStat(st.dataset.step, MatchLog.f[st.dataset.step] + (+st.dataset.dir)); return; }
    const ad = e.target.closest('[data-add]');
    if (ad) { const a = +ad.dataset.add; MatchLog.setCash(a === 0 ? 0 : MatchLog.f.cash + a); Haptic.tap(); }
  });
  ['k', 'r', 'd'].forEach((x) => {
    const el = $('#mf' + x.toUpperCase());
    el.addEventListener('input', () => { MatchLog.f[x] = clampInt(el.value, 99); });
    el.addEventListener('blur', () => { el.value = MatchLog.f[x]; });
    el.addEventListener('focus', () => el.select());
  });
  $('#mfCash').addEventListener('input', (e) => {
    const digits = e.target.value.replace(/\D/g, '').slice(0, 8);
    MatchLog.f.cash = +digits || 0;
    e.target.value = digits ? fmtNum(+digits) : '';
  });
  $('#saveMatch').addEventListener('click', () => MatchLog.save());

  /* ---------- Vision AI photo scanner UI ---------- */
  const VisionUI = {
    curProvider: 'gemini',
    scanning: false,
    cfg() { return Object.assign({}, DEFAULT_VISION, S.vision || {}); },
    isReady() {
      const c = this.cfg();
      if (c.provider === 'custom') return !!(c.customUrl && c.customUrl.trim() && c.model && c.model.trim());
      return !!(c.apiKey && c.apiKey.trim());
    },
    syncLabels() {
      const c = this.cfg();
      const preset = (window.TFVision && window.TFVision.PROVIDERS[c.provider]) || { name: c.provider };
      const ready = this.isReady();
      const sub = $('#optVisionSub');
      if (sub) {
        sub.textContent = ready
          ? `${preset.name} (${c.model || preset.model})${c.playerName ? ' · ' + c.playerName : ''}`
          : 'Not configured · Tap to set Vision API key';
      }
      const lbl = $('#scanCfgLabel');
      if (lbl) lbl.textContent = ready ? preset.name.split(' ')[0] : 'Setup';
      const cfgBtn = $('#openVisionCfg');
      if (cfgBtn) cfgBtn.classList.toggle('ready', ready);
    },
    resetScanUI() {
      this.scanning = false;
      $('#scanPreview').classList.add('hidden');
      $('#scanPreview').classList.remove('zoomed');
      $('#scanLaser').classList.add('hidden');
      $('#scanStatus').classList.add('hidden');
      $('#scanStatus').className = 'scan-status hidden';
      $('#scanStatus').textContent = '';
      $('#scanCamInput').value = '';
      $('#scanGalInput').value = '';
      this.clearWarns();
    },
    clearWarns() {
      $$('#sheet-match .warn-field').forEach((el) => el.classList.remove('warn-field'));
    },
    open() {
      const c = this.cfg();
      this.curProvider = window.TFVision.PROVIDERS[c.provider] ? c.provider : 'gemini';
      this.renderProviders();
      $('#vcPlayer').value = c.playerName || '';
      $('#vcKey').value = c.apiKey || '';
      $('#vcKey').type = 'password';
      $('#vcModel').value = c.model || window.TFVision.PROVIDERS[this.curProvider].model || '';
      $('#vcUrl').value = c.customUrl || '';
      $('#vcTestOut').classList.add('hidden');
      this.syncProviderFields();
    },
    close() { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); },
    renderProviders() {
      const P = window.TFVision.PROVIDERS;
      $('#vcProviders').innerHTML = Object.keys(P).map((k, i) =>
        `<button class="mode-chip ${k === this.curProvider ? 'on' : ''}" data-prov="${k}" style="--c:var(--red);--i:${i}">${esc(P[k].name)}</button>`).join('');
    },
    syncProviderFields() {
      const p = window.TFVision.PROVIDERS[this.curProvider];
      $('#vcHint').textContent = p ? p.hint : '';
      const isCust = this.curProvider === 'custom';
      $('#vcUrlTag').textContent = isCust ? 'Required' : 'Optional proxy';
      $('#vcUrl').placeholder = p && p.url ? p.url : 'https://api.example.com/v1/chat/completions';
      if (p && p.model && !$('#vcModel').value.trim()) $('#vcModel').value = p.model;
    },
    readForm() {
      const p = window.TFVision.PROVIDERS[this.curProvider] || {};
      return {
        provider: this.curProvider,
        playerName: $('#vcPlayer').value.trim().slice(0, 40),
        apiKey: $('#vcKey').value.trim(),
        model: ($('#vcModel').value.trim() || p.model || ''),
        customUrl: $('#vcUrl').value.trim()
      };
    },
    save() {
      const c = this.readForm();
      S.vision = c;
      saveSettings();
      this.syncLabels();
      Haptic.pattern([18, 60, 40]);
      toast('Vision AI setup saved');
      history.back();
    },
    async test() {
      const out = $('#vcTestOut');
      const c = this.readForm();
      out.className = 'vc-test-out';
      out.textContent = 'Testing connection…';
      $('#vcTestBtn').disabled = true;
      try {
        await window.TFVision.testConnection(c);
        out.className = 'vc-test-out ok';
        out.textContent = '✓ Connection verified! Ready to scan scoreboards.';
        Haptic.medium();
      } catch (e) {
        out.className = 'vc-test-out err';
        out.textContent = '✕ ' + (e && e.message ? e.message : String(e));
        Haptic.heavy();
      } finally {
        $('#vcTestBtn').disabled = false;
      }
    },
    triggerPick(kind) {
      if (this.scanning) return;
      if (!this.isReady()) {
        Haptic.medium();
        toast('Configure a Vision AI key first', 'i-info');
        openPage('vision');
        return;
      }
      const inp = $(kind === 'cam' ? '#scanCamInput' : '#scanGalInput');
      inp.value = '';
      inp.click();
    },
    applyResult(res) {
      this.clearWarns();
      if (res.mode && MODES.includes(res.mode)) {
        MatchLog.f.mode = res.mode;
        MatchLog.renderModes();
      }
      if (res.map) {
        const pool = MODE_MAPS[MatchLog.f.mode] || STD_MAPS;
        if (pool.includes(res.map)) MatchLog.f.map = res.map;
      }
      MatchLog.renderMaps(true);
      MatchLog.setStat('k', res.k);
      MatchLog.setStat('r', res.r);
      MatchLog.setStat('d', res.d);
      MatchLog.setCash(res.cash);

      const u = new Set(res.uncertain || []);
      if (u.has('mode')) $('#mfModes').classList.add('warn-field');
      if (u.has('map')) $('#mfMaps').classList.add('warn-field');
      if (u.has('kills') || u.has('k')) $('.stepper.k').classList.add('warn-field');
      if (u.has('revives') || u.has('r')) $('.stepper.r').classList.add('warn-field');
      if (u.has('deaths') || u.has('d')) $('.stepper.d').classList.add('warn-field');
      if (u.has('cash') || u.has('cashout')) $('.cash-field').classList.add('warn-field');

      const st = $('#scanStatus');
      const warnList = res.uncertain.filter((x) => ['mode', 'map', 'kills', 'revives', 'deaths', 'cash'].includes(x));
      const rowInfo = res.player ? `Row: ${res.player}` : (res.note || 'Scoreboard parsed');
      if (warnList.length || res.confidence === 'low') {
        st.className = 'scan-status warn';
        st.textContent = `⚠ ${rowInfo} · Please double-check: ${warnList.join(', ') || 'values'}`;
      } else {
        st.className = 'scan-status ok';
        st.textContent = `✓ ${rowInfo} · ${res.confidence.toUpperCase()} confidence — tap Save`;
      }
    },
    async handleFile(file) {
      if (!file || this.scanning) return;
      this.scanning = true;
      this.clearWarns();
      const prev = $('#scanPreview'), thumb = $('#scanThumb'), laser = $('#scanLaser'), st = $('#scanStatus');
      const objUrl = URL.createObjectURL(file);
      thumb.src = objUrl;
      prev.classList.remove('hidden', 'zoomed');
      laser.classList.remove('hidden');
      st.className = 'scan-status';
      st.textContent = 'Analyzing scoreboard photo…';
      Haptic.medium();
      try {
        const { img, result } = await window.TFVision.scanPhoto(file, this.cfg(), MODES, MODE_MAPS);
        thumb.src = img.dataUrl;
        URL.revokeObjectURL(objUrl);
        laser.classList.add('hidden');
        this.applyResult(result);
        Haptic.pattern([18, 60, 40]);
      } catch (e) {
        URL.revokeObjectURL(objUrl);
        laser.classList.add('hidden');
        st.className = 'scan-status err';
        st.textContent = '✕ Scan failed: ' + (e && e.message ? e.message : String(e));
        Haptic.heavy();
      } finally {
        this.scanning = false;
      }
    }
  };

  $('#scanMatchBtn').addEventListener('click', () => {
    if (!VisionUI.isReady()) { openPage('vision'); return; }
    openPage('match');
    $('#scanCard').animate([{ transform: 'scale(.97)' }, { transform: 'scale(1.02)' }, { transform: 'none' }], { duration: 420 });
  });
  $('#btnScanCam').addEventListener('click', () => VisionUI.triggerPick('cam'));
  $('#btnScanGal').addEventListener('click', () => VisionUI.triggerPick('gal'));
  $('#scanCamInput').addEventListener('change', (e) => { if (e.target.files[0]) VisionUI.handleFile(e.target.files[0]); });
  $('#scanGalInput').addEventListener('change', (e) => { if (e.target.files[0]) VisionUI.handleFile(e.target.files[0]); });
  $('#scanPreview').addEventListener('click', () => $('#scanPreview').classList.toggle('zoomed'));
  $('#vcProviders').addEventListener('click', (e) => {
    const b = e.target.closest('[data-prov]'); if (!b) return;
    VisionUI.curProvider = b.dataset.prov;
    const p = window.TFVision.PROVIDERS[VisionUI.curProvider];
    $('#vcModel').value = p ? p.model : '';
    if (VisionUI.curProvider !== 'custom') $('#vcUrl').value = '';
    VisionUI.renderProviders();
    VisionUI.syncProviderFields();
  });
  $('#vcEye').addEventListener('click', () => {
    const inp = $('#vcKey');
    inp.type = inp.type === 'password' ? 'text' : 'password';
  });
  $('#vcTestBtn').addEventListener('click', () => VisionUI.test());
  $('#vcSaveBtn').addEventListener('click', () => VisionUI.save());

  const MATCH_PREVIEW = 3;
  let matchShowAll = false;

  function matchCardHTML(m, i) {
    const dk = DARK_MODES.includes(m.mode);
    const kd1 = (m.k / Math.max(1, m.d)).toFixed(2);
    const mapTag = m.map ? `<span class="map-tag">${icon('i-map')}<span>${esc(m.map)}</span></span>` : '';
    return `<article class="card strat-card match-card rise" style="--c:${MODE_COLORS[m.mode] || 'var(--red)'};--i:${Math.min(i, 8)}" data-id="${esc(m.id)}">
      <div class="strat-head"><span class="type-badge ${dk ? 'ink-dark' : ''}">${icon('i-flag')}${esc(m.mode)}</span>${mapTag}<span class="strat-date" style="margin-left:auto">${fmtDate(m.ts)}</span></div>
      <div class="match-stats">
        <div class="mstat k">${icon('i-crosshair')}<b>${m.k}</b><small>Kills</small></div>
        <div class="mstat r">${icon('i-revive')}<b>${m.r}</b><small>Revives</small></div>
        <div class="mstat d">${icon('i-skull')}<b>${m.d}</b><small>Deaths</small></div>
      </div>
      <div class="match-cash">${icon('i-cash')}<b>${fmtCash(m.cash)}</b><span>cashed out</span></div>
      <div class="strat-foot"><span class="kd-tag">K/D ${kd1}</span><span class="spacer"></span><button class="chip-btn del" data-mdel="${esc(m.id)}">${icon('i-trash')}Delete</button></div></article>`;
  }

  function renderMatches() {
    const list = matches.slice().sort((a, b) => b.ts - a.ts);
    $('#matchCount').textContent = list.length;
    const sum = $('#matchSummary'), box = $('#matchList'), wrap = $('#matchListWrap');
    if (!list.length) {
      matchShowAll = false;
      sum.innerHTML = `<div class="match-empty">${icon('i-crosshair')}<div><b>No matches logged</b><span>Tap SCAN or ADD to record kills, revives, deaths and your cashout.</span></div></div>`;
      box.innerHTML = '';
      wrap.classList.remove('folded');
      return;
    }
    if (list.length <= MATCH_PREVIEW) matchShowAll = false;
    const folded = !!S.matchFolded;
    const T = list.reduce((a, m) => ({ k: a.k + m.k, r: a.r + m.r, d: a.d + m.d, cash: a.cash + m.cash }), { k: 0, r: 0, d: 0, cash: 0 });
    const kd = (T.k / Math.max(1, T.d)).toFixed(2);
    const items = [['Matches', list.length], ['K/D', kd], ['Revives', T.r], ['Total cash', fmtCash(T.cash)], ['Avg cash', fmtCash(Math.round(T.cash / list.length))], ['Best cash', fmtCash(Math.max(...list.map((m) => m.cash)))]];
    const hiddenN = Math.max(0, list.length - MATCH_PREVIEW);
    const statusHint = folded
      ? `${list.length} ${list.length === 1 ? 'record' : 'records'} folded`
      : (hiddenN && !matchShowAll ? `Showing latest ${MATCH_PREVIEW} of ${list.length}` : `Showing all ${list.length}`);
    sum.innerHTML = `<div class="ms-grid">${items.map((it, i) => `<div class="ms-item" style="--i:${i}"><b>${it[1]}</b><small>${it[0]}</small></div>`).join('')}</div>
      <button class="match-fold-bar ${folded ? 'folded' : ''}" id="matchFoldBar" data-noh aria-expanded="${!folded}">
        <span class="mf-hint">${statusHint}</span>
        <span class="mf-act"><span>${folded ? 'Expand Log' : 'Fold Log'}</span>${icon('i-down')}</span>
      </button>`;

    const head = list.slice(0, MATCH_PREVIEW);
    const tail = list.slice(MATCH_PREVIEW);
    let html = head.map((m, i) => matchCardHTML(m, i)).join('');
    if (tail.length) {
      html += `<div class="match-extra-wrap ${matchShowAll ? 'open' : ''}" id="matchExtraWrap"><div class="match-extra-inner"><div class="strat-list match-extra-list">${tail.map((m, i) => matchCardHTML(m, i)).join('')}</div></div></div>`;
      html += `<button class="match-more-btn ${matchShowAll ? 'open' : ''}" id="matchMoreBtn" data-noh><span>${matchShowAll ? `Fold Older (${tail.length})` : `Show ${tail.length} More ${tail.length === 1 ? 'Match' : 'Matches'}`}</span>${icon('i-down')}</button>`;
    }
    box.innerHTML = html;
    wrap.classList.toggle('folded', folded);

    if (matchFlashId) {
      const c = $(`.match-card[data-id="${matchFlashId}"]`, box);
      if (c) c.animate([{ transform: 'scale(.94)', filter: 'brightness(1.4)' }, { transform: 'scale(1.02)' }, { transform: 'none' }], { duration: 600, easing: 'cubic-bezier(.34,1.56,.64,1)' });
      matchFlashId = null;
    }
  }

  $('#matchSummary').addEventListener('click', (e) => {
    const bar = e.target.closest('#matchFoldBar'); if (!bar) return;
    const willFold = !S.matchFolded;
    S.matchFolded = willFold;
    saveSettings();
    const wrap = $('#matchListWrap');
    wrap.classList.toggle('folded', willFold);
    bar.classList.toggle('folded', willFold);
    bar.setAttribute('aria-expanded', String(!willFold));
    const listLen = matches.length;
    const hiddenN = Math.max(0, listLen - MATCH_PREVIEW);
    $('.mf-hint', bar).textContent = willFold
      ? `${listLen} ${listLen === 1 ? 'record' : 'records'} folded`
      : (hiddenN && !matchShowAll ? `Showing latest ${MATCH_PREVIEW} of ${listLen}` : `Showing all ${listLen}`);
    $('.mf-act span', bar).textContent = willFold ? 'Expand Log' : 'Fold Log';
    if (willFold) {
      Haptic.pattern([20, 32, 10]);
    } else {
      Haptic.pattern([12, 36, 22]);
      $$('#matchList > .match-card', wrap).forEach((el, i) => {
        el.style.animation = 'none'; void el.offsetWidth;
        el.style.setProperty('--i', i); el.style.animation = '';
      });
    }
  });

  $('#matchList').addEventListener('click', async (e) => {
    const more = e.target.closest('#matchMoreBtn');
    if (more) {
      matchShowAll = !matchShowAll;
      const ex = $('#matchExtraWrap');
      const tailN = Math.max(0, matches.length - MATCH_PREVIEW);
      if (ex) ex.classList.toggle('open', matchShowAll);
      more.classList.toggle('open', matchShowAll);
      $('span', more).textContent = matchShowAll ? `Fold Older (${tailN})` : `Show ${tailN} More ${tailN === 1 ? 'Match' : 'Matches'}`;
      const hint = $('#matchFoldBar .mf-hint');
      if (hint) hint.textContent = matchShowAll ? `Showing all ${matches.length}` : `Showing latest ${MATCH_PREVIEW} of ${matches.length}`;
      if (matchShowAll) {
        Haptic.pattern([12, 36, 22]);
        $$('.match-card', ex).forEach((el, i) => {
          el.style.animation = 'none'; void el.offsetWidth;
          el.style.setProperty('--i', Math.min(i, 8)); el.style.animation = '';
        });
      } else {
        Haptic.pattern([20, 32, 10]);
        const sumEl = $('#matchSummary');
        const v = $('#view-data');
        if (sumEl && v && v.scrollTop > sumEl.offsetTop) {
          v.scrollTo({ top: Math.max(0, sumEl.offsetTop - 56), behavior: 'smooth' });
        }
      }
      return;
    }
    const b = e.target.closest('[data-mdel]'); if (!b) return;
    const id = b.dataset.mdel;
    const rec = matches.find((m) => m.id === id); if (!rec) return;
    Haptic.medium();
    if (!(await confirmBox('Delete record?', `${rec.mode}${rec.map ? ' · ' + rec.map : ''} · ${rec.k}/${rec.r}/${rec.d} · ${fmtCash(rec.cash)} will be removed.`))) return;
    Haptic.heavy();
    const card = b.closest('.match-card'); card.classList.add('removing');
    setTimeout(() => { matches = matches.filter((m) => m.id !== id); saveMatches(); renderMatches(); toast('Record deleted', 'i-trash'); }, 380);
  });

  function renderData() {
    renderMatches();
    const st = stealStats;
    const avg = st.attempts ? st.sumAbs / st.attempts : null;
    const cards = [
      ['Strategies', strats.length, 'saved notes'],
      ['Steal attempts', st.attempts, 'hold-to-steal runs'],
      ['Best gap', st.best == null ? '—' : '±' + st.best.toFixed(2) + 's', 'closest to target'],
      ['Perfect hits', st.perfects, avg == null ? 'avg gap —' : 'avg gap ±' + avg.toFixed(2) + 's']
    ];
    $('#statGrid').innerHTML = cards.map((c, i) => `<div class="card stat-card rise" style="--i:${i}"><small>${c[0]}</small><b>${c[1]}</b><span>${c[2]}</span></div>`).join('');

    const counts = Object.keys(TYPES).map((k) => [k, strats.filter((s) => s.type === k).length]);
    const max = Math.max(1, ...counts.map((c) => c[1]));
    $('#typeBars').innerHTML = `<h3 class="display" style="margin:0 0 4px;font-size:17px">Strategies by type</h3>` + counts.map(([k, n]) =>
      `<div class="type-bar"><span>${esc(TYPES[k].label)}</span><div class="track"><div class="fill" data-w="${(n / max) * 100}" style="background:${TYPES[k].color}"></div></div><em>${n}</em></div>`).join('');
    requestAnimationFrame(() => requestAnimationFrame(() => $$('#typeBars .fill').forEach((f) => { f.style.width = f.dataset.w + '%'; })));

    const hist = st.history.slice(-20);
    let h = '<h3>Recent steal timing</h3>';
    if (!hist.length) h += '<div class="muted">Use Hold to Steal in Tools to start tracking your timing.</div>';
    else {
      const W = 320, H = 120, mid = H / 2, lim = Math.max(0.5, ...hist.map(Math.abs));
      const bw = W / 20;
      const pw = (S.perfectWindow / lim) * (mid - 6);
      h += `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><rect x="0" y="${mid - pw}" width="${W}" height="${pw * 2}" fill="#FFF3C4"/><line x1="0" x2="${W}" y1="${mid}" y2="${mid}" stroke="#E7CFD1" stroke-width="1.5"/>` +
        hist.map((d, i) => {
          const hh = Math.max(2, (Math.abs(d) / lim) * (mid - 6));
          const col = Math.abs(d) <= S.perfectWindow + 1e-9 ? '#D99A00' : d < 0 ? '#1E7BFF' : '#E8112D';
          return `<rect x="${i * bw + 2}" y="${d < 0 ? mid : mid - hh}" width="${bw - 4}" height="${hh}" fill="${col}"><animate attributeName="height" from="0" to="${hh}" dur=".5s" fill="freeze"/></rect>`;
        }).join('') + `</svg><div class="muted" style="font-size:11.5px;margin-top:4px"><b style="color:#E8112D">■</b> late &nbsp; <b style="color:#1E7BFF">■</b> early &nbsp; <b style="color:#D99A00">■</b> perfect</div>`;
    }
    $('#stealHistory').innerHTML = h;

    $('#classList').innerHTML = CLASSES.map((c, i) => `<div class="card class-card rise" style="--i:${i}">
      <button class="class-head" data-cls>${'<div class="cls-icon">' + icon(c.icon) + '</div>'}<div><b>${c.name}</b><span>${c.desc}</span></div>
      <div class="hp">${c.hp}<small>HP</small></div>${icon('i-down', 'chev')}</button>
      <div class="weapon-chips">${c.weapons.map((w, j) => `<span style="--i:${j}">${esc(w)}</span>`).join('')}</div></div>`).join('');
    $('#modeList').innerHTML = MODES.map((m, i) => `<div class="card mode-item rise" style="--i:${i}">${icon(MODE_ICONS[i])}${m}</div>`).join('');
  }
  $('#classList').addEventListener('click', (e) => {
    const h = e.target.closest('[data-cls]'); if (!h) return;
    h.parentElement.classList.toggle('open');
  });

  /* =========================================================
     OPTIONS
     ========================================================= */
  function syncOptions() {
    $$('[data-toggle]').forEach((b) => $('.switch', b).classList.toggle('on', !!S[b.dataset.toggle]));
    $$('[data-seg]').forEach((g) => $$('button', g).forEach((b) => b.classList.toggle('on', +b.dataset.v === +S[g.dataset.seg])));
    $('#volRange').value = Math.round(S.volume * 100);
    $('#volLabel').textContent = Math.round(S.volume * 100) + '%';
    document.body.classList.toggle('reduce-motion', !!S.reduceMotion);
    VisionUI.syncLabels();
  }
  $$('[data-toggle]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.toggle; S[k] = !S[k]; saveSettings(); syncOptions();
    if (k === 'compatInput' && Pages.notebook.el.classList.contains('open')) Notebook.applyCompat();
    if (k === 'haptics' && S.haptics) Haptic.medium();
  }));
  $$('[data-seg]').forEach((g) => g.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    S[g.dataset.seg] = +b.dataset.v; saveSettings(); syncOptions();
  }));
  $('#volRange').addEventListener('input', (e) => {
    S.volume = e.target.value / 100; Sfx.setVolume(S.volume);
    $('#volLabel').textContent = e.target.value + '%';
  });
  $('#volRange').addEventListener('change', () => { saveSettings(); Haptic.tap(); });
  $('#resetSteal').addEventListener('click', async () => {
    if (!(await confirmBox('Reset timer stats?', 'Attempts, perfect hits and your best record will be cleared.', 'Reset'))) return;
    stealStats = { attempts: 0, perfects: 0, best: null, sumAbs: 0, history: [] };
    saveSteal(); renderHome(); Haptic.heavy(); toast('Timer stats reset', 'i-reset');
  });
  async function copyText(t) {
    try { await navigator.clipboard.writeText(t); return true; } catch (e) {
      const ta = $('#modalInput'); ta.focus(); ta.select();
      try { return document.execCommand('copy'); } catch (er) { return false; }
    }
  }
  $('#exportBtn').addEventListener('click', () => {
    const data = JSON.stringify({ app: 'tf-toolbox', v: 2, strategies: strats, matches });
    modal({
      title: 'Export backup', text: 'Copy this text and keep it somewhere safe.', input: true, value: data,
      buttons: [{ label: 'Close', cls: 'plain', value: null }, {
        label: 'Copy', cls: 'red', keepOpen: true,
        onClick: async (v, el) => { const ok = await copyText(v); el.textContent = ok ? 'Copied!' : 'Select & copy'; Haptic.medium(); }
      }]
    });
  });
  $('#importBtn').addEventListener('click', async () => {
    const v = await modal({ title: 'Import backup', text: 'Paste a backup exported from this app.', input: true, placeholder: '{"app":"tf-toolbox", ...}',
      buttons: [{ label: 'Cancel', cls: 'plain', value: null }, { label: 'Import', cls: 'red', value: 'input' }] });
    if (!v) return;
    try {
      const d = JSON.parse(v);
      const list = Array.isArray(d) ? d : (Array.isArray(d.strategies) ? d.strategies : []);
      if (!Array.isArray(d) && !Array.isArray(d.strategies) && !Array.isArray(d.matches)) throw new Error('bad');
      let n = 0;
      list.forEach((r) => {
        if (!r || !r.id || !TYPES[r.type]) return;
        const i = strats.findIndex((s) => s.id === r.id);
        const tmp = document.createElement('div'); tmp.innerHTML = r.html || '';
        let cleanSketch = null;
        if (r.sketch && (Array.isArray(r.sketch.s) || Array.isArray(r.sketch.l))) {
          const s = Array.isArray(r.sketch.s) ? r.sketch.s : [];
          const l = Array.isArray(r.sketch.l) ? r.sketch.l.filter((x) => x && Number.isFinite(+x.x) && Number.isFinite(+x.y) && typeof x.text === 'string' && x.text.trim())
            .map((x, idx) => ({ id: String(x.id || ('l' + idx)), x: +x.x, y: +x.y, text: x.text.trim().slice(0, 60), c: safeColor(x.c || '') || PENS[0] })) : [];
          if (s.length || l.length) cleanSketch = l.length ? { s, l } : { s };
        }
        const clean = { id: String(r.id), type: r.type, html: sanitize(tmp), text: String(r.text || tmp.innerText || ''), sketch: cleanSketch, created: +r.created || Date.now(), updated: +r.updated || Date.now() };
        if (i >= 0) strats[i] = clean; else strats.push(clean);
        n++;
      });
      saveStrats(); renderHome();
      let mn = 0;
      if (!Array.isArray(d) && Array.isArray(d.matches)) {
        d.matches.forEach((r) => {
          if (!r || !r.id || !MODES.includes(r.mode)) return;
          const c = { id: String(r.id), ts: +r.ts || Date.now(), mode: r.mode, map: typeof r.map === 'string' ? r.map.slice(0, 60) : '', k: clampInt(r.k, 99), r: clampInt(r.r, 99), d: clampInt(r.d, 99), cash: Math.max(0, Math.min(99999999, +r.cash || 0)) };
          const i = matches.findIndex((m) => m.id === c.id);
          if (i >= 0) matches[i] = c; else matches.push(c);
          mn++;
        });
        saveMatches(); renderMatches();
      }
      Haptic.pattern([20, 60, 40]); toast(`Imported ${n} strateg${n === 1 ? 'y' : 'ies'}${mn ? ` + ${mn} match${mn === 1 ? '' : 'es'}` : ''}`);
    } catch (e) { Haptic.heavy(); toast('Invalid backup text', 'i-info'); }
  });
  $('#wipeBtn').addEventListener('click', async () => {
    if (!strats.length) return toast('Nothing to delete', 'i-info');
    if (!(await confirmBox('Delete everything?', `All ${strats.length} strategies will be permanently removed.`, 'Delete all'))) return;
    strats = []; saveStrats(); renderHome(); Haptic.long(300); toast('All strategies deleted', 'i-trash');
  });
  $('#wipeMatchBtn').addEventListener('click', async () => {
    if (!matches.length) return toast('Nothing to delete', 'i-info');
    if (!(await confirmBox('Delete all records?', `All ${matches.length} match records will be permanently removed.`, 'Delete all'))) return;
    matches = []; saveMatches(); renderMatches(); Haptic.long(300); toast('All match records deleted', 'i-trash');
  });

  /* =========================================================
     BOOT
     ========================================================= */
  async function boot() {
    await Store.restoreNative();
    S = Object.assign({}, DEFAULT_SETTINGS, Store.get(KEYS.settings, {}));
    S.vision = Object.assign({}, DEFAULT_VISION, S.vision || {});
    strats = Store.get(KEYS.strats, []).filter((s) => s && s.id && TYPES[s.type]);
    matches = Store.get(KEYS.matches, []).filter((m) => m && m.id && MODES.includes(m.mode));
    stealStats = Object.assign({ attempts: 0, perfects: 0, best: null, sumAbs: 0, history: [] }, Store.get(KEYS.steal, {}));
    syncOptions();
    renderHome();
    history.replaceState({ tf: 0 }, '');

    if (isNative) {
      if (Plugins.StatusBar) {
        Plugins.StatusBar.setStyle({ style: 'DARK' }).catch(() => {});
      }
      if (Plugins.App) {
        Plugins.App.addListener('backButton', () => {
          if (isModalOpen()) return closeModal(null);
          if (stack.length) return history.back();
          if (curTab !== 'home') return switchTab('home');
          Plugins.App.exitApp();
        });
        Plugins.App.addListener('pause', () => Steal.leave());
      }
      if (Plugins.SplashScreen) Plugins.SplashScreen.hide().catch(() => {});
    } else if ('serviceWorker' in navigator && (location.protocol === 'http:' || location.protocol === 'https:')) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }

    setTimeout(() => {
      $('#splash').classList.add('gone');
      const draft = Store.get(KEYS.draft, null);
      if (draft && (draft.html || (draft.strokes && draft.strokes.length) || (draft.labels && draft.labels.length)) && TYPES[draft.type]) {
        modal({ title: 'Unsaved strategy', text: 'You have an unsaved strategy from last time. Restore it?',
          buttons: [{ label: 'Discard', cls: 'plain', value: false }, { label: 'Restore', cls: 'red', value: true }] })
          .then((ok) => { if (ok) openPage('notebook', { draft }); else Store.del(KEYS.draft); });
      }
    }, 750);
  }
  boot();

  // expose for debugging/testing
  window.TFApp = { openPage, switchTab, Steal, Notebook, Sfx, VisionUI, MatchLog, get strats() { return strats; } };
})();
