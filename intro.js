(() => {
  'use strict';
  const root = document.getElementById('startupIntro');
  const canvas = document.getElementById('introCanvas');
  const ctx = canvas.getContext('2d');
  const shell = document.querySelector('.app-shell');
  const soundButton = document.getElementById('introSound');
  const brand = root.querySelector('.intro-brand');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let width = 0, height = 0, frame = 0, finished = false, audio, master;
  let muted = false;
  try { muted = localStorage.getItem('matyx-intro-muted') === 'true'; } catch {}
  const started = performance.now();
  const images = Array.from({ length: 16 }, (_, i) => {
    const img = new Image(); img.src = `assets/intro/character-${i}.jpg`; return img;
  });
  const particles = Array.from({ length: 110 }, (_, i) => ({
    x: Math.sin(i * 127.1) * .5, y: Math.cos(i * 47.7) * .5,
    speed: .2 + (i % 7) / 10, size: 1 + i % 4, phase: i * 2.399
  }));
  function resize() {
    width = innerWidth; height = innerHeight;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = width * dpr; canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function updateSoundLabel() {
    const active = audio?.state === 'running' && !muted;
    soundButton.textContent = active ? '♫ Zvuk zapnutý' : '♪ Zapnout zvuk';
    soundButton.setAttribute('aria-pressed', String(Boolean(active)));
  }
  function initAudio() {
    if (audio || muted || finished) return;
    try {
      audio = new AudioContext(); master = audio.createGain();
      master.gain.value = .24; master.connect(audio.destination);
      audio.onstatechange = updateSoundLabel;
      // Browser autoplay may suspend audio until the first user interaction.
      if (audio.state === 'running') cue('spark');
    } catch {}
    updateSoundLabel();
  }
  function tone(freq, duration, delay = 0, type = 'sine', volume = .2) {
    if (!audio || audio.state !== 'running' || muted || finished) return;
    const now = audio.currentTime + delay, oscillator = audio.createOscillator(), gain = audio.createGain();
    oscillator.type = type; oscillator.frequency.setValueAtTime(freq, now);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(30, freq * .55), now + duration);
    gain.gain.setValueAtTime(.0001, now); gain.gain.exponentialRampToValueAtTime(volume, now + .025);
    gain.gain.exponentialRampToValueAtTime(.0001, now + duration);
    oscillator.connect(gain); gain.connect(master); oscillator.start(now); oscillator.stop(now + duration + .05);
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
  }
  function cue(kind) {
    if (kind === 'spark') { tone(1300, 1.2, 0, 'sine', .12); tone(1950, .8, .13, 'sine', .06); }
    if (kind === 'pass') { tone(100, .65, 0, 'triangle', .17); tone(540, .45, .05, 'sine', .045); }
    if (kind === 'reveal') {
      tone(52, 2.8, 0, 'sine', .5);
      [220, 277.18, 329.63, 440, 659.25].forEach((f, i) => tone(f, 2.6, i * .07, 'sine', .09));
      if (!audio || audio.state !== 'running' || muted) return;
      const buffer = audio.createBuffer(1, audio.sampleRate * 1.1, audio.sampleRate);
      const samples = buffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * (1 - i / samples.length) ** 3;
      const source = audio.createBufferSource(), filter = audio.createBiquadFilter(), gain = audio.createGain();
      source.buffer = buffer; filter.type = 'highpass'; filter.frequency.value = 1600; gain.gain.value = .16;
      source.connect(filter); filter.connect(gain); gain.connect(master); source.start();
      source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
    }
  }
  function finish() {
    if (finished) return; finished = true;
    document.body.classList.remove('intro-active'); document.body.classList.add('intro-home');
    shell.inert = false; root.classList.add('intro-leaving');
    if (root.contains(document.activeElement)) document.getElementById('homeButton').focus({ preventScroll: true });
    if (master && audio) master.gain.setTargetAtTime(0, audio.currentTime, .2);
    setTimeout(() => {
      cancelAnimationFrame(frame); root.remove(); audio?.close().catch(() => {});
      window.removeEventListener('resize', resize); document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', unlock);
      document.body.classList.remove('intro-home');
    }, 1300);
  }
  function unlock() {
    if (muted || finished) return;
    initAudio(); audio?.resume().then(updateSoundLabel).catch(() => {});
  }
  soundButton.addEventListener('click', () => {
    if (!audio || audio.state !== 'running') { muted = false; unlock(); cue('spark'); }
    else { muted = !muted; master.gain.setTargetAtTime(muted ? 0 : .24, audio.currentTime, .08); }
    try { localStorage.setItem('matyx-intro-muted', String(muted)); } catch {}
    updateSoundLabel();
  });
  function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); finish(); } }
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('pointerdown', unlock);
  document.getElementById('introSkip').addEventListener('click', finish);
  window.addEventListener('resize', resize);
  const clamp = x => Math.max(0, Math.min(1, x));
  function portrait(img, x, y, w, h, angle, opacity) {
    if (!img.complete || !img.naturalWidth || opacity <= 0) return;
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle); ctx.globalAlpha = opacity;
    ctx.shadowColor = '#9d5cff'; ctx.shadowBlur = 15;
    ctx.fillStyle = '#29163f'; ctx.fillRect(-w / 2 - 1, -h / 2 - 1, w + 2, h + 2);
    ctx.shadowBlur = 0;
    const ratio = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    const sw = w / ratio, sh = h / ratio;
    ctx.drawImage(img, (img.naturalWidth - sw) / 2, 0, sw, sh, -w / 2, -h / 2, w, h);
    ctx.fillStyle = '#50229230'; ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.strokeStyle = '#c798ff99'; ctx.lineWidth = 1; ctx.strokeRect(-w / 2, -h / 2, w, h);
    ctx.restore();
  }
  let lastCue = -1;
  function draw(now) {
    const t = (now - started) / 1000;
    if (!finished && t > (reduced ? 2.3 : 11.8)) finish();
    ctx.clearRect(0, 0, width, height); ctx.fillStyle = '#030207'; ctx.fillRect(0, 0, width, height);
    const reveal = clamp((t - 6.1) / 1.5), emerge = clamp((t - 1.1) / 2);
    const glow = ctx.createRadialGradient(width * .5, height * .64, 0, width * .5, height * .64, width * .6);
    glow.addColorStop(0, `rgba(102,36,178,${.12 + emerge * .18})`); glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow; ctx.fillRect(0, 0, width, height);
    const floor = height * .79;
    ctx.strokeStyle = '#a059ff18'; ctx.lineWidth = 1;
    for (let j = 0; j < 12; j++) {
      const y = floor + (height - floor) * (j / 11) ** 2;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke();
    }
    for (let i = 15; i >= 0; i--) {
      const side = i % 2 ? -1 : 1, row = Math.floor(i / 2), depth = row / 8;
      const appear = clamp((t - 1.15 - row * .24) / 1.1);
      const drift = reduced ? 0 : Math.sin(t * .32 + i) * 8;
      const w = width * (.12 - depth * .055), h = w * 1.36;
      const x = width * .5 + side * width * (.17 + depth * .36) * (1 + reveal * .65) + drift;
      const y = height * (.44 + Math.sin(i * 2.3) * .19) + (1 - appear) * 70;
      const alpha = appear * (.85 - depth * .33) * (1 - reveal * .9);
      portrait(images[i], x, y, w, h, side * (.08 + depth * .1), alpha);
      ctx.save(); ctx.translate(0, floor * 2); ctx.scale(1, -1);
      portrait(images[i], x, y, w, h, side * (.08 + depth * .1), alpha * .12); ctx.restore();
    }
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    particles.forEach((p, i) => {
      const burst = clamp((t - 6) / 2);
      const x = width * (.5 + p.x * (1 + burst)) + Math.sin(t * p.speed + p.phase) * 25;
      const y = ((height * (.5 + p.y) - t * (8 + p.speed * 16)) % height + height) % height;
      ctx.globalAlpha = (.25 + Math.sin(t + p.phase) * .2) * clamp(t / 2);
      ctx.fillStyle = i % 3 ? '#b879ff' : '#f1d3ff'; ctx.shadowColor = '#a54cff'; ctx.shadowBlur = 9;
      ctx.beginPath(); ctx.ellipse(x, y, p.size, p.size * .35, -.8 + t * .08, 0, Math.PI * 2); ctx.fill();
    });
    if (t < 2.3) {
      ctx.globalAlpha = Math.sin(clamp(t / 2.3) * Math.PI); ctx.shadowBlur = 28; ctx.fillStyle = '#f9e4ff';
      ctx.beginPath(); ctx.ellipse(width / 2, height * .46, 5, 17, .45, 0, Math.PI * 2); ctx.fill();
    }
    const ring = clamp((t - 6.1) / 1.1);
    if (ring > 0 && ring < 1) {
      ctx.globalAlpha = (1 - ring) * .65; ctx.strokeStyle = '#d8a2ff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(width / 2, height * .52, ring * width * .7, ring * height * .5, 0, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
    if (t >= (reduced ? .1 : 6.1)) {
      root.classList.add('intro-reveal');
      const progress = clamp((t - (reduced ? .1 : 6.1)) / 1.5);
      brand.style.transition = 'none';
      brand.style.opacity = String(progress);
      brand.style.filter = `blur(${(1 - progress) * 18}px)`;
      brand.style.transform = `translate(-50%,-50%) scale(${.65 + .35 * (1 - (1 - progress) ** 3)})`;
    }
    const cueIndex = t < 1.3 ? 0 : t < 3.4 ? 1 : t < 6.1 ? 2 : 3;
    if (cueIndex !== lastCue && !finished) { cue(cueIndex === 0 ? 'spark' : cueIndex === 3 ? 'reveal' : 'pass'); lastCue = cueIndex; }
    if (root.isConnected) frame = requestAnimationFrame(draw);
  }
  if (!ctx) { root.remove(); return; }
  document.body.classList.add('intro-active'); shell.inert = true;
  resize(); initAudio(); updateSoundLabel(); frame = requestAnimationFrame(draw);
  // A suspended render loop or missing assets must never trap the dashboard.
  setTimeout(finish, reduced ? 3000 : 13500);
})();
