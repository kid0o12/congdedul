(function () {
'use strict';
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ic = id => `<svg class="i"><use href="#i-${id}"/></svg>`;
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const fmt = n => new Intl.NumberFormat('es-ES').format(n || 0);
const API = '../api/admin.php';
const FAM = { panaderia: 'Panadería', bolleria: 'Bollería', pasteleria: 'Pastelería', empanadas: 'Empanadas', pizzas: 'Pizzas', salados: 'Salados', descongelar: 'Descongelar', heladeria: 'Tartas', palettas: 'Heladería', complementos: 'Complementos', temporada: 'Temporada' };
const SEC = { 'panaderia-y-punto-caliente': 'Panadería y Punto caliente', 'bar-cafeteria-restaurantes': 'Bar, Cafetería y Restaurantes', 'hotel-catering-y-colectividades': 'Hotel, Catering y Colectividades' };
const img = p => p && p.img ? (p.img.startsWith('http') || p.img.startsWith('blob:') || p.img.startsWith('data:') ? p.img : '../' + p.img) : '';

let csrf = '', DEMO = false, periodo = 30;
const estado = { productos: [], promos: [], solicitudes: [] };

async function api(accion, { metodo = 'GET', datos = null, form = null } = {}) {
  if (DEMO) return demo(accion, datos, form);
  const op = { method: metodo, credentials: 'same-origin', headers: {} };
  if (metodo !== 'GET') op.headers['X-CSRF'] = csrf;
  if (form) op.body = form;
  else if (datos) { op.body = JSON.stringify(datos); op.headers['Content-Type'] = 'application/json'; }
  const r = await fetch(API + '?accion=' + accion, op);
  const j = await r.json().catch(() => ({ ok: false, error: 'Respuesta no válida del servidor' }));
  if (r.status === 401 && accion !== 'login') { mostrarLogin(true); throw new Error(j.error || 'Sesión caducada'); }
  if (!r.ok || !j.ok) throw new Error(j.error || 'Error');
  return j;
}

function toast(msg, err) {
  const t = document.createElement('div');
  t.className = 'toast' + (err ? ' err' : '');
  t.innerHTML = ic(err ? 'x' : 'check') + esc(msg);
  $('#toasts').appendChild(t);
  setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity .3s'; setTimeout(() => t.remove(), 300); }, 2800);
}
function confirmar(titulo, texto, boton = 'Eliminar') {
  return new Promise(res => {
    const d = document.createElement('div');
    d.className = 'confirm';
    d.innerHTML = `<div class="box" role="alertdialog" aria-modal="true"><h3>${esc(titulo)}</h3><p>${esc(texto)}</p><div class="row"><button class="btn btn-line" data-r="0">Cancelar</button><button class="btn btn-danger" data-r="1">${esc(boton)}</button></div></div>`;
    document.body.appendChild(d);
    $('[data-r="0"]', d).focus();
    d.addEventListener('click', e => { const b = e.target.closest('[data-r]'); if (b || e.target === d) { d.remove(); res(b && b.dataset.r === '1'); } });
  });
}

let configurado = true;
function mostrarLogin(caducada) {
  $('#app').hidden = true; $('#login').hidden = false;
  $('#login-title').textContent = configurado ? 'Panel de Congedul' : 'Crea tu contraseña';
  $('#login-sub').textContent = configurado ? (caducada ? 'Tu sesión ha caducado. Vuelve a entrar.' : 'Entra con tu contraseña para gestionar la web.') : 'Es la primera vez que entras. Elige una contraseña de al menos 8 caracteres.';
  $('#pass2-wrap').hidden = configurado; $('#pass2').required = !configurado;
  $('#login-btn').textContent = configurado ? 'Entrar' : 'Crear y entrar';
  $('#pass').autocomplete = configurado ? 'current-password' : 'new-password';
  setTimeout(() => $('#pass').focus(), 50);
}
$('#login-form').addEventListener('submit', async e => {
  e.preventDefault();
  const err = $('#login-err'); err.hidden = true;
  const p = $('#pass').value;
  if (!configurado && p !== $('#pass2').value) { err.textContent = 'Las contraseñas no coinciden.'; err.hidden = false; return; }
  try {
    const j = await api(configurado ? 'login' : 'configurar', { metodo: 'POST', datos: { password: p } });
    csrf = j.csrf; configurado = true; $('#pass').value = ''; $('#pass2').value = '';
    entrar();
  } catch (x) { err.textContent = x.message; err.hidden = false; }
});
$('#logout').addEventListener('click', async e => { e.preventDefault(); try { await api('logout', { metodo: 'POST' }); } catch (x) {} location.href = location.pathname; });

function entrar() {
  $('#login').hidden = true; $('#app').hidden = false;
  if (DEMO) $('#main').insertAdjacentHTML('beforebegin', '<div style="background:#fff3e0;color:#a15c00;padding:10px 32px;font-weight:600;font-size:14px">Modo demostración: no hay servidor PHP, así que los datos son de ejemplo y los cambios no se guardan.</div>');
  router();
  actualizarBadge();
}

const vistas = { resumen: vResumen, productos: vProductos, promociones: vPromociones, solicitudes: vSolicitudes, catalogos: vCatalogos, ajustes: vAjustes };
let actual = '';
function ir(v) {
  if (!vistas[v]) v = 'resumen';
  if (('#' + v) !== location.hash) { try { history.pushState(null, '', '#' + v); } catch (e) {} }
  router(v);
}
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#"]');
  if (!a || a.id === 'logout') return;
  const v = a.getAttribute('href').slice(1);
  if (vistas[v]) { e.preventDefault(); ir(v); }
});
function router(forzada) {
  const v = typeof forzada === 'string' ? forzada : (location.hash || '#resumen').slice(1);
  actual = vistas[v] ? v : 'resumen';
  const fn = vistas[v] || vResumen;
  $$('.side a.nav[data-v]').forEach(a => a.classList.toggle('on', a.dataset.v === (vistas[v] ? v : 'resumen')));
  $('#side').classList.remove('open');
  $('#main').innerHTML = '<div class="skeleton" style="height:60px;margin-bottom:18px"></div><div class="grid g-4">' + '<div class="skeleton" style="height:140px"></div>'.repeat(4) + '</div>';
  scrollTo(0, 0);
  fn().catch(x => { $('#main').innerHTML = `<div class="card empty">${ic('x')}No se pudo cargar: ${esc(x.message)}</div>`; });
  actualizarBadge();
}
addEventListener('popstate', () => router());
$('#menu-btn').addEventListener('click', () => $('#side').classList.toggle('open'));
async function actualizarBadge() {
  try { const j = await api('resumen'); const b = $('#badge'); b.textContent = j.solicitudes_nuevas; b.hidden = !j.solicitudes_nuevas; } catch (x) {}
}

function diasAtras(n, desde = new Date()) {
  const r = [];
  for (let i = n - 1; i >= 0; i--) { const d = new Date(desde); d.setDate(d.getDate() - i); r.push(d.toISOString().slice(0, 10)); }
  return r;
}
function suma(stats, dias, campo) { return dias.reduce((t, d) => t + ((stats.dias || {})[d]?.[campo] || 0), 0); }
function delta(act, ant) {
  if (!ant && !act) return '<span class="delta eq">Sin datos</span>';
  if (!ant) return '<span class="delta up">Nuevo</span>';
  const p = Math.round((act - ant) / ant * 100);
  const c = p > 0 ? 'up' : p < 0 ? 'down' : 'eq';
  return `<span class="delta ${c}">${p > 0 ? '▲' : p < 0 ? '▼' : '='} ${Math.abs(p)}%<small>vs. periodo anterior</small></span>`;
}

