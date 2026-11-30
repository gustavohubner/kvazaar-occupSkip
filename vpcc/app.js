/* Site local dos resultados V-PCC (fase 2).
   Dados: window.VPCC_DATA (data.js). Sem frameworks, sem rede.
   O BD-rate é calculado no navegador (PCHIP cúbico monotônico + Simpson). */
(function () {
'use strict';

var D = window.VPCC_DATA;
if (!D) { document.body.textContent = 'data.js não carregou.'; return; }

var M = D.meta;
var ROWS = D.rows;
var REPS = D.reps;
var SEQS = M.seqs;
var CFGS = M.configs;
var RATES = M.rates;
var BASELINE_OF = M.baselinePairs;
var SVG_NS = 'http://www.w3.org/2000/svg';

var CFG_COLOR = {
  baseline_slow_ra: '#111827', baseline_slow_ai: '#4b5563',
  baseline_fast_ra: '#334155', baseline_fast_ai: '#64748b',
  final_slow_ra: '#dc2626', final_slow_ai: '#ea580c',
  final_fast_ra_d1qp25: '#2563eb', final_fast_ra_skip: '#7c3aed',
  final_fast_ai: '#059669'
};
var FALLBACK = ['#dc2626', '#ea580c', '#2563eb', '#7c3aed', '#059669',
  '#0891b2', '#d97706', '#be123c', '#4f46e5'];
var SHAPES = ['circle', 'square', 'diamond', 'triangle'];
var CFG_MARKER = {
  baseline_fast_ai: 'circle', baseline_fast_ra: 'square',
  baseline_slow_ai: 'diamond', baseline_slow_ra: 'triangle'
};
var RATE_AXES = [
  {id: 'total', key: 'kbps_total', label: 'Total (.vpcc)'},
  {id: 'geom', key: 'kbps_gvd_payload', label: 'GVD (geometria)'},
  {id: 'attr', key: 'kbps_avd_payload', label: 'AVD (atributo)'}
];
var METRICS = [
  {id: 'd1', key: 'd1_psnr', mse: 'd1_mse', label: 'D1', unit: ' dB',
    geomFactor: true},
  {id: 'd2', key: 'd2_psnr', mse: 'd2_mse', label: 'D2', unit: ' dB',
    geomFactor: true},
  {id: 'y', key: 'y_psnr', mse: 'y_mse', label: 'Y', unit: ' dB'},
  {id: 'u', key: 'u_psnr', mse: 'u_mse', label: 'U', unit: ' dB'},
  {id: 'v', key: 'v_psnr', mse: 'v_mse', label: 'V', unit: ' dB'},
  {id: 'pcqm', key: 'pcqm', label: 'PCQM', lower: true, digits: 6}
];
var AXIS_BY_ID = {}, METRIC_BY_ID = {};
RATE_AXES.forEach(function (a) { AXIS_BY_ID[a.id] = a; });
METRICS.forEach(function (m) { METRIC_BY_ID[m.id] = m; });
var FORK_CFGS = CFGS.filter(function (c) { return BASELINE_OF[c]; });

var state = {
  seqs: setOf(SEQS), cfgs: setOf(FORK_CFGS), rates: setOf(RATES),
  rateAxis: 'total', metric: 'd1', labels: true, hidden: {},
  tab: 'rd', bdAgg: 'mean', timeField: 'wall', timeSeq: 'avg',
  repCfg: FORK_CFGS[0] || CFGS[0], repSeq: SEQS[0], repRate: RATES[0],
  cellSort: {col: 'seq', dir: 1}, cellPage: 0, cellSearch: ''
};
var BY_KEY = {};
ROWS.forEach(function (r) {
  BY_KEY[r.seq + '|' + r.cenario + '|' + r.taxa] = r;
});

function setOf(a) { var s = {}; a.forEach(function (v) { s[v] = true; }); return s; }
function keysOf(s) { return Object.keys(s); }
function color(cfg) { return CFG_COLOR[cfg] || FALLBACK[CFGS.indexOf(cfg) % FALLBACK.length]; }
function markerOf(cfg) {
  var base = CFG_MARKER[cfg] ? cfg : (BASELINE_OF[cfg] || cfg);
  return CFG_MARKER[base] || SHAPES[CFGS.indexOf(base) % SHAPES.length];
}
function shortCfg(c) { return c.replace(/^final_/, '').replace(/^baseline_/, 'base '); }
function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function fmt(v, nd) {
  if (v === null || v === undefined || isNaN(v)) return '—';
  return Number(v).toLocaleString('pt-BR', {
    minimumFractionDigits: nd === undefined ? 2 : nd,
    maximumFractionDigits: nd === undefined ? 2 : nd
  });
}
function pct(v, digits) { return (v > 0 ? '+' : '') + fmt(v, digits === undefined ? 2 : digits) + '%'; }
function mean(a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : NaN; }
function activeSeqs() { return SEQS.filter(function (s) { return state.seqs[s]; }); }
function activeRates() { return RATES.filter(function (r) { return state.rates[r]; }); }
function activeCfgs() {
  var out = [];
  FORK_CFGS.forEach(function (c) {
    if (!state.cfgs[c]) return;
    [c, baseOf(c)].forEach(function (x) {
      if (x && !state.hidden[x] && out.indexOf(x) < 0) out.push(x);
    });
  });
  return out.sort(function (a, b) { return CFGS.indexOf(a) - CFGS.indexOf(b); });
}
function rowsFor(cfg, seq) {
  return ROWS.filter(function (r) {
    return r.cenario === cfg && (!seq || r.seq === seq) && state.rates[r.taxa];
  });
}
function baseOf(cfg) { return BASELINE_OF[cfg]; }
function axis() { return AXIS_BY_ID[state.rateAxis]; }
function metric() { return METRIC_BY_ID[state.metric]; }
function compatibleMetrics(axisId) {
  if (axisId === 'geom') return ['d1', 'd2'];
  if (axisId === 'attr') return ['y', 'u', 'v'];
  return METRICS.map(function (m) { return m.id; });
}
function metricLabel(id) { return METRIC_BY_ID[id].label; }

/* --------------------------- utilidades SVG --------------------------- */
function el(tag, attrs, parent) {
  var n = document.createElementNS(SVG_NS, tag);
  for (var k in attrs) if (attrs[k] !== null && attrs[k] !== undefined) {
    n.setAttribute(k, attrs[k]);
  }
  if (parent) parent.appendChild(n);
  return n;
}
function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }
function svgText(parent, x, y, str, cls, anchor) {
  var t = el('text', {x: x, y: y, 'class': cls || ''}, parent);
  if (anchor) t.setAttribute('text-anchor', anchor);
  t.textContent = str;
  return t;
}
function markerNode(shape, cx, cy, r, stroke, parent) {
  var attrs = {fill: '#fff', stroke: stroke, 'stroke-width': 2.2};
  if (shape === 'square') {
    return el('rect', Object.assign({x: cx - r, y: cy - r, width: 2 * r,
      height: 2 * r, rx: 1}, attrs), parent);
  }
  if (shape === 'diamond') {
    return el('polygon', Object.assign({'points':
      [cx + ',' + (cy - r * 1.2), (cx + r) + ',' + cy,
       cx + ',' + (cy + r * 1.2), (cx - r) + ',' + cy].join(' ')}, attrs), parent);
  }
  if (shape === 'triangle') {
    return el('polygon', Object.assign({'points':
      [cx + ',' + (cy - r * 1.2), (cx + r) + ',' + (cy + r * 0.8),
       (cx - r) + ',' + (cy + r * 0.8)].join(' ')}, attrs), parent);
  }
  if (shape === 'cross') {
    return el('path', {d: 'M' + (cx - r) + ',' + (cy - r) + 'L' + (cx + r) + ',' +
      (cy + r) + 'M' + (cx + r) + ',' + (cy - r) + 'L' + (cx - r) + ',' + (cy + r),
      fill: 'none', stroke: stroke, 'stroke-width': 2.6,
      'stroke-linecap': 'round'}, parent);
  }
  return el('circle', Object.assign({cx: cx, cy: cy, r: r}, attrs), parent);
}
function legendMarker(cfg) {
  var c = color(cfg), s = markerOf(cfg);
  if (s === 'square') return '<svg class="shape" width="14" height="14" viewBox="0 0 14 14">' +
    '<rect x="2" y="2" width="10" height="10" rx="1" fill="#fff" stroke="' + c +
    '" stroke-width="2"></rect></svg>';
  if (s === 'diamond') return '<svg class="shape" width="14" height="14" viewBox="0 0 14 14">' +
    '<polygon points="7,1 13,7 7,13 1,7" fill="#fff" stroke="' + c +
    '" stroke-width="2"></polygon></svg>';
  if (s === 'triangle') return '<svg class="shape" width="14" height="14" viewBox="0 0 14 14">' +
    '<polygon points="7,1 13,12 1,12" fill="#fff" stroke="' + c +
    '" stroke-width="2"></polygon></svg>';
  if (s === 'cross') return '<svg class="shape" width="14" height="14" viewBox="0 0 14 14">' +
    '<path d="M2,2L12,12M12,2L2,12" fill="none" stroke="' + c +
    '" stroke-width="2.4" stroke-linecap="round"></path></svg>';
  return '<svg class="shape" width="14" height="14" viewBox="0 0 14 14">' +
    '<circle cx="7" cy="7" r="5.5" fill="#fff" stroke="' + c +
    '" stroke-width="2"></circle></svg>';
}
var tip = document.getElementById('tooltip');
function showTip(html, ev) {
  tip.innerHTML = html;
  tip.style.display = 'block';
  moveTip(ev);
}
function moveTip(ev) {
  var x = ev.clientX + 14, y = ev.clientY + 14;
  var w = tip.offsetWidth, h = tip.offsetHeight;
  if (x + w > window.innerWidth - 8) x = ev.clientX - w - 14;
  if (y + h > window.innerHeight - 8) y = ev.clientY - h - 14;
  tip.style.left = x + 'px'; tip.style.top = y + 'px';
}
function hideTip() { tip.style.display = 'none'; }
function bindTip(node, html) {
  node.addEventListener('mouseenter', function (e) { showTip(html, e); });
  node.addEventListener('mousemove', moveTip);
  node.addEventListener('mouseleave', hideTip);
}

function niceTicks(lo, hi, n) {
  var span = hi - lo;
  if (!(span > 0)) return [lo];
  var raw = span / n;
  var mag = Math.pow(10, Math.floor(Math.log10(raw)));
  var norm = raw / mag;
  var step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag;
  var out = [];
  for (var v = Math.ceil(lo / step) * step; v <= hi + step * 1e-6; v += step) out.push(v);
  return out;
}
function logTicks(lo, hi) {
  var out = [];
  for (var e = Math.floor(Math.log10(lo)) - 1; e <= Math.ceil(Math.log10(hi)) + 1; e++) {
    [1, 2, 5].forEach(function (m) {
      var v = m * Math.pow(10, e);
      if (v >= lo * 0.8 && v <= hi * 1.25) out.push(v);
    });
  }
  return out.sort(function (a, b) { return a - b; });
}

/* ---------------------- PCHIP + Simpson (BD) ---------------------- */
/* Mesmo algoritmo do scipy.interpolate.PchipInterpolator: tangentes
   harmônicas nos pontos internos e fórmula unilateral nas pontas. */
function pchip(xs, ys) {
  var n = xs.length, i;
  var h = [], d = [], m = new Array(n);
  for (i = 0; i < n - 1; i++) { h.push(xs[i + 1] - xs[i]); d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i])); }
  m[0] = ((2 * h[0] + h[1]) * d[0] - h[0] * d[1]) / (h[0] + h[1]);
  m[n - 1] = ((2 * h[n - 2] + h[n - 3]) * d[n - 2] - h[n - 2] * d[n - 3]) /
    (h[n - 2] + h[n - 3]);
  for (i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] > 0) {
      var w1 = 2 * h[i] + h[i - 1], w2 = h[i] + 2 * h[i - 1];
      m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
    } else { m[i] = 0; }
  }
  [0, n - 1].forEach(function (j) {
    var dj = d[j === 0 ? 0 : n - 2];
    if (m[j] * dj <= 0) m[j] = 0;
    else if (Math.abs(d[j === 0 ? 0 : n - 2]) > Math.abs(d[j === 0 ? 1 : n - 3]) &&
             Math.abs(m[j]) > 3 * Math.abs(dj)) m[j] = 3 * dj;
  });
  return function (x) {
    var k = 0;
    while (k < n - 2 && x > xs[k + 1]) k++;
    var t = (x - xs[k]) / h[k];
    var t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[k] + (t3 - 2 * t2 + t) * h[k] * m[k] +
      (-2 * t3 + 3 * t2) * ys[k + 1] + (t3 - t2) * h[k] * m[k + 1];
  };
}
function bdRate(anchor, test, rateKey, met) {
  if (anchor.length < 2 || test.length < 2) return null;
  function prep(rs) {
    var pts = rs.map(function (r) {
      var q = Number(r[met.key]);
      return {y: met.lower ? -q : q, x: Math.log10(Number(r[rateKey]))};
    }).filter(function (p) { return isFinite(p.x) && isFinite(p.y); });
    pts.sort(function (a, b) { return a.y - b.y; });
    var dedup = [];
    pts.forEach(function (p) {
      if (dedup.length && Math.abs(p.y - dedup[dedup.length - 1].y) < 1e-12) {
        dedup[dedup.length - 1].x = (dedup[dedup.length - 1].x + p.x) / 2;
      } else { dedup.push({y: p.y, x: p.x}); }
    });
    if (dedup.length < 2) return null;
    return {ys: dedup.map(function (p) { return p.y; }),
            xs: dedup.map(function (p) { return p.x; }),
            f: pchip(dedup.map(function (p) { return p.y; }),
                     dedup.map(function (p) { return p.x; }))};
  }
  var A = prep(anchor), T = prep(test);
  if (!A || !T) return null;
  var lo = Math.max(A.ys[0], T.ys[0]);
  var hi = Math.min(A.ys[A.ys.length - 1], T.ys[T.ys.length - 1]);
  if (!(hi > lo)) return null;
  var n = 1000, h = (hi - lo) / n, sum = 0;
  for (var i = 0; i <= n; i++) {
    var y = lo + i * h;
    var diff = T.f(y) - A.f(y);
    sum += (i === 0 || i === n ? 1 : (i % 2 ? 4 : 2)) * diff;
  }
  return (Math.pow(10, (sum * h / 3) / (hi - lo)) - 1) * 100;
}
function bdFor(cfg, seq, rateKey, met) {
  var base = baseOf(cfg);
  if (!base) return null;
  var a = rowsFor(base, seq).filter(function (r) { return RATES.indexOf(r.taxa) >= 0; });
  var t = rowsFor(cfg, seq).filter(function (r) { return RATES.indexOf(r.taxa) >= 0; });
  if (!seq && (!a.length || !t.length)) return null;
  // Quando agregamosSequências, juntamos os 5 pontos de cada sequência.
  var seqs = seq ? [seq] : activeSeqs();
  var pa = [], pt = [];
  seqs.forEach(function (s) {
    var ar = rowsFor(base, s), tr = rowsFor(cfg, s);
    if (ar.length === 5 && tr.length === 5) {
      ar.forEach(function (r) { pa.push(r); });
      tr.forEach(function (r) { pt.push(r); });
    }
  });
  if (pa.length < 5) return null;
  return bdRate(pa, pt, rateKey, met);
}

