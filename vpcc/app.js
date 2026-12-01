/* Site local dos resultados V-PCC (fase 2) — mesmo formato do site do kvazaar.
   Dados: window.VPCC_DATA (data.js). BD-rate calculado no navegador. */
(function () {
'use strict';

var D = window.VPCC_DATA;
if (!D) { document.body.textContent = 'data.js não carregou.'; return; }

var M = D.meta, ROWS = D.rows, REPS = D.reps;
var SEQS = M.seqs, CFGS = M.configs, RATES = M.rates;
var BASELINE_OF = M.baselinePairs;
var FORKS = CFGS.filter(function (c) { return BASELINE_OF[c]; });
var CELLS = [
  {id: 'slow_ra', label: 'slow RA', speed: 'slow', mode: 'ra'},
  {id: 'slow_ai', label: 'slow AI', speed: 'slow', mode: 'ai'},
  {id: 'fast_ra', label: 'fast RA', speed: 'fast', mode: 'ra'},
  {id: 'fast_ai', label: 'fast AI', speed: 'fast', mode: 'ai'}
];
var SVG_NS = 'http://www.w3.org/2000/svg';

var COLORS = {
  baseline_slow_ra: '#111827', baseline_slow_ai: '#4b5563',
  baseline_fast_ra: '#334155', baseline_fast_ai: '#64748b',
  final_slow_ra: '#dc2626', final_slow_ai: '#ea580c',
  final_fast_ra_d1qp25: '#2563eb', final_fast_ra_skip: '#7c3aed',
  final_fast_ai: '#059669'
};
var SHAPES = ['circle', 'square', 'diamond', 'triangle'];
var BASE_MARKER = {
  baseline_fast_ai: 'circle', baseline_fast_ra: 'square',
  baseline_slow_ai: 'diamond', baseline_slow_ra: 'triangle'
};
var XAXES = [
  {id: 'total', key: 'kbps_total', label: 'Total (.vpcc)'},
  {id: 'gvd', key: 'kbps_gvd_payload', label: 'GVD (geometria)'},
  {id: 'avd', key: 'kbps_avd_payload', label: 'AVD (atributo)'}
];
var QUALITY = [
  {id: 'd1', key: 'd1_psnr', mse: 'd1_mse', label: 'D1', factor: true},
  {id: 'd2', key: 'd2_psnr', mse: 'd2_mse', label: 'D2', factor: true},
  {id: 'y', key: 'y_psnr', mse: 'y_mse', label: 'Y'},
  {id: 'u', key: 'u_psnr', mse: 'u_mse', label: 'U'},
  {id: 'v', key: 'v_psnr', mse: 'v_mse', label: 'V'},
  {id: 'pcqm', key: 'pcqm', label: 'PCQM', lower: true, digits: 6}
];
var X_BY_ID = {}, Q_BY_ID = {}, CELL_BY_ID = {};
XAXES.forEach(function (x) { X_BY_ID[x.id] = x; });
QUALITY.forEach(function (q) { Q_BY_ID[q.id] = q; });
CELLS.forEach(function (c) { CELL_BY_ID[c.id] = c; });

var BY_KEY = {};
ROWS.forEach(function (r) { BY_KEY[r.seq + '|' + r.cenario + '|' + r.taxa] = r; });

var state = {
  speed: 'slow', mode: 'ra',
  seqs: setOf(SEQS), cfgs: setOf(FORKS), rates: setOf(RATES),
  xmetric: 'total', quality: 'd1', labels: true, hidden: {},
  tab: 'rd', tableSub: 'agg', heatMetric: 'total',
  paretoCell: 'slow_ra', lambda: 5, paretoCI: true, paretoFullY: false,
  paretoCfg: 'final_slow_ra',
  timeYMode: 'pct', timeField: 'user', timeSeq: 'avg',
  repCfg: FORKS[0], repSeq: SEQS[0], repRate: RATES[0], repField: 'user',
  cellSort: {col: 'seq', dir: 1}, cellPage: 0, cellSearch: '',
  aggSort: {col: 'cenario', dir: 1}
};

function setOf(a) { var s = {}; a.forEach(function (v) { s[v] = true; }); return s; }
function keysOf(s) { return Object.keys(s); }
function baseOf(cfg) { return BASELINE_OF[cfg]; }
function color(cfg) {
  return COLORS[cfg] || '#7c3aed';
}
function markerOf(cfg) {
  var b = BASE_MARKER[cfg] ? cfg : (BASELINE_OF[cfg] || cfg);
  return BASE_MARKER[b] || SHAPES[CFGS.indexOf(b) % SHAPES.length];
}
function cellCfg(cfg) {
  return (cfg.indexOf('slow') >= 0 ? 'slow' : 'fast') + '_' +
    (cfg.slice(-2) === 'ai' ? 'ai' : 'ra');
}
function forksInCell(cellId) {
  return FORKS.filter(function (c) { return cellCfg(c) === cellId; });
}
function activeCfgs() {
  var out = [];
  FORKS.forEach(function (c) {
    if (!state.cfgs[c] || cellCfg(c) !== state.speed + '_' + state.mode) return;
    [c, baseOf(c)].forEach(function (x) {
      if (x && !state.hidden[x] && out.indexOf(x) < 0) out.push(x);
    });
  });
  return out.sort(function (a, b) { return CFGS.indexOf(a) - CFGS.indexOf(b); });
}
function activeForks() {
  return activeCfgs().filter(function (c) { return BASELINE_OF[c]; });
}
function activeSeqs() { return SEQS.filter(function (s) { return state.seqs[s]; }); }
function activeRates() { return RATES.filter(function (r) { return state.rates[r]; }); }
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
function pct(v, d) {
  if (!isFinite(v)) return '—';
  return (v > 0 ? '+' : '') + fmt(v, d === undefined ? 2 : d) + '%';
}
function mean(a) {
  a = a.filter(isFinite);
  return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : NaN;
}
function median(a) {
  var b = a.slice().sort(function (x, y) { return x - y; });
  if (!b.length) return NaN;
  return b.length % 2 ? b[(b.length - 1) >> 1] : 0.5 * (b[b.length / 2 - 1] + b[b.length / 2]);
}

/* ---------------------- agregação e BD ---------------------- */
function ssePSNR(rows, q) {
  var vals = rows.map(function (r) { return Number(r[q.mse]); }).filter(isFinite);
  if (!vals.length) return NaN;
  var mse = mean(vals);
  return q.factor ? 10 * Math.log10(3 * 1023 * 1023 / mse) : -10 * Math.log10(mse);
}
function aggQuality(rows, q) {
  return q.mse ? ssePSNR(rows, q) :
    mean(rows.map(function (r) { return Number(r[q.key]); }));
}
function rowsFor(cfg, seqs, rates) {
  var out = [];
  (seqs || SEQS).forEach(function (s) {
    (rates || RATES).forEach(function (r) {
      var c = BY_KEY[s + '|' + cfg + '|' + r];
      if (c) out.push(c);
    });
  });
  return out;
}
function timeMean(cfg, seqs, rates, field) {
  var vs = [];
  (seqs || SEQS).forEach(function (s) {
    (rates || RATES).forEach(function (r) {
      var rs = REPS[s + '|' + cfg + '|' + r] || [];
      rs.forEach(function (x) { vs.push(x[field || 'wall']); });
    });
  });
  return mean(vs);
}
function deltaFor(cfg, field, seqs, rates) {
  var b = baseOf(cfg);
  if (!b) return NaN;
  seqs = seqs || activeSeqs(); rates = rates || activeRates();
  var A = rowsFor(b, seqs, rates), T = rowsFor(cfg, seqs, rates);
  if (!A.length || !T.length) return NaN;
  if (field === 'total' || field === 'gvd' || field === 'avd') {
    var k = field === 'total' ? 'kbps_total' : field === 'gvd' ? 'kbps_gvd_payload' : 'kbps_avd_payload';
    var a = mean(A.map(function (r) { return r[k]; }));
    var t = mean(T.map(function (r) { return r[k]; }));
    return 100 * (t / a - 1);
  }
  if (field === 'user' || field === 'wall') {
    var av = timeMean(b, seqs, rates, field), tv = timeMean(cfg, seqs, rates, field);
    return 100 * (tv / av - 1);
  }
  var q = Q_BY_ID[field];
  if (!q) return NaN;
  if (q.lower) {
    var ap = mean(A.map(function (r) { return r[q.key]; }));
    var tp = mean(T.map(function (r) { return r[q.key]; }));
    return 100 * (tp / ap - 1);
  }
  return aggQuality(T, q) - aggQuality(A, q);
}
function deltaForRate(cfg, field, rate, seqs) {
  return deltaFor(cfg, field, seqs, [rate]);
}

function pchip(xs, ys) {
  var n = xs.length, i, h = [], d = [], m = new Array(n);
  for (i = 0; i < n - 1; i++) { h.push(xs[i + 1] - xs[i]); d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i])); }
  m[0] = ((2 * h[0] + h[1]) * d[0] - h[0] * d[1]) / (h[0] + h[1]);
  m[n - 1] = ((2 * h[n - 2] + h[n - 3]) * d[n - 2] - h[n - 2] * d[n - 3]) / (h[n - 2] + h[n - 3]);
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
    var t = (x - xs[k]) / h[k], t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[k] + (t3 - 2 * t2 + t) * h[k] * m[k] +
      (-2 * t3 + 3 * t2) * ys[k + 1] + (t3 - t2) * h[k] * m[k + 1];
  };
}
function bdRate(anchor, test, rateKey, q) {
  function prep(rs) {
    var pts = rs.map(function (r) {
      var v = Number(r[q.key]);
      return {y: q.lower ? -v : v, x: Math.log10(Number(r[rateKey]))};
    }).filter(function (p) { return isFinite(p.x) && isFinite(p.y); });
    pts.sort(function (a, b) { return a.y - b.y; });
    var dedup = [];
    pts.forEach(function (p) {
      if (dedup.length && Math.abs(p.y - dedup[dedup.length - 1].y) < 1e-12)
        dedup[dedup.length - 1].x = (dedup[dedup.length - 1].x + p.x) / 2;
      else dedup.push({y: p.y, x: p.x});
    });
    if (dedup.length < 2) return null;
    return {
      ys: dedup.map(function (p) { return p.y; }),
      f: pchip(dedup.map(function (p) { return p.y; }),
               dedup.map(function (p) { return p.x; }))
    };
  }
  var A = prep(anchor), T = prep(test);
  if (!A || !T) return null;
  var lo = Math.max(A.ys[0], T.ys[0]);
  var hi = Math.min(A.ys[A.ys.length - 1], T.ys[T.ys.length - 1]);
  if (!(hi > lo)) return null;
  var n = 1000, h = (hi - lo) / n, sum = 0;
  for (var i = 0; i <= n; i++) {
    var diff = T.f(lo + i * h) - A.f(lo + i * h);
    sum += (i === 0 || i === n ? 1 : (i % 2 ? 4 : 2)) * diff;
  }
  return (Math.pow(10, (sum * h / 3) / (hi - lo)) - 1) * 100;
}
function bdFor(cfg, seq, rateKey, q, seqs) {
  var b = baseOf(cfg);
  if (!b) return null;
  var list = seq ? [seq] : (seqs || activeSeqs());
  var vs = list.map(function (s) {
    return bdRate(rowsFor(b, [s], RATES), rowsFor(cfg, [s], RATES), rateKey, q);
  }).filter(function (v) { return v !== null && isFinite(v); });
  return vs.length ? mean(vs) : null;
}
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    var t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function timeGainCI(cfg, seqs, rates) {
  var pairs = [];
  (seqs || activeSeqs()).forEach(function (s) {
    (rates || activeRates()).forEach(function (r) {
      var t = REPS[s + '|' + cfg + '|' + r] || [];
      var b = REPS[s + '|' + baseOf(cfg) + '|' + r] || [];
      if (t.length && b.length) pairs.push({t: mean(t.map(function (x) { return x.wall; })),
                                             b: mean(b.map(function (x) { return x.wall; }))});
    });
  });
  if (pairs.length < 2) return null;
  var rnd = mulberry32(12345), vals = [];
  for (var i = 0; i < 500; i++) {
    var st = 0, sb = 0;
    for (var j = 0; j < pairs.length; j++) {
      var p = pairs[Math.floor(rnd() * pairs.length)];
      st += p.t; sb += p.b;
    }
    vals.push(-100 * (st / sb - 1));
  }
  vals.sort(function (a, b) { return a - b; });
  return {lo: vals[Math.floor(vals.length * 0.025)],
          hi: vals[Math.floor(vals.length * 0.975)]};
}

