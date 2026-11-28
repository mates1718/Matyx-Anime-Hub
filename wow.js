/* Matyx WOW layer – interaktivita nad stávajícím UI (nezasahuje do přehrávače). */
(() => {
  'use strict';
  const body = document.body;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const FX_KEY = 'matyx-wow-fx';
  let fx = 'full';
  try { fx = localStorage.getItem(FX_KEY) || 'full'; } catch {}
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const typing = t => t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  const playerOpen = () => body.classList.contains('native-open') || !document.getElementById('nativePlayer')?.hidden;
  const hexRgb = hex => { const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return null; const v = parseInt(m[1], 16); return [v >> 16 & 255, v >> 8 & 255, v & 255]; };
  const boost = rgb => { // dostatečně svítivá barva pro neon
    const [r, g, b] = rgb, max = Math.max(r, g, b) || 1, k = Math.max(1, 200 / max);
    return [r, g, b].map(v => Math.min(255, Math.round(v * k)));
  };

  function applyFx() {
    body.classList.toggle('wow', fx !== 'off');
    body.classList.toggle('wow-lite', fx === 'lite');
  }
  applyFx();

  /* ---------- toasty ---------- */
  const toasts = el('div', 'wow-toasts'); body.append(toasts);
  function toast(text, ms = 2600) {
    const t = el('div', 'wow-toast', text); toasts.append(t);
    setTimeout(() => { t.classList.add('out'); t.addEventListener('animationend', () => t.remove(), { once: true }); }, ms);
  }
  window.wowToast = toast;

  /* ---------- akcentová barva ---------- */
  let accentRgb = [152, 80, 255];
  function setAccent(hex) {
    const rgb = hexRgb(hex); if (!rgb) return;
    accentRgb = boost(rgb);
    const css = `rgb(${accentRgb.join(',')})`;
    document.documentElement.style.setProperty('--wow-accent', css);
    document.documentElement.style.setProperty('--wow-rgb', accentRgb.join(','));
  }

  /* ---------- živé pozadí (aurora + částice) ---------- */
  const canvas = el('canvas'); canvas.id = 'wowCanvas'; body.prepend(canvas);
  const ctx = canvas.getContext('2d');
  const spot = el('div', 'wow-spotlight'); body.append(spot);
  const bar = el('div', 'wow-progress'); body.append(bar);
  let W = 0, H = 0, dpr = 1, mouseX = innerWidth / 2, mouseY = innerHeight / 2, drawRgb = [...accentRgb];
  const stars = Array.from({ length: 90 }, (_, i) => ({ x: Math.random(), y: Math.random(), z: .2 + Math.random() * .8, tw: Math.random() * 6.28, s: .4 + Math.random() * 1.4 }));
  function resize() { dpr = Math.min(devicePixelRatio || 1, 1.5); W = innerWidth; H = innerHeight; canvas.width = W * dpr; canvas.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); }
  resize(); addEventListener('resize', resize);
  function blob(x, y, r, rgb, a) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  let last = 0;
  function frame(t) {
    requestAnimationFrame(frame);
    if (fx === 'off' || reduced || document.hidden || playerOpen()) return;
    if (fx === 'lite' && t - last < 66) return; // ~15 fps v lehkém režimu
    last = t;
    for (let i = 0; i < 3; i++) drawRgb[i] += (accentRgb[i] - drawRgb[i]) * .03;
    const rgb = drawRgb.map(Math.round).join(','), s = t / 1000;
    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';
    const px = (mouseX / W - .5), py = (mouseY / H - .5);
    blob(W * (.78 + Math.sin(s * .13) * .08) - px * 40, H * (.12 + Math.cos(s * .11) * .08) - py * 30, Math.max(W, H) * .55, rgb, .13);
    blob(W * (.25 + Math.cos(s * .09) * .1) - px * 25, H * (.85 + Math.sin(s * .12) * .06) - py * 20, Math.max(W, H) * .5, '255,79,216', .06);
    blob(W * (.55 + Math.sin(s * .07) * .15), H * (.5 + Math.cos(s * .08) * .15), Math.max(W, H) * .35, '70,120,255', .05);
    for (const p of stars) {
      p.y -= .00006 * p.z * 16; if (p.y < -.02) { p.y = 1.02; p.x = Math.random(); }
      const x = p.x * W - px * 30 * p.z, y = p.y * H - py * 30 * p.z;
      const a = (.35 + Math.sin(s * 1.6 + p.tw) * .3) * p.z;
      ctx.fillStyle = `rgba(${rgb},${a.toFixed(3)})`;
      ctx.beginPath(); ctx.arc(x, y, p.s * p.z, 0, 6.283); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  requestAnimationFrame(frame);

  /* ---------- kurzor, spotlight, scroll ---------- */
  let pointerTimer;
  addEventListener('pointermove', e => {
    mouseX = e.clientX; mouseY = e.clientY;
    spot.style.setProperty('--mx', `${e.clientX}px`); spot.style.setProperty('--my', `${e.clientY}px`);
    body.classList.add('wow-pointer'); clearTimeout(pointerTimer);
    pointerTimer = setTimeout(() => body.classList.remove('wow-pointer'), 2500);
  }, { passive: true });
  function onScroll() {
    const max = document.documentElement.scrollHeight - innerHeight;
    bar.style.setProperty('--p', max > 0 ? (scrollY / max).toFixed(4) : 0);
    body.classList.toggle('wow-scrolled', scrollY > 30);
  }
  addEventListener('scroll', onScroll, { passive: true }); onScroll();

  /* ---------- sidebar: klouzavá pilulka ---------- */
  const nav = document.querySelector('.main-nav:not(.secondary-nav)');
  const pill = el('div', 'wow-nav-pill'); nav?.prepend(pill);
  function movePill() {
    if (!nav) return;
    const active = nav.querySelector('.nav-item.active');
    if (!active) { pill.style.opacity = 0; return; }
    pill.style.opacity = 1; pill.style.height = `${active.offsetHeight}px`;
    pill.style.transform = `translateY(${active.offsetTop}px)`;
  }
  if (nav) new MutationObserver(movePill).observe(nav, { subtree: true, attributes: true, attributeFilter: ['class'] });
  addEventListener('resize', movePill); setTimeout(movePill, 50);
  document.querySelectorAll('.nav-item').forEach(item => item.addEventListener('pointermove', e => {
    const r = item.getBoundingClientRect();
    item.style.setProperty('--lx', `${e.clientX - r.left}px`); item.style.setProperty('--ly', `${e.clientY - r.top}px`);
  }, { passive: true }));
  document.querySelector('.logo')?.addEventListener('click', () => burst(innerWidth * .08, 60, '✦', 10));

  /* ---------- ripple + magnetická tlačítka ---------- */
  document.addEventListener('pointerdown', e => {
    if (fx === 'off' || playerOpen()) return;
    const b = e.target.closest('.primary,.secondary,.nav-item,.hero-actions button,#filters button,.wow-peek-actions button');
    if (!b) return;
    const r = b.getBoundingClientRect(), size = Math.max(r.width, r.height) * 2.2, rip = el('span', 'wow-ripple');
    rip.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - r.left}px;top:${e.clientY - r.top}px`;
    b.append(rip); rip.addEventListener('animationend', () => rip.remove(), { once: true });
  });
  function magnet(b) {
    b.addEventListener('pointermove', e => {
      if (fx === 'off') return;
      const r = b.getBoundingClientRect();
      b.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * .18}px,${(e.clientY - r.top - r.height / 2) * .28}px)`;
    });
    b.addEventListener('pointerleave', () => { b.style.transform = ''; });
  }
  document.querySelectorAll('.hero-actions button').forEach(magnet);

  /* ---------- burst (srdíčka / jiskry) ---------- */
  function burst(x, y, char = '♥', count = 14) {
    if (fx === 'off' || reduced) return;
    for (let i = 0; i < count; i++) {
      const p = el('span', 'wow-burst', char), a = (Math.PI * 2 * i) / count + Math.random() * .4, d = 50 + Math.random() * 60;
      p.style.cssText = `left:${x}px;top:${y}px;--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d - 20}px;--dr:${(Math.random() - .5) * 90}deg;font-size:${10 + Math.random() * 12}px`;
      body.append(p); p.addEventListener('animationend', () => p.remove(), { once: true });
    }
  }
  document.addEventListener('click', e => {
    const fav = e.target.closest('#heroFavorite,#detailFav,.wow-peek .fav');
    if (fav) { const r = fav.getBoundingClientRect(); burst(r.left + r.width / 2, r.top + r.height / 2); }
  });

  /* ---------- karty: 3D náklon, glare, barva karty ---------- */
  const CARD = '.anime-card,.continue-card';
  let hotCard = null;
  function cardTarget(card) { return card.querySelector('.poster-button') || card.querySelector(':scope>button'); }
  function cardRgb(card) {
    const hex = card.__anime?.coverImage?.color; const rgb = hexRgb(hex);
    return rgb ? boost(rgb).join(',') : null;
  }
  document.addEventListener('pointermove', e => {
    if (fx === 'off' || reduced || playerOpen()) return;
    const card = e.target.closest?.(CARD);
    if (hotCard && hotCard !== card) cool(hotCard);
    if (!card) return;
    const t = cardTarget(card); if (!t) return;
    if (hotCard !== card) {
      hotCard = card; card.classList.add('wow-hot');
      if (!t.querySelector('.wow-glare')) t.append(el('span', 'wow-glare'));
      const rgb = cardRgb(card); if (rgb) card.style.setProperty('--card-rgb', rgb);
    }
    const r = t.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    const tilt = body.dataset.view === 'library' ? 3 : 11;
    t.style.setProperty('--ry', `${(x - .5) * tilt * 2}deg`); t.style.setProperty('--rx', `${(.5 - y) * tilt * 1.6}deg`);
    t.style.setProperty('--gx', `${x * 100}%`); t.style.setProperty('--gy', `${y * 100}%`);
  }, { passive: true });
  function cool(card) {
    card.classList.remove('wow-hot');
    const t = cardTarget(card); t?.style.removeProperty('--rx'); t?.style.removeProperty('--ry');
    if (hotCard === card) hotCard = null;
  }
  document.addEventListener('pointerleave', () => hotCard && cool(hotCard));

  /* ---------- vstupní animace nových prvků ---------- */
  const ENTER = '.anime-card,.continue-card,.reference-airing,.reference-episode,.reference-collection,.advisor-card,.profile-block';
  function enter(nodes) {
    if (fx === 'off' || reduced) return;
    let i = 0;
    for (const n of nodes) {
      if (n.closest?.('#nativePlayer')) continue;
      n.style.setProperty('--i', Math.min(i++, 14));
      n.classList.add('wow-in');
      n.addEventListener('animationend', function done(ev) { if (ev.target === n) { n.classList.remove('wow-in'); n.removeEventListener('animationend', done); } });
    }
  }
  new MutationObserver(records => {
    const added = [];
    for (const r of records) for (const n of r.addedNodes) {
      if (n.nodeType !== 1) continue;
      if (n.matches(ENTER)) added.push(n); else added.push(...n.querySelectorAll?.(ENTER) || []);
    }
    if (added.length) enter(added);
  }).observe(document.querySelector('.app-shell') || body, { childList: true, subtree: true });

  /* ---------- napojení dat anime ke kartám (pro náhled) ---------- */
  if (typeof renderCards === 'function') {
    const original = renderCards;
    renderCards = function (items, grid, append = false) {
      const g = grid || document.querySelector('#grid');
      const before = append ? g.querySelectorAll('.anime-card').length : 0;
      const result = original.call(this, items, g, append);
      const cards = [...g.querySelectorAll('.anime-card')].slice(before);
      cards.forEach((card, i) => { if (items?.[i]) card.__anime = items[i]; });
      return result;
    };
  }

  /* ---------- náhled při podržení kurzoru ---------- */
  const peek = el('div', 'wow-peek'); peek.hidden = true; body.append(peek);
  let peekTimer, peekHide, peekCard = null;
  const strip = v => (v || '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').trim();
  const fmt = f => ({ TV: 'TV', TV_SHORT: 'TV Short', MOVIE: 'Film', OVA: 'OVA', ONA: 'ONA', SPECIAL: 'Speciál', MUSIC: 'Hudba' })[f] || f || '';
  function buildPeek(anime) {
    const name = typeof titleOf === 'function' ? titleOf(anime) : (anime.title?.english || anime.title?.romaji);
    const rgb = hexRgb(anime.coverImage?.color);
    peek.style.setProperty('--peek-rgb', rgb ? boost(rgb).join(',') : accentRgb.join(','));
    peek.replaceChildren();
    const banner = el('div', 'wow-peek-banner');
    banner.style.backgroundImage = `url("${(anime.bannerImage || anime.coverImage?.extraLarge || anime.coverImage?.large || '').replace(/"/g, '%22')}")`;
    const content = el('div', 'wow-peek-body');
    if (anime.averageScore) { const ring = el('div', 'wow-score-ring'); ring.style.setProperty('--s', anime.averageScore); ring.append(el('span', '', (anime.averageScore / 10).toFixed(1))); content.append(ring); }
    content.append(el('h4', '', name));
    const meta = el('div', 'wow-peek-meta');
    [anime.seasonYear, fmt(anime.format), anime.episodes ? `${anime.episodes} ep.` : null, anime.studios?.nodes?.[0]?.name].filter(Boolean).forEach(v => meta.append(el('span', '', String(v))));
    if (anime.nextAiringEpisode) meta.append(el('b', '', `E${anime.nextAiringEpisode.episode} za ${Math.max(1, Math.round(anime.nextAiringEpisode.timeUntilAiring / 3600))} h`));
    content.append(meta);
    const desc = strip(anime.description); if (desc) content.append(el('p', '', desc));
    if (anime.genres?.length) { const chips = el('div', 'wow-chips'); anime.genres.slice(0, 4).forEach(g => chips.append(el('span', '', g))); content.append(chips); }
    const actions = el('div', 'wow-peek-actions');
    const go = el('button', 'go', '▶  Přehrát'); go.onclick = () => { hidePeek(true); play(anime); };
    const info = el('button', '', 'ⓘ  Detail'); info.onclick = () => { hidePeek(true); showDetail(anime); };
    const saved = typeof state === 'object' && state.favourites?.has(anime.id);
    const fav = el('button', 'fav', saved ? '♥' : '♡'); fav.title = 'Oblíbené';
    fav.onclick = async () => { await toggleFavourite(anime); fav.textContent = state.favourites?.has(anime.id) ? '♥' : '♡'; };
    actions.append(go, info, fav); content.append(actions);
    peek.append(banner, content);
  }
  function placePeek(card) {
    const r = card.getBoundingClientRect(), w = 340, gap = 14;
    const right = r.right + gap + w < innerWidth;
    const x = right ? r.right + gap : Math.max(8, r.left - gap - w);
    peek.style.setProperty('--ox', right ? 'left' : 'right');
    peek.style.left = `${x}px`;
    peek.hidden = false;
    const h = peek.offsetHeight;
    peek.style.top = `${Math.max(10, Math.min(innerHeight - h - 10, r.top + r.height / 2 - h / 2))}px`;
    requestAnimationFrame(() => peek.classList.add('show'));
  }
  function hidePeek(now) {
    clearTimeout(peekTimer); peekCard = null;
    peek.classList.remove('show');
    clearTimeout(peekHide); peekHide = setTimeout(() => { if (!peek.classList.contains('show')) peek.hidden = true; }, now ? 0 : 250);
  }
  document.addEventListener('pointerover', e => {
    if (fx === 'off' || playerOpen()) return;
    if (peek.contains(e.target)) { clearTimeout(peekHide); return; }
    const card = e.target.closest?.('.anime-card');
    if (!card || !card.__anime) { if (peekCard || peek.classList.contains('show')) { clearTimeout(peekTimer); peekHide = setTimeout(() => hidePeek(), 220); } return; }
    if (card === peekCard) { clearTimeout(peekHide); return; }
    clearTimeout(peekTimer); clearTimeout(peekHide);
    if (peek.classList.contains('show')) hidePeek(true);
    peekCard = card;
    peekTimer = setTimeout(() => { if (peekCard !== card || !card.isConnected) return; buildPeek(card.__anime); placePeek(card); }, 650);
  });
  addEventListener('scroll', () => peek.classList.contains('show') && hidePeek(true), { passive: true });
  document.addEventListener('pointerdown', e => { if (!peek.contains(e.target)) hidePeek(true); });

  /* ---------- drag-scroll vodorovné řady na domovské stránce ---------- */
  const grid = document.querySelector('#grid');
  if (grid) {
    let down = false, sx = 0, sl = 0, moved = 0, vel = 0, lastX = 0, raf;
    grid.addEventListener('pointerdown', e => {
      if (body.dataset.view !== 'home' || e.button !== 0) return;
      down = true; moved = 0; sx = lastX = e.clientX; sl = grid.scrollLeft; vel = 0; cancelAnimationFrame(raf);
    });
    addEventListener('pointermove', e => {
      if (!down) return;
      const dx = e.clientX - sx; moved = Math.max(moved, Math.abs(dx));
      if (moved > 6) { grid.classList.add('wow-dragging'); grid.scrollLeft = sl - dx; vel = e.clientX - lastX; lastX = e.clientX; hidePeek(true); }
    });
    addEventListener('pointerup', () => {
      if (!down) return; down = false;
      if (grid.classList.contains('wow-dragging')) {
        setTimeout(() => grid.classList.remove('wow-dragging'), 0);
        const glide = () => { vel *= .94; grid.scrollLeft -= vel; if (Math.abs(vel) > .4) raf = requestAnimationFrame(glide); };
        raf = requestAnimationFrame(glide);
      }
    });
    grid.addEventListener('click', e => { if (moved > 6) { e.stopPropagation(); e.preventDefault(); moved = 0; } }, true);
  }

  /* ---------- hero: parallax, přechody, vlastní autoplay s ukazatelem ---------- */
  const hero = document.querySelector('#hero');
  const SLIDE_MS = 9000;
  let heroElapsed = 0, heroLastT = 0, manualUntil = 0, autoCall = false, swapTimer;
  const heroBar = el('div', 'wow-hero-progress'); heroBar.append(el('i')); hero?.append(heroBar);
  function heroChanged() {
    heroElapsed = 0;
    const anime = typeof state === 'object' ? state.trending?.[state.heroIndex] : null;
    if (anime?.coverImage?.color) setAccent(anime.coverImage.color);
    if (!hero || fx === 'off' || reduced) return;
    hero.classList.remove('wow-swap'); void hero.offsetWidth; hero.classList.add('wow-swap');
    clearTimeout(swapTimer); swapTimer = setTimeout(() => hero.classList.remove('wow-swap'), 1300);
  }
  if (typeof setHero === 'function') {
    const original = setHero;
    setHero = function (index) {
      // Původní 12s interval v renderer.js volá setHero(heroIndex+1); autoplay teď řídí tahle vrstva.
      const isRendererAuto = index === state.heroIndex + 1 && !autoCall && Date.now() > manualUntil;
      if (isRendererAuto && fx !== 'off') return;
      const prev = state.heroIndex, result = original.apply(this, arguments);
      if (state.heroIndex !== prev || index === 0) heroChanged();
      return result;
    };
  }
  ['#heroPrev', '#heroNext', '#heroDots'].forEach(sel => document.querySelector(sel)?.addEventListener('click', () => { manualUntil = Date.now() + 80; }, true));
  function heroStep(dir) { manualUntil = Date.now() + 80; setHero(state.heroIndex + dir); }
  function heroTick(t) {
    requestAnimationFrame(heroTick);
    const dt = heroLastT ? Math.min(100, t - heroLastT) : 0; heroLastT = t;
    if (!hero || fx === 'off' || !state.trending?.length || hero.classList.contains('hidden')) return;
    const paused = hero.matches(':hover') || document.hidden || document.querySelector('dialog[open]') || playerOpen() || document.querySelector('.wow-palette.open');
    hero.classList.toggle('wow-paused', Boolean(paused));
    if (!paused) heroElapsed += dt;
    heroBar.style.setProperty('--hp', Math.min(1, heroElapsed / SLIDE_MS).toFixed(4));
    if (heroElapsed >= SLIDE_MS) { heroElapsed = 0; autoCall = true; try { setHero(state.heroIndex + 1); } finally { autoCall = false; } }
  }
  requestAnimationFrame(heroTick);
  hero?.addEventListener('pointermove', e => {
    if (fx === 'off' || reduced) return;
    const r = hero.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
    hero.style.setProperty('--hx', `${(-x * 26).toFixed(1)}px`); hero.style.setProperty('--hy', `${(-y * 18).toFixed(1)}px`);
    hero.style.setProperty('--hmx', `${((x + .5) * 100).toFixed(1)}%`); hero.style.setProperty('--hmy', `${((y + .5) * 100).toFixed(1)}%`);
  });
  hero?.addEventListener('pointerleave', () => { ['--hx', '--hy'].forEach(p => hero.style.removeProperty(p)); });

  /* ---------- plynulé přechody mezi sekcemi ---------- */
  if (typeof switchView === 'function' && document.startViewTransition) {
    const original = switchView;
    switchView = function (...args) {
      hidePeek(true);
      if (fx === 'off' || reduced || playerOpen() || args[0] === body.dataset.view) return original.apply(this, args);
      let result;
      document.startViewTransition(() => { result = original.apply(this, args); window.scrollTo({ top: 0, behavior: 'instant' }); });
      return result;
    };
  }

  /* ---------- odhalování sekcí při scrollu ---------- */
  const io = new IntersectionObserver(entries => entries.forEach(en => { if (en.isIntersecting) { en.target.classList.add('wow-visible'); io.unobserve(en.target); } }), { rootMargin: '0px 0px -60px 0px' });
  if (fx !== 'off' && !reduced) document.querySelectorAll('.row-section,#discoveryTiles').forEach(s => { s.classList.add('wow-reveal'); io.observe(s); });

  /* ---------- příkazová paleta (Ctrl+K) ---------- */
  const VIEWS = [
    ['home', 'Domů', '⌂'], ['advisor', () => `${typeof advisorLabel === 'function' ? advisorLabel() : 'Pro tebe'} – doporučení`, '✦'], ['catalog', 'Katalog', '▦'], ['library', 'Moje knihovna', '☰'],
    ['collections', 'Seznamy', '❏'], ['calendar', 'Kalendář vydání', '◷'], ['new', 'Novinky', '✧'], ['history', 'Historie', '↺'], ['settings', 'Nastavení', '⚙']
  ];
  const pal = el('div', 'wow-palette'); pal.setAttribute('role', 'dialog'); pal.setAttribute('aria-label', 'Rychlé hledání a příkazy');
  const box = el('div', 'wow-palette-box'), inputRow = el('div', 'wow-palette-input'), input = el('input'), list = el('div', 'wow-palette-list');
  input.placeholder = 'Hledej anime nebo napiš příkaz…'; input.setAttribute('aria-label', 'Hledat');
  inputRow.append(el('span', '', '⌕'), input, el('kbd', '', 'Esc'));
  const foot = el('div', 'wow-palette-foot');
  foot.innerHTML = '<span><kbd>↑</kbd><kbd>↓</kbd>výběr</span><span><kbd>Enter</kbd>otevřít</span><span><kbd>Shift</kbd>+<kbd>Enter</kbd>přehrát</span><span><kbd>Ctrl</kbd><kbd>K</kbd>paleta</span>';
  box.append(inputRow, list, foot); pal.append(box); body.append(pal);
  let items = [], sel = 0, searchSeq = 0, searchTimer, results = [];
  const recent = () => { try { return (typeof histories === 'function' ? histories() : []).slice(0, 5); } catch { return []; } };
  function commands() {
    const c = VIEWS.map(([v, label, ico]) => ({ group: 'Přejít', label: typeof label === 'function' ? label() : label, ico, run: () => switchView(v) }));
    c.push({ group: 'Akce', label: 'Náhodné anime', ico: '⚄', hint: 'R', run: () => randomPick() });
    c.push({ group: 'Akce', label: `Efekty: ${{ full: 'Plné', lite: 'Lehké', off: 'Vypnuté' }[fx]} → přepnout`, ico: '✺', run: () => cycleFx() });
    c.push({ group: 'Akce', label: 'Klávesové zkratky', ico: '⌨', hint: '?', run: () => showHelp() });
    return c;
  }
  function render() {
    const q = input.value.trim().toLowerCase();
    const norm = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    const cmds = commands().filter(c => !q || norm(c.label).includes(norm(q)));
    const animeItems = (q ? results : recent()).map(a => ({ group: q ? 'Anime' : 'Naposledy otevřené', anime: a, label: titleOf(a), sub: [a.seasonYear, fmt(a.format), a.averageScore ? `★ ${(a.averageScore / 10).toFixed(1)}` : null].filter(Boolean).join(' · '), run: () => showDetail(a), alt: () => play(a) }));
    items = q ? [...animeItems, ...cmds] : [...cmds.slice(0, 4), ...animeItems, ...cmds.slice(4)];
    sel = Math.min(sel, Math.max(0, items.length - 1));
    list.replaceChildren();
    if (!items.length) { list.append(el('div', 'wow-palette-empty', q.length > 1 ? 'Hledám…' : 'Nic nenalezeno')); return; }
    let group = '';
    items.forEach((it, i) => {
      if (it.group !== group) { group = it.group; list.append(el('div', 'wow-palette-group', group)); }
      const b = el('button', 'wow-palette-item' + (i === sel ? ' sel' : '')); b.type = 'button';
      if (it.anime) { const img = el('img'); img.src = it.anime.coverImage?.large || it.anime.coverImage?.extraLarge || ''; img.alt = ''; b.append(img); }
      else b.append(el('span', 'ico', it.ico));
      const txt = el('span', '', it.label); if (it.sub) txt.append(el('small', '', it.sub)); b.append(txt);
      if (it.hint) b.append(el('em', '', it.hint)); else if (it.anime) b.append(el('em', '', '⇧↵ přehrát'));
      b.addEventListener('pointermove', () => { if (sel !== i) { sel = i; mark(); } });
      b.addEventListener('click', ev => runItem(it, ev.shiftKey));
      list.append(b);
    });
  }
  function mark() { list.querySelectorAll('.wow-palette-item').forEach((b, i) => b.classList.toggle('sel', i === sel)); list.querySelectorAll('.wow-palette-item')[sel]?.scrollIntoView({ block: 'nearest' }); }
  function runItem(it, alt) { closePalette(); setTimeout(() => (alt && it.alt ? it.alt() : it.run()), 60); }
  async function search(q) {
    const id = ++searchSeq;
    try {
      const data = await api(FEED_QUERY, { search: q, sort: ['SEARCH_MATCH'], page: 1 });
      if (id !== searchSeq) return;
      results = (data?.Page?.media || []).slice(0, 8); render();
    } catch { if (id === searchSeq) { results = []; render(); } }
  }
  input.addEventListener('input', () => {
    sel = 0; clearTimeout(searchTimer); const q = input.value.trim();
    if (q.length > 1) { results = []; render(); searchTimer = setTimeout(() => search(q), 260); } else { results = []; render(); }
  });
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = (sel + 1) % Math.max(1, items.length); mark(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = (sel - 1 + items.length) % Math.max(1, items.length); mark(); }
    else if (e.key === 'Enter') { e.preventDefault(); if (items[sel]) runItem(items[sel], e.shiftKey); else if (input.value.trim()) { const v = input.value.trim(); closePalette(); document.querySelector('#searchInput').value = v; document.querySelector('#searchForm').requestSubmit(); } }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePalette(); }
  });
  pal.addEventListener('pointerdown', e => { if (e.target === pal) closePalette(); });
  function openPalette(prefill = '') {
    hidePeek(true); pal.classList.add('open'); input.value = prefill; results = []; sel = 0; render();
    setTimeout(() => input.focus(), 20); if (prefill.length > 1) search(prefill);
  }
  function closePalette() { pal.classList.remove('open'); input.blur(); }
  document.querySelector('.search kbd')?.addEventListener('click', e => { e.preventDefault(); openPalette(document.querySelector('#searchInput')?.value || ''); });

  function randomPick() {
    const pool = [...(state.feed || []), ...(state.trending || [])];
    if (!pool.length) return toast('Ještě se načítají data…');
    const pick = pool[Math.floor(Math.random() * pool.length)];
    burst(innerWidth / 2, innerHeight / 2, '✦', 18);
    setTimeout(() => showDetail(pick), 250);
  }
  function cycleFx() {
    fx = { full: 'lite', lite: 'off', off: 'full' }[fx];
    try { localStorage.setItem(FX_KEY, fx); } catch {}
    applyFx(); movePill();
    toast(`Efekty: ${{ full: 'Plné ✨', lite: 'Lehké', off: 'Vypnuté' }[fx]}`);
  }
  function showHelp() {
    toast('Ctrl+K paleta · / hledat · ←/→ hero · R náhodné · F oblíbené · 1–6 sekce', 6000);
  }

  /* ---------- klávesové zkratky ---------- */
  addEventListener('keydown', e => {
    if (playerOpen()) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault(); e.stopImmediatePropagation();
      pal.classList.contains('open') ? closePalette() : openPalette(); return;
    }
    if (pal.classList.contains('open') || typing(e.target) || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
    const k = e.key;
    if (k === '/') { e.preventDefault(); openPalette(); }
    else if (k === '?') { e.preventDefault(); showHelp(); }
    else if ((k === 'r' || k === 'R')) randomPick();
    else if (body.dataset.view === 'home' && (k === 'ArrowRight' || k === 'ArrowLeft')) { e.preventDefault(); heroStep(k === 'ArrowRight' ? 1 : -1); }
    else if (body.dataset.view === 'home' && (k === 'f' || k === 'F')) document.querySelector('#heroFavorite')?.click();
    else if (/^[1-6]$/.test(k)) { const v = ['home', 'advisor', 'catalog', 'library', 'collections', 'calendar'][+k - 1]; switchView(v); }
  }, true);

  /* první barva + uvítání */
  setTimeout(() => { heroChanged(); movePill(); }, 600);
  if (!sessionStorage.getItem('matyx-wow-hello')) {
    sessionStorage.setItem('matyx-wow-hello', '1');
    setTimeout(() => toast('✨ Novinka: Ctrl+K = rychlá paleta, podrž kurzor na kartě pro náhled'), 2500);
  }
})();