/* --------------------------- controles --------------------------- */
function makeSeg(id, items, field, labelFn) {
  var box = document.getElementById(id);
  clear(box);
  items.forEach(function (v) {
    var b = document.createElement('button');
    b.textContent = labelFn(v);
    b.dataset.value = v;
    b.addEventListener('click', function () {
      state[field] = v;
      if (field === 'rateAxis') {
        var allowed = compatibleMetrics(v);
        if (allowed.indexOf(state.metric) < 0) state.metric = allowed[0];
        makeSeg('seg-metric', allowed, 'metric', metricLabel);
      }
      syncSeg(id); render();
    });
    box.appendChild(b);
  });
  syncSeg(id);
}
function syncSeg(id) {
  var box = document.getElementById(id);
  var field = id === 'seg-rate' ? 'rateAxis' : id === 'seg-metric' ? 'metric' : 'timeField';
  Array.prototype.forEach.call(box.children, function (b) {
    b.classList.toggle('on', b.dataset.value === state[field]);
  });
}
function makeChips(id, items, field, colored) {
  var box = document.getElementById(id);
  clear(box);
  items.forEach(function (v) {
    var b = document.createElement('button');
    b.className = 'chip' + (state[field][v] ? ' on' : '');
    b.dataset.v = v;
    b.textContent = field === 'cfgs' ? shortCfg(v) : v;
    if (colored && field === 'cfgs') b.style.borderLeftColor = color(v);
    b.addEventListener('click', function () {
      state[field][v] = !state[field][v];
      state.cellPage = 0;
      syncChips(id, field); render();
    });
    box.appendChild(b);
  });
  var count = document.getElementById(id.replace('-chips', '-count'));
  if (count) count.textContent = '(' + keysOf(state[field]).length + '/' + items.length + ')';
}
function syncChips(id, field) {
  Array.prototype.forEach.call(document.getElementById(id).children, function (b) {
    b.classList.toggle('on', !!state[field][b.dataset.v]);
  });
}
function setAllChips(id, field, values) {
  state[field] = setOf(values);
  refreshChips(); render();
}
function switchTab(tab) {
  state.tab = tab;
  Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) {
    b.classList.toggle('active', b.dataset.tab === tab);
  });
  Array.prototype.forEach.call(document.querySelectorAll('.panel'), function (p) {
    p.classList.toggle('active', p.id === 'panel-' + tab);
  });
  render();
}
function refreshChips() {
  makeChips('seq-chips', SEQS, 'seqs', false);
  makeChips('cfg-chips', FORK_CFGS, 'cfgs', true);
  makeChips('rate-chips', RATES, 'rates', false);
  document.getElementById('seq-count').textContent = '(' + activeSeqs().length + '/' + SEQS.length + ')';
  document.getElementById('cfg-count').textContent = '(' + keysOf(state.cfgs).length + '/' + FORK_CFGS.length + ')';
  document.getElementById('rate-count').textContent = '(' + activeRates().length + '/' + RATES.length + ')';
}
function fillSelect(sel, values, selected, labelFn) {
  clear(sel);
  values.forEach(function (v) {
    var o = document.createElement('option');
    o.value = v; o.textContent = labelFn ? labelFn(v) : v;
    o.selected = v === selected;
    sel.appendChild(o);
  });
}
function initControls() {
  document.getElementById('subtitle').textContent =
    M.title + ' — ' + SEQS.length + ' sequências × ' + CFGS.length + ' configs × ' +
    RATES.length + ' taxas, ' + M.frames + ' quadros a ' + M.fps + ' fps';
  document.getElementById('badge-cells').textContent = ROWS.length + ' células';
  document.getElementById('badge-frames').textContent = M.frames + ' frames / ' + M.fps + ' fps';
  document.getElementById('rd-labels').checked = state.labels;
  document.getElementById('rd-labels').addEventListener('change', function () {
    state.labels = this.checked; renderRD();
  });
  document.getElementById('bd-agg').addEventListener('change', function () {
    state.bdAgg = this.value; renderBD();
  });
  refreshChips();
  document.getElementById('seq-all').onclick = function () { setAllChips('seq-chips', 'seqs', SEQS); };
  document.getElementById('seq-none').onclick = function () { setAllChips('seq-chips', 'seqs', []); };
  document.getElementById('cfg-all').onclick = function () { setAllChips('cfg-chips', 'cfgs', FORK_CFGS); };
  document.getElementById('cfg-none').onclick = function () { setAllChips('cfg-chips', 'cfgs', []); };
  document.getElementById('rate-all').onclick = function () { setAllChips('rate-chips', 'rates', RATES); };
  document.getElementById('rate-none').onclick = function () { setAllChips('rate-chips', 'rates', []); };
  document.getElementById('reset-all').onclick = function () {
    state.seqs = setOf(SEQS); state.cfgs = setOf(FORK_CFGS); state.rates = setOf(RATES);
    state.hidden = {}; state.cellPage = 0;
    refreshChips(); render();
  };
  makeSeg('seg-rate', RATE_AXES.map(function (a) { return a.id; }), 'rateAxis',
    function (id) { return AXIS_BY_ID[id].label; });
  makeSeg('seg-metric', compatibleMetrics(state.rateAxis), 'metric', metricLabel);
  makeSeg('seg-time-field', ['wall', 'user'], 'timeField', function (v) { return v === 'wall' ? 'wall' : 'user'; });
  Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) {
    b.addEventListener('click', function () { switchTab(b.dataset.tab); });
  });
  fillSelect(document.getElementById('time-seq'), ['avg'].concat(SEQS), 'avg');
  document.getElementById('time-seq').addEventListener('change', function () {
    state.timeSeq = this.value; renderTime();
  });
  fillSelect(document.getElementById('rep-cfg'), CFGS, state.repCfg, shortCfg);
  fillSelect(document.getElementById('rep-seq'), SEQS, state.repSeq);
  fillSelect(document.getElementById('rep-rate'), RATES, state.repRate);
  ['rep-cfg', 'rep-seq', 'rep-rate'].forEach(function (id) {
    document.getElementById(id).addEventListener('change', function () {
      state.repCfg = document.getElementById('rep-cfg').value;
      state.repSeq = document.getElementById('rep-seq').value;
      state.repRate = document.getElementById('rep-rate').value;
      renderReps();
    });
  });
  document.getElementById('cell-search').addEventListener('input', function () {
    state.cellSearch = this.value.toLowerCase(); state.cellPage = 0; renderCells();
  });
  document.getElementById('cell-page-size').addEventListener('change', function () {
    state.cellPage = 0; renderCells();
  });
  document.getElementById('cells-prev').onclick = function () {
    state.cellPage = Math.max(0, state.cellPage - 1); renderCells();
  };
  document.getElementById('cells-next').onclick = function () {
    state.cellPage++; renderCells();
  };
  document.getElementById('bd-export').onclick = exportBD;
  document.getElementById('cells-export').onclick = exportCells;
  document.getElementById('about-content').innerHTML = aboutHTML();
}