/* ------------------------------ SVG ------------------------------ */
function el(tag, attrs, parent) {
  var n = document.createElementNS(SVG_NS, tag);
  for (var k in attrs) if (attrs[k] !== null && attrs[k] !== undefined) n.setAttribute(k, attrs[k]);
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
  if (shape === 'square') return el('rect', Object.assign({x: cx - r, y: cy - r,
    width: 2 * r, height: 2 * r, rx: 1}, attrs), parent);
  if (shape === 'diamond') return el('polygon', Object.assign({'points':
    [cx + ',' + (cy - r * 1.2), (cx + r) + ',' + cy, cx + ',' + (cy + r * 1.2),
     (cx - r) + ',' + cy].join(' ')}, attrs), parent);
  if (shape === 'triangle') return el('polygon', Object.assign({'points':
    [cx + ',' + (cy - r * 1.2), (cx + r) + ',' + (cy + r * 0.8),
     (cx - r) + ',' + (cy + r * 0.8)].join(' ')}, attrs), parent);
  return el('circle', Object.assign({cx: cx, cy: cy, r: r}, attrs), parent);
}
function legendMarker(cfg) {
  var c = color(cfg), s = markerOf(cfg);
  var open = '<svg class="shape" width="14" height="14" viewBox="0 0 14 14">';
  if (s === 'square') return open + '<rect x="2" y="2" width="10" height="10" rx="1" fill="#fff" stroke="' + c + '" stroke-width="2"></rect></svg>';
  if (s === 'diamond') return open + '<polygon points="7,1 13,7 7,13 1,7" fill="#fff" stroke="' + c + '" stroke-width="2"></polygon></svg>';
  if (s === 'triangle') return open + '<polygon points="7,1 13,12 1,12" fill="#fff" stroke="' + c + '" stroke-width="2"></polygon></svg>';
  return open + '<circle cx="7" cy="7" r="5.5" fill="#fff" stroke="' + c + '" stroke-width="2"></circle></svg>';
}
var tip = document.getElementById('tooltip');
function showTip(html, ev) {
  tip.innerHTML = html; tip.style.display = 'block'; moveTip(ev);
}
function moveTip(ev) {
  var x = ev.clientX + 14, y = ev.clientY + 14;
  if (x + tip.offsetWidth > window.innerWidth - 8) x = ev.clientX - tip.offsetWidth - 14;
  if (y + tip.offsetHeight > window.innerHeight - 8) y = ev.clientY - tip.offsetHeight - 14;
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
  var raw = span / n, mag = Math.pow(10, Math.floor(Math.log10(raw)));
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
function colorCell(v, isPsnr, maxAbs) {
  if (!isFinite(v)) return '';
  var x = Math.max(-1, Math.min(1, v / (maxAbs || 1)));
  if (isPsnr) x = -x;
  var a = Math.abs(x);
  if (a < 0.02) return '';
  return x > 0 ? 'background:rgba(220,38,38,' + (0.10 + 0.5 * a) + ')' :
    'background:rgba(15,157,88,' + (0.10 + 0.5 * a) + ')';
}

/* --------------------------- controles --------------------------- */
function makeSeg(id, items, field, labelFn) {
  var box = document.getElementById(id);
  clear(box);
  items.forEach(function (v) {
    var b = document.createElement('button');
    b.textContent = labelFn(v); b.dataset.value = v;
    b.addEventListener('click', function () { state[field] = v; syncSeg(id); render(); });
    box.appendChild(b);
  });
  syncSeg(id);
}
function syncSeg(id) {
  var f = {'seg-speed': 'speed', 'seg-mode': 'mode', 'seg-quality': 'quality',
    'seg-xmetric': 'xmetric', 'seg-time-ymode': 'timeYMode',
    'seg-time-field': 'timeField'}[id];
  Array.prototype.forEach.call(document.getElementById(id).children, function (b) {
    b.classList.toggle('on', b.dataset.value === state[f]);
  });
}
function makeChips(id, items, field) {
  var box = document.getElementById(id);
  clear(box);
  items.forEach(function (v) {
    var b = document.createElement('button');
    b.className = 'chip' + (state[field][v] ? ' on' : '');
    b.dataset.v = v;
    b.textContent = field === 'cfgs' ? shortCfg(v) : v;
    b.addEventListener('click', function () {
      state[field][v] = !state[field][v]; state.cellPage = 0;
      syncChips(id, field); render();
    });
    box.appendChild(b);
  });
}
function syncChips(id, field) {
  Array.prototype.forEach.call(document.getElementById(id).children, function (b) {
    b.classList.toggle('on', !!state[field][b.dataset.v]);
  });
  var counts = {'seq-chips': 'seq-count', 'cfg-chips': 'cfg-count', 'rate-chips': 'rate-count'};
  var node = document.getElementById(counts[id]);
  if (node) node.textContent = '(' + keysOf(state[field]).length + '/' +
    document.getElementById(id).children.length + ')';
}
function setAll(field, values) {
  state[field] = setOf(values); state.cellPage = 0;
  refreshChips(); render();
}
function refreshChips() {
  makeChips('seq-chips', SEQS, 'seqs');
  makeChips('cfg-chips', FORKS, 'cfgs');
  makeChips('rate-chips', RATES, 'rates');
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
function initControls() {
  document.getElementById('subtitle').textContent =
    M.title + ' — ' + SEQS.length + ' sequências × ' + FORKS.length +
    ' forks × ' + RATES.length + ' taxas, ' + M.frames + ' quadros a ' + M.fps + ' fps';
  document.getElementById('badge-cells').textContent = ROWS.length + ' células';
  document.getElementById('badge-frames').textContent = M.frames + ' frames / ' + M.fps + ' fps';
  document.getElementById('rd-labels').checked = state.labels;
  document.getElementById('rd-labels').addEventListener('change', function () {
    state.labels = this.checked; renderRD();
  });
  makeSeg('seg-speed', ['slow', 'fast'], 'speed', function (v) { return v; });
  makeSeg('seg-mode', ['ra', 'ai'], 'mode', function (v) { return v.toUpperCase(); });
  makeSeg('seg-quality', QUALITY.map(function (q) { return q.id; }), 'quality',
    function (id) { return Q_BY_ID[id].label; });
  makeSeg('seg-xmetric', XAXES.map(function (x) { return x.id; }), 'xmetric',
    function (id) { return X_BY_ID[id].label; });
  makeSeg('seg-time-ymode', ['pct', 'abs'], 'timeYMode',
    function (v) { return v === 'pct' ? 'Δ%' : 'abs'; });
  makeSeg('seg-time-field', ['user', 'wall'], 'timeField', function (v) { return v; });
  refreshChips();
  document.getElementById('seq-all').onclick = function () { setAll('seqs', SEQS); };
  document.getElementById('seq-none').onclick = function () { setAll('seqs', []); };
  document.getElementById('cfg-all').onclick = function () { setAll('cfgs', FORKS); };
  document.getElementById('cfg-none').onclick = function () { setAll('cfgs', []); };
  document.getElementById('rate-all').onclick = function () { setAll('rates', RATES); };
  document.getElementById('rate-none').onclick = function () { setAll('rates', []); };
  document.getElementById('reset-all').onclick = function () {
    state.seqs = setOf(SEQS); state.cfgs = setOf(FORKS); state.rates = setOf(RATES);
    state.hidden = {}; state.cellPage = 0; refreshChips(); render();
  };
  Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) {
    b.addEventListener('click', function () { switchTab(b.dataset.tab); });
  });
  Array.prototype.forEach.call(document.querySelectorAll('.subtab'), function (b) {
    b.addEventListener('click', function () {
      state.tableSub = b.dataset.sub;
      Array.prototype.forEach.call(document.querySelectorAll('.subtab'), function (x) {
        x.classList.toggle('active', x === b);
      });
      document.getElementById('sub-agg').hidden = state.tableSub !== 'agg';
      document.getElementById('sub-cells').hidden = state.tableSub !== 'cells';
      renderTables();
    });
  });
  document.getElementById('heat-metric').addEventListener('change', function () {
    state.heatMetric = this.value; renderOverview();
  });
  document.getElementById('pareto-lambda').value = state.lambda;
  document.getElementById('pareto-lambda').addEventListener('change', function () {
    var v = parseFloat(this.value.replace(',', '.'));
    state.lambda = isFinite(v) ? v : 5;
    this.value = state.lambda;
    renderPareto();
  });
  document.getElementById('pareto-ci').checked = state.paretoCI;
  document.getElementById('pareto-ci').addEventListener('change', function () {
    state.paretoCI = this.checked; renderPareto();
  });
  document.getElementById('pareto-full-y').checked = state.paretoFullY;
  document.getElementById('pareto-full-y').addEventListener('change', function () {
    state.paretoFullY = this.checked; renderPareto();
  });
  fillSelect(document.getElementById('pareto-cell'), CELLS.map(function (c) { return c.id; }),
    state.paretoCell, function (id) { return CELL_BY_ID[id].label; });
  document.getElementById('pareto-cell').addEventListener('change', function () {
    state.paretoCell = this.value;
    state.paretoCfg = forksInCell(state.paretoCell)[0];
    renderPareto();
  });
  document.getElementById('pareto-open-rd').onclick = function () {
    var c = CELL_BY_ID[state.paretoCell];
    state.speed = c.speed; state.mode = c.mode;
    syncSeg('seg-speed'); syncSeg('seg-mode');
    switchTab('rd');
  };
  fillSelect(document.getElementById('time-seq'), ['avg'].concat(SEQS), 'avg',
    function (v) { return v === 'avg' ? 'média das sequências' : v; });
  document.getElementById('time-seq').addEventListener('change', function () {
    state.timeSeq = this.value; renderTime();
  });
  fillSelect(document.getElementById('rep-cfg'), FORKS, state.repCfg, shortCfg);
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
  document.getElementById('rep-field').addEventListener('change', function () {
    state.repField = this.value; renderReps();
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
  document.getElementById('cells-next').onclick = function () { state.cellPage++; renderCells(); };
  document.getElementById('agg-export').onclick = exportAgg;
  document.getElementById('cells-export').onclick = exportCells;
  document.getElementById('about-content').innerHTML = aboutHTML();
}

/* -------------------------------- RD -------------------------------- */
function renderRD() {
  var q = Q_BY_ID[state.quality], x = X_BY_ID[state.xmetric];
  document.getElementById('rd-hint').textContent =
    q.label + ' × ' + x.label + ' — pontos agregados por SSE/MSE sobre as sequências ativas.';
  var cfgs = activeCfgs(), seqs = activeSeqs(), svg = document.getElementById('rd-svg');
  clear(svg);
  if (!cfgs.length || !seqs.length || !activeRates().length) {
    svgText(svg, 490, 280, 'Selecione ao menos uma configuração, sequência e taxa.', 'axis-label', 'middle');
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
        if (cell && isFinite(cell[x.key])) pts.push({x: cell[x.key], y: cell[q.key]});
      });
    });
  });
  var xs = pts.map(function (p) { return p.x; }).filter(function (v) { return v > 0; });
  var ys = pts.map(function (p) { return p.y; });
  if (!xs.length) { renderRDTables(); return; }
  var x0 = Math.log10(Math.min.apply(null, xs)) - 0.04;
  var x1 = Math.log10(Math.max.apply(null, xs)) + 0.04;
  var y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
  if (q.lower) { var t = y0; y0 = -y1; y1 = -t; }
  var pad = (y1 - y0) * 0.07 || 1; y0 -= pad; y1 += pad;
  var X = function (v) { return ml + (Math.log10(v) - x0) / (x1 - x0) * pw; };
  var Y = function (v) { return mt + (y1 - (q.lower ? -v : v)) / (y1 - y0) * ph; };
  logTicks(Math.pow(10, x0), Math.pow(10, x1)).forEach(function (v) {
    var px = X(v);
    el('line', {x1: px, y1: mt, x2: px, y2: mt + ph, 'class': 'grid'}, svg);
    svgText(svg, px, mt + ph + 20, v >= 1000 ? (v / 1000) + 'k' : String(v), 'tick-text', 'middle');
  });
  svgText(svg, ml + pw / 2, H - 16, x.label + ' (kbps, escala log)', 'axis-label', 'middle');
  niceTicks(y0, y1, 6).forEach(function (v) {
    var py = Y(q.lower ? -v : v);
    if (py < mt - 1 || py > mt + ph + 1) return;
    el('line', {x1: ml, y1: py, x2: ml + pw, y2: py, 'class': 'grid'}, svg);
    svgText(svg, ml - 10, py + 4, fmt(q.lower ? -v : v, q.lower ? 4 : 1), 'tick-text', 'end');
  });
  svgText(svg, 18, mt + ph / 2, q.label + (q.factor ? ' dB' : ''), 'axis-label', 'middle')
    .setAttribute('transform', 'rotate(-90 18 ' + (mt + ph / 2) + ')');
  el('rect', {x: ml, y: mt, width: pw, height: ph, fill: 'none', stroke: '#cfd4da'}, svg);
  cfgs.forEach(function (c) {
    var rp = [];
    activeRates().forEach(function (r) {
      var cells = seqs.map(function (s) { return BY_KEY[s + '|' + c + '|' + r]; })
        .filter(function (z) { return z && isFinite(z[x.key]) && isFinite(z[q.key]); });
      if (cells.length) rp.push({rate: r, x: mean(cells.map(function (z) { return z[x.key]; })),
                                 y: aggQuality(cells, q), n: cells.length});
    });
    if (rp.length < 2) return;
    var d = rp.map(function (p, i) { return (i ? 'L' : 'M') + X(p.x).toFixed(1) + ',' + Y(p.y).toFixed(1); }).join(' ');
    el('path', {d: d, fill: 'none', stroke: color(c), 'stroke-width': 2.4,
      'stroke-dasharray': baseOf(c) ? '7 4' : 'none'}, svg);
    rp.forEach(function (p) {
      var dot = markerNode(markerOf(c), X(p.x), Y(p.y), 5.2, color(c), svg);
      bindTip(dot, '<div class="tt-title">' + esc(shortCfg(c)) + ' · ' + esc(q.label) + '</div>' +
        p.rate + ' — ' + fmt(p.x, 1) + ' kbps<br>' + fmt(p.y, q.lower ? 5 : 3) +
        '<br>' + p.n + ' sequências');
      if (state.labels) svgText(svg, X(p.x) + 8, Y(p.y) - 8, p.rate, 'point-label');
    });
  });
  var legend = document.getElementById('rd-legend');
  clear(legend);
  cfgs.forEach(function (c) {
    var b = document.createElement('button');
    b.innerHTML = legendMarker(c) + ' ' + esc(shortCfg(c)) + (!baseOf(c) ? ' (baseline)' : '');
    b.onclick = function () { state.hidden[c] = !state.hidden[c]; syncChips('cfg-chips', 'cfgs'); render(); };
    legend.appendChild(b);
  });
  renderRDTables();
}
function renderRDTables() {
  var q = Q_BY_ID[state.quality], x = X_BY_ID[state.xmetric];
  var rates = activeRates(), seqs = activeSeqs(), cfgs = activeCfgs();
  var forks = cfgs.filter(function (c) { return baseOf(c); });
  var h = '<thead><tr><th>config</th>' + rates.map(function (r) {
    return '<th class="num">' + r + '</th>'; }).join('') + '</tr></thead><tbody>';
  cfgs.forEach(function (c) {
    h += '<tr' + (!baseOf(c) ? ' class="base-row"' : '') + '><td>' + esc(shortCfg(c)) + '</td>';
    rates.forEach(function (r) {
      var cells = seqs.map(function (s) { return BY_KEY[s + '|' + c + '|' + r]; })
        .filter(function (z) { return z && isFinite(z[x.key]); });
      h += '<td class="num">' + (cells.length ? fmt(mean(cells.map(function (z) { return z[x.key]; })), 0) : '—') + '</td>';
    });
    h += '</tr>';
  });
  document.getElementById('rd-points-table').innerHTML = h + '</tbody>';
  h = '<thead><tr><th>taxa</th>' + forks.map(function (c) {
    return '<th class="num">' + esc(shortCfg(c)) + '</th>'; }).join('') + '</tr></thead><tbody>';
  rates.forEach(function (r) {
    h += '<tr><td>' + r + '</td>';
    forks.forEach(function (c) {
      var dr = deltaForRate(c, state.xmetric === 'total' ? 'total' : state.xmetric, r, seqs);
      var dq = deltaForRate(c, q.id, r, seqs);
      h += '<td class="num">' + pct(dr, 1) + ' / ' +
        (q.lower ? pct(dq, 2) : (dq > 0 ? '+' : '') + fmt(dq, 3)) + '</td>';
    });
    h += '</tr>';
  });
  document.getElementById('rd-delta-table').innerHTML = h + '</tbody>';
}