async function vResumen() {
  const j = await api('resumen');
  const s = j.stats || {};
  const dias = diasAtras(periodo);
  const prev = diasAtras(periodo, new Date(Date.now() - periodo * 864e5));
  const k = [
    ['eye', 'Visitas', 'visitas'], ['users', 'Visitantes únicos', 'unicos'],
    ['bag', 'Pedidos recibidos', 'pedidos'], ['inbox', 'Solicitudes de contacto', 'contactos'],
  ];
  const movil = suma(s, dias, 'movil'), escr = suma(s, dias, 'escritorio'), totDisp = movil + escr;
  const top = (obj, n) => Object.entries(obj || {}).sort((a, b) => b[1] - a[1]).slice(0, n);
  const prodBySlug = Object.fromEntries((estado.productos.length ? estado.productos : (await api('productos')).productos).map(p => [p.slug, p]));
  const topProd = top(s.productos, 7), topBus = top(s.busquedas, 8), topOri = top(s.origen, 6), topFam = top(s.familias, 6), topPed = top(s.pedidos_productos, 7);

  $('#main').innerHTML = `<div class="view">
    <div class="top"><div><h1>Resumen</h1><p>Cómo va la web en los últimos ${periodo} días</p></div>
      <div class="actions"><div class="seg" id="periodo">${[7, 30, 90].map(n => `<button data-p="${n}" class="${n === periodo ? 'on' : ''}">${n} días</button>`).join('')}</div>
      <a href="#productos" class="btn btn-primary" id="q-add">${ic('plus')}Añadir producto</a></div></div>

    <div class="grid g-4">${k.map(([i, l, c]) => { const a = suma(s, dias, c), b = suma(s, prev, c); return `<div class="card kpi"><div class="ico">${ic(i)}</div><div class="lab">${l}</div><div class="num" data-n="${a}">0</div>${delta(a, b)}</div>`; }).join('')}</div>

    <div class="grid g-3" style="margin-top:18px">
      <div class="card"><h2>Visitas por día</h2><p class="sub">Pasa el ratón por la gráfica para ver cada día</p><div class="chart" id="ch-visitas"></div></div>
      <div class="grid" style="gap:18px">
        <div class="card"><h2>Dispositivos</h2><p class="sub">Desde dónde entran</p>${totDisp ? `
          <div class="split" role="img" aria-label="Móvil ${Math.round(movil / totDisp * 100)}%, ordenador ${Math.round(escr / totDisp * 100)}%"><i style="width:${movil / totDisp * 100}%"></i><i style="width:${escr / totDisp * 100}%"></i></div>
          <div class="legend"><span><i class="sw" style="background:var(--blue)"></i>Móvil <b>${Math.round(movil / totDisp * 100)}%</b></span><span><i class="sw" style="background:var(--blue-l)"></i>Ordenador <b>${Math.round(escr / totDisp * 100)}%</b></span></div>` : `<div class="empty">${ic('device')}Aún no hay visitas</div>`}</div>
        <div class="card"><h2>De dónde vienen</h2><p class="sub">Origen de las visitas</p>${rank(topOri.map(([n, v]) => ({ nombre: n, v })), false)}</div>
      </div>
    </div>

    <div class="grid g-2" style="margin-top:18px">
      <div class="card"><h2>Productos más pedidos</h2><p class="sub">Cajas pedidas por los clientes desde la web</p>${rank(topPed.map(([sl, v]) => ({ nombre: prodBySlug[sl]?.nombre || sl, img: img(prodBySlug[sl]), v })), true)}</div>
      <div class="card"><h2>Productos más vistos</h2><p class="sub">Fichas abiertas desde el catálogo</p>${rank(topProd.map(([sl, v]) => ({ nombre: prodBySlug[sl]?.nombre || sl, img: img(prodBySlug[sl]), v })), true)}</div>
    </div>

    <div class="grid g-2" style="margin-top:18px">
      <div class="card"><h2>Horas con más visitas</h2><p class="sub">Todas las visitas registradas, por hora del día</p><div class="chart" id="ch-horas"></div></div>
      <div class="card"><h2>Lo que más buscan</h2><p class="sub">Términos escritos en el buscador</p>${topBus.length ? `<div style="display:flex;flex-wrap:wrap;gap:8px">${topBus.map(([t, v]) => `<span class="pill" style="font-size:13px;padding:6px 12px">${esc(t)} <b style="color:var(--navy)">${v}</b></span>`).join('')}</div>` : `<div class="empty">${ic('search')}Aún no hay búsquedas</div>`}
        <h2 style="margin-top:22px">Familias más pulsadas</h2><p class="sub">Interés por tipo de producto</p>${rank(topFam.map(([t, v]) => ({ nombre: FAM[t] || t, v })), false)}</div>
    </div>

    <div class="card" style="margin-top:18px"><div style="display:flex;justify-content:space-between;align-items:center"><div><h2>Últimos pedidos y solicitudes</h2><p class="sub">Pedidos, contactos y descargas de catálogo</p></div><a href="#solicitudes" class="btn btn-line btn-sm">Ver todos</a></div>
      <div class="mini-list">${j.ultimas.length ? j.ultimas.map(r => reqHtml(r, true)).join('') : `<div class="empty">${ic('inbox')}Todavía no hay solicitudes</div>`}</div></div>

    <div class="grid g-4" style="margin-top:18px">
      <div class="card kpi"><div class="ico">${ic('box')}</div><div class="lab">Productos en catálogo</div><div class="num">${fmt(j.total_productos)}</div><span class="delta eq">${fmt(j.visibles)} visibles en la web</span></div>
      <div class="card kpi"><div class="ico">${ic('tag')}</div><div class="lab">Promociones activas</div><div class="num">${fmt(j.promos)}</div><a href="#promociones" class="delta eq" style="color:var(--blue)">Cambiar promociones →</a></div>
      <div class="card kpi"><div class="ico">${ic('bag')}</div><div class="lab">Pedidos por atender</div><div class="num">${fmt(j.pedidos_pendientes || 0)}</div><a href="#solicitudes" class="delta eq" style="color:var(--blue)" data-ir-pedidos>Ver pedidos →</a></div>
      <div class="card kpi"><div class="ico">${ic('dl')}</div><div class="lab">Catálogos descargados</div><div class="num">${fmt(suma(s, dias, 'catalogos'))}</div><span class="delta eq">En los últimos ${periodo} días</span></div>
    </div>
  </div>`;

  $$('.kpi .num[data-n]').forEach(contar);
  $('[data-ir-pedidos]').addEventListener('click', () => { fSol = 'pedido'; });
  $('#periodo').addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (b) { periodo = +b.dataset.p; vResumen(); } });
  $('#q-add').addEventListener('click', () => setTimeout(() => abrirEditor(null), 400));
  lineChart($('#ch-visitas'), dias.map(d => ({ x: d, y: (s.dias || {})[d]?.visitas || 0 })));
  barChart($('#ch-horas'), Array.from({ length: 24 }, (_, h) => ({ x: h, y: (s.horas || {})[h] || 0 })));
}

function contar(el) {
  const fin = +el.dataset.n, t0 = performance.now();
  if (document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = fmt(fin); return; }
  setTimeout(() => { el.textContent = fmt(fin); }, 1000);
  (function paso(t) { const k = Math.min(1, (t - t0) / 900); el.textContent = fmt(Math.round(fin * (1 - Math.pow(1 - k, 3)))); if (k < 1) requestAnimationFrame(paso); })(t0);
}
function rank(items, thumbs) {
  if (!items.length) return `<div class="empty">${ic('chart')}Aún no hay datos</div>`;
  const max = Math.max(...items.map(i => i.v));
  return `<div class="rank ${thumbs ? '' : 'no-thumb'}">${items.map((i, n) => `<div class="rank-row">${thumbs ? (i.img ? `<img class="thumb" src="${esc(i.img)}" alt="">` : '<span class="thumb"></span>') : ''}<div style="min-width:0"><div class="nm">${esc(i.nombre)}</div><div class="track"><i style="width:${i.v / max * 100}%;animation-delay:${n * 60}ms"></i></div></div><span class="v">${fmt(i.v)}</span></div>`).join('')}</div>`;
}
const fechaCorta = d => new Date(d + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });

function lineChart(el, datos) {
  const W = 640, H = 240, L = 36, R = 10, T = 14, B = 28;
  const max = Math.max(4, ...datos.map(d => d.y)), nice = Math.ceil(max / 4) * 4;
  const x = i => L + (datos.length < 2 ? 0 : i * (W - L - R) / (datos.length - 1));
  const y = v => T + (H - T - B) * (1 - v / nice);
  const pts = datos.map((d, i) => [x(i), y(d.y)]);
  const path = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('');
  const area = path + `L${x(datos.length - 1)},${y(0)}L${x(0)},${y(0)}Z`;
  const ticks = [0, .25, .5, .75, 1].map(f => Math.round(nice * f));
  const cada = Math.ceil(datos.length / 6);
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Visitas por día">
    <defs><linearGradient id="gArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1f3bef" stop-opacity=".18"/><stop offset="1" stop-color="#1f3bef" stop-opacity="0"/></linearGradient></defs>
    ${ticks.map(t => `<line class="grid-l" x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/><text class="ax" x="${L - 8}" y="${y(t) + 4}" text-anchor="end">${t}</text>`).join('')}
    ${datos.map((d, i) => i % cada === 0 || i === datos.length - 1 ? `<text class="ax" x="${x(i)}" y="${H - 8}" text-anchor="middle">${fechaCorta(d.x)}</text>` : '').join('')}
    <path class="area" d="${area}"/><path class="line draw" d="${path}"/>
    <line class="cross" id="cr" y1="${T}" y2="${H - B}" visibility="hidden"/><circle class="dot" id="dt" r="5" visibility="hidden"/>
    <rect class="hit" x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}"/>
  </svg><div class="tip"></div>`;
  const ln = $('.line', el); const len = ln.getTotalLength(); ln.style.setProperty('--len', len);
  const svg = $('svg', el), tip = $('.tip', el), cr = $('#cr', el), dt = $('#dt', el);
  const mover = ev => {
    const r = svg.getBoundingClientRect(), px = (ev.clientX - r.left) * W / r.width;
    const i = Math.max(0, Math.min(datos.length - 1, Math.round((px - L) / ((W - L - R) / Math.max(1, datos.length - 1)))));
    cr.setAttribute('x1', pts[i][0]); cr.setAttribute('x2', pts[i][0]); dt.setAttribute('cx', pts[i][0]); dt.setAttribute('cy', pts[i][1]);
    cr.setAttribute('visibility', 'visible'); dt.setAttribute('visibility', 'visible');
    tip.innerHTML = `${new Date(datos[i].x + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'long' })}<b>${fmt(datos[i].y)} visitas</b>`;
    tip.style.left = pts[i][0] / W * r.width + 'px'; tip.style.top = pts[i][1] / H * r.height + 'px'; tip.classList.add('show');
  };
  $('.hit', el).addEventListener('pointermove', mover);
  $('.hit', el).addEventListener('pointerleave', () => { tip.classList.remove('show'); cr.setAttribute('visibility', 'hidden'); dt.setAttribute('visibility', 'hidden'); });
}

function barChart(el, datos) {
  const W = 640, H = 220, L = 30, R = 6, T = 10, B = 26;
  const max = Math.max(2, ...datos.map(d => d.y)), nice = Math.ceil(max / 2) * 2;
  const bw = (W - L - R) / datos.length;
  const y = v => T + (H - T - B) * (1 - v / nice);
  const pico = datos.reduce((a, b) => b.y > a.y ? b : a, datos[0]);
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Visitas por hora del día">
    ${[0, .5, 1].map(f => `<line class="grid-l" x1="${L}" x2="${W - R}" y1="${y(nice * f)}" y2="${y(nice * f)}"/><text class="ax" x="${L - 6}" y="${y(nice * f) + 4}" text-anchor="end">${Math.round(nice * f)}</text>`).join('')}
    ${datos.map((d, i) => { const h = Math.max(0, y(0) - y(d.y)); const bx = L + i * bw + 2, w = bw - 4; return `<path class="bar grow ${d.y && d.x !== pico.x ? 'dim' : ''}" style="animation-delay:${i * 20}ms" d="${h > 0 ? `M${bx},${y(0)}V${y(d.y) + Math.min(4, h)}Q${bx},${y(d.y)} ${bx + Math.min(4, w / 2)},${y(d.y)}H${bx + w - Math.min(4, w / 2)}Q${bx + w},${y(d.y)} ${bx + w},${y(d.y) + Math.min(4, h)}V${y(0)}Z` : ''}"/><rect class="hit" data-i="${i}" x="${L + i * bw}" y="${T}" width="${bw}" height="${H - T - B}"/>${i % 3 === 0 ? `<text class="ax" x="${L + i * bw + bw / 2}" y="${H - 8}" text-anchor="middle">${d.x}h</text>` : ''}`; }).join('')}
  </svg><div class="tip"></div>`;
  const svg = $('svg', el), tip = $('.tip', el);
  $$('.hit', el).forEach(r => {
    r.addEventListener('pointerenter', () => { const d = datos[r.dataset.i], b = svg.getBoundingClientRect(); tip.innerHTML = `De ${d.x}:00 a ${d.x}:59<b>${fmt(d.y)} visitas</b>`; tip.style.left = (L + d.x * bw + bw / 2) / W * b.width + 'px'; tip.style.top = y(d.y) / H * b.height + 'px'; tip.classList.add('show'); });
    r.addEventListener('pointerleave', () => tip.classList.remove('show'));
  });
}

let filtro = { q: '', fam: '', sec: '', vis: '' }, mostrados = 40;
async function cargarProductos() {
  const [j, pr] = await Promise.all([api('productos'), api('promos_actuales').catch(() => ({ promos: [] }))]);
  estado.productos = j.productos; estado.promos = pr.promos; return j;
}

