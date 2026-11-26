/* =========================================================
   AboboraBet — Módulo Plataforma (v2 · catálogo completo)
   Acrescenta ao site atual, sem remover nada:
   • Catálogo completo vindo de data/catalogo-jogos.js (1.291 jogos, 20 fornecedores)
   • Seções por fornecedor na página inicial + "Carregar mais" de verdade
   • Página do fornecedor (#/fornecedor/{id}) com busca, filtro de categoria e paginação
   • Tela de carregamento + página individual do jogo (#/jogo/{fornecedor}/{jogo})
   • Botão LOBBY, tela cheia, jogos semelhantes, menu lateral, favoritos salvos
   Integração real: preencha "capa" e "url" no catálogo ou defina
   window.ABOBORA_CONFIG.lancarJogo(jogo) para abrir o jogo do agregador licenciado.
   ========================================================= */
(function () {
  'use strict';
  if (window.__aboboraPlataforma) return;
  window.__aboboraPlataforma = true;

  var DATA = window.ABOBORA_CATALOGO;
  var CFG = window.ABOBORA_CONFIG || {};
  var BASE = (document.currentScript && document.currentScript.src || '').replace(/[^/]*$/, '');   // pasta do módulo
  var asset = function (u) { return u && u.indexOf('@modulo/') === 0 ? BASE + u.slice(8) : u; };
  var NATIVE = function (g) { return window.AboboraNativos && window.AboboraNativos[g.key]; };
  var PAGE = 30;          // cards por página na página do fornecedor
  var HOME_STEP = 8;      // cards por "Carregar mais" na página inicial

  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var norm = function (s) { return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); };
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem('abobora:' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('abobora:' + k, JSON.stringify(v)); } catch (e) { /* sem armazenamento */ } }
  };
  var ICON = {
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
    next: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>',
    prev: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/></svg>',
    play: '<svg viewBox="0 0 24 24"><path d="M7 4.5l13 7.5-13 7.5z" fill="#201006"/></svg>',
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><path d="M3.5 11L12 4l8.5 7"/><path d="M6 9.5V20h12V9.5"/></svg>',
    fs: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
    menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>'
  };
  // cores das capas provisórias (paleta AboboraBet, variação por fornecedor)
  var TONES = [['#ff7108', '#3a1200'], ['#ffb21b', '#3a2600'], ['#ff4d1a', '#2e0a00'], ['#e0a030', '#251a05'], ['#ff8a16', '#2a1405'],
               ['#c9ccd3', '#1a1b20'], ['#ffd33b', '#3b2b00'], ['#ff650b', '#160700'], ['#f5c95a', '#2b1c04'], ['#ff9b16', '#331600']];

  /* ---------------- Catálogo ---------------- */
  var PROVS = [], PMAP = {}, CATS = [], CMAP = {}, GAMES = {}, LIST = [], POP = [];
  var favs = new Set(store.get('favs', []));
  var homeShown = {};      // fornecedor -> quantos cards estão na página inicial

  function buildCatalog() {
    // imagens já existentes no site atual (por nome do jogo)
    var domImgs = {}, domSections = {};
    $$('.feat, .section').forEach(function (sec) {
      $$('.game img', sec).forEach(function (img) { var n = norm(img.getAttribute('alt') || ''); if (n && !domImgs[n]) domImgs[n] = img.currentSrc || img.src; });
      if (sec.id) domSections[sec.id] = sec;
    });
    CATS = (DATA && DATA.categorias) || [];
    CATS.forEach(function (c) { CMAP[c.id] = c; });
    ((DATA && DATA.fornecedores) || []).forEach(function (p, i) {
      var prov = { id: p.id, name: p.nome, icon: p.icone, total: p.total, games: [], tone: TONES[i % TONES.length], el: domSections[p.id] || null, code: p.codigoAgregador || null };
      PROVS.push(prov); PMAP[p.id] = prov;
    });
    ((DATA && DATA.jogos) || []).forEach(function (j) {
      var p = PMAP[j.fornecedor]; if (!p) return;
      var g = { key: j.id, slug: j.slug, name: j.nome, prov: p, cat: j.categoria, order: j.ordem || 0, confirmed: !!j.nomeConfirmado,
                src: asset(j.capa) || domImgs[norm(j.nome)] || '', url: j.url || '', popular: !!j.popular, original: !!j.original };
      p.code = p.code || null;
      p.games.push(g); GAMES[g.key] = g; LIST.push(g);
    });
    PROVS.forEach(function (p) { p.games.sort(function (a, b) { return (a.order || 999) - (b.order || 999); }); p.total = Math.max(p.total, p.games.length); });
    POP = ((DATA && DATA.populares) || []).map(function (k) { return GAMES[k]; }).filter(Boolean);
    // jogos do site atual que não estão no levantamento continuam disponíveis
    $$('.feat, .section').forEach(function (sec) {
      $$('.game', sec).forEach(function (el, idx) {
        var img = $('img', el); if (!img) return;
        var name = (img.getAttribute('alt') || '').trim();
        var match = findByName(name, sec.id);
        // mesmo fornecedor, mesma posição e nome técnico no catálogo -> adota nome e imagem do site atual
        var byPos = !match && PMAP[sec.id] && PMAP[sec.id].games[idx];
        if (byPos && !byPos.confirmed) {
          byPos.name = name; byPos.src = img.currentSrc || img.src; byPos.confirmed = true; byPos.fromSite = true; match = byPos;
        }
        if (!match) {
          var pid = PMAP[sec.id] ? sec.id : 'extras';
          if (!PMAP[pid]) { var extra = { id: 'extras', name: 'Outros', icon: '★', total: 0, games: [], tone: TONES[0], el: null }; PROVS.push(extra); PMAP.extras = extra; }
          match = { key: pid + '/' + norm(name).replace(/ /g, '-'), slug: norm(name), name: name, prov: PMAP[pid], cat: 'slots', order: 0, confirmed: true, src: img.currentSrc || img.src, url: '', popular: sec.classList.contains('feat') };
          PMAP[pid].games.push(match); PMAP[pid].total++; GAMES[match.key] = match; LIST.push(match);
          if (match.popular) POP.unshift(match);
        }
        el.setAttribute('data-ab-game', match.key);
        addPlayIcon(el);
      });
    });
  }
  function findByName(name, secId) {
    var n = norm(name), sorted = n.split(' ').sort().join(' ');
    var same = function (g) { var m = norm(g.name); return m === n || m.split(' ').sort().join(' ') === sorted; }; // "Rabbit Fortune" = "Fortune Rabbit"
    var inSec = PMAP[secId] && PMAP[secId].games.filter(same)[0];
    return inSec || LIST.filter(same)[0];
  }
  function addPlayIcon(el) { if (!$('.ab-play', el)) el.insertAdjacentHTML('beforeend', '<span class="ab-play" aria-hidden="true">' + ICON.play + '</span>'); }

  /* ---------------- Cards ---------------- */
  function coverHTML(g) {
    if (g.src) return '<img src="' + g.src + '" alt="' + esc(g.name) + '" loading="lazy" decoding="async">';
    var t = g.prov.tone;
    return '<div class="ab-gen" style="--c1:' + t[0] + ';--c2:' + t[1] + '"><span class="ab-gen-ico">' + esc(g.prov.icon) + '</span>' +
      '<b>' + esc(g.name) + '</b><small>' + esc(g.prov.name) + '</small><i class="ab-gen-tag">CAPA PROVISÓRIA</i></div>' +
      '<img alt="' + esc(g.name) + '" hidden>';
  }
  function cardHTML(g, opts) {
    opts = opts || {};
    var on = favs.has(g.key);
    var art = '<article class="game' + (g.src ? '' : ' ab-nogfx') + '" data-ab-game="' + g.key + '" tabindex="0" role="button" aria-label="Abrir ' + esc(g.name) + '">' +
      coverHTML(g) +
      '<button class="heart" aria-label="Favoritar ' + esc(g.name) + '" aria-pressed="' + on + '" style="color:' + (on ? '#ff9b16' : '#fff') + '">' + (on ? '♥' : '♡') + '</button>' +
      '<span class="ab-play" aria-hidden="true">' + ICON.play + '</span></article>';
    if (!opts.cell) return art;
    return '<div class="ab-cell">' + art + '<span class="ab-name">' + esc(g.name) + '</span><span class="ab-prov">' + esc(g.prov.name) + '</span></div>';
  }

  /* ---------------- Página inicial: seções por fornecedor ---------------- */
  function enhanceHome() {
    // seções já existentes: Carregar mais / contagem com o catálogo completo
    PROVS.forEach(function (p) {
      if (!p.el) return;
      homeShown[p.id] = $$('.game', p.el).length;
      updateMore(p);
    });
    // fornecedores que ainda não aparecem na página inicial (ordem da referência)
    var anchor = document.getElementById('esportes') || $('.legal') || null;
    var parent = anchor ? anchor.parentNode : ($('.site') || document.body);
    PROVS.forEach(function (p) {
      if (p.el || p.id === 'extras' || !p.games.length) return;
      var sec = document.createElement('section');
      sec.className = 'section ab-home-sec'; sec.id = p.id;
      sec.innerHTML = '<div class="section-head"><div class="provider-icon">' + esc(p.icon) + '</div><h2>' + esc(p.name) + '</h2><button class="viewall">Ver Todos ›</button></div>' +
        '<div class="games"></div><div class="more"></div>';
      var feat = document.getElementById('populares');
      if (p.id === 'originals' && feat && feat.parentNode) feat.parentNode.insertBefore(sec, feat.nextSibling);
      else parent.insertBefore(sec, anchor);
      p.el = sec; homeShown[p.id] = 0;
      appendHome(p, HOME_STEP);
    });
    // menu de categorias do topo: "Cassino Ao Vivo" leva à seção ao vivo
    $$('.cats2 button img').forEach(function (img) {
      var alt = norm(img.getAttribute('alt') || ''), b = img.closest('button');
      if (alt.indexOf('ao vivo') > -1 && PMAP.pragmaticlive) b.setAttribute('data-ab-scroll', 'pragmaticlive');
    });
  }
  function appendHome(p, n) {
    var grid = $('.games', p.el);
    var onPage = {}; $$('.game', grid).forEach(function (el) { onPage[el.getAttribute('data-ab-game')] = 1; });
    var add = p.games.filter(function (g) { return !onPage[g.key]; }).slice(0, n);
    grid.insertAdjacentHTML('beforeend', add.map(function (g) { return cardHTML(g); }).join(''));
    homeShown[p.id] = $$('.game', grid).length;
    updateMore(p);
  }
  function updateMore(p) {
    var more = $('.more', p.el); if (!more) return;
    var shown = homeShown[p.id], total = p.total;
    more.innerHTML = 'Mostrando ' + shown + ' de ' + total + ' jogos' +
      (shown < p.games.length ? '<br><button data-ab-more="' + p.id + '">Carregar mais　⌄</button>' : '<br><button data-ab-all="' + p.id + '">Ver todos ›</button>');
  }

  /* ---------------- Utilidades ---------------- */
  var toastT;
  function toast(msg) { var t = $('#abToast'); t.textContent = msg; t.classList.add('ab-in'); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('ab-in'); }, 2300); }
  function show(el, on) {
    if (on) { el.hidden = false; void el.offsetWidth; el.classList.add('ab-in'); }
    else { el.classList.remove('ab-in'); setTimeout(function () { if (!el.classList.contains('ab-in')) el.hidden = true; }, 340); }
  }
  var isOpen = function (id) { return $('#' + id).classList.contains('ab-in'); };
  function lock() { document.body.classList.toggle('ab-lock', isOpen('abProvider') || isOpen('abGame') || isOpen('abDrawer')); }
  function brandHTML() {
    var img = $('.brand2 img, .brand img'), wm = $('.brand2 .wm, .brand-name');
    return (img ? '<img src="' + (img.currentSrc || img.src) + '" alt="">' : '') + '<div class="wm">' + (wm ? wm.innerHTML : 'ABOBORA<span>BET</span>') + '</div>';
  }
  function openLoginSafe() { if (typeof window.openLogin === 'function') window.openLogin(); else toast('Login demonstrativo.'); }

  /* ---------------- Estrutura ---------------- */
  function mount() {
    var w = document.createElement('div');
    w.id = 'abobora-plataforma';
    w.innerHTML =
      '<section class="ab-view ab-provider" id="abProvider" hidden aria-label="Catálogo">' +
        '<header class="ab-ph"><button class="ab-iconbtn" data-ab="back" aria-label="Voltar">' + ICON.back + '</button><h2 id="abPTitle"></h2><button class="ab-iconbtn" data-ab="menu" aria-label="Menu">' + ICON.menu + '</button></header>' +
        '<div class="ab-search"><label>' + ICON.search + '<input id="abPSearch" type="search" placeholder="Buscar jogo pelo nome…" autocomplete="off" enterkeyhint="search" aria-label="Buscar jogo"><button class="ab-clear" data-ab="clear" aria-label="Limpar busca" hidden>✕</button></label>' +
        '<div class="ab-chiprow" id="abChips" role="tablist" aria-label="Filtrar por categoria"></div></div>' +
        '<div class="ab-pbody"><nav class="ab-rail" id="abRail" aria-label="Fornecedores"></nav><div class="ab-gridwrap" id="abGridWrap"><div class="ab-grid" id="abGrid"></div><p class="ab-count" id="abCount"></p><div class="ab-loadmore" id="abLoadMore"></div></div></div>' +
        '<footer class="ab-pfoot"><button data-ab="prevcat" aria-label="Anterior">' + ICON.prev + '</button><span id="abPos"></span><button data-ab="nextcat" aria-label="Próximo">' + ICON.next + '</button></footer>' +
      '</section>' +
      '<div class="ab-view ab-loader" id="abLoader" hidden role="status" aria-live="polite"><div class="ab-lcard"><div class="ab-lcover ab-art" id="abLCover"></div><h3 id="abLName"></h3><p id="abLProv"></p><div class="ab-bar"><i id="abLBar"></i></div><div class="ab-ltxt" id="abLTxt">Carregando… 0%</div><div class="ab-lbrand">' + brandHTML() + '</div></div></div>' +
      '<section class="ab-view ab-game" id="abGame" hidden aria-label="Jogo">' +
        '<div class="ab-gbg" id="abGBg"></div>' +
        '<div class="ab-native" id="abNative" hidden></div>' +
        '<div class="ab-gtools"><button class="ab-lobby" data-ab="lobby" aria-label="Voltar ao lobby">' + ICON.home + '<span>LOBBY</span></button><button class="ab-fs" data-ab="fs" aria-label="Tela cheia">' + ICON.fs + '</button></div>' +
        '<div class="ab-stage" id="abStage">' +
          '<div class="ab-ghead">' + brandHTML() + '</div>' +
          '<div class="ab-screen">' +
            '<div class="ab-cover" id="abGCover"></div>' +
            '<div class="ab-ginfo" id="abGInfo"></div>' +
            '<div class="ab-frame" id="abFrame" hidden></div>' +
            '<div class="ab-chips" id="abGChips"></div>' +
            '<div class="ab-pending" id="abPending" hidden><b>🎃 Modo demonstrativo</b>Este jogo ainda não tem integração oficial ativa na AboboraBet. Quando o contrato com o fornecedor ou agregador licenciado estiver ativo, o jogo oficial abre nesta área.</div>' +
            '<div class="ab-actions"><button class="ab-btn ab-btn-main" data-ab="play">JOGAR</button><button class="ab-btn ab-btn-ghost" data-ab="login">ENTRAR</button></div>' +
            '<p class="ab-note" id="abGNote"></p>' +
          '</div>' +
          '<div class="ab-similar"><h4>🎃 Mais de <span id="abSimTitle"></span> <button data-ab="seeall">Ver todos ›</button></h4><div class="ab-row" id="abSimilar"></div></div>' +
        '</div>' +
      '</section>' +
      '<div class="ab-overlay" id="abOverlay" data-ab="closemenu" hidden></div>' +
      '<aside class="ab-drawer" id="abDrawer" aria-label="Menu" aria-hidden="true" hidden></aside>' +
      '<div class="ab-toast" id="abToast" role="status" aria-live="polite"></div>';
    document.body.appendChild(w);
  }

  /* ---------------- Menu lateral ---------------- */
  function renderDrawer() {
    $('#abDrawer').innerHTML =
      '<div class="ab-dhead">' + brandHTML() + '<button class="ab-iconbtn" data-ab="closemenu" aria-label="Fechar menu">✕</button></div>' +
      '<div class="ab-dlist">' +
        '<button data-ab-cat="__todos"><span>🎰</span>Todos os jogos <em>' + LIST.length + '</em></button>' +
        '<button data-ab-cat="__pop"><span>🔥</span>Jogos populares <em>' + POP.length + '</em></button>' +
        '<button data-ab-cat="__favs"><span>♥</span>Meus favoritos <em id="abFavCount">' + favs.size + '</em></button>' +
        '<button data-ab="search"><span>🔎</span>Buscar jogos</button>' +
      '</div>' +
      '<p class="ab-dtitle">Categorias</p><div class="ab-dchips">' + CATS.map(function (c) { return '<button data-ab-filter="' + c.id + '">' + c.icone + ' ' + esc(c.nome) + '</button>'; }).join('') + '</div>' +
      '<p class="ab-dtitle">Fornecedores (' + PROVS.length + ')</p><div class="ab-dgrid">' +
        PROVS.map(function (p) { return '<button data-ab-cat="' + p.id + '"><span class="ab-ri">' + esc(p.icon) + '</span><span>' + esc(p.name) + '<small>' + p.total + ' jogos</small></span></button>'; }).join('') +
      '</div>' +
      '<p class="ab-dtitle">Conta</p><div class="ab-dlist"><button data-ab="login"><span>🎁</span>Promoções e bônus</button><button data-ab="login"><span>👑</span>Programa VIP</button></div>' +
      '<button class="ab-dcta" data-ab="login">ENTRAR / CADASTRAR</button>';
  }
  function setDrawer(on) { show($('#abOverlay'), on); show($('#abDrawer'), on); $('#abDrawer').setAttribute('aria-hidden', !on); setTimeout(lock, 0); }

  /* ---------------- Página do catálogo / fornecedor ---------------- */
  var cur = { id: null, q: '', cat: '', page: 1 };
  function railList() {
    return [{ id: '__todos', name: 'Todos', icon: '🎰' }, { id: '__pop', name: 'Populares', icon: '🔥' }, { id: '__favs', name: 'Favoritos', icon: '♥' }].concat(PROVS);
  }
  function baseList(id) {
    if (id === '__todos') return LIST;
    if (id === '__pop') return POP;
    if (id === '__favs') return LIST.filter(function (g) { return favs.has(g.key); });
    return PMAP[id] ? PMAP[id].games : [];
  }
  function filtered() {
    var q = norm(cur.q);
    var list = q && cur.id !== '__favs' ? LIST : baseList(cur.id);
    if (q && cur.id !== '__todos' && cur.id !== '__favs' && cur.id !== '__pop' && PMAP[cur.id]) list = PMAP[cur.id].games;
    return list.filter(function (g) {
      if (cur.cat && g.cat !== cur.cat) return false;
      if (q && norm(g.name).indexOf(q) < 0 && norm(g.prov.name).indexOf(q) < 0 && norm(g.slug).indexOf(q) < 0) return false;
      return true;
    });
  }
  function renderProvider(id, keep) {
    var list = railList();
    var meta = list.filter(function (c) { return c.id === id; })[0] || list[0];
    cur.id = meta.id;
    $('#abPTitle').innerHTML = esc(meta.name) + '<small>' + (meta.id.indexOf('__') === 0 ? 'Catálogo AboboraBet' : 'Fornecedor · ' + meta.total + ' jogos') + '</small>';
    $('#abRail').innerHTML = list.map(function (c) {
      return '<button data-ab-cat="' + c.id + '" class="' + (c.id === meta.id ? 'ab-on' : '') + '" aria-current="' + (c.id === meta.id) + '"><span class="ab-ri">' + esc(c.icon) + '</span>' + esc(c.name) + '</button>';
    }).join('');
    var on = $('#abRail .ab-on'); if (on) on.scrollIntoView({ block: 'nearest' });
    renderChips();
    if (!keep) cur.page = 1;
    renderGrid(keep);
    var idx = list.indexOf(meta);
    $('[data-ab="prevcat"]').disabled = idx <= 0;
    $('[data-ab="nextcat"]').disabled = idx >= list.length - 1;
  }
  function renderChips() {
    var base = baseList(cur.id), counts = {};
    base.forEach(function (g) { counts[g.cat] = (counts[g.cat] || 0) + 1; });
    var avail = CATS.filter(function (c) { return counts[c.id]; });
    if (cur.cat && !counts[cur.cat]) cur.cat = '';
    $('#abChips').innerHTML = avail.length > 1 || cur.cat ? '<button role="tab" data-ab-filter="" class="' + (cur.cat ? '' : 'ab-on') + '">Todas</button>' +
      avail.map(function (c) { return '<button role="tab" data-ab-filter="' + c.id + '" class="' + (cur.cat === c.id ? 'ab-on' : '') + '">' + c.icone + ' ' + esc(c.nome) + ' <em>' + counts[c.id] + '</em></button>'; }).join('') : '';
  }
  function renderGrid(keep) {
    var games = filtered(), shown = games.slice(0, cur.page * PAGE), grid = $('#abGrid');
    if (!games.length) {
      var favEmpty = cur.id === '__favs' && !cur.q && !cur.cat;
      grid.innerHTML = '<div class="ab-empty"><b>' + (favEmpty ? '♡' : '🎃') + '</b>' + (favEmpty ? 'Você ainda não favoritou jogos.<br>Toque no ♡ de um jogo para salvá-lo aqui.' : 'Nenhum jogo encontrado' + (cur.q ? ' para “' + esc(cur.q) + '”' : '') + '.') + '</div>';
    } else {
      grid.innerHTML = shown.map(function (g) { return cardHTML(g, { cell: true }); }).join('');
    }
    var q = norm(cur.q);
    $('#abCount').textContent = games.length ? 'Mostrando ' + shown.length + ' de ' + games.length + ' jogos' + (q && !PMAP[cur.id] && cur.id !== '__favs' ? ' em todos os fornecedores' : '') : '';
    $('#abLoadMore').innerHTML = shown.length < games.length ? '<button data-ab="pagemore">Carregar mais　⌄</button>' : '';
    $('#abPos').innerHTML = '<b>' + games.length + '</b> jogo' + (games.length === 1 ? '' : 's');
    if (!keep) $('#abGridWrap').scrollTop = 0;
  }
  function loadMorePage() {
    var games = filtered(), from = cur.page * PAGE;
    cur.page++;
    var add = games.slice(from, cur.page * PAGE);
    $('#abGrid').insertAdjacentHTML('beforeend', add.map(function (g) { return cardHTML(g, { cell: true }); }).join(''));
    var shown = Math.min(cur.page * PAGE, games.length);
    $('#abCount').textContent = 'Mostrando ' + shown + ' de ' + games.length + ' jogos';
    $('#abLoadMore').innerHTML = shown < games.length ? '<button data-ab="pagemore">Carregar mais　⌄</button>' : '';
  }
  function stepCat(dir) {
    var list = railList(), idx = list.map(function (c) { return c.id; }).indexOf(cur.id), next = list[idx + dir];
    if (next) go('#/fornecedor/' + next.id, true);
  }

  /* ---------------- Carregamento + página do jogo ---------------- */
  var raf = null;
  function runLoader(g, done) {
    var L = $('#abLoader');
    $('#abLCover').className = 'ab-lcover ab-art';
    $('#abLCover').innerHTML = coverHTML(g);
    $('#abLName').textContent = g.name; $('#abLProv').textContent = g.prov.name;
    var bar = $('#abLBar'), txt = $('#abLTxt'); bar.style.width = '0%';
    show(L, true);
    var start = performance.now(), dur = 1100;
    cancelAnimationFrame(raf);
    (function tick(t) {
      var p = Math.min(1, (t - start) / dur), pct = Math.round((1 - Math.pow(1 - p, 2.2)) * 100);
      bar.style.width = pct + '%'; txt.textContent = pct < 100 ? 'Carregando… ' + pct + '%' : 'Pronto!';
      if (p < 1) raf = requestAnimationFrame(tick); else setTimeout(function () { done(); show(L, false); }, 160);
    })(start);
  }
  function renderGame(g) {
    $('#abGBg').style.backgroundImage = g.src ? 'url("' + g.src + '")' : 'radial-gradient(circle at 50% 30%,' + g.prov.tone[0] + ',' + g.prov.tone[1] + ' 70%)';
    $('#abGCover').className = 'ab-cover ab-art';
    $('#abGCover').innerHTML = '<span class="ab-badge">' + (NATIVE(g) ? 'JOGO ORIGINAL' : canLaunch(g) ? 'DISPONÍVEL' : 'MODO DEMO') + '</span>' + coverHTML(g).replace(' hidden>', ' class="ab-hide">');
    $('#abGInfo').innerHTML = '<h1>' + esc(g.name) + '</h1><p>' + esc(g.prov.name) + '</p>';
    var c = CMAP[g.cat];
    var fav = favs.has(g.key);
    $('#abGChips').innerHTML = '<span>Fornecedor: <b>' + esc(g.prov.name) + '</b></span>' + (c ? '<span>Categoria: <b>' + esc(c.nome) + '</b></span>' : '') +
      (g.popular ? '<span>🔥 <b>Popular</b></span>' : '') + '<button class="ab-chipfav" data-ab="fav" aria-pressed="' + fav + '">' + (fav ? '♥ Favorito' : '♡ Favoritar') + '</button>' +
      (g.confirmed ? '' : '<span class="ab-warn">Nome técnico: ' + esc(g.slug) + ' (a confirmar)</span>');
    $('#abFrame').hidden = true; $('#abFrame').innerHTML = '';
    $('#abGCover').hidden = false; $('#abGInfo').hidden = false;
    $('#abPending').hidden = true;
    $('[data-ab="play"]').textContent = NATIVE(g) ? 'JOGAR AGORA' : canLaunch(g) ? 'JOGAR' : 'MODO DEMONSTRATIVO';
    $('#abGNote').textContent = NATIVE(g) ? 'Jogo original AboboraBet em modo demonstrativo: fichas sem valor, sem dinheiro real.' : canLaunch(g) ? 'Jogo oficial fornecido pela integração licenciada.' : 'Protótipo de apresentação — sem apostas, depósitos ou jogo real.';
    var sim = g.prov.games.filter(function (x) { return x.key !== g.key; }).slice(0, 12);
    $('#abSimTitle').textContent = g.prov.name;
    $('#abSimilar').innerHTML = sim.map(function (x) { return cardHTML(x); }).join('');
    $('[data-ab="seeall"]').setAttribute('data-ab-cat', g.prov.id);
    $('#abStage').scrollTop = 0;
    document.title = g.name + ' | AboboraBet';
    curGame = g;
  }
  var curGame = null;
  function integration() { return CFG.integracao && CFG.integracao.ativa && CFG.integracao.endpoint ? CFG.integracao : null; }
  function canLaunch(g) { return !!(NATIVE(g) || g.url || typeof CFG.lancarJogo === 'function' || (integration() && g.prov.code)); }
  function play() {
    var g = curGame; if (!g) return;
    var nat = NATIVE(g);
    if (nat) { var box = $('#abNative'); box.hidden = false; nat.mount(box, { jogo: g.key }); nativeOn = nat; return; }
    if (typeof CFG.lancarJogo === 'function') { CFG.lancarJogo({ id: g.key, slug: g.slug, nome: g.name, fornecedor: g.prov.id, codigoFornecedor: g.prov.code, url: g.url }, openFrame); return; }
    if (g.url) { openFrame(g.url); return; }
    var api = integration();
    if (api && g.prov.code) {
      var btn = $('[data-ab="play"]'); btn.textContent = 'ABRINDO…'; btn.disabled = true;
      fetch(api.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao: 'abrir', fornecedor: g.prov.code, jogo: g.slug, idioma: 'pt', lobby: location.href.split('#')[0] }) })
        .then(function (r) { return r.json(); })
        .then(function (d) { if (d && d.url) openFrame(d.url); else throw new Error(d && d.erro || 'sem url'); })
        .catch(function (e) { toast('Não foi possível abrir o jogo agora (' + e.message + ').'); $('#abPending').hidden = false; })
        .then(function () { btn.disabled = false; btn.textContent = 'JOGAR'; });
      return;
    }
    $('#abPending').hidden = false;
    $('#abPending').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  function openFrame(url) {
    if (!/^https:\/\//i.test(url)) { toast('Endereço do jogo inválido.'); return; }
    var f = $('#abFrame');
    f.innerHTML = '<iframe src="' + esc(url) + '" title="' + esc(curGame ? curGame.name : 'Jogo') + '" allow="fullscreen; autoplay" referrerpolicy="origin"></iframe>';
    f.hidden = false; $('#abGCover').hidden = true; $('#abGInfo').hidden = true;
  }
  var nativeOn = null;
  function closeNative() { if (nativeOn) { try { nativeOn.unmount(); } catch (e) { /* ignora */ } nativeOn = null; } var n = $('#abNative'); if (n) { n.hidden = true; n.innerHTML = ''; } }
  function toggleFullscreen() {
    var el = $('#abGame'), d = document;
    if (d.fullscreenElement || d.webkitFullscreenElement) { (d.exitFullscreen || d.webkitExitFullscreen).call(d); return; }
    var req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (req) { try { var p = req.call(el); if (p && p.catch) p.catch(function () { toast('Tela cheia indisponível neste navegador.'); }); } catch (e) { toast('Tela cheia indisponível neste navegador.'); } }
    else toast('No iPhone: Compartilhar › “Adicionar à Tela de Início” para usar em tela cheia.');
  }

  /* ---------------- Rotas (o voltar do celular funciona) ---------------- */
  var homeTitle = document.title, lastGame = null;
  // histórico do navegador; se o ambiente bloquear pushState (ex.: moldura isolada), usa rotas em memória
  var mem = null, memStack = [];
  var curHash = function () { return mem !== null ? mem : (location.hash || ''); };
  var depth = function () { if (mem !== null) return memStack.length; try { return (history.state && history.state.abDepth) || 0; } catch (e) { return 0; } };
  function go(hash, replace) {
    if (mem === null) {
      try {
        if (replace) history.replaceState({ abDepth: depth() }, '', hash);
        else history.pushState({ abDepth: depth() + 1 }, '', hash);
        return route();
      } catch (e) { mem = location.hash || ''; }
    }
    if (!replace) memStack.push(mem);
    mem = hash; route();
  }
  function back() {
    if (mem !== null) { mem = memStack.length ? memStack.pop() : ''; return route(); }
    if (depth() > 0) history.back();
    else { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { mem = ''; } route(); }
  }
  function route() {
    var h = decodeURIComponent(curHash());
    var mP = h.match(/^#\/fornecedor\/([^/]+)/), mG = h.match(/^#\/jogo\/([^/]+)\/(.+)$/);
    var P = $('#abProvider'), G = $('#abGame');
    if (mG) {
      var g = GAMES[mG[1] + '/' + mG[2]];
      if (!g) { if (mem !== null) mem = ''; else { try { history.replaceState(null, '', location.pathname); } catch (e) { mem = ''; } } return route(); }
      if (lastGame !== g.key || !G.classList.contains('ab-in')) {
        lastGame = g.key; closeNative();
        runLoader(g, function () { renderGame(g); show(G, true); lock(); });
      }
      return;
    }
    lastGame = null; cancelAnimationFrame(raf); show($('#abLoader'), false);
    if (G.classList.contains('ab-in')) { show(G, false); var d = document; if ((d.fullscreenElement || d.webkitFullscreenElement) && (d.exitFullscreen || d.webkitExitFullscreen)) (d.exitFullscreen || d.webkitExitFullscreen).call(d); $('#abFrame').innerHTML = ''; closeNative(); }
    if (mP) {
      var was = P.classList.contains('ab-in');
      if (cur.id !== mP[1]) { cur.q = ''; cur.cat = pendingFilter || ''; $('#abPSearch').value = ''; $('[data-ab="clear"]').hidden = true; renderProvider(mP[1]); }
      else if (!was || pendingFilter !== null) { if (pendingFilter !== null) cur.cat = pendingFilter; renderProvider(mP[1], was && pendingFilter === null); }
      pendingFilter = null;
      show(P, true); document.title = $('#abPTitle').firstChild.textContent + ' | AboboraBet';
    } else { show(P, false); document.title = homeTitle; }
    setTimeout(lock, 0);
  }
  var pendingFilter = null;

  /* ---------------- Favoritos ---------------- */
  function toggleFav(key) {
    var g = GAMES[key]; if (!g) return;
    if (favs.has(key)) favs.delete(key); else favs.add(key);
    var on = favs.has(key);
    store.set('favs', Array.from(favs));
    $$('[data-ab-game="' + key + '"] .heart').forEach(function (h) { h.textContent = on ? '♥' : '♡'; h.style.color = on ? '#ff9b16' : '#fff'; h.setAttribute('aria-pressed', on); });
    var cf = $('[data-ab="fav"]'); if (cf && curGame && curGame.key === key) { cf.textContent = on ? '♥ Favorito' : '♡ Favoritar'; cf.setAttribute('aria-pressed', on); }
    var fc = $('#abFavCount'); if (fc) fc.textContent = favs.size;
    if (cur.id === '__favs' && isOpen('abProvider')) { renderChips(); renderGrid(true); }
    toast(on ? '♥ ' + g.name + ' salvo nos favoritos' : 'Removido dos favoritos');
  }
  function paintFavs() {
    favs.forEach(function (k) { $$('[data-ab-game="' + k + '"] .heart').forEach(function (h) { h.textContent = '♥'; h.style.color = '#ff9b16'; h.setAttribute('aria-pressed', 'true'); }); });
  }

  /* ---------------- Eventos (captura: só troca o que levava ao login) ---------------- */
  function onClick(e) {
    var t = e.target;
    if (!t.closest) return;
    var stop = function () { e.preventDefault(); e.stopPropagation(); if (e.stopImmediatePropagation) e.stopImmediatePropagation(); };
    var heart = t.closest('.heart');
    if (heart) { var gEl = heart.closest('[data-ab-game]'); if (gEl) { stop(); toggleFav(gEl.getAttribute('data-ab-game')); } return; }

    var mine = t.closest('#abobora-plataforma');
    var a = t.closest('[data-ab]');
    if (a && mine) {
      stop();
      var act = a.getAttribute('data-ab');
      switch (act) {
        case 'back': case 'lobby': back(); break;
        case 'menu': setDrawer(true); break;
        case 'closemenu': setDrawer(false); break;
        case 'clear': $('#abPSearch').value = ''; cur.q = ''; a.hidden = true; cur.page = 1; renderGrid(); $('#abPSearch').focus(); break;
        case 'prevcat': stepCat(-1); break;
        case 'nextcat': stepCat(1); break;
        case 'pagemore': loadMorePage(); break;
        case 'fs': toggleFullscreen(); break;
        case 'play': play(); break;
        case 'fav': if (curGame) toggleFav(curGame.key); break;
        case 'login': setDrawer(false); openLoginSafe(); break;
        case 'search': setDrawer(false); go('#/fornecedor/__todos'); setTimeout(function () { $('#abPSearch').focus(); }, 380); break;
        case 'seeall': go('#/fornecedor/' + a.getAttribute('data-ab-cat')); break;
      }
      return;
    }
    var f = t.closest('[data-ab-filter]');
    if (f && mine) {
      stop();
      var val = f.getAttribute('data-ab-filter');
      if (f.closest('#abDrawer')) { setDrawer(false); pendingFilter = val; go('#/fornecedor/__todos', isOpen('abProvider') && !isOpen('abGame')); return; }
      cur.cat = val; cur.page = 1; renderChips(); renderGrid(); return;
    }
    var cb = t.closest('[data-ab-cat]');
    if (cb && mine) {
      stop(); setDrawer(false);
      go('#/fornecedor/' + cb.getAttribute('data-ab-cat'), isOpen('abProvider') && !isOpen('abGame') && !cb.closest('#abDrawer') ? true : false);
      return;
    }
    var more = t.closest('[data-ab-more]');
    if (more) { stop(); appendHome(PMAP[more.getAttribute('data-ab-more')], HOME_STEP); return; }
    var all = t.closest('[data-ab-all]');
    if (all) { stop(); go('#/fornecedor/' + all.getAttribute('data-ab-all')); return; }
    var card = t.closest('[data-ab-game]');
    if (card) {
      stop();
      var key = card.getAttribute('data-ab-game'); if (!GAMES[key]) return;
      card.classList.add('ab-pressed'); setTimeout(function () { card.classList.remove('ab-pressed'); }, 140);
      var inGame = isOpen('abGame');
      setTimeout(function () { go('#/jogo/' + key, inGame); }, 90);
      return;
    }
    var sc = t.closest('[data-ab-scroll]');
    if (sc) { stop(); var el = document.getElementById(sc.getAttribute('data-ab-scroll')); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    var vt = t.closest('.viewall, .feat-head button');
    if (vt) {
      var sec = vt.closest('.feat, .section');
      if (sec && sec.classList.contains('feat')) { stop(); go('#/fornecedor/__pop'); return; }
      if (sec && PMAP[sec.id]) { stop(); go('#/fornecedor/' + sec.id); return; }
    }
    var oldMore = t.closest('.more button');
    if (oldMore) { var s2 = oldMore.closest('.section'); if (s2 && PMAP[s2.id]) { stop(); appendHome(PMAP[s2.id], HOME_STEP); } return; }
    if (t.closest('.menu2, .menu-btn')) { stop(); setDrawer(true); }
  }
  function onKey(e) {
    var modal = $('#loginModal');
    if (modal && modal.classList.contains('open')) return;
    if (e.key === 'Escape') {
      if (isOpen('abDrawer')) setDrawer(false);
      else if (isOpen('abGame') || isOpen('abProvider')) back();
    }
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[data-ab-game]')) { e.preventDefault(); e.target.click(); }
  }

  /* ---------------- Início ---------------- */
  // catálogo oficial do agregador (quando o servidor estiver com credenciais); senão, usa o catálogo local
  function mergeRemote(remote) {
    if (!remote || !remote.jogos || !remote.jogos.length) return;
    var origProv = (DATA.fornecedores || []).filter(function (p) { return p.id === 'originals'; });
    var origGames = (DATA.jogos || []).filter(function (j) { return j.original; });
    var popSlugs = (DATA.populares || []).map(function (k) { return k.split('/').slice(1).join('/'); });
    var jogos = origGames.concat(remote.jogos.map(function (j) { j.popular = popSlugs.indexOf(j.slug) > -1; return j; }));
    var bySlug = {}; jogos.forEach(function (j) { if (!bySlug[j.slug]) bySlug[j.slug] = j.id; });
    DATA = { categorias: DATA.categorias, fornecedores: origProv.concat(remote.fornecedores), jogos: jogos,
             populares: popSlugs.map(function (s) { return bySlug[s]; }).filter(Boolean) };
  }
  var remoteTried = false;
  function init() {
    if (!DATA || !DATA.jogos) { console.warn('AboboraBet: data/catalogo-jogos.js não carregado.'); return; }
    if (CFG.catalogoRemoto && !remoteTried && window.fetch) {
      remoteTried = true;
      var ctl = window.AbortController ? new AbortController() : null;
      var to = setTimeout(function () { if (ctl) ctl.abort(); }, 5000);
      fetch(CFG.catalogoRemoto, ctl ? { signal: ctl.signal } : {})
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) { mergeRemote(d); })
        .catch(function () { /* sem servidor: catálogo local */ })
        .then(function () { clearTimeout(to); init(); });
      return;
    }
    buildCatalog();
    mount();
    enhanceHome();
    renderDrawer();
    paintFavs();
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKey);
    window.addEventListener('popstate', route);
    window.addEventListener('hashchange', route);
    var input = $('#abPSearch'), deb;
    input.addEventListener('input', function () {
      $('[data-ab="clear"]').hidden = !input.value;
      clearTimeout(deb); deb = setTimeout(function () { cur.q = input.value; cur.page = 1; renderGrid(); }, 160);
    });
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); input.blur(); } });
    // a busca do topo do site atual também procura no catálogo completo
    var busca = document.getElementById('busca');
    if (busca) busca.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && busca.value.trim()) { e.preventDefault(); var q = busca.value; go('#/fornecedor/__todos'); input.value = q; cur.q = q; cur.page = 1; $('[data-ab="clear"]').hidden = false; renderGrid(); }
    });
    if (location.hash.indexOf('#/') === 0) route();
    window.AboboraPlataforma = {
      abrirFornecedor: function (id) { go('#/fornecedor/' + id); },
      abrirJogo: function (k) { go('#/jogo/' + k); },
      total: function () { return LIST.length; }
    };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