/* ---------------------------- Visão geral ---------------------------- */
function renderOverview() {
  var metric = state.heatMetric;
  var seqs = activeSeqs(), rates = activeRates();
  var vals = [];
  var h = '<thead><tr><th>configuração</th>' + CELLS.map(function (c) {
    return '<th class="num" data-cell="' + c.id + '">' + c.label + '</th>'; }).join('') + '</tr></thead><tbody>';
  FORKS.forEach(function (c) {
    h += '<tr><td>' + esc(shortCfg(c)) + '</td>';
    CELLS.forEach(function (cell) {
      var v = cellCfg(c) === cell.id ? deltaFor(c, metric, seqs, rates) : NaN;
      vals.push(v);
      h += '<td class="num"' + (isFinite(v) ? ' style="' + colorCell(v, false, 8) + '"' : '') + '>' +
        (isFinite(v) ? (metric === 'd1' || metric === 'd2' || metric === 'y' ||
          metric === 'u' || metric === 'v' ? (v > 0 ? '+' : '') + fmt(v, 2) : pct(v, 2)) : '—') + '</td>';
    });
    h += '</tr>';
  });
  var heat = document.getElementById('heat-table');
  heat.innerHTML = h + '</tbody>';
  Array.prototype.forEach.call(heat.querySelectorAll('th[data-cell]'), function (th) {
    th.onclick = function () {
      var c = CELL_BY_ID[th.dataset.cell];
      state.speed = c.speed; state.mode = c.mode;
      syncSeg('seg-speed'); syncSeg('seg-mode');
      switchTab('rd');
    };
  });

  var svg = document.getElementById('scatter-svg');
  clear(svg);
  var pts = [];
  FORKS.forEach(function (c) {
    var bx = deltaFor(c, 'total', seqs, rates);
    var by = deltaFor(c, metric, seqs, rates);
    var bt = deltaFor(c, 'wall', seqs, rates);
    if (isFinite(bx) && isFinite(by)) pts.push({cfg: c, x: bx, y: by, t: bt});
  });
  if (!pts.length) return;
  var W = 980, Hh = 480, ml = 70, mr = 30, mt = 26, mb = 60;
  var pw = W - ml - mr, ph = Hh - mt - mb;
  var xs = pts.map(function (p) { return p.x; }), ys = pts.map(function (p) { return p.y; });
  var x0 = Math.min(0, Math.min.apply(null, xs)) - 1, x1 = Math.max.apply(null, xs) + 1;
  var y0 = Math.min(0, Math.min.apply(null, ys)) - 1, y1 = Math.max.apply(null, ys) + 1;
  var X = function (v) { return ml + (v - x0) / (x1 - x0) * pw; };
  var Y = function (v) { return mt + (y1 - v) / (y1 - y0) * ph; };
  el('rect', {x: X(0), y: mt, width: Math.max(0, X(x1) - X(0)), height: Y(0) - mt,
    fill: '#ecfdf5'}, svg);
  niceTicks(x0, x1, 6).forEach(function (v) {
    var px = X(v);
    el('line', {x1: px, y1: mt, x2: px, y2: mt + ph, 'class': v === 0 ? 'zero' : 'grid'}, svg);
    svgText(svg, px, mt + ph + 18, pct(v, 0), 'tick-text', 'middle');
  });
  niceTicks(y0, y1, 6).forEach(function (v) {
    var py = Y(v);
    el('line', {x1: ml, y1: py, x2: ml + pw, y2: py, 'class': v === 0 ? 'zero' : 'grid'}, svg);
    svgText(svg, ml - 8, py + 4, pct(v, 1), 'tick-text', 'end');
  });
  pts.forEach(function (p) {
    var dot = markerNode(markerOf(p.cfg), X(p.x), Y(p.y), 6, color(p.cfg), svg);
    bindTip(dot, '<div class="tt-title">' + esc(shortCfg(p.cfg)) + '</div>Δbits ' +
      pct(p.x) + '<br>Δ' + esc(metric) + ' ' + fmt(p.y, 2) + '<br>Δtempo wall ' + pct(p.t));
    svgText(svg, X(p.x) + 9, Y(p.y) - 6, shortCfg(p.cfg), 'point-label');
  });
  var bestTime = FORKS.map(function (c) { return {c: c, v: deltaFor(c, 'wall', seqs, rates)}; })
    .filter(function (z) { return isFinite(z.v); }).sort(function (a, b) { return a.v - b.v; })[0];
  var worstBits = FORKS.map(function (c) { return {c: c, v: deltaFor(c, 'total', seqs, rates)}; })
    .filter(function (z) { return isFinite(z.v); }).sort(function (a, b) { return b.v - a.v; })[0];
  document.getElementById('overview-notes').innerHTML = [
    ['Maior ganho de tempo', bestTime ? shortCfg(bestTime.c) + ' (' + pct(bestTime.v) + ' em wall)' : '—'],
    ['Maior custo de bits', worstBits ? shortCfg(worstBits.c) + ' (' + pct(worstBits.v) + ' no total)' : '—'],
    ['Qualidade observada', Q_BY_ID[state.quality] ? Q_BY_ID[state.quality].label : '—'],
    ['Escopo', activeSeqs().length + ' sequências × ' + activeRates().length + ' taxas']
  ].map(function (r) { return '<div><b>' + esc(r[0]) + '</b> — ' + esc(r[1]) + '</div>'; }).join('');
}