async function vProductos() {
  await cargarProductos();
  $('#main').innerHTML = `<div class="view">
    <div class="top"><div><h1>Productos</h1><p>${fmt(estado.productos.length)} productos · pulsa uno para editarlo</p></div>
      <div class="actions"><button class="btn btn-primary" id="p-add">${ic('plus')}Añadir producto</button></div></div>
    <div class="toolbar">
      <label class="search"><span class="sr">Buscar</span>${ic('search')}<input class="input" id="p-q" placeholder="Buscar por nombre…" value="${esc(filtro.q)}"></label>
      <select class="input" id="p-fam"><option value="">Todas las familias</option>${Object.entries(FAM).map(([k, v]) => `<option value="${k}" ${filtro.fam === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
      <select class="input" id="p-sec"><option value="">Todos los sectores</option>${Object.entries(SEC).map(([k, v]) => `<option value="${k}" ${filtro.sec === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
      <select class="input" id="p-vis"><option value="">Visibles y ocultos</option><option value="1" ${filtro.vis === '1' ? 'selected' : ''}>Solo visibles</option><option value="0" ${filtro.vis === '0' ? 'selected' : ''}>Solo ocultos</option></select>
    </div>
    <p class="sub" id="p-count" style="color:var(--soft);margin-bottom:12px"></p>
    <div class="pgrid" id="p-grid"></div>
    <div class="more"><button class="btn btn-line" id="p-more" hidden>Ver más</button></div>
  </div>`;
  const pintar = () => {
    const nq = norm(filtro.q);
    const l = estado.productos.filter(p => (!nq || norm(p.nombre).includes(nq)) && (!filtro.fam || (p.tags || []).includes(filtro.fam)) && (!filtro.sec || (p.cats || []).includes(filtro.sec)) && (filtro.vis === '' || String(+(p.visible !== false)) === filtro.vis));
    $('#p-count').textContent = `${fmt(l.length)} ${l.length === 1 ? 'producto' : 'productos'}`;
    $('#p-grid').innerHTML = l.length ? l.slice(0, mostrados).map((p, i) => `
      <div class="pcard ${p.visible === false ? 'off' : ''}" style="animation-delay:${(i % 40) * 15}ms" data-s="${esc(p.slug)}">
        <div class="im">${p.img ? `<img src="${esc(img(p))}" alt="" loading="lazy">` : ''}${estado.promos.includes(p.slug) ? '<span class="pill orange">Promoción</span>' : ''}</div>
        <div class="b"><div class="tags">${(p.tags || []).slice(0, 2).map(t => `<span class="pill">${FAM[t] || t}</span>`).join('')}</div><h3>${esc(p.nombre)}</h3>
          <div class="f"><label><span class="switch"><input type="checkbox" data-vis ${p.visible !== false ? 'checked' : ''}><span></span></span>Visible</label>
          <div class="acts"><button class="icon-btn" data-edit aria-label="Editar">${ic('edit')}</button><button class="icon-btn danger" data-del aria-label="Eliminar">${ic('trash')}</button></div></div></div>
      </div>`).join('') : `<div class="card empty" style="grid-column:1/-1">${ic('search')}No hay productos con estos filtros</div>`;
    $('#p-more').hidden = l.length <= mostrados;
  };
  pintar();
  let t; $('#p-q').addEventListener('input', e => { clearTimeout(t); t = setTimeout(() => { filtro.q = e.target.value; mostrados = 40; pintar(); }, 150); });
  ['fam', 'sec', 'vis'].forEach(k => $('#p-' + k).addEventListener('change', e => { filtro[k] = e.target.value; mostrados = 40; pintar(); }));
  $('#p-more').addEventListener('click', () => { mostrados += 40; pintar(); });
  $('#p-add').addEventListener('click', () => abrirEditor(null));
  $('#p-grid').addEventListener('click', async e => {
    const card = e.target.closest('.pcard'); if (!card) return;
    const p = estado.productos.find(x => x.slug === card.dataset.s);
    if (e.target.closest('[data-vis]')) {
      const v = e.target.checked;
      try { await api('producto_visible', { metodo: 'POST', datos: { slug: p.slug, visible: v } }); p.visible = v; card.classList.toggle('off', !v); toast(v ? 'Producto visible en la web' : 'Producto oculto de la web'); }
      catch (x) { e.target.checked = !v; toast(x.message, true); }
      return;
    }
    if (e.target.closest('[data-del]')) { borrarProducto(p).then(ok => ok && pintar()); return; }
    if (e.target.closest('.switch, label')) return;
    abrirEditor(p);
  });
}

async function borrarProducto(p) {
  if (!await confirmar('¿Eliminar este producto?', `«${p.nombre}» desaparecerá de la web y del panel. No se puede deshacer.`)) return false;
  try { await api('producto_borrar', { metodo: 'POST', datos: { slug: p.slug } }); estado.productos = estado.productos.filter(x => x.slug !== p.slug); toast('Producto eliminado'); return true; }
  catch (x) { toast(x.message, true); return false; }
}

const dr = $('#drawer'), pf = $('#pform');
let editando = null, archivo = null;
$('#d-cats').innerHTML = Object.entries(SEC).map(([k, v]) => `<label><input type="checkbox" value="${k}"><span>${v}</span></label>`).join('');
$('#d-tags').innerHTML = Object.entries(FAM).map(([k, v]) => `<label><input type="checkbox" value="${k}"><span>${v}</span></label>`).join('');

function abrirEditor(p) {
  editando = p; archivo = null;
  pf.reset();
  $('#d-title').textContent = p ? 'Editar producto' : 'Nuevo producto';
  $('#d-del').hidden = !p;
  const set = (id, v) => { $(id).value = v || ''; };
  set('#d-nombre', p?.nombre); set('#d-desc', p?.desc); set('#d-peso', p?.peso); set('#d-uds', p?.unidades);
  set('#d-desc2', p?.descongelar); set('#d-tiempo', p?.tiempo); set('#d-temp', p?.temperatura);
  $('#d-visible').checked = p ? p.visible !== false : true;
  $$('#d-cats input').forEach(c => c.checked = p ? (p.cats || []).includes(c.value) : true);
  $$('#d-tags input').forEach(c => c.checked = (p?.tags || []).includes(c.value));
  const im = img(p);
  $('#d-imgprev').src = im; $('#d-imgprev').hidden = !im; $('#d-ph').hidden = !!im;
  vistaPrevia();
  dr.classList.add('open'); dr.setAttribute('aria-hidden', 'false');
  setTimeout(() => $('#d-nombre').focus(), 300);
}
function cerrarEditor() { dr.classList.remove('open'); dr.setAttribute('aria-hidden', 'true'); }
dr.addEventListener('click', e => { if (e.target.closest('[data-close]')) cerrarEditor(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && dr.classList.contains('open')) cerrarEditor(); });
pf.addEventListener('input', vistaPrevia);
pf.addEventListener('change', vistaPrevia);

function vistaPrevia() {
  const v = id => $(id).value.trim();
  const t = $$('#d-tags input:checked')[0];
  const sp = [['Peso', v('#d-peso')], ['Uds./caja', v('#d-uds')], ['Descongelar', v('#d-desc2')], ['Temperatura', v('#d-temp')]].filter(x => x[1]);
  const src = $('#d-imgprev').hidden ? '' : $('#d-imgprev').src;
  $('#d-preview').innerHTML = `<div class="im">${src ? `<img src="${esc(src)}" alt="">` : ''}</div><div class="b">${t ? `<span class="pill" style="justify-self:start">${FAM[t.value]}</span>` : ''}<h3>${esc(v('#d-nombre') || 'Nombre del producto')}</h3>${sp.length ? `<ul>${sp.map(x => `<li><span style="color:var(--soft)">${x[0]}:</span> ${esc(x[1])}</li>`).join('')}</ul>` : ''}</div>`;
}

const drop = $('#d-drop');
function elegirImagen(f) {
  if (!f) return;
  if (!/^image\/(jpeg|png|webp|gif)$/.test(f.type)) { toast('Elige una imagen JPG, PNG, WEBP o GIF', true); return; }
  if (f.size > 5 * 1024 * 1024) { toast('La imagen pesa más de 5 MB', true); return; }
  archivo = f;
  const url = URL.createObjectURL(f);
  $('#d-imgprev').src = url; $('#d-imgprev').hidden = false; $('#d-ph').hidden = true; vistaPrevia();
}
$('#d-img').addEventListener('change', e => elegirImagen(e.target.files[0]));
['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', e => elegirImagen(e.dataTransfer.files[0]));

pf.addEventListener('submit', async e => {
  e.preventDefault();
  if (!$('#d-nombre').value.trim()) { $('#d-nombre').focus(); toast('Escribe el nombre del producto', true); return; }
  const cats = $$('#d-cats input:checked').map(c => c.value);
  if (!cats.length) { toast('Elige al menos un sector', true); return; }
  const fd = new FormData();
  fd.append('slug_original', editando ? editando.slug : '');
  [['nombre', '#d-nombre'], ['desc', '#d-desc'], ['peso', '#d-peso'], ['unidades', '#d-uds'], ['descongelar', '#d-desc2'], ['tiempo', '#d-tiempo'], ['temperatura', '#d-temp']].forEach(([k, id]) => fd.append(k, $(id).value.trim()));
  fd.append('cats', JSON.stringify(cats));
  fd.append('tags', JSON.stringify($$('#d-tags input:checked').map(c => c.value)));
  fd.append('visible', $('#d-visible').checked ? '1' : '0');
  if (archivo) fd.append('imagen', archivo);
  const b = $('#d-save'); b.disabled = true;
  try {
    const j = await api('producto_guardar', { metodo: 'POST', form: fd });
    if (DEMO && archivo) j.producto.img = $('#d-imgprev').src;
    const i = editando ? estado.productos.findIndex(p => p.slug === editando.slug) : -1;
    if (i >= 0) estado.productos[i] = j.producto; else estado.productos.unshift(j.producto);
    toast(editando ? 'Cambios guardados' : 'Producto añadido a la web');
    cerrarEditor();
    if (actual === 'productos') vProductos(); else ir('productos');
  } catch (x) { toast(x.message, true); }
  b.disabled = false;
});
$('#d-del').addEventListener('click', async () => { if (editando && await borrarProducto(editando)) { cerrarEditor(); vProductos(); } });

async function vPromociones() {
  if (!estado.productos.length) await cargarProductos();
  const r = await api('promos_actuales').catch(() => null);
  if (r) estado.promos = r.promos;
  let lista = [...estado.promos], cambiado = false;
  const bySlug = s => estado.productos.find(p => p.slug === s);
  $('#main').innerHTML = `<div class="view">
    <div class="top"><div><h1>Promociones</h1><p>Elige qué productos aparecen en el carrusel de promociones y en qué orden</p></div>
      <div class="actions"><a href="../index.html#promociones" target="_blank" class="btn btn-line">${ic('ext')}Ver en la web</a></div></div>
    <div class="grid g-2">
      <div class="card"><h2>En promoción <span class="pill" id="pr-n"></span></h2><p class="sub">Arrastra para cambiar el orden. El primero sale primero en la web.</p><div class="promo-list" id="pr-list"></div></div>
      <div class="card"><h2>Añadir a promoción</h2><p class="sub">Busca un producto y púlsalo para añadirlo</p>
        <label class="search" style="position:relative;display:block;margin-bottom:12px"><span class="sr">Buscar</span><svg class="i" style="position:absolute;left:12px;top:50%;transform:translateY(-50%);color:var(--soft);width:18px;height:18px"><use href="#i-search"/></svg><input class="input" id="pr-q" placeholder="Buscar producto…" style="padding-left:38px"></label>
        <div class="picker" id="pr-pick"></div></div>
    </div>
    <div class="save-bar" id="pr-save"><span>Tienes cambios sin guardar</span><div style="display:flex;gap:8px"><button class="btn btn-sm" style="background:rgba(255,255,255,.12);color:#fff" id="pr-undo">Descartar</button><button class="btn btn-primary btn-sm" id="pr-ok">${ic('check')}Guardar promociones</button></div></div>
  </div>`;
  const marcar = () => { cambiado = true; $('#pr-save').classList.add('show'); };
  const pintarLista = () => {
    $('#pr-n').textContent = lista.length;
    $('#pr-list').innerHTML = lista.length ? lista.map((s, i) => { const p = bySlug(s); return `<div class="promo-item" draggable="true" data-i="${i}"><span class="grip">${ic('grip')}</span>${p?.img ? `<img src="${esc(img(p))}" alt="">` : '<span class="noimg"></span>'}<span class="nm">${esc(p?.nombre || s)}</span><span class="acts"><button class="icon-btn" data-up aria-label="Subir" ${i ? '' : 'disabled'}>${ic('up')}</button><button class="icon-btn" data-down aria-label="Bajar" ${i < lista.length - 1 ? '' : 'disabled'}>${ic('down')}</button><button class="icon-btn danger" data-rm aria-label="Quitar">${ic('x')}</button></span></div>`; }).join('') : `<div class="empty">${ic('tag')}No hay promociones. La sección se ocultará en la web.</div>`;
  };
  const pintarPick = () => {
    const nq = norm($('#pr-q').value);
    const l = estado.productos.filter(p => !nq || norm(p.nombre).includes(nq)).slice(0, 60);
    $('#pr-pick').innerHTML = l.map(p => `<button class="pick ${lista.includes(p.slug) ? 'added' : ''}" data-s="${esc(p.slug)}">${p.img ? `<img src="${esc(img(p))}" alt="" loading="lazy">` : '<span class="noimg"></span>'}<span class="nm">${esc(p.nombre)}</span>${lista.includes(p.slug) ? '<span class="pill gray">Añadido</span>' : `<span class="pill">${ic('plus')}Añadir</span>`}</button>`).join('') || `<div class="empty">Sin resultados</div>`;
  };
  pintarLista(); pintarPick();
  $('#pr-q').addEventListener('input', pintarPick);
  $('#pr-pick').addEventListener('click', e => { const b = e.target.closest('.pick'); if (!b || lista.includes(b.dataset.s)) return; lista.push(b.dataset.s); marcar(); pintarLista(); pintarPick(); });
  $('#pr-list').addEventListener('click', e => {
    const it = e.target.closest('.promo-item'); if (!it) return; const i = +it.dataset.i;
    if (e.target.closest('[data-rm]')) lista.splice(i, 1);
    else if (e.target.closest('[data-up]') && i > 0) [lista[i - 1], lista[i]] = [lista[i], lista[i - 1]];
    else if (e.target.closest('[data-down]') && i < lista.length - 1) [lista[i + 1], lista[i]] = [lista[i], lista[i + 1]];
    else return;
    marcar(); pintarLista(); pintarPick();
  });
  let desde = null;
  $('#pr-list').addEventListener('dragstart', e => { const it = e.target.closest('.promo-item'); if (!it) return; desde = +it.dataset.i; it.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; });
  $('#pr-list').addEventListener('dragover', e => { e.preventDefault(); $$('.promo-item', $('#pr-list')).forEach(x => x.classList.remove('over')); e.target.closest('.promo-item')?.classList.add('over'); });
  $('#pr-list').addEventListener('drop', e => { e.preventDefault(); const it = e.target.closest('.promo-item'); if (!it || desde === null) return; const a = +it.dataset.i; const [m] = lista.splice(desde, 1); lista.splice(a, 0, m); desde = null; marcar(); pintarLista(); pintarPick(); });
  $('#pr-list').addEventListener('dragend', () => { desde = null; $$('.promo-item', $('#pr-list')).forEach(x => x.classList.remove('drag', 'over')); });
  $('#pr-undo').addEventListener('click', () => { lista = [...estado.promos]; cambiado = false; $('#pr-save').classList.remove('show'); pintarLista(); pintarPick(); });
  $('#pr-ok').addEventListener('click', async () => {
    try { const j = await api('promos', { metodo: 'POST', datos: { promos: lista } }); estado.promos = j.promos; cambiado = false; $('#pr-save').classList.remove('show'); toast('Promociones actualizadas en la web'); }
    catch (x) { toast(x.message, true); }
  });
}

let fSol = 'todas';
const ESTADOS = { nuevo: 'Nuevo', preparando: 'En preparación', entregado: 'Entregado', cancelado: 'Cancelado' };
function reqHtml(r, mini) {
  const f = new Date(r.fecha).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const ped = r.tipo === 'pedido';
  const ini = ped ? '' : (r.nombre || '?').trim().charAt(0).toUpperCase();
  const tipo = ped ? `<span class="pill blue">Pedido ${esc(r.numero || '')}</span>` : `<span class="pill ${r.tipo === 'catalogo' ? '' : 'gray'}">${r.tipo === 'catalogo' ? 'Catálogo' : 'Contacto'}</span>`;
  const est = ped ? (mini ? `<span class="est est-${esc(r.estado || 'nuevo')}">${ESTADOS[r.estado] || 'Nuevo'}</span>` : `<label class="est-sel est-${esc(r.estado || 'nuevo')}"><span class="sr">Estado del pedido</span><select data-estado>${Object.entries(ESTADOS).map(([k, v]) => `<option value="${k}" ${(r.estado || 'nuevo') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>`) : '';
  const lineas = ped && !mini ? `<div class="order"><div class="order-h"><span>Producto</span><span>Cajas</span></div>${(r.productos || []).map(p => `<div class="order-l">${p.img ? `<img src="${esc(img(p))}" alt="">` : '<span class="noimg"></span>'}<div><b>${esc(p.nombre)}</b>${p.unidades ? `<small>${esc(String(p.unidades).replace(/\.000$/, ''))} uds. por caja</small>` : ''}</div><span class="q">${fmt(p.cantidad)}</span></div>`).join('')}<div class="order-t"><span>${(r.productos || []).length} productos</span><span>Total: <b>${fmt(r.total_cajas)} cajas</b></span></div></div>` : '';
  return `<div class="req ${r.leida ? '' : 'nueva'} ${ped ? 'es-pedido' : ''}" data-id="${esc(r.id)}"><span class="av">${ped ? ic('bag') : esc(ini)}</span>
    <div style="min-width:0"><h3>${esc(r.empresa || r.nombre)} ${r.empresa ? `<small class="who">· ${esc(r.nombre)}</small>` : esc(r.apellidos || '')} ${r.leida ? '' : '<span class="pill orange">Nueva</span>'} ${tipo} ${est}</h3>
      <div class="meta"><span>${f}</span>${ped && mini ? `<span><b>${fmt(r.total_cajas)} cajas</b> · ${(r.productos || []).length} productos</span>` : ''}<a href="mailto:${esc(r.email)}">${esc(r.email)}</a><a href="tel:${esc(r.telefono)}">${esc(r.telefono)}</a>${r.direccion ? `<span>${esc(r.direccion)}</span>` : ''}${r.ciudad ? `<span>${esc(r.ciudad)}</span>` : ''}${r.sector ? `<span>${esc(r.sector)}</span>` : ''}${r.catalogo ? `<span>${esc(r.catalogo)}</span>` : ''}</div>
      ${lineas}
      ${!mini && r.comentarios ? `<div class="msg">${esc(r.comentarios)}</div>` : ''}</div>
    ${mini ? '' : `<div class="acts">${ped ? `<button class="icon-btn" data-print aria-label="Imprimir pedido" title="Imprimir pedido">${ic('print')}</button>` : ''}<a class="icon-btn" href="mailto:${esc(r.email)}" aria-label="Responder por email">${ic('mail')}</a><a class="icon-btn" href="tel:${esc(r.telefono)}" aria-label="Llamar">${ic('phone')}</a><button class="icon-btn" data-leida aria-label="${r.leida ? 'Marcar como no leída' : 'Marcar como leída'}" title="${r.leida ? 'Marcar como no leída' : 'Marcar como leída'}">${ic(r.leida ? 'eye' : 'check')}</button><button class="icon-btn danger" data-del aria-label="Eliminar">${ic('trash')}</button></div>`}</div>`;
}
async function vSolicitudes() {
  const j = await api('solicitudes');
  estado.solicitudes = j.solicitudes;
  const nuevas = estado.solicitudes.filter(s => !s.leida).length;
  $('#main').innerHTML = `<div class="view">
    <div class="top"><div><h1>Pedidos y solicitudes</h1><p>Pedidos de clientes, mensajes y descargas de catálogo · ${nuevas} sin leer</p></div>
      <div class="actions"><button class="btn btn-line" id="s-all">${ic('check')}Marcar todas como leídas</button><a class="btn btn-line" id="s-csv" href="${DEMO ? '#' : API + '?accion=solicitudes_csv'}">${ic('dl')}Exportar a Excel (CSV)</a></div></div>
    <div class="toolbar"><div class="seg" id="s-f">${[['todas', 'Todas'], ['pedido', 'Pedidos'], ['nuevas', 'Sin leer'], ['contacto', 'Contacto'], ['catalogo', 'Catálogos']].map(([k, v]) => `<button data-f="${k}" class="${fSol === k ? 'on' : ''}">${v}</button>`).join('')}</div>
      <label class="search"><span class="sr">Buscar</span>${ic('search')}<input class="input" id="s-q" placeholder="Buscar por nombre, email, ciudad…"></label></div>
    <div id="s-list"></div></div>`;
  const pintar = () => {
    const nq = norm($('#s-q').value);
    const l = estado.solicitudes.filter(s => (fSol === 'todas' || (fSol === 'nuevas' ? !s.leida : s.tipo === fSol)) && (!nq || norm([s.nombre, s.apellidos, s.empresa, s.numero, s.email, s.ciudad, s.telefono, s.comentarios, ...(s.productos || []).map(p => p.nombre)].join(' ')).includes(nq)));
    $('#s-list').innerHTML = l.length ? l.map(r => reqHtml(r)).join('') : `<div class="card empty">${ic('inbox')}No hay solicitudes aquí</div>`;
  };
  pintar();
  $('#s-q').addEventListener('input', pintar);
  $('#s-f').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (!b) return; fSol = b.dataset.f; $$('#s-f button').forEach(x => x.classList.toggle('on', x === b)); pintar(); });
  if (DEMO) $('#s-csv').addEventListener('click', e => { e.preventDefault(); toast('En modo demostración no se puede exportar', true); });
  $('#s-all').addEventListener('click', async () => { try { await api('solicitud_leida', { metodo: 'POST', datos: { id: '*', leida: true } }); estado.solicitudes.forEach(s => s.leida = true); pintar(); actualizarBadge(); toast('Todas marcadas como leídas'); } catch (x) { toast(x.message, true); } });
  $('#s-list').addEventListener('click', async e => {
    const it = e.target.closest('.req'); if (!it) return;
    const r = estado.solicitudes.find(s => s.id === it.dataset.id);
    if (e.target.closest('[data-print]')) { imprimirPedido(r); return; }
    if (e.target.closest('[data-leida]')) {
      const nueva = !r.leida;
      try { await api('solicitud_leida', { metodo: 'POST', datos: { id: r.id, leida: nueva } }); r.leida = nueva; pintar(); actualizarBadge(); toast(nueva ? 'Marcada como leída' : 'Marcada como no leída'); } catch (x) { toast(x.message, true); }
    } else if (e.target.closest('[data-del]')) {
      if (!await confirmar('¿Eliminar esta solicitud?', `Se borrarán los datos de ${r.nombre}. No se puede deshacer.`)) return;
      try { await api('solicitud_borrar', { metodo: 'POST', datos: { id: r.id } }); estado.solicitudes = estado.solicitudes.filter(s => s.id !== r.id); pintar(); actualizarBadge(); toast('Solicitud eliminada'); } catch (x) { toast(x.message, true); }
    }
  });
  $('#s-list').addEventListener('change', async e => {
    const sel = e.target.closest('[data-estado]'); if (!sel) return;
    const r = estado.solicitudes.find(s => s.id === sel.closest('.req').dataset.id);
    const antes = r.estado || 'nuevo';
    try { await api('solicitud_estado', { metodo: 'POST', datos: { id: r.id, estado: sel.value } }); r.estado = sel.value; r.leida = true; pintar(); actualizarBadge(); toast('Pedido ' + (r.numero || '') + ': ' + ESTADOS[sel.value]); }
    catch (x) { sel.value = antes; toast(x.message, true); }
  });
}

function imprimirPedido(r) {
  const w = window.open('', '_blank', 'width=820,height=900');
  if (!w) { toast('Permite las ventanas emergentes para imprimir', true); return; }
  const f = new Date(r.fecha).toLocaleString('es-ES', { dateStyle: 'long', timeStyle: 'short' });
  w.document.write(`<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Pedido ${esc(r.numero)}</title><style>body{font-family:system-ui,sans-serif;color:#1a1f33;padding:32px;max-width:760px;margin:auto}h1{font-size:24px;margin:0}.top{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #0b1538;padding-bottom:14px;margin-bottom:18px}.top img{height:56px}dl{display:grid;grid-template-columns:150px 1fr;gap:6px 12px;margin:0 0 22px}dt{color:#5b6380}dd{margin:0;font-weight:600}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:9px 8px;border-bottom:1px solid #dde3f2}th:last-child,td:last-child{text-align:right;width:90px}tfoot td{font-weight:800;border-bottom:0}.c{margin-top:20px;padding:12px;background:#f5f8ff;border-radius:8px}</style></head><body>
    <div class="top"><div><h1>Pedido ${esc(r.numero)}</h1><div>${esc(f)}</div></div><img src="${location.origin}${location.pathname.replace(/admin\/.*$/, '')}img/logo.png" alt="Congedul"></div>
    <dl><dt>Cliente</dt><dd>${esc(r.empresa || '-')}</dd><dt>Contacto</dt><dd>${esc(r.nombre)}</dd><dt>Teléfono</dt><dd>${esc(r.telefono)}</dd><dt>Email</dt><dd>${esc(r.email)}</dd><dt>Dirección</dt><dd>${esc([r.direccion, r.ciudad].filter(Boolean).join(', ') || '-')}</dd><dt>Estado</dt><dd>${ESTADOS[r.estado] || 'Nuevo'}</dd></dl>
    <table><thead><tr><th>Producto</th><th>Cajas</th></tr></thead><tbody>${(r.productos || []).map(p => `<tr><td>${esc(p.nombre)}</td><td>${fmt(p.cantidad)}</td></tr>`).join('')}</tbody><tfoot><tr><td>Total</td><td>${fmt(r.total_cajas)}</td></tr></tfoot></table>
    ${r.comentarios ? `<div class="c"><b>Comentarios:</b> ${esc(r.comentarios)}</div>` : ''}
    <script>window.onload=()=>window.print()<\/script></body></html>`);
  w.document.close();
}

async function vCatalogos() {
  const j = await api('catalogos');
  const kb = n => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.round(n / 1024) + ' KB';
  $('#main').innerHTML = `<div class="view">
    <div class="top"><div><h1>Catálogos PDF</h1><p>Los clientes los descargan desde la web después de dejar sus datos</p></div></div>
    <div class="grid g-2">${j.catalogos.map(c => `
      <div class="card cat-card" data-k="${c.clave}">
        <div style="display:flex;justify-content:space-between;align-items:start;gap:10px"><div><h2>${esc(c.titulo)}</h2><span class="status ${c.archivo ? 'ok' : 'no'}">${c.archivo ? 'Disponible para descargar' : 'Sin PDF: se pedirá por email'}</span></div></div>
        ${c.archivo ? `<div class="file"><span class="ico">PDF</span><div style="min-width:0;flex:1"><div class="nm">${esc(c.archivo)}</div><small>${kb(c.tam)} · subido el ${new Date(c.fecha).toLocaleDateString('es-ES')}</small></div><a class="icon-btn" href="../catalogos/${encodeURIComponent(c.archivo)}" target="_blank" aria-label="Ver">${ic('eye')}</a><button class="icon-btn danger" data-del aria-label="Quitar">${ic('trash')}</button></div>` : ''}
        <label class="drop"><input type="file" accept="application/pdf" data-up><span class="ph">${ic('upload')}<b>${c.archivo ? 'Sustituir por otro PDF' : 'Subir el PDF'}</b>Arrastra el archivo o pulsa · máx. 40 MB</span></label>
      </div>`).join('')}</div></div>`;
  $$('.cat-card').forEach(card => {
    const k = card.dataset.k, inp = $('[data-up]', card), dz = $('.drop', card);
    const subir = async f => {
      if (!f) return;
      if (f.type !== 'application/pdf' && !/\.pdf$/i.test(f.name)) { toast('El archivo tiene que ser un PDF', true); return; }
      if (f.size > 40 * 1048576) { toast('El PDF pesa más de 40 MB', true); return; }
      const fd = new FormData(); fd.append('clave', k); fd.append('pdf', f);
      $('.ph b', card).textContent = 'Subiendo…';
      try { await api('catalogo_subir', { metodo: 'POST', form: fd }); toast('Catálogo actualizado'); vCatalogos(); } catch (x) { toast(x.message, true); vCatalogos(); }
    };
    inp.addEventListener('change', () => subir(inp.files[0]));
    ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('over'); }));
    dz.addEventListener('drop', e => subir(e.dataTransfer.files[0]));
    $('[data-del]', card)?.addEventListener('click', async () => {
      if (!await confirmar('¿Quitar este catálogo?', 'Los clientes ya no podrán descargarlo; se les dirá que se lo enviaréis por email.', 'Quitar')) return;
      try { await api('catalogo_borrar', { metodo: 'POST', datos: { clave: k } }); toast('Catálogo quitado'); vCatalogos(); } catch (x) { toast(x.message, true); }
    });
  });
}

async function vAjustes() {
  const j = await api('ajustes');
  $('#main').innerHTML = `<div class="view">
    <div class="top"><div><h1>Ajustes</h1><p>Avisos por email, contraseña y estadísticas</p></div></div>
    <div class="grid g-2">
      <form class="card" id="a-mail"><h2>Avisos por email</h2><p class="sub">Recibe un email cada vez que alguien escribe o descarga un catálogo</p>
        <label class="l" for="a-email">Email para los avisos</label><input class="input" type="email" id="a-email" value="${esc(j.email_avisos)}" placeholder="administracion@congedul.es">
        <p class="hint">Déjalo vacío para no recibir avisos. Depende de que el hosting permita enviar correo.</p>
        <button class="btn btn-primary" style="margin-top:14px">${ic('check')}Guardar</button></form>
      <form class="card" id="a-pass"><h2>Cambiar contraseña</h2><p class="sub">Mínimo 8 caracteres</p>
        <div style="display:grid;gap:12px"><div><label class="l" for="a-act">Contraseña actual</label><input class="input" type="password" id="a-act" autocomplete="current-password" required></div>
        <div><label class="l" for="a-new">Nueva contraseña</label><input class="input" type="password" id="a-new" autocomplete="new-password" minlength="8" required></div></div>
        <button class="btn btn-primary" style="margin-top:14px">${ic('lock')}Cambiar contraseña</button></form>
      <div class="card"><h2>Estadísticas</h2><p class="sub">Se guardan sin datos personales y solo de visitantes que aceptan las cookies</p>
        <button class="btn btn-danger" id="a-reset">${ic('trash')}Poner las estadísticas a cero</button></div>
    </div></div>`;
  $('#a-mail').addEventListener('submit', async e => { e.preventDefault(); try { await api('ajustes', { metodo: 'POST', datos: { email_avisos: $('#a-email').value.trim() } }); toast('Ajustes guardados'); } catch (x) { toast(x.message, true); } });
  $('#a-pass').addEventListener('submit', async e => { e.preventDefault(); try { await api('password', { metodo: 'POST', datos: { actual: $('#a-act').value, nueva: $('#a-new').value } }); e.target.reset(); toast('Contraseña cambiada'); } catch (x) { toast(x.message, true); } });
  $('#a-reset').addEventListener('click', async () => { if (!await confirmar('¿Borrar las estadísticas?', 'Se perderán todas las visitas y datos registrados hasta hoy.', 'Borrar')) return; try { await api('reiniciar_stats', { metodo: 'POST' }); toast('Estadísticas a cero'); } catch (x) { toast(x.message, true); } });
}

let demoDatos = null;
function prepararDemo() {
  const prods = (window.PRODUCTOS || []).map(p => Object.assign({ visible: true }, p));
  const dias = {}, hoy = new Date(); let semilla = 7;
  const rnd = () => (semilla = (semilla * 9301 + 49297) % 233280) / 233280;
  for (let i = 0; i < 120; i++) {
    const d = new Date(hoy); d.setDate(d.getDate() - i);
    const fin = [0, 6].includes(d.getDay());
    const v = Math.round((fin ? 25 : 60) + rnd() * 40 + (120 - i) * .25);
    const mv = Math.round(v * (.55 + rnd() * .15));
    dias[d.toISOString().slice(0, 10)] = { visitas: v, unicos: Math.round(v * .7), movil: mv, escritorio: v - mv, contactos: rnd() > .6 ? 1 + (rnd() * 2 | 0) : 0, catalogos: rnd() > .5 ? 1 + (rnd() * 3 | 0) : 0, pedidos: fin ? 0 : (rnd() * 4 | 0) };
  }
  const horas = {}; for (let h = 0; h < 24; h++) horas[h] = Math.round(Math.max(0, 140 * Math.exp(-Math.pow(h - 9.5, 2) / 6) + 70 * Math.exp(-Math.pow(h - 17, 2) / 5) + rnd() * 10));
  const productos = {}; prods.slice(0, 30).forEach(p => productos[p.slug] = Math.round(rnd() * 120));
  const pedidos_productos = {}; prods.slice(5, 25).forEach(p => pedidos_productos[p.slug] = Math.round(rnd() * 60));
  demoDatos = {
    productos: prods,
    promos: ['napolitana-jamon-y-queso-loncha-150gr-40-ud', 'croissant-choco-negro', 'pizza-familiar-jamon-y-queso-bbqatun4quesos', 'tarta-cookie-cream', 'pizza-redonda-bacon-champinon-y-queso', 'tartita-mini-queso-cremosa'],
    stats: { dias, horas, productos, pedidos_productos, busquedas: { croissant: 54, pizza: 41, 'pan de pueblo': 22, roscon: 19, empanadilla: 15, tarta: 12, napolitana: 9 }, origen: { Directo: 820, 'google.com': 640, 'facebook.com': 120, 'instagram.com': 75 }, familias: { bolleria: 160, panaderia: 140, pizzas: 90, pasteleria: 70, temporada: 40 }, promos: { 'croissant-choco-negro': 23, 'tarta-cookie-cream': 11 } },
    solicitudes: [
      { id: 'd0', numero: 'P-261203-4F2A', tipo: 'pedido', estado: 'nuevo', fecha: new Date(Date.now() - 20 * 6e4).toISOString(), leida: false, nombre: 'Marta López', apellidos: '', empresa: 'Panadería La Espiga', email: 'pedidos@ejemplo.com', telefono: '600 000 004', direccion: 'Calle Mayor 12', ciudad: 'Fuenlabrada', sector: 'Panadería / Punto caliente', comentarios: 'Entrega preferible por la mañana antes de las 9.', catalogo: '', productos: prods.slice(0, 4).map((p, i) => ({ slug: p.slug, nombre: p.nombre, img: p.img, unidades: p.unidades, cantidad: [3, 2, 5, 1][i] })), total_cajas: 11 },
      { id: 'd1', tipo: 'contacto', fecha: new Date(Date.now() - 36e5).toISOString(), leida: false, nombre: 'Laura', apellidos: 'Martín', email: 'laura@ejemplo.com', telefono: '600 000 001', ciudad: 'Getafe', sector: 'Panadería / Punto caliente', comentarios: 'Me interesa: CROISSANT RELLENO CHOCO NEGRO. ¿Hacéis reparto en Getafe?', catalogo: '' },
      { id: 'd2', tipo: 'catalogo', fecha: new Date(Date.now() - 5 * 36e5).toISOString(), leida: false, nombre: 'Bar El Puerto', apellidos: '', email: 'bar@ejemplo.com', telefono: '600 000 002', ciudad: 'Leganés', sector: '', comentarios: '', catalogo: 'Bar, Cafetería y Restaurantes' },
      { id: 'd3', tipo: 'contacto', fecha: new Date(Date.now() - 30 * 36e5).toISOString(), leida: true, nombre: 'Hotel Sur', apellidos: '', email: 'compras@ejemplo.com', telefono: '600 000 003', ciudad: 'Fuenlabrada', sector: 'Hotel / Catering / Colectividades', comentarios: 'Queremos precios para desayunos de 200 personas.', catalogo: '' },
    ],
    catalogos: {}, email: '',
  };
}
function demo(accion, datos, form) {
  const d = demoDatos, ok = o => Promise.resolve(Object.assign({ ok: true }, o));
  switch (accion) {
    case 'login': case 'configurar': return ok({ csrf: 'demo' });
    case 'logout': return ok();
    case 'resumen': return ok({ stats: d.stats, total_productos: d.productos.length, visibles: d.productos.filter(p => p.visible).length, promos: d.promos.length, solicitudes_nuevas: d.solicitudes.filter(s => !s.leida).length, pedidos_pendientes: d.solicitudes.filter(s => s.tipo === 'pedido' && ['nuevo', 'preparando'].includes(s.estado)).length, ultimas: d.solicitudes.slice(0, 6) });
    case 'solicitud_estado': return ok();
    case 'productos': return ok({ productos: d.productos });
    case 'promos_actuales': return ok({ promos: d.promos });
    case 'promos': d.promos = datos.promos; return ok({ promos: d.promos });
    case 'producto_visible': return ok();
    case 'producto_borrar': d.productos = d.productos.filter(p => p.slug !== datos.slug); return ok();
    case 'producto_guardar': {
      const o = form.get('slug_original'); const ex = d.productos.find(p => p.slug === o);
      const p = Object.assign(ex || { slug: 'nuevo-' + Date.now(), img: '' }, { nombre: form.get('nombre'), desc: form.get('desc'), peso: form.get('peso'), unidades: form.get('unidades'), descongelar: form.get('descongelar'), tiempo: form.get('tiempo'), temperatura: form.get('temperatura'), cats: JSON.parse(form.get('cats')), tags: JSON.parse(form.get('tags')), visible: form.get('visible') === '1' });
      if (!ex) d.productos.unshift(p);
      return ok({ producto: p });
    }
    case 'solicitudes': return ok({ solicitudes: d.solicitudes });
    case 'solicitud_leida': d.solicitudes.forEach(s => { if (s.id === datos.id || datos.id === '*') s.leida = datos.leida; }); return ok();
    case 'solicitud_borrar': d.solicitudes = d.solicitudes.filter(s => s.id !== datos.id); return ok();
    case 'catalogos': return ok({ catalogos: Object.entries({ general: 'Catálogo general 2026', 'panaderia-y-punto-caliente': 'Panadería y Punto caliente', 'bar-cafeteria-restaurantes': 'Bar, Cafetería y Restaurantes', 'hotel-catering-y-colectividades': 'Hotel, Catering y Colectividades' }).map(([k, t]) => ({ clave: k, titulo: t, archivo: d.catalogos[k] || '', tam: 2.4e6, fecha: new Date().toISOString() })) });
    case 'catalogo_subir': d.catalogos[form.get('clave')] = form.get('pdf').name; return ok();
    case 'catalogo_borrar': delete d.catalogos[datos.clave]; return ok();
    case 'ajustes': if (datos) d.email = datos.email_avisos; return ok({ email_avisos: d.email });
    case 'password': case 'reiniciar_stats': return ok();
  }
  return Promise.reject(new Error('No disponible en demostración'));
}
function cargarScript(src) { return new Promise(r => { const s = document.createElement('script'); s.src = src; s.onload = r; s.onerror = r; document.head.appendChild(s); }); }

(async function () {
  try {
    if (!location.protocol.startsWith('http')) throw new Error('sin servidor');
    const r = await fetch(API + '?accion=estado', { credentials: 'same-origin' });
    const j = await r.json();
    if (!j.ok) throw new Error('sin servidor');
    csrf = j.csrf; configurado = j.configurado;
    if (j.logueado) entrar(); else mostrarLogin();
  } catch (e) {
    DEMO = true;
    await cargarScript('../productos.js');
    prepararDemo();
    entrar();
  }
})();
})();