/* ------------------------------- RD ------------------------------- */
function ssePSNR(rows, met) {
  var vals = rows.map(function (r) { return Number(r[met.mse]); }).filter(isFinite);
  if (!vals.length) return NaN;
  var mse = mean(vals);
  if (met.geomFactor) return 10 * Math.log10(3 * 1023 * 1023 / mse);
  return -10 * Math.log10(mse);
}
function aggQuality(rows, met) {
  if (met.mse) return ssePSNR(rows, met);
  return mean(rows.map(function (r) { return Number(r[met.key]); }).filter(isFinite));
}
function renderRD() {
  var met = metric(), ax = axis();
  document.getElementById('rd-hint').textContent =
    met.label + ' × ' + ax.label + ' — pontos agregados por SSE/MSE sobre as sequências ativas.';
  var cfgs = activeCfgs(), seqs = activeSeqs();
  var svg = document.getElementById('rd-svg');
  clear(svg);
  if (!cfgs.length || !seqs.length || !activeRates().length) {
    svgText(svg, 490, 280, 'Selecione ao menos uma sequência, configuração e taxa.', 'axis-label', 'middle');
    document.getElementById('rd-legend').innerHTML = '';
    renderRDTables(); return;
  }
  var W = 980, H = 560, ml = 80, mr = 30, mt = 26, mb = 66;
  var pw = W - ml - mr, ph = H - mt - mb;
  var pts = [];
  cfgs.forEach(function (c) {
    seqs.forEach(function (s) {
      activeRates().forEach(function (r) {
        var cell = BY_KEY[s + '|' + c + '|' + r];
        if (cell && isFinite(cell[ax.key])) pts.push({x: cell[ax.key], y: cell[met.key]});
      });
    });
  });
  var xs = pts.map(function (p) { return p.x; }).filter(function (x) { return x > 0; });
  var ys = pts.map(function (p) { return p.y; });
  var x0 = Math.log10(Math.min.apply(null, xs)) - 0.04;
  var x1 = Math.log10(Math.max.apply(null, xs)) + 0.04;
  var y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
  if (met.lower) { var tmp = y0; y0 = -y1; y1 = -tmp; }
  var pad = (y1 - y0) * 0.07 || 1; y0 -= pad; y1 += pad;
  var X = function (v) { return ml + (Math.log10(v) - x0) / (x1 - x0) * pw; };
  var Y = function (v) {
    var q = met.lower ? -v : v;
    return mt + (y1 - q) / (y1 - y0) * ph;
  };
  var xt = logTicks(Math.pow(10, x0), Math.pow(10, x1));
  xt.forEach(function (v) {
    var px = X(v);
    el('line', {x1: px, y1: mt, x2: px, y2: mt + ph, 'class': 'grid'}, svg);
    svgText(svg, px, mt + ph + 20, v >= 1000 ? (v / 1000) + 'k' : String(v), 'tick-text', 'middle');
  });
  svgText(svg, ml + pw / 2, H - 16, ax.label + ' (kbps, escala log)', 'axis-label', 'middle');
  var yt = niceTicks(y0, y1, 6);
  yt.forEach(function (v) {
    var py = Y(met.lower ? -v : v);
    if (py < mt - 1 || py > mt + ph + 1) return;
    el('line', {x1: ml, y1: py, x2: ml + pw, y2: py, 'class': 'grid'}, svg);
    svgText(svg, ml - 10, py + 4, fmt(met.lower ? -v : v, met.lower ? 4 : 1), 'tick-text', 'end');
  });
  svgText(svg, 18, mt + ph / 2, met.label + (met.unit || ''), 'axis-label', 'middle')
    .setAttribute('transform', 'rotate(-90 18 ' + (mt + ph / 2) + ')');
  el('rect', {x: ml, y: mt, width: pw, height: ph, fill: 'none',
    stroke: '#cfd4da', 'stroke-width': 1}, svg);
  cfgs.forEach(function (c) {
    var ratePts = [];
    activeRates().forEach(function (r) {
      var cells = seqs.map(function (s) { return BY_KEY[s + '|' + c + '|' + r]; })
        .filter(function (x) { return x && isFinite(x[ax.key]) && isFinite(x[met.key]); });
      if (!cells.length) return;
      ratePts.push({rate: r, x: mean(cells.map(function (x) { return x[ax.key]; })),
                    y: aggQuality(cells, met), n: cells.length});
    });
    if (ratePts.length < 2) return;
    var d = ratePts.map(function (p, i) {
      return (i ? 'L' : 'M') + X(p.x).toFixed(1) + ',' + Y(p.y).toFixed(1);
    }).join(' ');
    el('path', {d: d, fill: 'none', stroke: color(c), 'stroke-width': 2.4,
      'stroke-dasharray': BASELINE_OF[c] ? '7 4' : 'none',
      'stroke-linejoin': 'round'}, svg);
    ratePts.forEach(function (p) {
      var cx = X(p.x), cy = Y(p.y);
      var dot = markerNode(markerOf(c), cx, cy, 5.2, color(c), svg);
      bindTip(dot, '<div class="tt-title">' + esc(shortCfg(c)) + ' · ' + esc(met.label) +
        '</div>' + esc(p.rate) + ' — ' + fmt(p.x, 1) + ' kbps<br>' +
        fmt(p.y, met.lower ? 5 : 3) + met.unit + '<br>' + p.n + ' sequências');
      if (state.labels) {
        svgText(svg, cx + 8, cy - 8, p.rate, 'point-label');
      }
    });
  });
  var legend = document.getElementById('rd-legend');
  clear(legend);
  cfgs.forEach(function (c) {
    var b = document.createElement('button');
    b.innerHTML = legendMarker(c) + ' ' +
      esc(shortCfg(c)) + (!BASELINE_OF[c] ? ' (baseline)' : '');
    b.onclick = function () { state.hidden[c] = !state.hidden[c]; syncChips('cfg-chips', 'cfgs'); render(); };
    legend.appendChild(b);
  });
  renderRDTables();
}
function renderRDTables() {
  var met = metric(), ax = axis(), seqs = activeSeqs(), rates = activeRates();
  var ptable = document.getElementById('rd-points-table');
  var dtable = document.getElementById('rd-delta-table');
  var head = '<thead><tr><th>config</th>' + rates.map(function (r) {
    return '<th class="num">' + r + '</th>'; }).join('') + '</tr></thead>';
  var body = '<tbody>';
  activeCfgs().forEach(function (c) {
    body += '<tr' + (BASELINE_OF[c] ? ' class="base-row"' : '') + '><td>' + esc(shortCfg(c)) + '</td>';
    rates.forEach(function (r) {
      var cells = seqs.map(function (s) { return BY_KEY[s + '|' + c + '|' + r]; })
        .filter(function (x) { return x && isFinite(x[ax.key]); });
      body += '<td class="num">' + (cells.length ? fmt(mean(cells.map(function (x) { return x[ax.key]; })), 0) : '—') + '</td>';
    });
    body += '</tr>';
  });
  ptable.innerHTML = head + body + '</tbody>';
  body = '<thead><tr><th>taxa</th>' + FORK_CFGS.filter(function (c) { return activeCfgs().indexOf(c) >= 0; })
    .map(function (c) { return '<th class="num">' + esc(shortCfg(c)) + '</th>'; }).join('') + '</tr></thead><tbody>';
  var forks = FORK_CFGS.filter(function (c) { return activeCfgs().indexOf(c) >= 0; });
  rates.forEach(function (r) {
    body += '<tr><td>' + r + '</td>';
    forks.forEach(function (c) {
      var b = baseOf(c), ac = [], bc = [], qa = [], qb = [];
      seqs.forEach(function (s) {
        var A = BY_KEY[s + '|' + b + '|' + r], T = BY_KEY[s + '|' + c + '|' + r];
        if (A && T) { ac.push(A[ax.key]); bc.push(T[ax.key]); qa.push(A); qb.push(T); }
      });
      if (!ac.length) { body += '<td class="num">—</td>'; return; }
      var dr = 100 * (mean(bc) / mean(ac) - 1);
      var dq = aggQuality(qb, met) - aggQuality(qa, met);
      body += '<td class="num">' + pct(dr, 1) + ' / ' +
        (dq > 0 ? '+' : '') + fmt(dq, met.lower ? 5 : 3) + '</td>';
    });
    body += '</tr>';
  });
  dtable.innerHTML = body + '</tbody>';
}