/* ------------------------------ Pareto ------------------------------ */
function paretoPoints() {
  var cfgList = forksInCell(state.paretoCell);
  var q = Q_BY_ID[state.quality], seqs = activeSeqs(), rates = activeRates();
  return cfgList.map(function (c) {
    return {
      cfg: c,
      bd: bdFor(c, null, 'kbps_total', q, seqs),
      gain: -deltaFor(c, 'wall', seqs, rates),
      ci: timeGainCI(c, seqs, rates)
    };
  }).filter(function (p) { return p.bd !== null && isFinite(p.gain); });
}
function paretoFront(pts) {
  return pts.filter(function (p) {
    if (state.paretoCI && (!p.ci || p.ci.lo <= 0)) return false;
    return !pts.some(function (o) {
      return o !== p && o.gain >= p.gain && o.bd <= p.bd &&
        (o.gain > p.gain || o.bd < p.bd);
    });
  });
}
function renderPareto() {
  var cell = CELL_BY_ID[state.paretoCell], q = Q_BY_ID[state.quality];
  document.getElementById('pareto-hint').textContent =
    cell.label + ' — BD-rate em ' + q.label + ' com a taxa total; tempo wall contra o baseline.';
  var pts = paretoPoints();
  var front = paretoFront(pts);
  var eligible = pts.filter(function (p) {
    return (!state.paretoCI || (p.ci && p.ci.lo > 0)) && p.gain > 0;
  });
  eligible.forEach(function (p) { p.E = p.gain - state.lambda * p.bd; });
  var chosen = eligible.filter(function (p) { return p.E > 0; })
    .sort(function (a, b) { return b.E - a.E; })[0] || null;
  if (state.paretoCfg && !pts.some(function (p) { return p.cfg === state.paretoCfg; }))
    state.paretoCfg = pts.length ? pts[0].cfg : null;
  document.getElementById('pareto-title').textContent = cell.label + ' — frente de Pareto';
  document.getElementById('pareto-subtitle').textContent =
    pts.length + ' configurações, ' + activeSeqs().length + ' sequências';
  var warn = document.getElementById('pareto-warning');
  warn.hidden = pts.length > 0;
  warn.textContent = pts.length ? '' : 'Sem pontos suficientes nesta célula com os filtros atuais.';

  var svg = document.getElementById('pareto-svg');
  clear(svg);
  if (pts.length) {
    var W = 980, H = 520, ml = 76, mr = 30, mt = 26, mb = 66;
    var pw = W - ml - mr, ph = H - mt - mb;
    var gains = pts.map(function (p) { return p.gain; });
    var bds = pts.map(function (p) { return p.bd; });
    var g0 = Math.min(-2, Math.min.apply(null, gains) - 2);
    var g1 = Math.max(5, Math.max.apply(null, gains) + 2);
    var b0 = Math.min(-1, Math.min.apply(null, bds) - 1);
    var b1 = Math.max(2, Math.max.apply(null, bds) + 1);
    if (state.paretoFullY) { b0 = Math.min(b0, -10); b1 = Math.max(b1, 10); }
    var X = function (v) { return ml + (v - g0) / (g1 - g0) * pw; };
    var Y = function (v) { return mt + (b1 - v) / (b1 - b0) * ph; };
    el('rect', {x: X(0), y: Y(0), width: X(g1) - X(0), height: Y(b0) - Y(0),
      fill: '#ecfdf5'}, svg);
    niceTicks(g0, g1, 6).forEach(function (v) {
      var px = X(v);
      el('line', {x1: px, y1: mt, x2: px, y2: mt + ph, 'class': v === 0 ? 'zero' : 'grid'}, svg);
      svgText(svg, px, mt + ph + 18, pct(v, 0), 'tick-text', 'middle');
    });
    niceTicks(b0, b1, 6).forEach(function (v) {
      var py = Y(v);
      el('line', {x1: ml, y1: py, x2: ml + pw, y2: py, 'class': v === 0 ? 'zero' : 'grid'}, svg);
      svgText(svg, ml - 8, py + 4, pct(v, 1), 'tick-text', 'end');
    });
    svgText(svg, ml + pw / 2, H - 16, 'ganho de tempo wall (%)', 'axis-label', 'middle');
    svgText(svg, 16, mt + ph / 2, 'BD-rate (%)', 'axis-label', 'middle')
      .setAttribute('transform', 'rotate(-90 16 ' + (mt + ph / 2) + ')');
    if (front.length > 1) {
      var f = front.slice().sort(function (a, b) { return a.gain - b.gain; });
      el('path', {d: f.map(function (p, i) {
        return (i ? 'L' : 'M') + X(p.gain).toFixed(1) + ',' + Y(p.bd).toFixed(1);
      }).join(' '), fill: 'none', stroke: '#475467', 'stroke-width': 1.6,
        'stroke-dasharray': '6 4'}, svg);
    }
    pts.forEach(function (p) {
      var sel = p.cfg === state.paretoCfg;
      var dot = markerNode(markerOf(p.cfg), X(p.gain), Y(p.bd), sel ? 8 : 6,
        color(p.cfg), svg);
      if (sel) el('circle', {cx: X(p.gain), cy: Y(p.bd), r: 13, fill: 'none',
        stroke: color(p.cfg), 'stroke-width': 2}, svg);
      bindTip(dot, '<div class="tt-title">' + esc(shortCfg(p.cfg)) + '</div>BD ' +
        pct(p.bd) + '<br>ganho de tempo ' + pct(p.gain) +
        (p.ci ? '<br>IC95% [' + pct(p.ci.lo, 1) + ', ' + pct(p.ci.hi, 1) + ']' : ''));
      svgText(svg, X(p.gain) + 10, Y(p.bd) - 8, shortCfg(p.cfg), 'point-label');
    });
  }
  var legend = document.getElementById('pareto-legend');
  clear(legend);
  pts.forEach(function (p) {
    var b = document.createElement('button');
    b.innerHTML = legendMarker(p.cfg) + ' ' + esc(shortCfg(p.cfg));
    b.onclick = function () { state.paretoCfg = p.cfg; renderPareto(); };
    legend.appendChild(b);
  });

  var h = '<thead><tr><th>config</th><th class="num">BD-rate</th><th class="num">ganho tempo</th>' +
    '<th class="num">IC95%</th><th class="num">E</th></tr></thead><tbody>';
  pts.forEach(function (p) {
    var E = p.gain - state.lambda * p.bd;
    h += '<tr' + (p.cfg === state.paretoCfg ? ' class="selected"' : '') + '><td>' +
      esc(shortCfg(p.cfg)) + '</td><td class="num">' + pct(p.bd) + '</td><td class="num">' +
      pct(p.gain) + '</td><td class="num">' +
      (p.ci ? pct(p.ci.lo, 1) + '…' + pct(p.ci.hi, 1) : '—') + '</td><td class="num">' +
      fmt(E, 2) + '</td></tr>';
  });
  document.getElementById('pareto-table').innerHTML = h + '</tbody>';
  document.getElementById('pareto-table-note').textContent =
    'Clique numa linha da legenda para selecionar a configuração destacada.';
  var chosenCfg = chosen ? chosen.cfg : null;
  document.getElementById('pareto-decision').innerHTML = '<div class="pareto-decision">' +
    '<div class="decision-kicker">Decisão (E = T% − λ·BD%)</div>' +
    '<div class="decision-main">' + (chosenCfg ? '<b>' + esc(shortCfg(chosenCfg)) + '</b>' :
      '<b>manter o baseline</b>') + '</div>' +
    '<p>' + (chosenCfg ? 'E = ' + fmt(chosen.E, 2) + ', com ganho de tempo ' +
      pct(chosen.gain) + ' e BD-rate ' + pct(chosen.bd) + '.' :
      'Nenhuma config elegível superou o baseline com λ = ' + state.lambda + '.') + '</p></div>';
  var sel = state.paretoCfg;
  var seqh = '<thead><tr><th>sequência</th><th class="num">BD-rate</th><th class="num">ganho tempo</th></tr></thead><tbody>';
  activeSeqs().forEach(function (s) {
    var bd = sel ? bdFor(sel, s, 'kbps_total', q) : null;
    var g = sel ? -deltaFor(sel, 'wall', [s], RATES) : NaN;
    seqh += '<tr><td>' + esc(s) + '</td><td class="num">' + (bd === null ? '—' : pct(bd)) +
      '</td><td class="num">' + (isFinite(g) ? pct(g) : '—') + '</td></tr>';
  });
  document.getElementById('pareto-seq-table').innerHTML = seqh + '</tbody>';
  document.getElementById('pareto-seq-title').textContent =
    'BD-rate por sequência — ' + (sel ? shortCfg(sel) : 'baseline');

  h = '<thead><tr><th>célula</th><th>config</th><th class="num">BD-rate</th>' +
    '<th class="num">ganho tempo</th><th class="num">E</th></tr></thead><tbody>';
  CELLS.forEach(function (cellItem) {
    forksInCell(cellItem.id).forEach(function (c) {
      var b = bdFor(c, null, 'kbps_total', q, activeSeqs());
      var g = -deltaFor(c, 'wall', activeSeqs(), activeRates());
      var E = g - state.lambda * b;
      h += '<tr class="clickable' + (cellItem.id === state.paretoCell ? ' selected' : '') +
        '" data-cell="' + cellItem.id + '" data-cfg="' + c + '"><td>' + cellItem.label +
        '</td><td>' + esc(shortCfg(c)) + '</td><td class="num">' + pct(b) +
        '</td><td class="num">' + pct(g) + '</td><td class="num">' + fmt(E, 2) + '</td></tr>';
    });
  });
  var ct = document.getElementById('pareto-cells-table');
  ct.innerHTML = h + '</tbody>';
  Array.prototype.forEach.call(ct.querySelectorAll('tr.clickable'), function (tr) {
    tr.onclick = function () {
      state.paretoCell = tr.dataset.cell; state.paretoCfg = tr.dataset.cfg;
      var sel = document.getElementById('pareto-cell');
      sel.value = state.paretoCell;
      renderPareto();
    };
  });
  document.getElementById('pareto-cells-status').textContent = pts.length + ' pontos na célula atual';

  h = '<thead><tr><th>config</th><th class="num">BD-rate</th><th class="num">T%</th>' +
    '<th class="num">E = T − λ·BD</th></tr></thead><tbody><tr><td>baseline</td>' +
    '<td class="num">0,00%</td><td class="num">0,00%</td><td class="num">0,00</td></tr>';
  pts.slice().sort(function (a, b) {
    return (b.gain - state.lambda * b.bd) - (a.gain - state.lambda * a.bd);
  }).forEach(function (p) {
    h += '<tr><td>' + esc(shortCfg(p.cfg)) + '</td><td class="num">' + pct(p.bd) +
      '</td><td class="num">' + pct(p.gain) + '</td><td class="num">' +
      fmt(p.gain - state.lambda * p.bd, 2) + '</td></tr>';
  });
  document.getElementById('pareto-efficiency-table').innerHTML = h + '</tbody>';
  document.getElementById('pareto-method').innerHTML = [
    ['Cálculo', 'BD-rate por Bjontegaard cúbico (PCHIP + Simpson) entre cada fork e seu baseline, na taxa total.'],
    ['Ganho de tempo', 'T% = −Δwall% contra o baseline, agregado sobre as sequências e taxas ativas.'],
    ['IC95%', 'Bootstrap com 500 amostras das médias de wall por sequência/taxa (10 repetições cada).'],
    ['Frente de Pareto', 'Configurações não dominadas em (T alto, BD baixo); o anel marca a selecionada.'],
    ['Decisão', 'Escolhe a config com maior E = T − λ·BD, exigindo E > 0 e, se marcado, IC95% de T acima de zero.']
  ].map(function (r) { return '<div><b>' + esc(r[0]) + '</b> — ' + esc(r[1]) + '</div>'; }).join('');
}

