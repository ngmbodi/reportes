/* Visor RapidCtrl — sin dependencias externas.
   Toda la agregación se hace en el navegador sobre el JSON de 'sourse'. */
(() => {
  'use strict';

  const state = {
    data: null,
    usuario: '39',
    tab: 'ipv',
    busqueda: '',
    subHistorico: 'ventas',
    categoría: '',
    mostrarCat: false,
    zoom: 0.9,
  };

  /* Modo embebido (RapidCtrl POS): el shell del visor vive dentro de la app
     y los datos publicados se leen del GitHub Pages del visor. En este modo
     el JSON se guarda en localStorage para abrir sin red al instante. */
  const EMBED = !!(window.VISOR_EMBED);
  const DATA_BASE = EMBED && window.VISOR_DATA_BASE ? String(window.VISOR_DATA_BASE) : '';
  const CACHE_PREFIX = 'rapidctrl.visor.';
  /* Vista IPV incrustada desde el botón IPV de Conexión: mismo visor, solo la
     pestaña IPV y en la cabecera únicamente las fechas. */
  const VISTA_IPV = (new URLSearchParams(location.search).get('vista') || '').toLowerCase() === 'ipv';
  if (VISTA_IPV) document.documentElement.classList.add('modo-ipv');

  function dataUrl(usuario, version) {
    const archivo = `data/informes-${encodeURIComponent(usuario)}.json` +
      (version ? `?v=${encodeURIComponent(version)}` : '');
    return DATA_BASE ? DATA_BASE + archivo : archivo;
  }

  function versionUrl() {
    return DATA_BASE ? `${DATA_BASE}data/version.json` : 'data/version.json';
  }

  function fetchConTiempo(url, opts, ms) {
    const ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    const opciones = Object.assign({}, opts || {});
    if (ctrl) opciones.signal = ctrl.signal;
    let timer = null;
    if (ctrl && ms) timer = setTimeout(() => { try { ctrl.abort(); } catch (_) {} }, ms);
    return fetch(url, opciones).then(
      (res) => { if (timer) clearTimeout(timer); return res; },
      (err) => { if (timer) clearTimeout(timer); throw err; }
    );
  }

  function leerCacheLocal(usuario) {
    if (!EMBED) return null;
    try {
      const raw = localStorage.getItem(CACHE_PREFIX + 'data.' + usuario);
      if (!raw) return null;
      const ent = JSON.parse(raw);
      if (!ent || !ent.data || !ent.data.meta) return null;
      return ent;
    } catch (_) { return null; }
  }

  function guardarCacheLocal(usuario, data) {
    if (!EMBED) return;
    try {
      const ent = JSON.stringify({ data, ts: Date.now() });
      if (ent.length > 4500000) return;
      const pref = CACHE_PREFIX + 'data.';
      const otros = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k || k.indexOf(pref) !== 0 || k === pref + usuario) continue;
        let ts = 0;
        try { ts = JSON.parse(localStorage.getItem(k)).ts || 0; } catch (_) {}
        otros.push({ k, ts });
      }
      otros.sort((a, b) => a.ts - b.ts);
      let total = ent.length;
      for (const o of otros) total += (localStorage.getItem(o.k) || '').length;
      for (const o of otros) {
        if (total <= 3200000) break;
        total -= (localStorage.getItem(o.k) || '').length;
        localStorage.removeItem(o.k);
      }
      localStorage.setItem(pref + usuario, ent);
    } catch (_) { /* sin espacio o almacenamiento bloqueado: seguimos sin caché */ }
  }

  function cachearEnSW() {
    if (EMBED || !('serviceWorker' in navigator)) return;
    try {
      navigator.serviceWorker.ready.then((reg) => {
        if (reg && reg.active) {
          reg.active.postMessage({ type: 'CACHE_DATA', urls: [dataUrl(state.usuario)] });
        }
      }).catch(() => {});
    } catch (_) {}
  }

  const nf2 = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const nf0 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0 });
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
  const fmt = (n, d = 2) => d === 0 ? nf0.format(Number(n) || 0) : nf2.format(Number(n) || 0);
  const money = (n, moneda) => `${fmt(n)} ${esc(moneda || '')}`.trim();
  const money0 = (n, moneda) => `${fmt(n, 0)} ${esc(moneda || '')}`.trim();
  const normalizar = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  const IPV_COLS = [
    ['categoria', 'Categoría', 'cat'], ['producto', 'Producto', 'prod'],
    ['inicioTurno', 'Inicio del turno', 'num'], ['final', 'Final', 'num'],
    ['app', 'APP', 'num'], ['hoyC', 'Compra', 'num'],
    ['hoyV', 'Venta', 'num'], ['hoyB', 'Baja', 'num'],
    ['precio', 'Precio', 'num'], ['impV', 'ImporteV', 'num'],
    ['alerta', 'Alerta', ''],
  ];
  const HOY_COLS = [
    ['categoria', 'Categoría', 'cat'], ['producto', 'Producto', 'prod'],
    ['inicioPA', 'Inicio del día', 'num'], ['final', 'Final', 'num'],
    ['app', 'APP', 'num'], ['hoyCT', 'Compra', 'num'],
    ['hoyVT', 'Venta', 'num'], ['hoyBT', 'Baja', 'num'],
    ['precio', 'Precio', 'num'], ['costo', 'Costo', 'num'],
    ['impVT', 'ImporteV', 'num'], ['impCT', 'ImporteC', 'num'],
    ['costoH', 'CostoH', 'num'], ['gananciaT', 'Ganancia', 'num'],
    ['alerta', 'Alerta', ''],
  ];

  function kpi(label, value, sub, accent = false, compact = false) {
    return `<article class="kpi${accent ? ' kpi-accent' : ''}${compact ? ' kpi-compact' : ''}">
      <span class="kpi-label">${esc(label)}</span>
      <strong class="kpi-value">${esc(value)}</strong>
      ${sub ? `<span class="kpi-sub">${esc(sub)}</span>` : ''}
    </article>`;
  }

  function resumenPago() {
    const { kpis, caja, meta } = state.data;
    const filas = [];
    const visto = new Set();
    const pushFila = (metodo, moneda, total) => {
      const mon = String(moneda || meta.moneda || 'CUP').toUpperCase();
      const met = String(metodo || 'Efectivo').trim() || 'Efectivo';
      const key = met.toLowerCase() + '|' + mon;
      if (visto.has(key)) return;
      visto.add(key);
      filas.push({ metodo: met, moneda: mon, total: Number(total) || 0 });
    };

    if (caja && Array.isArray(caja.pagos) && caja.pagos.length) {
      caja.pagos.forEach((p) => pushFila(p.metodo || 'Efectivo', p.moneda || meta.moneda, p.total));
    } else {
      // Sin desglose por m?todo en la fuente: se muestra el efectivo del corte.
      const cajaHoy = (caja && (caja.hoy || caja.ipv)) || {};
      const monedaCaja = cajaHoy.moneda || meta.moneda || 'CUP';
      pushFila('Efectivo', monedaCaja, cajaHoy.efectivo ?? kpis.efectivo ?? kpis.sumaTotal);
    }

    const rows = filas.length
      ? filas
      : [{ metodo: 'Efectivo', moneda: (meta.moneda || 'CUP').toUpperCase(), total: Number(kpis.efectivo) || 0 }];

    // Matriz: filas = monedas, columnas = m?todos de pago.
    const ordenMonedas = ['CUP', 'USD', 'EURO', 'MLC'];
    const monedas = [...new Set(rows.map((f) => f.moneda))].sort((a, b) => {
      const ia = ordenMonedas.indexOf(a);
      const ib = ordenMonedas.indexOf(b);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.localeCompare(b);
    });

    const ordenMetodos = ['efectivo', 'transferencia', 'transf', 'mixto'];
    const metodos = [];
    rows.forEach((f) => {
      if (!metodos.some((m) => m.toLowerCase() === f.metodo.toLowerCase())) metodos.push(f.metodo);
    });
    metodos.sort((a, b) => {
      const na = a.toLowerCase();
      const nb = b.toLowerCase();
      const ia = ordenMetodos.findIndex((m) => na === m || na.startsWith(m));
      const ib = ordenMetodos.findIndex((m) => nb === m || nb.startsWith(m));
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.localeCompare(b, 'es');
    });

    const mapa = {};
    rows.forEach((f) => {
      const k = f.moneda + '|' + f.metodo.toLowerCase();
      mapa[k] = (mapa[k] || 0) + (Number(f.total) || 0);
    });

    const conMovimiento = state.data.productos.filter((p) => {
      const c = Number(p.hoyCT ?? p.hoyC) || 0;
      const v = Number(p.hoyVT ?? p.hoyV) || 0;
      const b = Number(p.hoyBT ?? p.hoyB) || 0;
      return c + v + b > 0;
    }).length;
    const titulo = state.tab === 'hoy' ? `Resumen de pago (${conMovimiento} productos con movimiento)` : 'Resumen de pago';

    const totalFila = (mon) => metodos.reduce((s, m) => s + (mapa[mon + '|' + m.toLowerCase()] || 0), 0);
    const totalCol = (m) => monedas.reduce((s, mon) => s + (mapa[mon + '|' + m.toLowerCase()] || 0), 0);
    const unaMoneda = monedas.length === 1;
    const granTotal = unaMoneda ? totalFila(monedas[0]) : 0;

    const head = `<tr><th>Moneda</th>${metodos.map((m) => `<th>${esc(m)}</th>`).join('')}<th>Total</th></tr>`;
    const body = monedas.map((mon) => {
      const celdas = metodos.map((m) => {
        const v = mapa[mon + '|' + m.toLowerCase()] || 0;
        return `<td>${v ? fmt(v) : '?'}</td>`;
      }).join('');
      const tf = totalFila(mon);
      return `<tr><td>${esc(mon)}</td>${celdas}<td class="pay-cell-total">${tf ? fmt(tf) : '?'}</td></tr>`;
    }).join('');

    // Totales por columna solo cuando hay una moneda (evita mezclar monedas distintas).
    const foot = unaMoneda
      ? (() => {
          const footCeldas = metodos.map((m) => {
            const v = totalCol(m);
            return `<td>${v ? fmt(v) : '?'}</td>`;
          }).join('');
          return `<tr class="pay-total"><td>Total</td>${footCeldas}<td>${granTotal ? fmt(granTotal) : '?'}</td></tr>`;
        })()
      : '';

    // Total general: suma de la columna Total.
    const totalGeneral = monedas.reduce((s, mon) => s + totalFila(mon), 0);

    return `<article class="pay-summary" aria-label="Resumen de pago">
      <p class="pay-summary-title">${esc(titulo)}</p>
      <table class="pay-matrix">
        <thead>${head}</thead>
        <tbody>${body}</tbody>
        ${foot ? `<tfoot>${foot}</tfoot>` : ''}
      </table>
      <p class="pay-summary-total">Total general: <strong>${fmt(totalGeneral)}${unaMoneda ? ' ' + esc(monedas[0]) : ''}</strong></p>
    </article>`;
  }

  function renderKpis() {
    const { kpis, meta, productos } = state.data;
    const el = $('#kpis');
    el.style.display = '';

        if (state.tab === 'ipv') {
      // En IPV los KPIs se muestran en la barra superior compacta de la tabla.
      el.className = 'kpi-grid';
      el.innerHTML = '';
      el.style.display = 'none';
      return;
    }

    if (state.tab === 'hoy') {
      const porIngresar = productos.reduce((a, p) => a + (Number(p.final) || 0) * (Number(p.precio) || 0), 0);
      const proyectoGanancia = productos.reduce((a, p) => a + (Number(p.final) || 0) * ((Number(p.precio) || 0) - (Number(p.costo) || 0)), 0);
      const gananciaHoy = productos.reduce((a, p) => a + (Number(p.gananciaT ?? p.ganancia) || 0), 0);
      el.className = 'kpi-grid kpi-grid-compact';
      el.innerHTML =
        kpi('Invertido', money0(kpis.invertido, meta.moneda), 'Capital en existencia', false, true) +
        kpi('Por ingresar', money0(porIngresar, meta.moneda), 'Existencia × precio', false, true) +
        kpi('Proyecto de ganancia', money0(proyectoGanancia, meta.moneda), 'Si se vende lo existente', false, true) +
        kpi('Ganancia total de hoy', money0(gananciaHoy, meta.moneda), 'Ganancia registrada en el corte', true, true) +
        resumenPago();
      return;
    }

    // Panel / Histórico / Finanzas: sin estos elementos.
    el.className = 'kpi-grid';
    el.innerHTML = '';
    el.style.display = 'none';
  }

  function balancearNombre(v) {
    const s = String(v ?? '').trim();
    const partes = s.split(/\s+/);
    if (partes.length <= 2) return esc(s);
    const corte = Math.ceil(partes.length / 2);
    return esc(partes.slice(0, corte).join(' ')) + ' <br>' + esc(partes.slice(corte).join(' '));
  }

  function balancearCategoria(v) {
    const s = String(v ?? '').trim();
    const m = s.match(/^(.+?)([\p{Extended_Pictographic}\uFE0F\u200D]+)$/u);
    if (m && m[1].trim()) return `${esc(m[1].trim())}<br>${esc(m[2])}`;
    return esc(s);
  }

  function toolbarTabla(idCheck) {
    const showCat = !!state.mostrarCat;
    return `
      <div class="table-tools">
        <div class="table-tools-left">
          ${idCheck ? `<label class="cat-toggle"><input type="checkbox" id="${idCheck}" ${showCat ? 'checked' : ''}> Mostrar categoría</label>` : ''}
        </div>
        <div class="zoom-ctl" aria-label="Tamaño de texto de la tabla">
          <button type="button" class="zoom-btn" data-zoom="out" aria-label="Reducir texto" ${state.zoom <= 0.7 ? 'disabled' : ''}>A−</button>
          <span class="zoom-val">${Math.round(state.zoom * 100)}%</span>
          <button type="button" class="zoom-btn" data-zoom="in" aria-label="Aumentar texto" ${state.zoom >= 1.8 ? 'disabled' : ''}>A+</button>
        </div>
      </div>`;
  }

  function etiquetaColumna(label) {
    const s = String(label ?? '').trim();
    const partes = s.split(/\s+/);
    if (partes.length <= 1) {
      if (s.length > 6 && /[a-záéíóúñ][A-ZÁÉÍÓÚÑ]/.test(s)) {
        return esc(s).replace(/([a-záéíóúñ])([A-ZÁÉÍÓÚÑ])/g, '$1<br>$2');
      }
      return esc(s);
    }
    if (s.length <= 5) return esc(s);
    if (partes.length === 2) return esc(partes[0]) + '<br>' + esc(partes[1]);
    let mejor = 1, mejorDiff = Infinity;
    for (let i = 1; i < partes.length; i++) {
      const a = partes.slice(0, i).join(' ').length;
      const b = partes.slice(i).join(' ').length;
      const diff = Math.abs(a - b);
      if (diff < mejorDiff) { mejorDiff = diff; mejor = i; }
    }
    return esc(partes.slice(0, mejor).join(' ')) + '<br>' + esc(partes.slice(mejor).join(' '));
  }

  function tablaMovimientos(cols, filas, opts = {}) {
    const mostrarCat = !!state.mostrarCat;
    const visibles = cols.filter(([key]) => mostrarCat || key !== 'categoria');
    const head = visibles.map(([key, label, tipo]) => {
      const sticky = (!mostrarCat && tipo === 'prod') ? ' sticky-prod sticky-prod-solo' : (tipo === 'cat' ? ' sticky-cat' : tipo === 'prod' ? ' sticky-prod' : '');
      const num = tipo === 'num' ? 'num ' : '';
      return `<th scope="col" class="${num}${sticky.trim()}">${etiquetaColumna(label)}</th>`;
    }).join('');

    if (!filas.length) {
      return `<div class="table-scroll"><div class="empty"><strong>Sin movimientos</strong><p>No hay productos con movimiento para este corte.</p></div></div>`;
    }

    const filasOrdenadas = [...filas].sort((a, b) => {
      const ca = String(a.categoria || '').localeCompare(String(b.categoria || ''), 'es', { sensitivity: 'base' });
      if (ca !== 0) return ca;
      return String(a.producto || '').localeCompare(String(b.producto || ''), 'es', { sensitivity: 'base' });
    });

    let prevCat = null;
    const body = filasOrdenadas.map((p, idx) => {
      const catActual = String(p.categoria || '');
      const mostrarEtiquetaCat = catActual !== prevCat;
      prevCat = catActual;
      const tds = visibles.map(([key, , tipo]) => {
        let valor = p[key];
        if (tipo === 'num') {
          const decimales = ['precio', 'costo', 'impV', 'impC', 'costoH', 'importeTotalV', 'costoTotalV', 'ganancia', 'gananciaT', 'invertido'].includes(key) ? 2 : 0;
          if (key === 'ganancia' || key === 'gananciaT') {
            const n = Number(valor) || 0;
            const cls = n > 0 ? 'delta-up' : n < 0 ? 'delta-down' : '';
            valor = `<span class="${cls}">${fmt(n, decimales)}</span>`;
          } else {
            valor = fmt(valor, decimales);
          }
        } else if (key === 'producto') {
          valor = balancearNombre(p.producto);
        } else if (key === 'categoria') {
          valor = mostrarEtiquetaCat ? balancearCategoria(p.categoria) : '';
        } else if (key === 'alerta') {
          const a = String(p.alerta ?? '').trim();
          const esVacio = !a || a === '-' || a === '?';
          valor = esVacio
            ? '<span class="alerta alerta-vacia" aria-label="Sin alerta">&mdash;</span>'
            : `<span class="alerta alerta-activa">${esc(a)}</span>`;
        } else {
          valor = esc(valor ?? '');
        }
        const sticky = (!mostrarCat && tipo === 'prod') ? ' sticky-prod sticky-prod-solo' : (tipo === 'cat' ? ' sticky-cat' : tipo === 'prod' ? ' sticky-prod' : '');
        const num = tipo === 'num' ? 'num ' : '';
        const extra = key === 'producto' ? 'prod-cell ' : key === 'categoria' ? 'cat-cell ' : '';
        return `<td class="${extra}${num}${sticky.trim()}">${valor}</td>`;
      }).join('');
      const rowClass = (mostrarEtiquetaCat && idx > 0) ? ' class="grupo-cat-inicio"' : '';
      return `<tr${rowClass}>${tds}</tr>`;
    }).join('');

    return `
      ${opts.sinToolbar ? '' : toolbarTabla(opts.idCheck || 'toggle-cat')}
      <div class="table-scroll"><table class="data-table" style="--tz:${state.zoom.toFixed(2)}"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>
      ${opts.sinNota ? '' : '<p class="table-note">Desliza a los lados para ver todas las columnas. Los nombres de producto y categoría se muestran completos.</p>'}`;
  }

  // Salidas por cliente en el día (sourse HH:HK): 3 columnas Cliente | Nombres | Cantidad.
  // Agrupa por cliente conservando el orden de aparición y muestra el nombre solo en la 1a fila de su serie.
  function tablaSalidasCliente() {
    const titulo = 'Salidas por cliente en el día';
    const raw = Array.isArray(state.data && state.data.salidasCliente) ? state.data.salidasCliente : [];
    const filas = raw.map((r) => ({
      cliente: String((r && r.cliente) ?? '').trim(),
      nombre: String((r && (r.nombre ?? r.nombres)) ?? '').trim(),
      cantidad: Number(r && r.cantidad) || 0,
    })).filter((r) => r.cliente || r.nombre);
    const grupos = [];
    const indice = new Map();
    filas.forEach((f) => {
      let g = indice.get(f.cliente);
      if (!g) { g = { cliente: f.cliente, filas: [] }; indice.set(f.cliente, g); grupos.push(g); }
      g.filas.push(f);
    });
    const cifra = (v) => {
      const n = Number(v) || 0;
      return Number.isInteger(n) ? fmt(n, 0) : fmt(n, 2);
    };
    const contenido = filas.length
      ? `<div class="table-scroll"><table class="data-table salidas-table" style="--tz:${state.zoom.toFixed(2)}">
          <thead><tr>
            <th scope="col">Cliente</th>
            <th scope="col">Nombres</th>
            <th scope="col" class="num">Cantidad</th>
          </tr></thead>
          <tbody>${grupos.map((g) => g.filas.map((f, i) => {
            const cliente = i === 0
              ? `<td class="salidas-cliente" rowspan="${g.filas.length}">${esc(g.cliente || '—')}</td>`
              : '';
            const clase = i === 0 ? ' class="salidas-grupo-inicio"' : '';
            return `<tr${clase}>${cliente}<td class="salidas-nombre">${balancearNombre(f.nombre || '—')}</td><td class="num">${cifra(f.cantidad)}</td></tr>`;
          }).join('')).join('')}</tbody>
        </table></div>`
      : `<div class="empty"><strong>Sin salidas</strong><p>No hay salidas por cliente registradas en este corte.</p></div>`;
    return `<section class="card card-salidas" aria-label="${esc(titulo)}">
      <div class="card-head card-head--salidas"><h2>${esc(titulo)}</h2></div>
      <div class="card-body card-body--flush">${contenido}</div>
    </section>`;
  }

  function vistaMovimientos(tipo) {
    const esHoy = tipo === 'hoy';
    const cols = esHoy ? HOY_COLS : IPV_COLS;
    const base = esHoy
      ? state.data.productos
          // HoyCT/HoyVT/HoyBT, InicioPA, ImpVT/ImpCT: si el JSON aún no los trae, cae a HoyC/HoyV/HoyB, inicioTurno, impV/impC.
          .map((p) => ({
            ...p,
            inicioPA: p.inicioPA ?? p.inicioTurno ?? 0,
            hoyCT: p.hoyCT ?? p.hoyC ?? 0,
            hoyVT: p.hoyVT ?? p.hoyV ?? 0,
            hoyBT: p.hoyBT ?? p.hoyB ?? 0,
            impVT: p.impVT ?? p.impV ?? 0,
            impCT: p.impCT ?? p.impC ?? 0,
            gananciaT: p.gananciaT ?? p.ganancia ?? 0,
          }))
          // Solo productos con Compra, Venta o Baja mayor que 0 (columnas mostradas en Hoy).
          .filter((p) => (Number(p.hoyCT) || 0) + (Number(p.hoyVT) || 0) + (Number(p.hoyBT) || 0) > 0)
      : state.data.productos;
    const q = normalizar(state.busqueda);
    const filas = base.filter((p) => !q || normalizar(p.producto).includes(q) || String(p.codigo).includes(q));

    if (!esHoy) {
      return `
        <section class="card card-ipv">
          <div class="ipv-bar" aria-label="Controles de inventario">
            <article class="ipv-box ipv-box-stat" aria-label="Artículos">
              <span class="ipv-box-label">Artículos</span>
              <strong class="ipv-box-value">${fmt(state.data.kpis.articulos, 0)}</strong>
              <span class="ipv-box-sub">${fmt(filas.length, 0)} mostrados</span>
            </article>
            <div class="ipv-box ipv-box-search">
              <label class="field field-search ipv-search">
                <span class="sr-only">Buscar producto</span>
                <input type="search" id="buscar" placeholder="Buscar"
                       value="${esc(state.busqueda)}" autocomplete="off" inputmode="search">
              </label>
            </div>
            <div class="ipv-box ipv-box-tools">
              <label class="cat-toggle"><input type="checkbox" id="toggle-cat-ipv" ${state.mostrarCat ? 'checked' : ''}> Mostrar categoría</label>
              <div class="zoom-ctl" aria-label="Tamaño de texto de la tabla">
                <button type="button" class="zoom-btn" data-zoom="out" aria-label="Reducir texto" ${state.zoom <= 0.7 ? 'disabled' : ''}>A−</button>
                <span class="zoom-val">${Math.round(state.zoom * 100)}%</span>
                <button type="button" class="zoom-btn" data-zoom="in" aria-label="Aumentar texto" ${state.zoom >= 1.8 ? 'disabled' : ''}>A+</button>
              </div>
            </div>
          </div>
          <div class="card-body card-body--flush">
            ${!filas.length && q ? `<div class="empty"><strong>Sin resultados</strong><p>Ajusta la búsqueda para ver productos.</p></div>` : tablaMovimientos(cols, filas, { idCheck: 'toggle-cat-ipv', sinToolbar: true, sinNota: true })}
          </div>
        </section>`;
    }

    return `
      <section class="card card-hoy">
        <div class="hoy-bar" aria-label="Controles de movimientos de hoy">
          <div class="hoy-box hoy-box-search">
            <label class="field field-search">
              <span class="sr-only">Buscar producto</span>
              <input type="search" id="buscar" placeholder="Buscar"
                     value="${esc(state.busqueda)}" autocomplete="off" inputmode="search">
            </label>
          </div>
          <div class="hoy-box hoy-box-tools">
            <label class="cat-toggle"><input type="checkbox" id="toggle-cat-hoy" ${state.mostrarCat ? 'checked' : ''}> Mostrar categoría</label>
            <div class="zoom-ctl" aria-label="Tamaño de texto de la tabla">
              <button type="button" class="zoom-btn" data-zoom="out" aria-label="Reducir texto" ${state.zoom <= 0.7 ? 'disabled' : ''}>A−</button>
              <span class="zoom-val">${Math.round(state.zoom * 100)}%</span>
              <button type="button" class="zoom-btn" data-zoom="in" aria-label="Aumentar texto" ${state.zoom >= 1.8 ? 'disabled' : ''}>A+</button>
            </div>
          </div>
        </div>
        <div class="card-body card-body--flush">
          ${!filas.length && q ? `<div class="empty"><strong>Sin resultados</strong><p>Ajusta la búsqueda para ver productos.</p></div>` : tablaMovimientos(cols, filas, { idCheck: 'toggle-cat-hoy', sinToolbar: true, sinNota: true })}
        </div>
      </section>
      ${tablaSalidasCliente()}`;
  }

  function tablaSimple(filas, columnas, titulo) {
    if (!filas.length) return `<div class="empty"><strong>${esc(titulo)}</strong><p>Sin datos en este corte.</p></div>`;
    const esTextoCol = (k) => ['nombre', 'producto', 'fecha', 'categoria', 'codigo', 'mes', 'detalle', 'moneda'].includes(k);
    const head = columnas.map(([k, l]) => `<th scope="col" class="${esTextoCol(k) ? '' : 'num'}">${etiquetaColumna(l)}</th>`).join('');
    const body = filas.map((f) => `<tr>${columnas.map(([k]) => {
      const esTexto = esTextoCol(k);
      const raw = f[k] ?? '';
      let val = esc(raw);
      if (k === 'producto' || k === 'nombre') val = balancearNombre(raw);
      if (k === 'categoria') val = balancearCategoria(raw);
      return `<td class="${esTexto ? '' : 'num'}${k === 'producto' || k === 'nombre' ? ' prod-cell' : ''}${k === 'categoria' ? ' cat-cell' : ''}">${val}</td>`;
    }).join('')}</tr>`).join('');
    return `<div class="table-scroll"><table class="data-table" style="--tz:${state.zoom.toFixed(2)}"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
  }

  // Resumen por dia (mes actual / mes anterior) o por mes (ano actual), tal como viene de sourse BE:BI.
  function tablaResumen(datos, titulo) {
    const filas = Array.isArray(datos.filas) ? datos.filas : [];
    const esMes = datos.tipo === 'mes';
    const cols = esMes
      ? [['mes', 'Meses'], ['mesNum', 'Mes'], ['ingreso', 'Ingreso'], ['costo', 'Costo'], ['ganancia', 'Ganancia']]
      : [['fecha', 'Fecha'], ['ingreso', 'Ingreso'], ['costo', 'Costo'], ['ganancia', 'Ganancia']];
    const cifra = (v) => {
      const n = Number(v) || 0;
      return Number.isInteger(n) ? fmt(n, 0) : fmt(n, 2);
    };
    const head = cols.map(([k, l]) => `<th scope="col" class="${k === 'fecha' || k === 'mes' ? '' : 'num'}">${esc(l)}</th>`).join('');
    const redondear = (n) => Math.round((Number(n) || 0) * 100) / 100;
    const totalDatos = (datos.total && typeof datos.total === 'object') ? datos.total : null;
    const total = {
      ingreso: totalDatos ? redondear(totalDatos.ingreso) : 0,
      costo: totalDatos ? redondear(totalDatos.costo) : 0,
      ganancia: totalDatos ? redondear(totalDatos.ganancia) : 0,
    };
    if (!total.ingreso && !total.costo && !total.ganancia) {
      // Sin fila Total en el corte publicado: se suman las filas mostradas.
      filas.forEach((f) => {
        total.ingreso = redondear(total.ingreso + Number(f.ingreso));
        total.costo = redondear(total.costo + Number(f.costo));
        total.ganancia = redondear(total.ganancia + Number(f.ganancia));
      });
    }
    const celdas = (f, esTotal) => cols.map(([k], i) => {
      if (esTotal && esMes && i === 0) return `<td colspan="2" class="total-label">Total general</td>`;
      if (esTotal && esMes && i === 1) return '';
      if (esTotal && !esMes && i === 0) return `<td class="total-label">Total general</td>`;
      if (k === 'fecha' || k === 'mes') return `<td>${esc(f[k] ?? '')}</td>`;
      return `<td class="num${esTotal ? ' total-col' : ''}">${cifra(f[k])}</td>`;
    }).join('');
    const body = filas.map((f) => `<tr>${celdas(f, false)}</tr>`).join('');
    const hayTotal = filas.length > 0 || total.ingreso || total.costo || total.ganancia;
    const pie = hayTotal ? `<tfoot><tr class="hist-resumen-total">${celdas(total, true)}</tr></tfoot>` : '';
    const claseTipo = esMes ? ' hist-resumen-table--mes' : ' hist-resumen-table--dia';
    if (!filas.length && !pie) return `<div class="empty"><strong>${esc(titulo)}</strong><p>Sin datos en este corte.</p></div>`;
    return `<div class="table-scroll"><table class="data-table hist-resumen-table${claseTipo}" style="--tz:${state.zoom.toFixed(2)}"><thead><tr>${head}</tr></thead><tbody>${body}</tbody>${pie}</table></div>`;
  }

  // Tabla de un bloque histórico por meses (cantidad o importe), tal como viene de sourse.
  function tablaMeses(titulo, datos, campo, campoTotal, moneda) {
    const meses = Array.isArray(datos.meses) ? datos.meses : [];
    const filas = Array.isArray(datos.filas) ? datos.filas : [];
    const esImporte = campo === 'importe';
    const subtitulo = esImporte && moneda ? ` <span class="hist-meses-moneda">(${esc(moneda)})</span>` : '';
    if (!filas.length) {
      return `<div class="hist-meses-col">
        <h3 class="section-title">${esc(titulo)}${subtitulo}</h3>
        <div class="empty"><strong>Sin datos</strong><p>No hay movimientos en este corte.</p></div>
      </div>`;
    }
    const head = `<tr>
      <th scope="col">Producto</th>
      <th scope="col">Código</th>
      ${meses.map((m) => `<th scope="col" class="num mes-col">${esc(m)}</th>`).join('')}
      <th scope="col" class="num col-total">Total</th>
    </tr>`;
    const body = filas.map((f) => {
      const vals = Array.isArray(f[campo]) ? f[campo] : [];
      const celdas = meses.map((_, i) => {
        const v = Number(vals[i]) || 0;
        return v
          ? `<td class="num">${fmt(v, 0)}</td>`
          : `<td class="num cero" aria-label="sin movimiento">·</td>`;
      }).join('');
      const total = Number(f[campoTotal]) || 0;
      return `<tr>
        <td class="prod-cell">${esc(f.producto)}</td>
        <td class="mono">${esc(f.codigo)}</td>
        ${celdas}
        <td class="num total-col">${fmt(total, 0)}</td>
      </tr>`;
    }).join('');
    return `<div class="hist-meses-col">
      <h3 class="section-title">${esc(titulo)}${subtitulo}</h3>
      <div class="table-scroll">
        <table class="data-table hist-meses-table" style="--tz:${state.zoom.toFixed(2)}">
          <thead>${head}</thead>
          <tbody>${body}</tbody>
        </table>
      </div>
    </div>`;
  }

  function vistaHistorico() {
    const { ventas, compras, bajas, series, meta } = state.data;
    const botones = [['ventas', 'Ventas'], ['compras', 'Compras'], ['bajas', 'Bajas'], ['diario', 'Por día']]
      .map(([k, l]) => `<button type="button" class="seg-btn${state.subHistorico === k ? ' is-active' : ''}" data-hist="${k}" aria-pressed="${state.subHistorico === k}">${l}</button>`).join('');
    const cabecera = () => `<div class="card-head"><div><h2>Histórico y movimientos</h2></div>
          <div class="segmented" role="group" aria-label="Tipo de histórico">${botones}</div>
        </div>`;

    if (state.subHistorico === 'diario') {
      const resumenes = (series && Array.isArray(series.resumenes)) ? series.resumenes : [];
      if (resumenes.length) {
        const porClave = {};
        resumenes.forEach((r) => { if (r && r.clave) porClave[r.clave] = r; });
        const bloques = [
          ['actual', 'Resumen del mes actual'],
          ['anterior', 'Resumen del mes anterior'],
          ['anio', 'Resumen del año actual'],
        ].map(([clave, titulo]) => {
          const r = porClave[clave] || { tipo: clave === 'anio' ? 'mes' : 'dia', filas: [] };
          return `<section class="hist-resumen">
            <h3 class="section-title">${esc(titulo)}</h3>
            ${tablaResumen(r, titulo)}
          </section>`;
        }).join('');
        return `
        <section class="card card-historico card-historico--diario">
          ${cabecera()}
          <div class="card-body"><div class="hist-resumenes">${bloques}</div></div>
        </section>`;
      }
      const colsDiario = [
        ['fecha', 'Fecha'], ['ingreso', 'Ingreso'], ['costo', 'Costo'], ['ganancia', 'Ganancia'],
      ];
      const diario = (series && Array.isArray(series.diario) ? series.diario : [])
        .filter((d) => /^\d{4}-\d{2}-\d{2}/.test(String(d && d.fecha || '')));
      return `
      <section class="card">
        ${cabecera()}
        <div class="card-body card-body--flush">${tablaSimple(diario, colsDiario, 'Movimientos')}</div>
      </section>`;
    }

    const actual = ({ ventas, compras, bajas })[state.subHistorico] || ventas;
    const titulos = ({
      ventas: ['Cantidad vendida', 'Importe de ventas'],
      compras: ['Cantidad comprada', 'Importe de compras'],
      bajas: ['Cantidad de bajas', 'Importe de bajas'],
    })[state.subHistorico] || ['Cantidad', 'Importe'];

    // Formato nuevo: { meses: [...], filas: [{producto, codigo, cantidad[], importe[], totalCantidad, totalImporte}] }
    if (actual && !Array.isArray(actual) && Array.isArray(actual.filas)) {
      return `
      <section class="card card-historico">
        ${cabecera()}
        <div class="card-body">
          <div class="hist-meses-grid">
            ${tablaMeses(`${titulos[0]} por meses`, actual, 'cantidad', 'totalCantidad', '')}
            ${tablaMeses(`${titulos[1]} por meses`, actual, 'importe', 'totalImporte', meta.moneda)}
          </div>
        </div>
      </section>`;
    }

    // Compatibilidad con el JSON anterior (lista plana).
    const mapa = {
      ventas: { filas: ventas, cols: [
        ['producto', 'Producto'], ['codigo', 'Código'], ['mes', 'Mes'],
        ['cantidad', 'Cantidad'], ['importe', 'Importe'],
      ] },
      compras: { filas: compras, cols: [
        ['producto', 'Producto'], ['codigo', 'Código'], ['mes', 'Mes'],
        ['cantidad', 'Cantidad'], ['importe', 'Importe'],
      ] },
      bajas: { filas: bajas, cols: [
        ['producto', 'Producto'], ['cantidad', 'Cantidad'], ['importe', 'Importe'],
      ] },
    };
    const viejo = mapa[state.subHistorico] || mapa.ventas;
    return `
      <section class="card">
        ${cabecera()}
        <div class="table-note"><strong>El JSON publicado todavía no trae el desglose por producto y mes.</strong> En el Apps Script del libro de Google debe quedar pegado el archivo actualizado <code>tools/publicar_visor_apps_script.gs</code> (sin otro archivo viejo que repita <code>publicarVisor</code> / <code>construirJsonVisor_</code>) y ejecuta <code>publicarVisor()</code>; en el registro debe aparecer <code>sourse BJ:EU -&gt; ventas=…</code>.</div>
        <div class="card-body card-body--flush">${tablaSimple(viejo.filas || [], viejo.cols, 'Movimientos')}</div>
      </section>`;
  }

  // Tabla de finanzas por meses (sourse EV:HA): etiqueta(s) + meses + Total.
  function tablaFinanzas(titulo, tabla, meses) {
    const t = tabla || {};
    const filas = Array.isArray(t.filas) ? t.filas : [];
    const nombreTabla = t.titulo || titulo;
    if (!filas.length) {
      return `<section class="fin-tabla">
        <h3 class="section-title">${esc(nombreTabla)}</h3>
        <div class="empty"><strong>Sin datos</strong><p>No hay movimientos en este corte.</p></div>
      </section>`;
    }
    const conDetalle = Boolean(t.etiqueta2) || filas.some((f) => f && f.detalle);
    const cifra = (v) => {
      const n = Number(v) || 0;
      return Number.isInteger(n) ? fmt(n, 0) : fmt(n, 2);
    };
    const celda = (v, esTotal) => {
      const n = Number(v) || 0;
      if (!n) return `<td class="num cero${esTotal ? ' total-col' : ''}" aria-label="sin movimiento">·</td>`;
      return `<td class="num${esTotal ? ' total-col' : ''}">${cifra(n)}</td>`;
    };
    const head = `<tr>
      <th scope="col">${esc(t.etiqueta || 'Cuenta')}</th>
      ${conDetalle ? `<th scope="col">${esc(t.etiqueta2 || 'Detalle')}</th>` : ''}
      ${meses.map((m) => `<th scope="col" class="num mes-col">${esc(m)}</th>`).join('')}
      <th scope="col" class="num col-total">Total</th>
    </tr>`;
    const body = filas.map((f) => {
      const vals = Array.isArray(f.valores) ? f.valores : [];
      const total = Number(f.total) || 0;
      return `<tr>
        <td class="prod-cell fin-etq">${esc(f.etiqueta)}</td>
        ${conDetalle ? `<td class="fin-detalle">${esc(f.detalle || '')}</td>` : ''}
        ${meses.map((_, i) => celda(vals[i], false)).join('')}
        <td class="num total-col${total ? '' : ' cero'}">${total ? cifra(total) : '·'}</td>
      </tr>`;
    }).join('');
    const totales = Array.isArray(t.totales) ? t.totales : [];
    const granTotal = Number(t.total) || 0;
    const hayTotales = granTotal !== 0 || totales.some((v) => Number(v));
    const pie = hayTotales ? `<tfoot><tr class="fin-total-row">
      <td colspan="${conDetalle ? 2 : 1}" class="fin-total-label">Total</td>
      ${meses.map((_, i) => celda(totales[i], true)).join('')}
      ${celda(granTotal, true)}
    </tr></tfoot>` : '';
    return `<section class="fin-tabla">
      <h3 class="section-title">${esc(nombreTabla)}</h3>
      <div class="table-scroll">
        <table class="data-table hist-meses-table fin-meses-table" style="--tz:${state.zoom.toFixed(2)}">
          <thead>${head}</thead>
          <tbody>${body}</tbody>${pie}
        </table>
      </div>
    </section>`;
  }

  function vistaFinanzas() {
    const { finanzas, kpis, meta } = state.data;
    const cuentas = finanzas.cuentas || [];
    const clavesFin = ['resumenIngresos', 'resumenGastos', 'detallesIngresos', 'detallesGastos'];
    const formatoNuevo = clavesFin.every((k) => finanzas[k] && Array.isArray(finanzas[k].filas));

    if (formatoNuevo) {
      const meses = Array.isArray(finanzas.meses) ? finanzas.meses : [];
      const ingresos = Number(finanzas.resumenIngresos.total) || kpis.ingresos;
      const totalGastos = Number(finanzas.resumenGastos.total) || 0;
      const balance = ingresos - totalGastos;
      const tablas = [
        ['Resumen de ingresos', finanzas.resumenIngresos],
        ['Resumen de gastos', finanzas.resumenGastos],
        ['Detalles de ingresos', finanzas.detallesIngresos],
        ['Detalles de gastos', finanzas.detallesGastos],
      ].map(([titulo, tabla]) => tablaFinanzas(titulo, tabla, meses)).join('');
      return `
      <section class="kpi-grid" style="margin-bottom:var(--s4)">
        ${kpi('Ingresos del período', money0(ingresos, meta.moneda), 'Resumen de ingresos')}
        ${kpi('Gastos', money0(totalGastos, meta.moneda), 'Resumen de gastos')}
        ${kpi('Balance', money0(balance, meta.moneda), balance >= 0 ? 'Resultado positivo' : 'Resultado negativo', balance >= 0)}
        ${kpi('Saldo en caja', money0(kpis.efectivo, meta.moneda), `Artículos ${fmt(kpis.articulos, 0)}`)}
      </section>
      <section class="card card-finanzas">
        <div class="card-head card-head--fin"><h2 class="fin-titulo">Resumen de ingresos y gastos</h2></div>
        <div class="card-body">
          <div class="fin-tablas">${tablas}</div>
          ${cuentas.length ? `<h3 class="section-title" style="margin:18px 0 10px">Cuentas / fondo</h3>${tablaSimple(cuentas, [['nombre', 'Cuenta'], ['total', 'Total']], 'Cuentas')}` : ''}
        </div>
      </section>`;
    }

    const gastos = finanzas.gastos || [];
    const totalGastos = gastos.reduce((a, x) => a + (Number(x.total) || 0), 0);
    const ingresos = kpis.ingresos;
    const balance = ingresos - totalGastos;

    return `
      <section class="kpi-grid" style="margin-bottom:var(--s4)">
        ${kpi('Ingresos del período', money0(ingresos, meta.moneda), 'Ventas acumuladas')}
        ${kpi('Gastos', money0(totalGastos, meta.moneda), 'Suma de gastos registrados')}
        ${kpi('Balance', money0(balance, meta.moneda), balance >= 0 ? 'Resultado positivo' : 'Resultado negativo', balance >= 0)}
        ${kpi('Saldo en caja', money0(kpis.efectivo, meta.moneda), `Artículos ${fmt(kpis.articulos, 0)}`)}
      </section>
      <section class="card card-finanzas">
        <div class="card-head card-head--fin"><h2 class="fin-titulo">Resumen de ingresos y gastos</h2></div>
        <div class="card-body">
          <h3 class="section-title" style="margin-bottom:10px">Ingresos</h3>
          ${tablaSimple(finanzas.ingresos || [], [['nombre', 'Concepto'], ['detalle', 'Detalle'], ['total', 'Total']], 'Ingresos')}
          ${cuentas.length ? `<h3 class="section-title" style="margin:18px 0 10px">Cuentas / fondo</h3>${tablaSimple(cuentas, [['nombre', 'Cuenta'], ['total', 'Total']], 'Cuentas')}` : ''}
          <h3 class="section-title" style="margin:18px 0 10px">Desglose de gastos</h3>
          ${tablaSimple(gastos, [['nombre', 'Categoría'], ['detalle', 'Causa'], ['total', 'Total']], 'Resumen de gastos')}
        </div>
      </section>`;
  }

  function vistaPanel() {
    const { productos, agregados, kpis, meta } = state.data;
    const cats = agregados.porCategoria.map((c) => c.categoria);
    const cat = cats.includes(state.categoría) ? state.categoría : '';
    const seleccionados = cat ? productos.filter((p) => p.categoria === cat) : productos;
    const k = cat ? agregados.kpisPorCategoria[cat] : kpis;
    const ingresos = k.ingresos;
    const costo = k.costo;

    const opciones = [`<option value="">Todas las categorías</option>`]
      .concat(cats.map((c) => `<option value="${esc(c)}" ${c === cat ? 'selected' : ''}>${esc(c)}</option>`)).join('');

    const top = cat ? (agregados.topPorCategoria[cat] || []) : agregados.topGeneral;

    const detalle = [...seleccionados]
      .sort((a, b) => b.importeTotalV - a.importeTotalV)
      .map((p) => `<tr>
        ${state.mostrarCat ? `<td class="cat-cell">${balancearCategoria(p.categoria)}</td>` : ''}
        <td class="prod-cell ${state.mostrarCat ? '' : 'sticky-prod sticky-prod-solo'}">${balancearNombre(p.producto)}</td>
        <td class="num">${fmt(p.inicioCalculado, 0)}</td>
        <td class="num">${fmt(p.compraTotal, 0)}</td>
        <td class="num">${fmt(p.ventaTotal, 0)}</td>
        <td class="num">${fmt(p.bajaTotal, 0)}</td>
        <td class="num">${fmt(p.final, 0)}</td>
        <td class="num">${fmt(p.precio)}</td>
        <td class="num">${fmt(p.costo)}</td>
        <td class="num">${fmt(p.importeTotalV)}</td>
        <td class="num ${p.importeTotalV - p.costoTotalV >= 0 ? 'delta-up' : 'delta-down'}">${fmt(p.importeTotalV - p.costoTotalV)}</td>
        <td class="num">${fmt(p.invertido)}</td>
        <td class="num">${fmt(p.importeTotalV ? (p.importeTotalV - p.costoTotalV) / p.importeTotalV * 100 : 0, 1)} %</td>
      </tr>`).join('');

    // Ingresos por día: solo el mes actual (según la fecha del corte).
    const mesActual = String(meta.actualizado || '').slice(0, 7) || new Date().toISOString().slice(0, 7);
    const diarioMes = (state.data.series.diario || []).filter((d) => String(d.fecha || '').slice(0, 7) === mesActual);

    return `
      <section class="card">
        <div class="card-head">
          <div><h2>Panel integral de análisis comercial</h2>
          <p>Evolución temporal, rendimiento por categorías e inventario</p></div>
          <label class="field"><span>Categoría</span>
            <select id="cat-select" aria-label="Filtrar por categoría">${opciones}</select></label>
        </div>
        <div class="card-body">
          <div class="kpi-grid" style="margin-bottom:0">
            ${kpi('Ingresos', money0(ingresos, meta.moneda), cat || 'Todas las categorías', true)}
            ${kpi('Costo de ventas', money0(costo, meta.moneda), 'Acumulado')}
            ${kpi('Ganancia bruta', money0(ingresos - costo, meta.moneda), 'Ingresos - costo')}
            ${kpi('Margen', fmt(ingresos ? (ingresos - costo) / ingresos * 100 : 0, 1) + ' %', 'Sobre ingresos')}
          </div>
        </div>
      </section>
      <section class="card card-panel-charts"><div class="card-body">
        <h2 class="section-title">Visualizaciones</h2>
        <div class="chart-grid">
          ${barChart(agregados.porCategoria, 'ingresos', 'Ingresos por categoría', { rotar: true })}
          ${barChart(diarioMes, 'ingreso', 'Ingresos por día (del mes actual)', { dia: true })}
          ${barChart(top, 'ingreso', 'Top 10 productos por ingresos', { rotar: true })}
          ${donutChart(agregados.porCategoria, 'Capital invertido por categoría')}
        </div>
      </div></section>
      <section class="card">
        <div class="card-head"><div><h2>Evaluación detallada de productos</h2>
        <p>${esc(cat || 'Todas las categorías')} · ordenado por ingresos</p></div></div>
        <div class="card-body card-body--flush">
          ${toolbarTabla('toggle-cat-panel')}
          <div class="table-scroll"><table class="data-table" style="--tz:${state.zoom.toFixed(2)}">
          <thead><tr>${state.mostrarCat ? '<th class="sticky-cat">Categoría</th>' : ''}<th class="${state.mostrarCat ? 'sticky-prod' : 'sticky-prod sticky-prod-solo'}">Producto</th><th class="num">Inicio</th><th class="num">Compra</th>
          <th class="num">Venta</th><th class="num">Baja</th><th class="num">Final</th><th class="num">Precio</th>
          <th class="num">${etiquetaColumna('Costo unit.')}</th><th class="num">Ingresos</th><th class="num">Ganancia</th>
          <th class="num">Invertido</th><th class="num">${etiquetaColumna('Margen %')}</th></tr></thead>
          <tbody>${detalle || `<tr><td colspan="${state.mostrarCat ? 13 : 12}" class="empty">Sin productos en esta categoría</td></tr>`}</tbody>
        </table></div></div>
      </section>`;
  }

  // El header sticky mide su alto real (pestañas incluidas) para que thead se pegue debajo.
  function medirHeader() {
    const h = document.querySelector('.topbar');
    if (!h) return;
    const alto = h.offsetHeight + 'px';
    document.documentElement.style.setProperty('--sticky-top', alto);
    document.documentElement.style.setProperty('--head-h', alto);
  }

  function ajustarZoom(paso) {
    const antes = state.zoom;
    state.zoom = Math.min(1.8, Math.max(0.7, Math.round((state.zoom + paso) * 10) / 10));
    if (state.zoom === antes) return;
    // Solo recalcula tamaño de fuente; no reconstruye la tabla (evita salto de scroll).
    $$('.data-table').forEach((t) => { t.style.setProperty('--tz', state.zoom.toFixed(2)); });
    $$('.zoom-val').forEach((el) => { el.textContent = Math.round(state.zoom * 100) + '%'; });
    $$('.zoom-btn[data-zoom="out"]').forEach((b) => { b.disabled = state.zoom <= 0.7; });
    $$('.zoom-btn[data-zoom="in"]').forEach((b) => { b.disabled = state.zoom >= 1.8; });
  }

  // Pellizco (pinch) sobre la tabla para ajustar tamaño, como en una foto.
  function bindPinchZoom() {
    $$('.table-scroll').forEach((area) => {
      let startDist = 0;
      let startZoom = state.zoom;
      const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
      area.addEventListener('touchstart', (e) => {
        if (e.touches.length === 2) { startDist = dist(e.touches); startZoom = state.zoom; }
      }, { passive: true });
      area.addEventListener('touchmove', (e) => {
        if (e.touches.length !== 2 || !startDist) return;
        e.preventDefault();
        const next = Math.min(1.8, Math.max(0.7, startZoom * (dist(e.touches) / startDist)));
        state.zoom = Math.round(next * 100) / 100;
        $$('.data-table').forEach((t) => { t.style.setProperty('--tz', state.zoom.toFixed(2)); });
        $$('.zoom-val').forEach((el) => { el.textContent = Math.round(state.zoom * 100) + '%'; });
      }, { passive: false });
      area.addEventListener('touchend', () => {
        startDist = 0;
        $$('.zoom-btn[data-zoom="out"]').forEach((b) => { b.disabled = state.zoom <= 0.7; });
        $$('.zoom-btn[data-zoom="in"]').forEach((b) => { b.disabled = state.zoom >= 1.8; });
      }, { passive: true });
    });
  }

  function render() {
    if (!state.data) return;
    medirHeader();
    const vistas = { ipv: vistaMovimientos, hoy: vistaMovimientos, panel: vistaPanel, historico: vistaHistorico, finanzas: vistaFinanzas };
    $('#panel').innerHTML = vistas[state.tab](state.tab);
    $$('.tab[role="tab"]').forEach((t) => {
      const on = t.dataset.tab === state.tab;
      t.setAttribute('aria-selected', on);
      t.tabIndex = on ? 0 : -1;
    });
    bindDinamicos();
  }

  function setTab(tab, foco = false) {
    if (!['ipv', 'hoy', 'panel', 'historico', 'finanzas'].includes(tab)) tab = 'ipv';
    state.tab = tab;
    if (location.hash !== `#${tab}`) history.replaceState(null, '', `#${tab}`);
    renderKpis();
    render();
    const activo = $(`#tab-${tab}`);
    if (activo) activo.scrollIntoView({ inline: 'center', block: 'nearest' });
    if (foco) activo.focus();
  }

  function bindDinamicos() {
    const buscar = $('#buscar');
    if (buscar) {
      let t;
      buscar.addEventListener('input', (e) => {
        clearTimeout(t);
        const val = e.target.value;
        t = setTimeout(() => {
          state.busqueda = val;
          render();
          const b = $('#buscar');
          if (b) { b.focus(); b.setSelectionRange(val.length, val.length); }
        }, 220);
      });
    }

    const cat = $('#cat-select');
    if (cat) cat.addEventListener('change', (e) => { state.categoría = e.target.value; render(); });

    // Ocultar/mostrar categoría: conserva la posición de scroll de la tabla.
    $$('[id^="toggle-cat"]').forEach((chk) => {
      chk.addEventListener('change', (e) => {
        const sc = e.target.closest('.card-body, .card')?.querySelector('.table-scroll');
        const left = sc ? sc.scrollLeft : 0;
        const top = sc ? sc.scrollTop : 0;
        state.mostrarCat = e.target.checked;
        render();
        const sc2 = document.querySelector('.table-scroll');
        if (sc2) { sc2.scrollLeft = left; sc2.scrollTop = top; }
      });
    });

    // Zoom de texto de la tabla (A− / A+).
    $$('.zoom-btn[data-zoom]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dir = btn.dataset.zoom === 'in' ? 0.1 : -0.1;
        ajustarZoom(dir);
      });
    });
    bindPinchZoom();

    $$('[data-hist]').forEach((btn) => {
      btn.addEventListener('click', () => { state.subHistorico = btn.dataset.hist; render(); });
    });
  }

  function bindEstaticos() {
    $$('.tab[role="tab"]').forEach((tab) => {
      tab.addEventListener('click', () => setTab(tab.dataset.tab));
      tab.addEventListener('keydown', (e) => {
        const tabs = $$('.tab[role="tab"]');
        const i = tabs.indexOf(e.currentTarget);
        let next = i;
        if (e.key === 'ArrowRight') next = (i + 1) % tabs.length;
        else if (e.key === 'ArrowLeft') next = (i - 1 + tabs.length) % tabs.length;
        else if (e.key === 'Home') next = 0;
        else if (e.key === 'End') next = tabs.length - 1;
        else return;
        e.preventDefault();
        setTab(tabs[next].dataset.tab, true);
      });
    });
    window.addEventListener('resize', medirHeader);
  }

  // Nombres de categoría: si tienen más de 2 palabras se recortan a 2 y se agregan "...".
  function etiquetaDosPalabras(v) {
    const palabras = String(v || '').trim().split(/\s+/).filter(Boolean);
    return palabras.length > 2 ? palabras.slice(0, 2).join(' ') + '...' : palabras.join(' ');
  }

  // Gráficas SVG (sin librerías externas).
  function barChart(items, key, titulo, opts = {}) {
    if (!items || !items.length) return `<div class="empty"><strong>${esc(titulo)}</strong><p>Sin datos.</p></div>`;
    const rotar = !!opts.rotar;
    const w = 360, h = rotar ? 250 : 210, pad = { t: 14, r: 10, b: rotar ? 92 : 44, l: rotar ? 58 : 44 };
    const vals = items.map((d) => Number(d[key]) || 0);
    const max = Math.max(...vals, 1);
    const innerW = w - pad.l - pad.r;
    const innerH = h - pad.t - pad.b;
    const fondoEje = pad.t + innerH;
    const paso = innerW / Math.max(items.length, 1);
    const bw = paso - 8;
    const bars = items.map((d, i) => {
      const v = Number(d[key]) || 0;
      const bh = (v / max) * innerH;
      const x = pad.l + i * paso + 4;
      const y = fondoEje - bh;
      const cx = x + bw / 2;
      const bruta = opts.dia
        ? String(Number(String(d.fecha || '').slice(8, 10)) || '')
        : String(d.label || d.categoria || d.producto || d.fecha || '');
      const etiqueta = rotar ? etiquetaDosPalabras(bruta) : bruta.slice(0, 8);
      // En rotadas, el extremo superior derecho del texto queda junto al pie de su barra.
      const yEtiqueta = rotar ? fondoEje + 12 : h - 8;
      const texto = rotar
        ? `<text x="${cx.toFixed(1)}" y="${yEtiqueta.toFixed(1)}" text-anchor="end" font-size="9" fill="var(--muted)" transform="rotate(-45 ${cx.toFixed(1)} ${yEtiqueta.toFixed(1)})">${esc(etiqueta)}</text>`
        : `<text x="${cx.toFixed(1)}" y="${yEtiqueta.toFixed(1)}" text-anchor="middle" font-size="9" fill="var(--muted)">${esc(etiqueta)}</text>`;
      return `<g>
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(bw, 4).toFixed(1)}" height="${bh.toFixed(1)}" rx="4" fill="#1f6a5a" opacity="0.88"/>
        ${texto}
      </g>`;
    }).join('');
    const ticks = [0, 0.5, 1].map((t) => {
      const v = max * t;
      const y = fondoEje - t * innerH;
      return `<g><line x1="${pad.l}" y1="${y}" x2="${w - pad.r}" y2="${y}" stroke="var(--border)"/><text x="${pad.l - 6}" y="${y + 3}" text-anchor="end" font-size="9" fill="var(--muted)">${fmt(v, v >= 1000 ? 0 : 1)}</text></g>`;
    }).join('');
    return `<figure class="chart"><figcaption>${esc(titulo)}</figcaption>
      <svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(titulo)}" preserveAspectRatio="xMidYMid meet">${ticks}${bars}</svg>
    </figure>`;
  }

  function donutChart(items, titulo) {
    if (!items || !items.length) return `<div class="empty"><strong>${esc(titulo)}</strong><p>Sin datos.</p></div>`;
    const total = items.reduce((a, d) => a + (Number(d.invertido) || 0), 0) || 1;
    const colors = ['#1f6a5a', '#2f8f7a', '#79b8a6', '#d5a84f', '#7da7c7', '#b7d7cd'];
    let acc = 0;
    const r = 62, cx = 100, cy = 90, sw = 26, c = 2 * Math.PI * r;
    const segs = items.map((d, i) => {
      const v = (Number(d.invertido) || 0) / total;
      const dash = v * c;
      const gap = c - dash;
      const off = -acc * c;
      acc += v;
      return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${colors[i % colors.length]}" stroke-width="${sw}" stroke-dasharray="${dash.toFixed(2)} ${gap.toFixed(2)}" stroke-dashoffset="${off.toFixed(2)}"/>`;
    }).join('');
    const legend = items.map((d, i) => `<li class="legend-item"><span class="legend-swatch" style="background:${colors[i % colors.length]}"></span>${esc(d.categoria)} <b>${fmt((Number(d.invertido) || 0) / total * 100, 1)}%</b></li>`).join('');
    return `<figure class="chart"><figcaption>${esc(titulo)}</figcaption>
      <div class="donut-wrap"><svg viewBox="0 0 200 180" role="img" aria-label="${esc(titulo)}"><g transform="rotate(-90 ${cx} ${cy})">${segs}</g>
      <text x="${cx}" y="${cy - 2}" text-anchor="middle" font-size="10" fill="#5f6f6b">Total</text>
      <text x="${cx}" y="${cy + 14}" text-anchor="middle" font-size="11" font-weight="700" fill="#18312c">${esc(fmt(total, 0))}</text></svg>
      <ul class="legend">${legend}</ul></div></figure>`;
  }

  function formatearFechaHora(valor) {
    const f = new Date(valor);
    if (Number.isNaN(f.getTime())) return null;
    const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    const hh = String(f.getHours()).padStart(2, '0');
    const mm = String(f.getMinutes()).padStart(2, '0');
    return `${f.getDate()} ${meses[f.getMonth()]} ${f.getFullYear()}, ${hh}:${mm}`;
  }

  function formatearFechaActual() {
    const d = new Date();
    const dias = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
    const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    return `${dias[d.getDay()]} ${d.getDate()} ${meses[d.getMonth()]} ${d.getFullYear()}`;
  }

  function renderFechas() {
    const meta = (state.data && state.data.meta) || {};
    const elActual = $('#fecha-actual');
    if (elActual) elActual.textContent = formatearFechaActual();
    const elUpd = $('#updated');
    if (elUpd) elUpd.textContent = formatearFechaHora(meta.actualizado) || 'Corte sin fecha';
  }

  function setEstado(msg, kind = 'info') {
    const el = $('#estado');
    if (!el) return;
    if (!msg) { el.hidden = true; el.textContent = ''; el.className = 'estado'; return; }
    el.hidden = false;
    el.textContent = msg;
    el.className = 'estado ' + (kind === 'error' ? 'is-error' : kind === 'loading' ? 'is-loading' : '');
  }

  function leerQuery() {
    const params = new URLSearchParams(location.search);
    const u = (params.get('u') || '').trim();
    // Acepta id num?rico legacy y token alfanum?rico (privado).
    if (u && /^[A-Za-z0-9_-]{1,64}$/.test(u)) state.usuario = u;
    if (VISTA_IPV) {
      state.tab = 'ipv';
      return;
    }
    const hash = (location.hash || '').replace('#', '');
    if (['ipv', 'hoy', 'panel', 'historico', 'finanzas'].includes(hash)) state.tab = hash;
  }

  function aplicarDatos(data) {
    state.data = data;
    window.state = state; // depuración local
    renderFechas();
    renderKpis();
    setTab(state.tab);
    if (performance.mark) performance.mark('visor-listo');
  }

  function iniciarRefrescos() {
    if (state._refrescos) return;
    state._refrescos = true;
    // Mantener la fecha actual viva (por si se deja abierto pasada la medianoche).
    setInterval(() => {
      const el = $('#fecha-actual');
      if (el) el.textContent = formatearFechaActual();
    }, 60000);
    comprobarVersion();
    document.addEventListener('visibilitychange', () => { if (!document.hidden) comprobarVersion(); });
    window.addEventListener('focus', () => comprobarVersion());
    setInterval(comprobarVersion, 5 * 60 * 1000);
    if (!EMBED) registrarSW();
  }

  async function cargar() {
    /* Embebido: si ya hay copia guardada se pinta al instante y recién
       después se consulta la versión publicada (carga rápida + offline). */
    if (EMBED) {
      const cache = leerCacheLocal(state.usuario);
      if (cache && cache.data) {
        state._desdeCache = true;
        aplicarDatos(cache.data);
        setEstado('');
        iniciarRefrescos();
        return;
      }
    }
    try {
      setEstado('Cargando informe…', 'loading');
      const res = await fetchConTiempo(dataUrl(state.usuario), { cache: 'no-store' }, 12000);
      if (!res.ok) throw new Error(`No se encontró el informe "${state.usuario}" (${res.status})`);
      const data = await res.json();
      guardarCacheLocal(state.usuario, data);
      aplicarDatos(data);
      setEstado('');
      iniciarRefrescos();
      cachearEnSW();
    } catch (err) {
      console.error(err);
      $('#kpis').innerHTML = '';
      const ayuda = EMBED
        ? 'Sin conexión y este negocio todavía no tiene copia guardada. Abre el informe una vez con internet para verlo después offline.'
        : `Revisa que exista <code>data/informes-${esc(state.usuario)}.json</code> y abre con un servidor local.`;
      $('#panel').innerHTML = `<div class="empty"><strong>No se pudo cargar el informe</strong><p>${esc(err.message)}</p><p class="mono">${ayuda}</p></div>`;
      setEstado('Sin datos', 'error');
    }
  }

  function registrarSW() {
    if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return;
    const habiaControlador = !!navigator.serviceWorker.controller;
    let recargando = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!habiaControlador || recargando) return;
      recargando = true;
      window.location.reload();
    });
    navigator.serviceWorker.register('sw.js').then((reg) => {
      const pedirActivacion = (worker) => {
        if (worker) worker.postMessage({ type: 'SKIP_WAITING' });
      };
      if (reg.waiting) pedirActivacion(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const nuevo = reg.installing;
        if (!nuevo) return;
        nuevo.addEventListener('statechange', () => {
          if (nuevo.state === 'installed' && navigator.serviceWorker.controller) pedirActivacion(nuevo);
        });
      });
      reg.update().catch(() => {});
      document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    }).catch(() => {});
  }

  async function comprobarVersion() {
    try {
      const res = await fetchConTiempo(versionUrl(), { cache: 'no-store' }, 9000);
      if (!res.ok) return;
      const versiones = await res.json();
      const version = versiones[state.usuario];
      if (!version || !state.data) return;
      if (version === state.data.meta.version) {
        if (state._desdeCache) { state._desdeCache = false; setEstado(''); }
        return;
      }
      const actualizada = await fetchConTiempo(dataUrl(state.usuario, version), { cache: 'no-store' }, 15000);
      if (!actualizada.ok) return;
      const datos = await actualizada.json();
      guardarCacheLocal(state.usuario, datos);
      state.data = datos;
      state.categoría = '';
      renderFechas();
      renderKpis();
      render();
      cachearEnSW();
      if (state._desdeCache) { state._desdeCache = false; setEstado(''); }
    } catch (_) {
      /* sin red: se mantiene la copia guardada y se avisa discretamente */
      if (EMBED && state.data && state._desdeCache) {
        setEstado('Sin conexión · mostrando la última copia guardada', 'info');
      }
    }
  }

  leerQuery();
  bindEstaticos();
  cargar();
})();