/* -------------------------------- BD -------------------------------- */
function renderBD() {
  var met = metric(), ax = axis();
  document.getElementById('bd-hint').textContent =
    'PCHIP cúbico monotônico + Simpson, 1000 intervalos, sobre os domínios de qualidade sobrepostos. ' +
    'Âncora: ' + (state.bdAgg === 'mean' ? 'média das 5 sequências (BD por sequência, depois média)' : 'cada sequência');
  document.getElementById('bd-title').textContent =
    'BD ' + met.label + ' — taxa ' + ax.label;
  var svg = document.getElementById('bd-svg');
  clear(svg);
  var groups = state.bdAgg === 'mean' ? ['média'] : activeSeqs();
  var vals = {};
  groups.forEach(function (g) {
    vals[g] = {};
    FORK_CFGS.forEach(function (c) {
      if (!state.cfgs[c]) return;
      vals[g][c] = bdFor(c, state.bdAgg === 'mean' ? null : g, ax.key, met);
    });
  });
  var all = [];
  groups.forEach(function (g) { FORK_CFGS.forEach(function (c) {
    if (vals[g][c] !== null && vals[g][c] !== undefined) all.push(vals[g][c]);
  }); });
  var W = 980, H = 420, ml = 60, mr = 24, mt = 24, mb = 80;
  var pw = W - ml - mr, ph = H - mt - mb;
  if (!all.length) {
    svgText(svg, 490, 210, 'Sem pares suficientes para calcular BD com os filtros atuais.', 'axis-label', 'middle');
  } else {
    var vmin = Math.min(0, Math.min.apply(null, all)), vmax = Math.max(0, Math.max.apply(null, all));
    var pad = (vmax - vmin) * 0.1 || 1; vmin -= pad; vmax += pad;
    var Y = function (v) { return mt + (vmax - v) / (vmax - vmin) * ph; };
    niceTicks(vmin, vmax, 6).forEach(function (v) {
      var py = Y(v);
      if (py < mt || py > mt + ph) return;
      el('line', {x1: ml, y1: py, x2: ml + pw, y2: py,
        'class': v === 0 ? 'zero' : 'grid'}, svg);
      svgText(svg, ml - 8, py + 4, fmt(v, 1) + '%', 'tick-text', 'end');
    });
    svgText(svg, 16, mt + ph / 2, 'BD-rate (%)', 'axis-label', 'middle')
      .setAttribute('transform', 'rotate(-90 16 ' + (mt + ph / 2) + ')');
    var cfgs2 = FORK_CFGS.filter(function (c) { return state.cfgs[c]; });
    var gw = pw / groups.length, bw = Math.min(38, (gw - 16) / cfgs2.length);
    groups.forEach(function (g, gi) {
      var gx = ml + gi * gw;
      cfgs2.forEach(function (c, ci) {
        var v = vals[g][c];
        if (v === null || v === undefined) return;
        var x = gx + gw / 2 - (cfgs2.length * bw) / 2 + ci * bw;
        var y0 = Y(0), y1 = Y(v);
        var rect = el('rect', {x: x + 1, y: Math.min(y0, y1), width: bw - 2,
          height: Math.max(1, Math.abs(y0 - y1)), fill: color(c), rx: 2}, svg);
        bindTip(rect, '<div class="tt-title">' + esc(shortCfg(c)) + '</div>' +
          (g === 'média' ? 'média das sequências' : esc(g)) + '<br>BD ' +
          esc(met.label) + ': <b>' + pct(v, 2) + '</b>');
        svgText(svg, x + bw / 2, y1 + (v >= 0 ? -6 : 16), pct(v, 1), 'tick-text', 'middle');
      });
      svgText(svg, gx + gw / 2, mt + ph + 20, esc(g), 'axis-label', 'middle');
      svgText(svg, gx + gw / 2, mt + ph + 38,
        groups.length > 1 ? 'por sequência' : 'BD por sequência → média', 'tick-text', 'middle');
    });
  }
  var legend = document.getElementById('bd-legend');
  clear(legend);
  FORK_CFGS.filter(function (c) { return state.cfgs[c]; }).forEach(function (c) {
    var b = document.createElement('button');
    b.innerHTML = legendMarker(c) + ' ' +
      esc(shortCfg(c)) + ' <span class="hint">← ' + esc(shortCfg(baseOf(c))) + '</span>';
    legend.appendChild(b);
  });
  var table = document.getElementById('bd-table');
  var h = '<thead><tr><th>configuração</th><th>baseline</th><th class="num">BD-rate (%)</th></tr></thead><tbody>';
  FORK_CFGS.forEach(function (c) {
    if (!state.cfgs[c]) return;
    var vs = activeSeqs().map(function (s) { return bdFor(c, s, ax.key, met); })
      .filter(function (v) { return v !== null; });
    var v = mean(vs);
    h += '<tr><td>' + esc(shortCfg(c)) + '</td><td>' + esc(shortCfg(baseOf(c))) +
      '</td><td class="num ' + (v < -0.005 ? 'good' : v > 0.005 ? 'bad' : '') + '">' +
      (isFinite(v) ? pct(v, 3) : '—') + '</td></tr>';
  });
  table.innerHTML = h + '</tbody>';
  renderBDAll();
}
function renderBDAll() {
  var combos = [];
  RATE_AXES.forEach(function (a) {
    METRICS.forEach(function (m) {
      if (compatibleMetrics(a.id).indexOf(m.id) < 0) return;
      combos.push({axis: a, met: m,
        key: a.id + ':' + m.id,
        requested: (a.id === 'geom' && (m.id === 'd1' || m.id === 'd2')) ||
                   (a.id === 'attr' && (m.id === 'y' || m.id === 'u' || m.id === 'v')) ||
                   (a.id === 'total')});
    });
  });
  var h = '<thead><tr><th>config</th>' + combos.map(function (c) {
    return '<th class="num"' + (c.requested ? ' style="color:#2563eb"' : '') + '>' +
      c.axis.id + ':' + c.met.id + '</th>';
  }).join('') + '</tr></thead><tbody>';
  FORK_CFGS.forEach(function (cfg) {
    if (!state.cfgs[cfg]) return;
    h += '<tr><td>' + esc(shortCfg(cfg)) + '</td>';
    combos.forEach(function (c) {
      var vs = activeSeqs().map(function (s) { return bdFor(cfg, s, c.axis.key, c.met); })
        .filter(function (v) { return v !== null; });
      var v = mean(vs);
      h += '<td class="num">' + (isFinite(v) ? fmt(v, 2) : '—') + '</td>';
    });
    h += '</tr>';
  });
  document.getElementById('bd-all-table').innerHTML = h + '</tbody>';
}
function downloadCSV(name, header, lines) {
  var blob = new Blob(['\ufeff' + [header].concat(lines).join('\r\n') + '\r\n'],
    {type: 'text/csv;charset=utf-8;'});
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  URL.revokeObjectURL(a.href);
}
function exportBD() {
  var header = ['seq', 'config', 'baseline', 'rateScheme', 'metric', 'bd_rate_pct'];
  var lines = [];
  FORK_CFGS.forEach(function (cfg) {
    if (!state.cfgs[cfg]) return;
    RATE_AXES.forEach(function (a) {
      METRICS.forEach(function (m) {
        activeSeqs().forEach(function (s) {
          var v = bdFor(cfg, s, a.key, m);
          if (v !== null) lines.push([s, cfg, baseOf(cfg), a.id, m.id, v.toFixed(4)].join(','));
        });
        var vs = activeSeqs().map(function (s) { return bdFor(cfg, s, a.key, m); })
          .filter(function (v) { return v !== null; });
        if (vs.length) lines.push(['media', cfg, baseOf(cfg), a.id, m.id,
          mean(vs).toFixed(4)].join(','));
      });
    });
  });
  downloadCSV('vpcc_bd_runtime.csv', header.join(','), lines);
}