/* ------------------------------ Tabelas ------------------------------ */
var AGG_COLS = [
  ['cenario', 'config'], ['baseline', 'baseline'],
  ['total', 'Δbits total %'], ['gvd', 'ΔGVD %'], ['avd', 'ΔAVD %'],
  ['d1', 'ΔD1 dB'], ['d2', 'ΔD2 dB'], ['y', 'ΔY dB'], ['u', 'ΔU dB'], ['v', 'ΔV dB'],
  ['pcqm', 'ΔPCQM %'], ['user', 'Δuser %'], ['wall', 'Δwall %'],
  ['bd_d1', 'BD D1 %'], ['bd_y', 'BD Y %'], ['bd_pcqm', 'BD PCQM %']
];
function aggRows() {
  var seqs = activeSeqs(), rates = activeRates();
  return FORKS.map(function (c) {
    var r = {cenario: c, baseline: baseOf(c)};
    AGG_COLS.slice(2).forEach(function (col) {
      var key = col[0];
      r[key] = key.indexOf('bd_') === 0 ?
        bdFor(c, null, 'kbps_total', Q_BY_ID[key.slice(3)], seqs) :
        deltaFor(c, key, seqs, rates);
    });
    return r;
  }).filter(function (r) { return state.cfgs[r.cenario]; });
}
function sortRows(rows, sort, getters) {
  return rows.slice().sort(function (a, b) {
    var x = getters[sort.col] ? getters[sort.col](a) : a[sort.col];
    var y = getters[sort.col] ? getters[sort.col](b) : b[sort.col];
    if (typeof x === 'string') return sort.dir * x.localeCompare(y);
    return sort.dir * ((isFinite(x) ? x : 0) - (isFinite(y) ? y : 0));
  });
}
function renderTables() {
  if (state.tableSub === 'agg') renderAgg();
  else renderCells();
}
function renderAgg() {
  var rows = sortRows(aggRows(), state.aggSort, {});
  var h = '<thead><tr>' + AGG_COLS.map(function (c) {
    return '<th class="num' + (state.aggSort.col === c[0] ? ' selected' : '') +
      '" data-col="' + c[0] + '">' + c[1] +
      (state.aggSort.col === c[0] ? (state.aggSort.dir > 0 ? ' ↑' : ' ↓') : '') + '</th>';
  }).join('') + '</tr></thead><tbody>';
  rows.forEach(function (r) {
    h += '<tr>';
    AGG_COLS.forEach(function (c) {
      var v = r[c[0]];
      if (typeof v === 'string') h += '<td>' + esc(shortCfg(v)) + '</td>';
      else {
        var psnr = ['d1', 'd2', 'y', 'u', 'v'].indexOf(c[0]) >= 0;
        h += '<td class="num"' + (isFinite(v) ? ' style="' +
          colorCell(v, psnr, psnr ? 1 : 8) + '"' : '') + '>' +
          (isFinite(v) ? (psnr ? (v > 0 ? '+' : '') + fmt(v, 3) : pct(v, 2)) : '—') + '</td>';
      }
    });
    h += '</tr>';
  });
  var t = document.getElementById('agg-table');
  t.innerHTML = h + '</tbody>';
  Array.prototype.forEach.call(t.querySelectorAll('th[data-col]'), function (th) {
    th.style.cursor = 'pointer';
    th.onclick = function () {
      if (state.aggSort.col === th.dataset.col) state.aggSort.dir *= -1;
      else state.aggSort = {col: th.dataset.col, dir: 1};
      renderAgg();
    };
  });
}
function filteredCells() {
  var q = state.cellSearch, shown = activeCfgs();
  return ROWS.filter(function (r) {
    return state.seqs[r.seq] && shown.indexOf(r.cenario) >= 0 && state.rates[r.taxa] &&
      (!q || (r.seq + ' ' + r.cenario + ' ' + r.taxa).toLowerCase().indexOf(q) >= 0);
  }).sort(function (a, b) {
    var x = a[state.cellSort.col], y = b[state.cellSort.col];
    if (typeof x === 'string') return state.cellSort.dir * x.localeCompare(y);
    return state.cellSort.dir * (x - y);
  });
}
var CELL_COLS = [
  ['seq', 'sequência'], ['cenario', 'config'], ['taxa', 'taxa'],
  ['kbps_total', 'kbps total'], ['kbps_gvd_payload', 'kbps GVD'],
  ['kbps_avd_payload', 'kbps AVD'], ['kbps_ovd', 'kbps OVD'],
  ['d1_psnr', 'D1'], ['d2_psnr', 'D2'], ['y_psnr', 'Y'], ['u_psnr', 'U'],
  ['v_psnr', 'V'], ['pcqm', 'PCQM'], ['mean_wall_10rep', 'wall (s)']
];
function renderCells() {
  var rs = filteredCells();
  var size = Number(document.getElementById('cell-page-size').value);
  var pages = Math.max(1, Math.ceil(rs.length / size));
  state.cellPage = Math.min(state.cellPage, pages - 1);
  var slice = rs.slice(state.cellPage * size, (state.cellPage + 1) * size);
  var h = '<thead><tr>' + CELL_COLS.map(function (c) {
    return '<th class="num' + (state.cellSort.col === c[0] ? ' selected' : '') +
      '" data-col="' + c[0] + '">' + c[1] +
      (state.cellSort.col === c[0] ? (state.cellSort.dir > 0 ? ' ↑' : ' ↓') : '') + '</th>';
  }).join('') + '</tr></thead><tbody>';
  slice.forEach(function (r) {
    h += '<tr' + (!baseOf(r.cenario) ? ' class="base-row"' : '') + '>';
    CELL_COLS.forEach(function (c) {
      var v = r[c[0]];
      h += '<td class="num">' + (typeof v === 'string' ? esc(shortCfg(v)) :
        fmt(v, c[0] === 'pcqm' ? 6 : 2)) + '</td>';
    });
    h += '</tr>';
  });
  var t = document.getElementById('cells-table');
  t.innerHTML = h + '</tbody>';
  Array.prototype.forEach.call(t.querySelectorAll('th[data-col]'), function (th) {
    th.style.cursor = 'pointer';
    th.onclick = function () {
      if (state.cellSort.col === th.dataset.col) state.cellSort.dir *= -1;
      else state.cellSort = {col: th.dataset.col, dir: 1};
      renderCells();
    };
  });
  document.getElementById('cells-page-info').textContent =
    (rs.length ? state.cellPage * size + 1 : 0) + '–' +
    Math.min((state.cellPage + 1) * size, rs.length) + ' de ' + rs.length;
}
function downloadCSV(name, header, lines) {
  var blob = new Blob(['\ufeff' + [header].concat(lines).join('\r\n') + '\r\n'],
    {type: 'text/csv;charset=utf-8;'});
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  URL.revokeObjectURL(a.href);
}
function exportAgg() {
  downloadCSV('vpcc_agregados.csv', AGG_COLS.map(function (c) { return c[0]; }).join(','),
    aggRows().map(function (r) {
      return AGG_COLS.map(function (c) { return r[c[0]]; }).join(',');
    }));
}
function exportCells() {
  var header = CELL_COLS.map(function (c) { return c[0]; });
  downloadCSV('vpcc_celulas.csv', header.join(','),
    filteredCells().map(function (r) { return header.map(function (k) { return r[k]; }).join(','); }));
}

