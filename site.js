// Strap ECG – web v2: motiv, běžící EKG (úvod a závěr), rozbalovací ukázky nálezů, FAQ, obsah validační zprávy.
(() => {
  const root = document.documentElement;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const css = n => getComputedStyle(root).getPropertyValue(n).trim();
  const q = s => [...document.querySelectorAll(s)];

  // --- motiv ---
  const themeBtn = document.querySelector('.theme');
  if (themeBtn) themeBtn.addEventListener('click', () => {
    const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    const next = dark ? 'light' : 'dark';
    root.dataset.theme = next;
    try { localStorage.setItem('theme', next); } catch (e) {}
    document.dispatchEvent(new Event('themechange'));
  });
  document.addEventListener('click', ev => {
    q('details.lang[open]').forEach(d => { if (!d.contains(ev.target)) d.open = false; });
  });

  // --- běžící křivka: nová stopa se kreslí u červené tečky, stará před ní plynule mizí ---
  // source(i) vrací pro i-tý sloupec {v: výchylka, k: '' | 'i' (nepravidelný úsek) | 'e' (časný stah)}
  const PXPS = 140, FADE = 170;
  const sweep = (canvas, source, opt = {}) => {
    const ctx = canvas.getContext('2d');
    let W = 0, H = 0, head = 0, colV, colK, last = 0, running = false, visible = true, col = {};
    const readColors = () => { col = { ink: css('--ink'), warn: css('--warn'), minor: css('--minor'), alert: css('--alert'), brand: css('--brand') }; };
    const put = x => { const s = source(); colV[x] = s.v; colK[x] = s.k === 'i' ? 1 : s.k === 'e' ? 2 : s.k === 's' ? 3 : 0; };
    const Y = v => H * (opt.base || 0.66) - v * H * (opt.gain || 0.46);
    // průhlednost staré stopy: 0 těsně za tečkou, plná až po FADE pixelech
    const old = x => { const d = (x - head + W) % W; return d >= FADE ? 1 : Math.pow(d / FADE, 1.6); };
    const draw = () => {
      ctx.clearRect(0, 0, W, H);
      const h = Math.floor(head);
      for (let x = 0; x < W; x++) {           // podbarvení
        if (!colK[x]) continue;
        let e = x; while (e < W && colK[e] === colK[x] && (e < h) === (x < h) && e - x < 6) e++;
        ctx.globalAlpha = x < h ? 0.15 : 0.07 * old(x);
        ctx.fillStyle = colK[x] === 1 ? col.warn : colK[x] === 3 ? col.alert : col.minor; ctx.fillRect(x, 0, e - x, H); x = e - 1;
      }
      ctx.lineWidth = opt.width || 1.6; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.strokeStyle = col.ink;
      if (h > 1) { ctx.globalAlpha = 1; ctx.beginPath(); ctx.moveTo(0, Y(colV[0])); for (let x = 1; x < h; x++) ctx.lineTo(x, Y(colV[x])); ctx.stroke(); }
      for (let x = h + 2; x < W - 1; x += 3) {  // stará stopa po kouskách s přibývající sytostí
        const e = Math.min(W - 1, x + 3);
        ctx.globalAlpha = 0.45 * old(x); ctx.beginPath(); ctx.moveTo(x, Y(colV[x]));
        for (let i = x + 1; i <= e; i++) ctx.lineTo(i, Y(colV[i])); ctx.stroke();
      }
      if (h < W && !opt.noDot) {
        const y = Y(colV[Math.max(0, h - 1)]);
        ctx.fillStyle = col.brand; ctx.globalAlpha = 0.2; ctx.beginPath(); ctx.arc(h, y, 10, 0, 7); ctx.fill();
        ctx.globalAlpha = 1; ctx.beginPath(); ctx.arc(h, y, 4.5, 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1;
    };
    const fill = () => { for (let x = 0; x < W; x++) put(x); };
    const resize = () => {
      const r = canvas.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2), w = Math.max(200, Math.round(r.width));
      if (w === W) return;
      W = w; H = Math.round(r.height);
      canvas.width = W * dpr; canvas.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      colV = new Float32Array(W); colK = new Uint8Array(W);
      fill(); head = still ? W : Math.round(W * (opt.start || 0.71)); draw();   // plátno je plné hned po načtení
    };
    const frame = t => {
      if (!running) return;
      const dt = Math.min(0.05, (t - last) / 1000); last = t;
      const prev = Math.floor(head); head += dt * PXPS;
      for (let x = prev; x < Math.floor(head); x++) put(x % W);
      if (head >= W) head -= W;
      draw(); requestAnimationFrame(frame);
    };
    const start = () => { if (running || still || !visible || document.hidden) return; running = true; last = performance.now(); requestAnimationFrame(frame); };
    const stop = () => { running = false; };
    readColors(); resize(); start();
    document.addEventListener('themechange', () => { readColors(); draw(); });
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { readColors(); draw(); });
    addEventListener('resize', resize);
    document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
    if ('IntersectionObserver' in window) new IntersectionObserver(es => { visible = es[0].isIntersecting; visible ? start() : stop(); }).observe(canvas);
    return { refill: () => { if (still) { fill(); draw(); } } };
  };

  // --- živá ukázka v úvodu ---
  const dataEl = document.getElementById('demo-data');
  const live = document.querySelector('.live');
  if (dataEl && live) {
    const D = JSON.parse(dataEl.textContent), FS = D.fs;
    const buttons = [...live.querySelectorAll('.switch button')];
    const order = buttons.map(b => b.dataset.s);
    let cur = order[0], pos = 0, touched = false;
    const source = () => {
      const L = D.loops[cur], n = L.y.length, i = Math.floor(pos) % n, f = pos - Math.floor(pos);
      const v = (L.y[i] + (L.y[(i + 1) % n] - L.y[i]) * f) / 1000;
      const k = cur === 'irregular' ? 'i' : cur === 'sustained' ? 's' : L.f.some(r => i >= r[0] && i <= r[1]) ? 'e' : '';
      pos += FS / PXPS; if (pos >= n) pos -= n;
      return { v, k };
    };
    const sw = sweep(live.querySelector('canvas'), source);
    const roll = (el, to) => {
      const from = parseInt(el.textContent, 10) || 0;
      if (still || from === to) { el.textContent = to; return; }
      const t0 = performance.now();
      const step = t => { const k = Math.min(1, (t - t0) / 400); el.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    };
    const miniPlot = () => {
      const c = document.querySelector('.ph-plot canvas'); if (!c) return;
      const r = c.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2), w = Math.round(r.width), h = Math.round(r.height);
      c.width = w * dpr; c.height = h * dpr; const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const L = D.loops[cur], n = Math.min(L.y.length, FS * 6);
      g.globalAlpha = 0.18; g.fillStyle = cur === 'irregular' ? '#E8791A' : cur === 'sustained' ? '#D2312F' : '#D9A400';
      if (cur === 'irregular' || cur === 'sustained') g.fillRect(0, 0, w, h);
      else L.f.forEach(f => { if (f[0] < n) g.fillRect(f[0] / n * w, 0, (Math.min(f[1], n) - f[0]) / n * w, h); });
      g.globalAlpha = 1; g.strokeStyle = '#111'; g.lineWidth = 1; g.lineJoin = 'round'; g.beginPath();
      for (let i = 0; i < n; i++) { const x = i / (n - 1) * w, y = h * 0.62 - L.y[i] / 1000 * h * 0.36; i ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.stroke();
    };
    const cv = sel => {
      const c = document.querySelector(sel); if (!c) return null;
      const r = c.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2), w = Math.round(r.width), h = Math.round(r.height);
      c.width = w * dpr; c.height = h * dpr; const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.lineJoin = 'round';
      return { g, w, h };
    };
    const charts = () => {
      const S = D.states[cur], L = D.loops[cur];
      let c = cv('.c-hr');
      if (c) {                                  // tep v čase
        const { g, w, h } = c, a = S.hrs, lo = Math.floor((Math.min(...a) - 5) / 10) * 10, hi = Math.ceil((Math.max(...a) + 5) / 10) * 10, L0 = 22;
        g.font = '7px Inter,system-ui,sans-serif'; g.fillStyle = '#8A8F98'; g.strokeStyle = '#E6E8EC'; g.lineWidth = 1; g.textBaseline = 'middle';
        for (let v = lo; v <= hi; v += (hi - lo) > 60 ? 20 : 10) { const y = h - 4 - (v - lo) / (hi - lo) * (h - 10); g.beginPath(); g.moveTo(L0, y); g.lineTo(w, y); g.stroke(); g.fillText(v, 0, y); }
        g.strokeStyle = '#E5484D'; g.lineWidth = 1.2; g.beginPath();
        a.forEach((v, i) => { const x = L0 + i / (a.length - 1) * (w - L0), y = h - 4 - (v - lo) / (hi - lo) * (h - 10); i ? g.lineTo(x, y) : g.moveTo(x, y); });
        g.stroke();
      }
      c = cv('.c-poin');
      if (c) {                                  // Poincarého graf
        const { g, w, h } = c, p = S.poin, all = p.flat(), lo = Math.max(250, Math.min(...all) - 50), hi = Math.max(...all) + 50, R = 26, B = 12;
        const X = v => (v - lo) / (hi - lo) * (w - R), Y = v => (h - B) - (v - lo) / (hi - lo) * (h - B);
        g.font = '7px Inter,system-ui,sans-serif'; g.fillStyle = '#8A8F98'; g.strokeStyle = '#E6E8EC'; g.lineWidth = 1;
        const step = (hi - lo) > 900 ? 400 : 200;
        for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
          g.beginPath(); g.moveTo(0, Y(v)); g.lineTo(w - R, Y(v)); g.stroke(); g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText(v.toLocaleString('en-US'), w - R + 4, Y(v));
          g.setLineDash([2, 2]); g.beginPath(); g.moveTo(X(v), 0); g.lineTo(X(v), h - B); g.stroke(); g.setLineDash([]); g.textBaseline = 'bottom'; g.textAlign = 'center'; g.fillText(v.toLocaleString('en-US'), X(v), h);
        }
        g.fillStyle = 'rgba(255,59,48,.35)';
        p.forEach(q2 => { g.beginPath(); g.arc(X(q2[0]), Y(q2[1]), 1.3, 0, 7); g.fill(); });
      }
      c = cv('.c-beat');
      if (c) {                                  // průměrný stah
        const { g, w, h } = c, a = L.b, mx = Math.max(...a), mn = Math.min(...a);
        g.strokeStyle = '#F3C7CC'; g.lineWidth = 0.5;
        for (let x = 0; x <= w; x += w / 14) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
        for (let y = 0; y <= h; y += h / 6) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
        g.strokeStyle = '#111'; g.lineWidth = 1.3; g.beginPath();
        a.forEach((v, i) => { const x = i / (a.length - 1) * w, y = 8 + (mx - v) / (mx - mn) * (h - 16); i ? g.lineTo(x, y) : g.moveTo(x, y); });
        g.stroke();
      }
    };
    const scroller = document.querySelector('.ph-scroll');
    const apply = first => {
      const S = D.states[cur];
      buttons.forEach(b => { const on = b.dataset.s === cur; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; });
      q('[data-state]').forEach(el => { el.dataset.s = cur; });
      const set = () => {
        q('[data-t]').forEach(el => { const v = S[el.dataset.t]; if (v != null) el.textContent = v; });
        q('[data-show]').forEach(el => { el.hidden = !el.dataset.show.split(' ').includes(cur); });
        q('[data-icon-for]').forEach(el => { el.hidden = !el.dataset.iconFor.split(' ').includes(cur); });
        miniPlot(); charts(); if (scroller) scroller.scrollTop = 0;
      };
      if (first || still) { set(); q('[data-n]').forEach(el => { el.textContent = S[el.dataset.n]; }); return; }
      q('.swap').forEach(el => el.classList.add('out'));
      setTimeout(() => { set(); q('.swap').forEach(el => el.classList.remove('out')); }, 200);
      q('[data-n]').forEach(el => roll(el, S[el.dataset.n]));
    };
    const select = (name, user) => {
      if (user) touched = true;
      if (name === cur) return;
      cur = name; pos = 0; sw.refill(); apply(false);
    };
    buttons.forEach((b, i) => {
      b.addEventListener('click', () => select(b.dataset.s, true));
      b.addEventListener('keydown', ev => {
        const d = ev.key === 'ArrowRight' || ev.key === 'ArrowDown' ? 1 : ev.key === 'ArrowLeft' || ev.key === 'ArrowUp' ? -1 : 0;
        if (!d) return; ev.preventDefault();
        const nb = buttons[(i + d + buttons.length) % buttons.length]; nb.focus(); select(nb.dataset.s, true);
      });
    });
    ['pointerdown', 'keydown'].forEach(e => addEventListener(e, () => { touched = true; }, { once: true, passive: true }));
    apply(true);
    addEventListener('resize', () => { miniPlot(); charts(); });
    // první návštěva: po 6 s bez zásahu jednou přepne na nepravidelný rytmus
    if (!still) setTimeout(() => { if (!touched && cur === order[0]) select('irregular', false); }, 6000);
  }

  // --- závěr: stejná běžící křivka s pravidelným rytmem ---
  const fin = document.querySelector('.final canvas');
  if (fin) {
    let t = 0;
    const g = (ph, c, w, a) => a * Math.exp(-(((ph - c) / w) ** 2));
    sweep(fin, () => {
      const ph = (t * 62 / 60) % 1; t += 1 / PXPS;
      return { v: g(ph, .18, .03, .12) - g(ph, .30, .008, .12) + g(ph, .32, .011, 1) - g(ph, .345, .01, .28) + g(ph, .58, .05, .22), k: '' };
    }, { base: 0.62, gain: 0.36, width: 2, start: 0.82 });
  }

  // --- nálezy: ukázka se plynule rozbalí pod řádkem dlaždice, otevřená je vždy jen jedna ---
  const grid = document.querySelector('.fgrid');
  if (grid) {
    const tiles = [...grid.querySelectorAll('.ftile')];
    const panel = grid.querySelector('.fpanel'), inner = panel.querySelector('.fp-in');
    let open = null, timer = 0;
    const rowEnd = t => { const row = tiles.filter(x => x.offsetTop === t.offsetTop); return row[row.length - 1]; };
    const fillPanel = t => {
      inner.replaceChildren(document.getElementById('f-' + t.dataset.f).content.cloneNode(true));
      inner.querySelector('.fp-close').addEventListener('click', () => { const b = open; close(); b && b.focus(); });
    };
    const close = () => {
      if (!open) return;
      open.setAttribute('aria-expanded', 'false'); open = null;
      panel.classList.remove('open');
      clearTimeout(timer); timer = setTimeout(() => { panel.hidden = true; }, still ? 0 : 420);
    };
    const show = t => {
      if (open === t) { close(); return; }
      const sameRow = open && !panel.hidden && rowEnd(open) === rowEnd(t);
      if (open) open.setAttribute('aria-expanded', 'false');
      clearTimeout(timer);
      open = t; t.setAttribute('aria-expanded', 'true');
      if (sameRow) {                              // stejný řádek: panel zůstane, obsah se prolne
        inner.classList.add('swap-out');
        setTimeout(() => { fillPanel(t); inner.classList.remove('swap-out'); panel.classList.remove('open'); void panel.offsetWidth; panel.classList.add('open'); }, still ? 0 : 160);
        return;
      }
      panel.classList.remove('open'); panel.hidden = true;
      fillPanel(t); rowEnd(t).after(panel); panel.hidden = false;
      void panel.offsetWidth; panel.classList.add('open');
    };
    tiles.forEach(t => t.addEventListener('click', () => show(t)));
    addEventListener('resize', () => { if (open && rowEnd(open).nextElementSibling !== panel) rowEnd(open).after(panel); });
    const m = location.hash.match(/^#f-(\w+)$/);
    if (m) { const t = tiles.find(x => x.dataset.f === m[1]); if (t) show(t); }
  }

  // --- FAQ: plynulé rozbalení ---
  q('.faq-list details').forEach(d => {
    if (d.open) d.classList.add('on');
    d.querySelector('summary').addEventListener('click', ev => {
      ev.preventDefault();
      if (d.classList.contains('on')) { d.classList.remove('on'); setTimeout(() => { if (!d.classList.contains('on')) d.open = false; }, still ? 0 : 320); }
      else { d.open = true; void d.offsetWidth; d.classList.add('on'); }
    });
  });

  // --- validační zpráva: zvýraznění aktuální kapitoly v obsahu ---
  const toc = document.querySelector('.toc');
  if (toc && 'IntersectionObserver' in window) {
    const links = [...toc.querySelectorAll('a[href^="#"]')];
    const map = new Map(links.map(a => [document.getElementById(a.getAttribute('href').slice(1)), a]));
    const io = new IntersectionObserver(es => es.forEach(x => {
      if (!x.isIntersecting) return;
      links.forEach(a => a.classList.remove('on')); const a = map.get(x.target); if (a) a.classList.add('on');
    }), { rootMargin: '-130px 0px -70% 0px' });
    map.forEach((a, el) => el && io.observe(el));
  }
})();