/* ------------------------------ Tempos ------------------------------ */
function repStats(cfg, seq, rate) {
  var rs = REPS[seq + '|' + cfg + '|' + rate] || [];
  var w = rs.map(function (r) { return r[state.timeField]; }).filter(isFinite);
  if (!w.length) return null;
  var sorted = w.slice().sort(function (a, b) { return a - b; });
  return {n: w.length, mean: mean(w), min: sorted[0], max: sorted[sorted.length - 1],
    median: sorted[Math.floor(sorted.length / 2)], reps: rs};
}
function renderTime() {
  var field = state.timeField;
  document.getElementById('time-hint').textContent =
    'Média de ' + field + ' das ' + (state.timeSeq === 'avg' ? '5 sequências' : state.timeSeq) +
    ' — 10 repetições por célula. Tempo em segundos.';
  var svg = document.getElementById('time-svg');
  clear(svg);
  var cfgs = activeCfgs(), seqs = activeSeqs(), rates = activeRates();
  var W = 980, H = 420, ml = 76, mr = 24, mt = 24, mb = 64;
  var pw = W - ml - mr, ph = H - mt - mb;
  var series = cfgs.map(function (c) {
    return {cfg: c, pts: rates.map(function (r) {
      var ss = seqs.filter(function (s) { return repStats(c, s, r); });
      return {rate: r, v: mean(ss.map(function (s) { return repStats(c, s, r).mean; }))};
    })};
  }).filter(function (s) { return s.pts.some(function (p) { return isFinite(p.v); }); });
  var vals = [];
  series.forEach(function (s) { s.pts.forEach(function (p) { if (isFinite(p.v)) vals.push(p.v); }); });
  if (!vals.length) {
    svgText(svg, 490, 200, 'Sem tempos para os filtros atuais.', 'axis-label', 'middle');
  } else {
    var ymax = Math.max.apply(null, vals) * 1.08, ymin = 0;
    var Y = function (v) { return mt + (ymax - v) / (ymax - ymin) * ph; };
    var X = function (i) { return ml + (rates.length === 1 ? pw / 2 : i / (rates.length - 1) * pw); };
    niceTicks(0, ymax, 6).forEach(function (v) {
      var py = Y(v);
      el('line', {x1: ml, y1: py, x2: ml + pw, y2: py, 'class': 'grid'}, svg);
      svgText(svg, ml - 8, py + 4, fmt(v, 0), 'tick-text', 'end');
    });
    svgText(svg, 16, mt + ph / 2, field + ' (s)', 'axis-label', 'middle')
      .setAttribute('transform', 'rotate(-90 16 ' + (mt + ph / 2) + ')');
    rates.forEach(function (r, i) {
      svgText(svg, X(i), mt + ph + 20, r, 'axis-label', 'middle');
    });
    series.forEach(function (s) {
      var d = s.pts.map(function (p, i) { return (i ? 'L' : 'M') + X(i).toFixed(1) + ',' + Y(p.v).toFixed(1); }).join(' ');
      el('path', {d: d, fill: 'none', stroke: color(s.cfg), 'stroke-width': 2.3,
        'stroke-dasharray': BASELINE_OF[s.cfg] ? '7 4' : 'none'}, svg);
      s.pts.forEach(function (p, i) {
        var dot = markerNode(markerOf(s.cfg), X(i), Y(p.v), 5, color(s.cfg), svg);
        bindTip(dot, '<div class="tt-title">' + esc(shortCfg(s.cfg)) + '</div>' +
          esc(p.rate) + ' — ' + fmt(p.v, 2) + ' s de ' + field);
      });
    });
  }
  var legend = document.getElementById('time-legend');
  clear(legend);
  cfgs.forEach(function (c) {
    var b = document.createElement('button');
    b.innerHTML = legendMarker(c) + ' ' + esc(shortCfg(c));
    legend.appendChild(b);
  });
  var t = '<thead><tr><th>sequência</th><th>config</th><th class="num">' + field +
    ' (s)</th><th class="num">Δ vs baseline</th></tr></thead><tbody>';
  seqs.forEach(function (s) {
    FORK_CFGS.filter(function (c) { return state.cfgs[c]; }).forEach(function (c) {
      var v = mean(rates.map(function (r) {
        var st = repStats(c, s, r); return st ? st.mean : NaN; }).filter(isFinite));
      var b = mean(rates.map(function (r) {
        var st = repStats(baseOf(c), s, r); return st ? st.mean : NaN; }).filter(isFinite));
      var d = isFinite(v) && isFinite(b) ? 100 * (v / b - 1) : NaN;
      t += '<tr><td>' + esc(s) + '</td><td>' + esc(shortCfg(c)) + '</td><td class="num">' +
        fmt(v, 1) + '</td><td class="num ' + (d < -0.05 ? 'good' : d > 0.05 ? 'bad' : '') + '">' +
        (isFinite(d) ? pct(d, 2) : '—') + '</td></tr>';
    });
  });
  document.getElementById('time-delta-table').innerHTML = t + '</tbody>';
  renderReps();
}
function renderReps() {
  var svg = document.getElementById('rep-svg');
  clear(svg);
  var st = repStats(state.repCfg, state.repSeq, state.repRate);
  var stats = document.getElementById('rep-stats');
  if (!st) {
    svgText(svg, 280, 140, 'Sem repetições para esta célula.', 'axis-label', 'middle');
    stats.innerHTML = ''; return;
  }
  var W = 560, H = 280, ml = 56, mr = 16, mt = 22, mb = 50;
  var pw = W - ml - mr, ph = H - mt - mb;
  var ymax = st.max * 1.12;
  var Y = function (v) { return mt + (1 - v / ymax) * ph; };
  niceTicks(0, ymax, 5).forEach(function (v) {
    var py = Y(v);
    el('line', {x1: ml, y1: py, x2: ml + pw, y2: py, 'class': 'grid'}, svg);
    svgText(svg, ml - 8, py + 4, fmt(v, 0), 'tick-text', 'end');
  });
  svgText(svg, 16, mt + ph / 2, state.timeField + ' (s)', 'axis-label', 'middle')
    .setAttribute('transform', 'rotate(-90 16 ' + (mt + ph / 2) + ')');
  var bw = pw / st.n;
  st.reps.forEach(function (r, i) {
    var v = r[state.timeField], x = ml + i * bw + bw * 0.15;
    var rect = el('rect', {x: x, y: Y(v), width: bw * 0.7, height: Y(0) - Y(v),
      fill: color(state.repCfg), rx: 2}, svg);
    bindTip(rect, '<div class="tt-title">rep' + String(r.rep).padStart(2, '0') + '</div>' +
      esc(r.node) + '<br>' + state.timeField + ': ' + fmt(v, 2) + ' s');
    svgText(svg, x + bw * 0.35, mt + ph + 18, String(i + 1), 'tick-text', 'middle');
  });
  el('line', {x1: ml, y1: Y(st.mean), x2: ml + pw, y2: Y(st.mean), 'class': 'zero'}, svg);
  svgText(svg, ml + pw - 4, Y(st.mean) - 6, 'média ' + fmt(st.mean, 1) + ' s', 'axis-label', 'end');
  stats.innerHTML = '<tbody>' +
    [['célula', state.repSeq + ' / ' + shortCfg(state.repCfg) + ' / ' + state.repRate],
     ['repetições', st.n], ['média', fmt(st.mean, 3) + ' s'],
     ['mediana', fmt(st.median, 3) + ' s'], ['mínimo', fmt(st.min, 3) + ' s'],
     ['máximo', fmt(st.max, 3) + ' s'],
     ['desvio', pct(100 * (st.max - st.min) / st.mean, 2) + ' (max−min)/média']
    ].map(function (r) { return '<tr><td>' + esc(r[0]) + '</td><td class="num">' + esc(r[1]) + '</td></tr>'; }).join('') +
    '</tbody>';
}