/* ------------------------------- Tempos ------------------------------- */
function repStats(cfg, seq, rate) {
  var rs = REPS[seq + '|' + cfg + '|' + rate] || [];
  var v = rs.map(function (r) { return r[state.repField]; }).filter(isFinite);
  if (!v.length) return null;
  var s = v.slice().sort(function (a, b) { return a - b; });
  return {n: v.length, mean: mean(v), median: median(v), min: s[0],
    max: s[s.length - 1], reps: rs};
}
function renderTime() {
  document.getElementById('time-hint').textContent =
    'Tempo de encode em ' + state.timeField + ' — 10 repetições por célula.';
  var cfgs = activeCfgs(), forks = cfgs.filter(function (c) { return baseOf(c); });
  var seqs = state.timeSeq === 'avg' ? SEQS : [state.timeSeq];
  var rates = activeRates();
  var svg = document.getElementById('time-svg');
  clear(svg);
  var W = 980, H = 420, ml = 70, mr = 24, mt = 26, mb = 74;
  var pw = W - ml - mr, ph = H - mt - mb;
  var vmin = -50, vmax = 25;
  var Y = function (v) { return mt + (vmax - Math.max(vmin, Math.min(vmax, v))) / (vmax - vmin) * ph; };
  niceTicks(vmin, vmax, 6).forEach(function (v) {
    var py = Y(v);
    el('line', {x1: ml, y1: py, x2: ml + pw, y2: py,
      'class': v === 0 ? 'zero' : 'grid'}, svg);
    svgText(svg, ml - 8, py + 4, pct(v, 0), 'tick-text', 'end');
  });
  if (!forks.length) {
    svgText(svg, 490, 200, 'Sem configurações selecionadas.', 'axis-label', 'middle');
  } else {
    var gw = pw / forks.length;
    forks.forEach(function (c, i) {
      var du = deltaFor(c, 'user', seqs, rates), dw = deltaFor(c, 'wall', seqs, rates);
      [['user', du, '#2563eb'], ['wall', dw, '#059669']].forEach(function (z, j) {
        var x = ml + i * gw + gw / 2 - 24 + j * 22;
        var y0 = Y(0), y1 = Y(z[1]);
        var rect = el('rect', {x: x, y: Math.min(y0, y1), width: 18,
          height: Math.max(1, Math.abs(y0 - y1)), fill: z[2], rx: 2}, svg);
        bindTip(rect, '<div class="tt-title">' + esc(shortCfg(c)) + ' · ' + z[0] + '</div>' + pct(z[1]));
        svgText(svg, x + 9, y1 + (z[1] >= 0 ? -6 : 15), pct(z[1], 1), 'tick-text', 'middle');
      });
      svgText(svg, ml + i * gw + gw / 2, mt + ph + 18, shortCfg(c), 'axis-label', 'middle');
    });
  }
  renderTimeCurves();
  renderReps();
  renderTimeDelta();
}
function renderTimeCurves() {
  var q = Q_BY_ID[state.quality], field = state.timeField;
  var cfgs = activeCfgs(), seqs = activeSeqs();
  var series = cfgs.map(function (c) {
    return {cfg: c, pts: activeRates().map(function (r) {
      var cells = seqs.map(function (s) { return BY_KEY[s + '|' + c + '|' + r]; })
        .filter(function (z) { return z && isFinite(z[q.key]); });
      var times = seqs.map(function (s) {
        var rs = REPS[s + '|' + c + '|' + r] || [];
        return mean(rs.map(function (x) { return x[field]; }));
      });
      return {rate: r, t: mean(times), q: aggQuality(cells, q),
              b: mean(cells.map(function (z) { return z.kbps_total; }))};
    })};
  });
  function draw(id, yKey, yLabel, isBits) {
    var svg = document.getElementById(id);
    clear(svg);
    var W = 620, H = 420, ml = 60, mr = 18, mt = 24, mb = 52;
    var pw = W - ml - mr, ph = H - mt - mb;
    var all = [];
    series.forEach(function (s) { s.pts.forEach(function (p) { all.push(p); }); });
    var xs = all.map(function (p) { return p.t; }), ys = all.map(function (p) { return p[yKey]; });
    if (!xs.length) { svgText(svg, 310, 200, 'Sem dados.', 'axis-label', 'middle'); return; }
    var x0 = 0, x1 = Math.max.apply(null, xs) * 1.08;
    var y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    if (isBits) y0 = 0; else { var pad = (y1 - y0) * 0.08 || 1; y0 -= pad; y1 += pad; }
    var X = function (v) { return ml + (v - x0) / (x1 - x0) * pw; };
    var Y = function (v) { return mt + (y1 - v) / (y1 - y0) * ph; };
    niceTicks(x0, x1, 5).forEach(function (v) {
      var px = X(v);
      el('line', {x1: px, y1: mt, x2: px, y2: mt + ph, 'class': 'grid'}, svg);
      svgText(svg, px, mt + ph + 18, fmt(v, 0), 'tick-text', 'middle');
    });
    niceTicks(y0, y1, 5).forEach(function (v) {
      var py = Y(v);
      el('line', {x1: ml, y1: py, x2: ml + pw, y2: py, 'class': 'grid'}, svg);
      svgText(svg, ml - 6, py + 4, isBits ? (v / 1000).toFixed(0) + 'k' : fmt(v, 1), 'tick-text', 'end');
    });
    svgText(svg, ml + pw / 2, H - 10, 'tempo ' + field + ' (s)', 'axis-label', 'middle');
    svgText(svg, 14, mt + ph / 2, yLabel, 'axis-label', 'middle')
      .setAttribute('transform', 'rotate(-90 14 ' + (mt + ph / 2) + ')');
    series.forEach(function (s) {
      var p = s.pts.filter(function (z) { return isFinite(z.t) && isFinite(z[yKey]); });
      if (p.length < 2) return;
      p.sort(function (a, b) { return a.t - b.t; });
      el('path', {d: p.map(function (z, i) {
        return (i ? 'L' : 'M') + X(z.t).toFixed(1) + ',' + Y(z[yKey]).toFixed(1);
      }).join(' '), fill: 'none', stroke: color(s.cfg), 'stroke-width': 2,
        'stroke-dasharray': baseOf(s.cfg) ? '6 4' : 'none'}, svg);
      p.forEach(function (z) {
        var dot = markerNode(markerOf(s.cfg), X(z.t), Y(z[yKey]), 4.6, color(s.cfg), svg);
        bindTip(dot, '<div class="tt-title">' + esc(shortCfg(s.cfg)) + '</div>' + z.rate +
          '<br>' + field + ' ' + fmt(z.t, 2) + ' s<br>' + yLabel + ' ' + fmt(z[yKey], 2));
      });
    });
  }
  draw('time-quality-svg', 'q', q.label, false);
  draw('time-bitrate-svg', 'b', 'kbps total', true);
  var legend = document.getElementById('time-legend');
  clear(legend);
  cfgs.forEach(function (c) {
    var b = document.createElement('button');
    b.innerHTML = legendMarker(c) + ' ' + esc(shortCfg(c));
    legend.appendChild(b);
  });
  document.getElementById('time-curve-hint').textContent =
    'Cada ponto é uma taxa R1→R5; configs tracejadas são baselines.';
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
  var bw = pw / st.n;
  st.reps.forEach(function (r, i) {
    var v = r[state.repField], x = ml + i * bw + bw * 0.15;
    var rect = el('rect', {x: x, y: Y(v), width: bw * 0.7, height: Y(0) - Y(v),
      fill: color(state.repCfg), rx: 2}, svg);
    bindTip(rect, '<div class="tt-title">rep' + String(i + 1).padStart(2, '0') + '</div>' +
      esc(r.node) + '<br>' + state.repField + ': ' + fmt(v, 2) + ' s');
    svgText(svg, x + bw * 0.35, mt + ph + 18, String(i + 1), 'tick-text', 'middle');
  });
  el('line', {x1: ml, y1: Y(st.mean), x2: ml + pw, y2: Y(st.mean), 'class': 'zero'}, svg);
  stats.innerHTML = '<tbody>' +
    [['célula', state.repSeq + ' / ' + shortCfg(state.repCfg) + ' / ' + state.repRate],
     ['repetições', st.n], ['média', fmt(st.mean, 3) + ' s'],
     ['mediana', fmt(st.median, 3) + ' s'], ['mínimo', fmt(st.min, 3) + ' s'],
     ['máximo', fmt(st.max, 3) + ' s']
    ].map(function (r) { return '<tr><td>' + esc(r[0]) + '</td><td class="num">' + esc(r[1]) + '</td></tr>'; }).join('') +
    '</tbody>';
}
function renderTimeDelta() {
  var h = '<thead><tr><th>sequência</th>' + FORKS.filter(function (c) { return state.cfgs[c]; })
    .map(function (c) { return '<th class="num">' + esc(shortCfg(c)) + '</th>'; }).join('') +
    '</tr></thead><tbody>';
  SEQS.filter(function (s) { return state.seqs[s]; }).forEach(function (s) {
    h += '<tr><td>' + esc(s) + '</td>';
    FORKS.filter(function (c) { return state.cfgs[c]; }).forEach(function (c) {
      var du = deltaFor(c, 'user', [s], RATES), dw = deltaFor(c, 'wall', [s], RATES);
      h += '<td class="num">' + pct(du, 1) + ' / ' + pct(dw, 1) + '</td>';
    });
    h += '</tr>';
  });
  document.getElementById('time-delta-table').innerHTML = h + '</tbody>';
}

