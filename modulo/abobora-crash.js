/* =========================================================
   Abóbora Crash — jogo original AboboraBet (modo demonstrativo)
   Adaptado do jogo crash do CrashX Portal (MIT © Script.Casino — https://script.casino/):
   mesmas fases (contagem → multiplicador → estouro), painel de aposta com ½ / 2×,
   valores rápidos, saque automático e histórico de rodadas.
   Reescrito em JavaScript puro para o site estático, com arte própria.
   FICHAS DEMO SEM VALOR: não há dinheiro real, depósito, saque ou prêmio.
   ========================================================= */
(function () {
  'use strict';
  var script = document.currentScript;
  var BASE = script && script.src ? script.src.replace(/[^/]*$/, '') : 'modulo/';

  // carrega o CSS do jogo uma única vez
  if (!document.getElementById('abCrashCss')) {
    var l = document.createElement('link');
    l.id = 'abCrashCss'; l.rel = 'stylesheet'; l.href = BASE + 'abobora-crash.css';
    document.head.appendChild(l);
  }

  /* ---------- parâmetros (iguais em espírito ao CrashX, ajustados para a demo) ---------- */
  var GROWTH = 0.075;        // velocidade do multiplicador (e^(GROWTH·t))
  var PREP_S = 6;            // contagem antes de cada rodada
  var HOLD_MS = 2600;        // tempo mostrando o estouro
  var START_CHIPS = 1000;    // fichas demo iniciais
  var MIN_BET = 1, MAX_BET = 500;
  var QUICK = [10, 25, 50, 100];
  var MILESTONES = [2, 5, 10, 25, 50];

  var fmt = function (n) { return n.toFixed(2).replace('.', ','); };
  var parse = function (s) { var n = parseFloat(String(s).replace(',', '.')); return isNaN(n) ? 0 : n; };
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem('abobora:crash:' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('abobora:crash:' + k, JSON.stringify(v)); } catch (e) { /* sem armazenamento */ } }
  };

  // ponto de estouro da demo: ~1% de estouro imediato, cauda longa, teto x100
  function crashPoint() {
    var r = Math.random();
    if (r < 0.01) return 1.0;
    return Math.min(100, Math.max(1, Math.floor((0.99 / (1 - r)) * 100) / 100));
  }

  /* ---------- sons simples (WebAudio, desligados por padrão) ---------- */
  var audio = null;
  function beep(freq, dur, type, vol) {
    if (!state.sound) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      var o = audio.createOscillator(), g = audio.createGain();
      o.type = type || 'sine'; o.frequency.value = freq; g.gain.value = vol || 0.05;
      o.connect(g); g.connect(audio.destination);
      g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + dur);
      o.start(); o.stop(audio.currentTime + dur);
    } catch (e) { /* sem áudio */ }
  }

  var state, els, raf, timers = [], rocket = new Image(), mounted = false;
  rocket.src = BASE + 'img/abobora-foguete.svg';

  function freshState() {
    return {
      phase: 'preparing', mult: 1, crashAt: 1, start: 0, prepEnd: 0,
      chips: store.get('chips', START_CHIPS), history: store.get('history', []),
      bet: store.get('bet', 10), auto: store.get('auto', 2), autoOn: store.get('autoOn', false),
      queued: null, active: null, sound: store.get('sound', false), lastMilestone: 0,
      particles: [], stars: null
    };
  }

  /* ---------- interface ---------- */
  function template() {
    var quick = QUICK.map(function (q) { return '<button type="button" data-cq="' + q + '">' + q + '</button>'; }).join('');
    return '' +
    '<div class="abc" role="application" aria-label="Abóbora Crash, modo demonstrativo">' +
      '<header class="abc-top">' +
        '<div class="abc-title"><img src="' + BASE + 'img/abobora-crash.svg" alt=""><div><b>Abóbora Crash</b><small>Original AboboraBet · <em class="abc-demo">modo demo</em></small></div></div>' +
        '<div class="abc-chips"><span>🎃 Modo demo</span><span>Fichas sem valor</span></div>' +
        '<div class="abc-tools"><button type="button" class="abc-ib" data-c="sound" aria-label="Som" aria-pressed="false">🔇</button><button type="button" class="abc-ib" data-c="help" aria-label="Como jogar">?</button></div>' +
      '</header>' +
      '<div class="abc-hist" aria-label="Últimos resultados"></div>' +
      '<div class="abc-main">' +
        '<section class="abc-stage" aria-live="off">' +
          '<canvas class="abc-canvas"></canvas>' +
          '<div class="abc-center"><div class="abc-label"></div><div class="abc-mult">x1,00</div><div class="abc-sub"></div><div class="abc-prep"><i></i></div></div>' +
          '<div class="abc-flash" aria-live="polite"></div>' +
        '</section>' +
        '<section class="abc-panel" aria-label="Sua aposta demo">' +
          '<div class="abc-row abc-wallet"><span>Fichas demo</span><b class="abc-balance">0,00</b><button type="button" class="abc-refill" data-c="refill" hidden>Recarregar</button></div>' +
          '<label class="abc-lbl" for="abcBet">Valor da aposta</label>' +
          '<div class="abc-field"><input id="abcBet" inputmode="decimal" autocomplete="off"><button type="button" data-c="half">½</button><button type="button" data-c="double">2×</button></div>' +
          '<div class="abc-quick">' + quick + '</div>' +
          '<label class="abc-lbl abc-autolbl"><input type="checkbox" class="abc-autoon"> Saque automático</label>' +
          '<div class="abc-field"><span class="abc-x">x</span><input id="abcAuto" inputmode="decimal" autocomplete="off" aria-label="Multiplicador do saque automático"><button type="button" data-c="autodown" aria-label="Diminuir">−</button><button type="button" data-c="autoup" aria-label="Aumentar">+</button></div>' +
          '<div class="abc-row abc-profit"><span>Ganho no saque automático</span><b class="abc-pv">+0,00</b></div>' +
          '<button type="button" class="abc-main-btn" data-c="main"><span class="abc-mb-t">Apostar</span><small class="abc-mb-s"></small></button>' +
          '<p class="abc-note">Demonstração de um jogo original da AboboraBet. As fichas não têm valor e não podem ser compradas, sacadas ou trocadas.</p>' +
        '</section>' +
      '</div>' +
      '<div class="abc-help" hidden role="dialog" aria-modal="true" aria-label="Como jogar"><div class="abc-help-card">' +
        '<button type="button" class="abc-ib abc-help-x" data-c="help" aria-label="Fechar">✕</button>' +
        '<h3>Como jogar</h3><ol>' +
        '<li><b>Aposte</b> durante a contagem: escolha o valor em fichas demo.</li>' +
        '<li><b>A abóbora decola</b> e o multiplicador sobe a partir de x1,00.</li>' +
        '<li><b>Saque</b> antes de ela estourar para ganhar fichas × multiplicador.</li>' +
        '<li>Use o <b>saque automático</b> para sacar sozinho num multiplicador escolhido.</li>' +
        '</ol><p>Se ela estourar antes do saque, a aposta da rodada é perdida. É só uma demonstração: fichas sem valor.</p>' +
        '<button type="button" class="abc-main-btn" data-c="help"><span class="abc-mb-t">Entendi</span></button></div></div>' +
    '</div>';
  }

  function q(s) { return els.root.querySelector(s); }

  function mount(container) {
    if (mounted) unmount();
    mounted = true;
    state = freshState();
    container.innerHTML = template();
    els = { root: container.firstElementChild };
    els.canvas = q('.abc-canvas'); els.ctx = els.canvas.getContext('2d');
    els.mult = q('.abc-mult'); els.label = q('.abc-label'); els.sub = q('.abc-sub'); els.prep = q('.abc-prep i'); els.prepBox = q('.abc-prep');
    els.hist = q('.abc-hist'); els.balance = q('.abc-balance'); els.refill = q('.abc-refill');
    els.bet = q('#abcBet'); els.auto = q('#abcAuto'); els.autoOn = q('.abc-autoon'); els.pv = q('.abc-pv');
    els.main = q('.abc-main-btn'); els.mbT = q('.abc-mb-t'); els.mbS = q('.abc-mb-s'); els.flash = q('.abc-flash'); els.help = q('.abc-help');
    els.bet.value = fmt(state.bet); els.auto.value = fmt(state.auto); els.autoOn.checked = state.autoOn;
    q('[data-c="sound"]').textContent = state.sound ? '🔊' : '🔇';
    q('[data-c="sound"]').setAttribute('aria-pressed', state.sound);

    els.root.addEventListener('click', onClick);
    els.bet.addEventListener('change', function () { setBet(parse(els.bet.value)); });
    els.auto.addEventListener('change', function () { setAuto(parse(els.auto.value)); });
    els.autoOn.addEventListener('change', function () { state.autoOn = els.autoOn.checked; store.set('autoOn', state.autoOn); renderPanel(); });
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', onVis);
    resize(); renderHistory(); renderPanel();
    prepare();
    loop();
  }

  function unmount() {
    mounted = false;
    cancelAnimationFrame(raf);
    timers.forEach(clearTimeout); timers = [];
    window.removeEventListener('resize', resize);
    document.removeEventListener('visibilitychange', onVis);
    if (els && els.root && els.root.parentNode) els.root.parentNode.innerHTML = '';
    els = null;
  }

  function onVis() { if (!mounted) return; if (document.hidden) cancelAnimationFrame(raf); else loop(); }

  /* ---------- controles ---------- */
  function setBet(v) { state.bet = Math.min(MAX_BET, Math.max(MIN_BET, Math.round(v * 100) / 100 || MIN_BET)); els.bet.value = fmt(state.bet); store.set('bet', state.bet); renderPanel(); }
  function setAuto(v) { state.auto = Math.min(1000, Math.max(1.01, Math.round(v * 100) / 100 || 2)); els.auto.value = fmt(state.auto); store.set('auto', state.auto); renderPanel(); }

  function onClick(e) {
    var b = e.target.closest('[data-c], [data-cq]'); if (!b) return;
    if (b.hasAttribute('data-cq')) { setBet(parseFloat(b.getAttribute('data-cq'))); return; }
    switch (b.getAttribute('data-c')) {
      case 'half': setBet(state.bet / 2); break;
      case 'double': setBet(state.bet * 2); break;
      case 'autoup': setAuto(state.auto + 0.5); break;
      case 'autodown': setAuto(state.auto - 0.5); break;
      case 'main': mainAction(); break;
      case 'refill': state.chips = START_CHIPS; save(); renderPanel(); flash('Fichas demo recarregadas: ' + fmt(START_CHIPS), 'ok'); break;
      case 'sound': state.sound = !state.sound; store.set('sound', state.sound); b.textContent = state.sound ? '🔊' : '🔇'; b.setAttribute('aria-pressed', state.sound); beep(660, .12); break;
      case 'help': els.help.hidden = !els.help.hidden; break;
    }
  }

  function mainAction() {
    if (state.active && state.phase === 'running') { cashout(state.mult); return; }
    if (state.queued) { state.chips += state.queued.amount; state.queued = null; save(); renderPanel(); return; } // cancelar
    if (state.active) return;
    if (state.bet > state.chips) { flash('Fichas insuficientes. Toque em Recarregar.', 'bad'); return; }
    state.chips = Math.round((state.chips - state.bet) * 100) / 100;
    state.queued = { amount: state.bet, auto: state.autoOn ? state.auto : null };
    save();
    if (state.phase === 'preparing') { /* entra na rodada que vai começar */ }
    beep(520, .08, 'triangle');
    renderPanel();
  }

  function cashout(at) {
    var a = state.active; if (!a) return;
    var win = Math.round(a.amount * at * 100) / 100;
    state.chips = Math.round((state.chips + win) * 100) / 100;
    state.active = null; save();
    flash('Você sacou em x' + fmt(at) + ' · +' + fmt(win - a.amount) + ' fichas', 'ok');
    beep(880, .18, 'triangle', .07); setTimeout(function () { beep(1320, .2, 'triangle', .05); }, 90);
    renderPanel();
  }

  function save() { store.set('chips', state.chips); }

  /* ---------- fases ---------- */
  function prepare() {
    state.phase = 'preparing'; state.mult = 1; state.particles = []; state.lastMilestone = 0;
    state.prepEnd = performance.now() + PREP_S * 1000;
    els.root.classList.remove('is-crashed', 'is-running'); els.root.classList.add('is-preparing');
    renderPanel();
    timers.push(setTimeout(run, PREP_S * 1000));
  }
  function run() {
    if (!mounted) return;
    state.phase = 'running'; state.crashAt = crashPoint(); state.start = performance.now();
    if (state.queued) { state.active = state.queued; state.queued = null; }
    els.root.classList.remove('is-preparing'); els.root.classList.add('is-running');
    beep(330, .2, 'sawtooth', .03);
    renderPanel();
  }
  function crash() {
    state.phase = 'crashed'; state.mult = state.crashAt;
    els.root.classList.remove('is-running'); els.root.classList.add('is-crashed');
    if (state.active) { flash('Estourou em x' + fmt(state.crashAt) + ' · aposta perdida', 'bad'); state.active = null; }
    state.history.unshift(state.crashAt); state.history = state.history.slice(0, 20); store.set('history', state.history);
    explode(); beep(110, .45, 'square', .06);
    renderHistory(); renderPanel();
    timers.push(setTimeout(function () { if (mounted) prepare(); }, HOLD_MS));
  }

  /* ---------- loop / desenho ---------- */
  function loop() {
    cancelAnimationFrame(raf);
    (function frame(now) {
      if (!mounted) return;
      if (state.phase === 'running') {
        var t = (now - state.start) / 1000;
        var m = Math.exp(GROWTH * t);
        if (m >= state.crashAt) { state.mult = state.crashAt; crash(); }
        else {
          state.mult = m;
          if (state.active && state.active.auto && m >= state.active.auto) cashout(state.active.auto);
          var ms = MILESTONES.filter(function (x) { return m >= x; }).pop() || 0;
          if (ms > state.lastMilestone) { state.lastMilestone = ms; beep(600 + ms * 20, .1, 'sine', .04); }
        }
      }
      renderStage(now);
      draw(now);
      raf = requestAnimationFrame(frame);
    })(performance.now());
  }

  function resize() {
    if (!els) return;
    var r = els.canvas.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    els.canvas.width = Math.max(1, Math.round(r.width * dpr)); els.canvas.height = Math.max(1, Math.round(r.height * dpr));
    els.dpr = dpr; state.stars = null;
  }

  function draw(now) {
    var c = els.ctx, W = els.canvas.width, H = els.canvas.height, d = els.dpr || 1;
    if (!W || !H) return;
    c.clearRect(0, 0, W, H);
    // céu noturno + estrelas
    if (!state.stars) { state.stars = []; for (var i = 0; i < 70; i++) state.stars.push([Math.random(), Math.random() * 0.8, Math.random() * 1.6 + 0.4, Math.random() * 6]); }
    var drift = state.phase === 'running' ? (now - state.start) / 1000 : 0;
    c.fillStyle = '#fff';
    state.stars.forEach(function (s) {
      var x = ((s[0] - drift * 0.02 * s[2]) % 1 + 1) % 1;
      c.globalAlpha = 0.25 + 0.35 * Math.abs(Math.sin(now / 900 + s[3]));
      c.beginPath(); c.arc(x * W, s[1] * H, s[2] * d, 0, 6.283); c.fill();
    });
    c.globalAlpha = 1;

    var padL = 44 * d, padB = 30 * d, padT = 24 * d, padR = 24 * d;
    var gw = W - padL - padR, gh = H - padT - padB;
    var t = state.phase === 'running' ? (now - state.start) / 1000 : (state.phase === 'crashed' ? Math.log(state.crashAt) / GROWTH : 0);
    var maxT = Math.max(8, t * 1.15), maxM = Math.max(2, state.mult * 1.25);
    var X = function (tt) { return padL + (tt / maxT) * gw; };
    var Y = function (mm) { return padT + gh - ((mm - 1) / (maxM - 1)) * gh; };

    // grade e eixos
    c.strokeStyle = 'rgba(255,178,27,.12)'; c.lineWidth = 1 * d; c.fillStyle = 'rgba(255,255,255,.45)'; c.font = (10 * d) + 'px Arial';
    var stepM = niceStep(maxM - 1, 4);
    for (var mm = 1; mm <= maxM; mm += stepM) { var yy = Y(mm); c.beginPath(); c.moveTo(padL, yy); c.lineTo(W - padR, yy); c.stroke(); c.fillText('x' + mm.toFixed(stepM < 1 ? 1 : 0), 6 * d, yy + 3 * d); }
    var stepT = niceStep(maxT, 5);
    for (var tt = 0; tt <= maxT; tt += stepT) c.fillText(Math.round(tt) + 's', X(tt) - 6 * d, H - 10 * d);

    if (state.phase === 'preparing') return;

    // curva
    var pts = [], n = 60;
    for (var k = 0; k <= n; k++) { var ti = t * k / n; pts.push([X(ti), Y(Math.exp(GROWTH * ti))]); }
    var grad = c.createLinearGradient(padL, H, W, 0); grad.addColorStop(0, '#ff6a00'); grad.addColorStop(1, '#ffd33b');
    c.beginPath(); c.moveTo(pts[0][0], Y(1)); pts.forEach(function (p) { c.lineTo(p[0], p[1]); }); c.lineTo(pts[n][0], Y(1)); c.closePath();
    var fill = c.createLinearGradient(0, padT, 0, H); fill.addColorStop(0, 'rgba(255,138,22,.35)'); fill.addColorStop(1, 'rgba(255,106,0,0)');
    c.fillStyle = fill; c.fill();
    c.beginPath(); pts.forEach(function (p, i) { if (i) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); });
    c.strokeStyle = state.phase === 'crashed' ? '#ff4d4d' : grad; c.lineWidth = 4 * d; c.lineCap = 'round';
    c.shadowColor = '#ff8a16'; c.shadowBlur = 14 * d; c.stroke(); c.shadowBlur = 0;

    var tip = pts[n], prev = pts[n - 3] || pts[0];
    var ang = Math.atan2(tip[1] - prev[1], tip[0] - prev[0]);
    if (state.phase === 'running' && rocket.complete && rocket.naturalWidth) {
      var rw = Math.min(150, Math.max(90, W / d * 0.22)) * d, rh = rw * 220 / 320;
      c.save(); c.translate(tip[0], tip[1]); c.rotate(Math.max(-1.2, ang));
      c.translate(0, Math.sin(now / 120) * 1.5 * d);
      c.drawImage(rocket, -rw * 0.72, -rh * 0.7, rw, rh); c.restore();
    }
    // partículas do estouro
    state.particles = state.particles.filter(function (p) { return p.life > 0; });
    state.particles.forEach(function (p) {
      p.x += p.vx * d; p.y += p.vy * d; p.vy += 0.15; p.life -= 0.016;
      c.globalAlpha = Math.max(0, p.life); c.fillStyle = p.c;
      c.beginPath(); c.arc(p.x, p.y, p.r * d, 0, 6.283); c.fill();
    });
    c.globalAlpha = 1;
    if (state.phase === 'crashed' && !state.particles.length && !state._exploded) { state._exploded = true; }
    els._tip = tip;
  }
  function explode() {
    var tip = els._tip || [els.canvas.width * 0.7, els.canvas.height * 0.3];
    var cols = ['#ff6a00', '#ffb21b', '#ffd33b', '#fff3c4', '#3f7d20'];
    for (var i = 0; i < 60; i++) {
      var a = Math.random() * 6.283, s = 1 + Math.random() * 5;
      state.particles.push({ x: tip[0], y: tip[1], vx: Math.cos(a) * s, vy: Math.sin(a) * s - 2, r: 1.5 + Math.random() * 3.5, c: cols[i % cols.length], life: 1 + Math.random() * 0.6 });
    }
  }
  function niceStep(range, ticks) {
    var raw = range / ticks, mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag;
    return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag;
  }

  function renderStage(now) {
    var p = state.phase;
    if (p === 'preparing') {
      var left = Math.max(0, (state.prepEnd - now) / 1000);
      els.label.textContent = 'PRÓXIMA RODADA';
      els.mult.textContent = 'Começa em ' + Math.ceil(left) + 's';
      els.sub.textContent = state.queued ? 'Sua aposta de ' + fmt(state.queued.amount) + ' fichas está confirmada' : 'Faça sua aposta demo';
      els.prep.style.width = (100 - (left / PREP_S) * 100) + '%';
    } else if (p === 'running') {
      els.label.textContent = state.active ? 'SAQUE AGORA: ' + fmt(state.active.amount * state.mult) : 'EM VOO';
      els.mult.textContent = 'x' + fmt(state.mult);
      els.sub.textContent = state.queued ? 'Aposta confirmada para a próxima rodada' : '';
      if (els.mbS && state.active) els.mbS.textContent = fmt(state.active.amount * state.mult) + ' fichas';
    } else {
      els.label.textContent = 'ESTOUROU!';
      els.mult.textContent = 'x' + fmt(state.crashAt);
      els.sub.textContent = '';
    }
  }

  function renderPanel() {
    if (!els) return;
    els.balance.textContent = fmt(state.chips);
    els.refill.hidden = state.chips >= MIN_BET * 10;
    els.pv.textContent = state.autoOn ? '+' + fmt(state.bet * state.auto - state.bet) : '—';
    var mb = els.main; mb.className = 'abc-main-btn';
    if (state.active && state.phase === 'running') { mb.classList.add('is-cashout'); els.mbT.textContent = 'Sacar'; els.mbS.textContent = fmt(state.active.amount * state.mult) + ' fichas'; }
    else if (state.queued) { mb.classList.add('is-cancel'); els.mbT.textContent = 'Cancelar aposta'; els.mbS.textContent = fmt(state.queued.amount) + ' fichas · ' + (state.phase === 'preparing' ? 'nesta rodada' : 'próxima rodada'); }
    else if (state.active) { mb.classList.add('is-wait'); els.mbT.textContent = 'Aguarde'; els.mbS.textContent = ''; }
    else { els.mbT.textContent = state.phase === 'preparing' ? 'Apostar' : 'Apostar na próxima'; els.mbS.textContent = fmt(state.bet) + ' fichas'; }
  }

  function renderHistory() {
    els.hist.innerHTML = state.history.length ? state.history.map(function (m) {
      return '<span class="' + (m >= 10 ? 'hi' : m >= 2 ? 'mid' : 'lo') + '">x' + fmt(m) + '</span>';
    }).join('') : '<em>Os resultados das rodadas aparecem aqui</em>';
  }

  var flashT;
  function flash(msg, kind) {
    if (!els) return;
    els.flash.textContent = msg; els.flash.className = 'abc-flash show ' + (kind || '');
    clearTimeout(flashT); flashT = setTimeout(function () { if (els) els.flash.className = 'abc-flash'; }, 2600);
  }

  // registro para o módulo da plataforma
  window.AboboraNativos = window.AboboraNativos || {};
  window.AboboraNativos['originals/abobora-crash'] = { mount: mount, unmount: unmount };
})();