/* ------------------------------ Tabelas ------------------------------ */
var CELL_COLS = [
  ['seq', 'sequência'], ['cenario', 'config'], ['taxa', 'taxa'],
  ['kbps_total', 'kbps total'], ['kbps_gvd_payload', 'kbps GVD'],
  ['kbps_avd_payload', 'kbps AVD'], ['kbps_ovd', 'kbps OVD'],
  ['d1_psnr', 'D1'], ['d2_psnr', 'D2'], ['y_psnr', 'Y'], ['u_psnr', 'U'],
  ['v_psnr', 'V'], ['pcqm', 'PCQM'], ['mean_wall_10rep', 'wall (s)']
];
function filteredCells() {
  var q = state.cellSearch, shown = activeCfgs();
  return ROWS.filter(function (r) {
    return state.seqs[r.seq] && shown.indexOf(r.cenario) >= 0 && state.rates[r.taxa] &&
      (!q || (r.seq + ' ' + r.cenario + ' ' + r.taxa).toLowerCase().indexOf(q) >= 0);
  }).sort(function (a, b) {
    var c = state.cellSort, x = a[c.col], y = b[c.col];
    if (typeof x === 'string') return c.dir * x.localeCompare(y);
    return c.dir * (x - y);
  });
}
function renderCells() {
  var rs = filteredCells();
  var size = Number(document.getElementById('cell-page-size').value);
  var pages = Math.max(1, Math.ceil(rs.length / size));
  state.cellPage = Math.min(state.cellPage, pages - 1);
  var slice = rs.slice(state.cellPage * size, (state.cellPage + 1) * size);
  var h = '<thead><tr>' + CELL_COLS.map(function (c) {
    return '<th class="num' + (state.cellSort.col === c[0] ? ' selected' : '') + '" data-col="' +
      c[0] + '">' + c[1] + (state.cellSort.col === c[0] ? (state.cellSort.dir > 0 ? ' ↑' : ' ↓') : '') +
      '</th>';
  }).join('') + '</tr></thead><tbody>';
  slice.forEach(function (r) {
    h += '<tr' + (BASELINE_OF[r.cenario] ? ' class="base-row"' : '') + '>';
    CELL_COLS.forEach(function (c) {
      var v = r[c[0]], digits = c[0] === 'pcqm' ? 6 : (typeof v === 'string' ? 0 : 2);
      h += '<td class="num">' + (typeof v === 'string' ? esc(shortCfg(v)) : fmt(v, digits)) + '</td>';
    });
    h += '</tr>';
  });
  var table = document.getElementById('cells-table');
  table.innerHTML = h + '</tbody>';
  Array.prototype.forEach.call(table.querySelectorAll('th[data-col]'), function (th) {
    th.style.cursor = 'pointer';
    th.onclick = function () {
      var col = th.dataset.col;
      if (state.cellSort.col === col) state.cellSort.dir *= -1;
      else state.cellSort = {col: col, dir: 1};
      renderCells();
    };
  });
  document.getElementById('cells-page-info').textContent =
    (rs.length ? state.cellPage * size + 1 : 0) + '–' + Math.min((state.cellPage + 1) * size, rs.length) +
    ' de ' + rs.length;
}
function exportCells() {
  var header = CELL_COLS.map(function (c) { return c[0]; });
  downloadCSV('vpcc_cells.csv', header.join(','),
    filteredCells().map(function (r) { return header.map(function (k) { return r[k]; }).join(','); }));
}