/* ------------------------------- Sobre ------------------------------- */
function aboutHTML() {
  return [
    ['Origem', 'Campanha de encodes <b>' + esc(M.campaign_encode) + '</b> (2250 bitstreams) e ' +
      'qualidade <b>' + esc(M.campaign_quality) + '</b> (225 células, rep01). TAG: ' + esc(M.tag) + '.'],
    ['Grade', SEQS.length + ' sequências × ' + FORKS.length + ' forks × ' + RATES.length +
      ' taxas × ' + M.frames + ' quadros, vox10. Baseline: uvgVPCCenc upstream; fork: uvgVPCCenc-fast.'],
    ['Taxas', 'R1 32-42-2, R2 28-37-2, R3 24-32-2, R4 20-27-2, R5 16-22-2.'],
    ['Substreams', 'Bytes lidos das unidades V3C no .vpcc: VPS(0), AD(1), OVD(2), GVD(3), AVD(4). O OVD não é eixo de BD, mas entra no total.'],
    ['Qualidade', 'D1/D2 = 10·log10(3·1023²/MSE); Y/U/V = −10·log10(MSE); PCQM (menor é melhor). Agregação por SSE/MSE, nunca média de dB.'],
    ['BD', 'Bjontegaard cúbico monotônico (PCHIP) + Simpson, 1000 intervalos, sobre a interseção dos domínios de qualidade.'],
    ['Tempo', 'Média de 10 repetições por célula. Bitstreams byte-idênticos entre repetições; só o tempo varia.'],
    ['Pareto', 'E = T% − λ·BD%; T% é o ganho de wall contra o baseline, com IC95% por bootstrap de 500 amostras.']
  ].map(function (r) { return '<div><b>' + r[0] + '</b> — ' + r[1] + '</div>'; }).join('');
}

/* -------------------------------- main -------------------------------- */
function render() {
  if (state.tab === 'rd') renderRD();
  else if (state.tab === 'overview') renderOverview();
  else if (state.tab === 'pareto') renderPareto();
  else if (state.tab === 'tables') renderTables();
  else if (state.tab === 'time') renderTime();
}
initControls();
render();
})();