/* ------------------------------- Sobre ------------------------------- */
function aboutHTML() {
  return [
    ['Origem', 'Campanha de encodes <b>' + esc(M.campaign_encode) + '</b> (2250 bitstreams) e ' +
      'qualidade <b>' + esc(M.campaign_quality) + '</b> (225 células, rep01). TAG: ' + esc(M.tag) + '.'],
    ['Grade', SEQS.length + ' sequências × ' + CFGS.length + ' configs × ' + RATES.length +
      ' taxas × ' + M.frames + ' quadros. Baseline: uvgVPCCenc upstream; fork: uvgVPCCenc-fast.'],
    ['Taxas', 'R1 32-42-2, R2 28-37-2, R3 24-32-2, R4 20-27-2, R5 16-22-2 (geo-attr-occupancyPrecision).'],
    ['Substreams', 'Bytes lidos das unidades V3C dentro do .vpcc: VPS(0), AD(1), OVD(2), GVD(3), AVD(4). ' +
      'Os sufixos <code>_payload</code> descontam os 4 bytes de cabeçalho por GOF.'],
    ['Qualidade', 'D1/D2 = 10·log10(3·1023²/MSE); Y/U/V = −10·log10(MSE); PCQM (menor é melhor). ' +
      'Agregação por MSE/SSE sobre os quadros, nunca média de dB.'],
    ['BD', 'Bjontegaard com interpolação cúbica monotônica por segmentos (PCHIP) e integração de ' +
      'Simpson com 1000 intervalos sobre a interseção dos domínios de qualidade. ' +
      'BD negativo = o fork gasta menos bits para a mesma qualidade.'],
    ['Combinações', 'Geom.BD-GeomRate = GVD×D1/D2; Attr.BD-AttrRate = AVD×Y/U/V; ' +
      'Geom.BD-TotalRate = total×D1/D2; Attr.BD-TotalRate = total×Y/U/V; PCQM usa o total.'],
    ['Tempo', 'Média de 10 repetições por célula. Os bitstreams são byte-idênticos entre repetições; ' +
      'só o tempo varia.']
  ].map(function (r) { return '<div><b>' + r[0] + '</b> — ' + r[1] + '</div>'; }).join('');
}

/* -------------------------------- main -------------------------------- */
function render() {
  if (state.tab === 'rd') renderRD();
  else if (state.tab === 'bd') renderBD();
  else if (state.tab === 'time') renderTime();
  else if (state.tab === 'tables') renderCells();
}
initControls();
render();
})();
