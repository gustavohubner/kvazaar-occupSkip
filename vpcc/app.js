/* V-PCC final — qualidade, bitrate e tempo.
   Dados: window.VPCC_DATA (data.js). Sem frameworks, sem rede.
   Estrutura, animações e gráficos no mesmo padrão do site do kvazaar
   (sites/resultados_interativos): números das tabelas interpolados e
   geometria dos SVG animada entre renders. O BD-rate é calculado no
   navegador (PCHIP cúbico monotônico + Simpson). */
(function () {
'use strict';

var D = window.VPCC_DATA;
if (!D) { document.body.textContent = 'Could not load data.js.'; return; }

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

var RATE_AXES = [
  {id: 'total', key: 'kbps_total', short: 'Total', label: 'Total (.vpcc)'},
  {id: 'geom', key: 'kbps_gvd_payload', short: 'GVD', label: 'GVD (geometry)'},
  {id: 'attr', key: 'kbps_avd_payload', short: 'AVD', label: 'AVD (attribute)'}
];
var METRICS = [
  {id: 'd1', key: 'd1_psnr', mse: 'd1_mse', label: 'D1', unit: ' dB',
    geomFactor: true},
  {id: 'd2', key: 'd2_psnr', mse: 'd2_mse', label: 'D2', unit: ' dB',
    geomFactor: true},
  {id: 'y', key: 'y_psnr', mse: 'y_mse', label: 'Y', unit: ' dB'},
  {id: 'u', key: 'u_psnr', mse: 'u_mse', label: 'U', unit: ' dB'},
  {id: 'v', key: 'v_psnr', mse: 'v_mse', label: 'V', unit: ' dB'},
  {id: 'pcqm', key: 'pcqm', label: 'PCQM', lower: true, digits: 5}
];
var AXIS_BY_ID = {}, METRIC_BY_ID = {};
RATE_AXES.forEach(function (a) { AXIS_BY_ID[a.id] = a; });
METRICS.forEach(function (m) { METRIC_BY_ID[m.id] = m; });
var FORK_CFGS = CFGS.filter(function (c) { return BASELINE_OF[c]; });
var CELLS = [
  {speed: 'slow', mode: 'ra', short: 'slow RA'},
  {speed: 'slow', mode: 'ai', short: 'slow AI'},
  {speed: 'fast', mode: 'ra', short: 'fast RA'},
  {speed: 'fast', mode: 'ai', short: 'fast AI'}
];

var state = {
  metric: 'd1', rateAxis: 'total',
  seqs: setOf(SEQS), cfgs: setOf(FORK_CFGS), rates: setOf(RATES),
  labels: true, hidden: {},
  tab: 'time', sub: 'agg', bdAgg: 'mean',
  aggSort: null, cellSort: {col: 'seq', dir: 1}, cellPage: 0, cellSearch: '',
  timeField: 'wall', timeYMode: 'absolute', timeSeq: 'avg',
  repCfg: FORK_CFGS[0], repSeq: SEQS[0], repRate: RATES[0]
};
var BY_KEY = {};
ROWS.forEach(function (r) {
  BY_KEY[r.seq + '|' + r.cenario + '|' + r.taxa] = r;
});

/* ---------------------------- utilidades ---------------------------- */
function setOf(a) { var s = {}; a.forEach(function (v) { s[v] = true; }); return s; }
function keysOf(s) { return Object.keys(s); }
function color(cfg) {
  return CFG_COLOR[cfg] || FALLBACK[CFGS.indexOf(cfg) % FALLBACK.length];
}
function shortCfg(c) {
  return c.replace(/^final_/, '').replace(/^baseline_/, 'base ');
}
function cellIdOf(cfg) {
  var p = cfg.replace(/^(final|baseline)_/, '').split('_');
  return p[0] + '|' + p[1];
}
function cellOf(cfg) {
  var id = cellIdOf(cfg);
  for (var i = 0; i < CELLS.length; i++) {
    if (CELLS[i].speed + '|' + CELLS[i].mode === id) return CELLS[i];
  }
  return null;
}
function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function fmt(v, nd) {
  if (v === null || v === undefined || isNaN(v) || !isFinite(v)) return '—';
  return Number(v).toLocaleString('en-US', {
    minimumFractionDigits: nd === undefined ? 2 : nd,
    maximumFractionDigits: nd === undefined ? 2 : nd
  });
}
function pct(v, digits) {
  if (!isFinite(v)) return '—';
  return (v > 0 ? '+' : '') + fmt(v, digits === undefined ? 2 : digits) + '%';
}
function signed(v, digits) {
  if (!isFinite(v)) return '—';
  return (v > 0 ? '+' : '') + fmt(v, digits === undefined ? 3 : digits);
}
function mean(a) {
  return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : NaN;
}
function median(a) {
  if (!a.length) return NaN;
  var b = a.slice().sort(function (x, y) { return x - y; });
  var n = b.length;
  return n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2;
}
function stdev(a) {
  if (a.length < 2) return NaN;
  var m = mean(a);
  return Math.sqrt(a.reduce(function (s, v) { return s + (v - m) * (v - m); }, 0) /
    (a.length - 1));
}
function activeSeqs() { return SEQS.filter(function (s) { return state.seqs[s]; }); }
function activeRates() { return RATES.filter(function (r) { return state.rates[r]; }); }
function activeForks() {
  return FORK_CFGS.filter(function (c) { return state.cfgs[c]; });
}
function baseOf(cfg) { return BASELINE_OF[cfg] || null; }
function axis() { return AXIS_BY_ID[state.rateAxis]; }
function metric() { return METRIC_BY_ID[state.metric]; }
function compatibleMetrics(axisId) {
  if (axisId === 'geom') return ['d1', 'd2'];
  if (axisId === 'attr') return ['y', 'u', 'v'];
  return METRICS.map(function (m) { return m.id; });
}
function metricLabel(id) { return METRIC_BY_ID[id].label; }
function rateValue(r) { return Number(r[axis().key]); }
function rowFor(cfg, seq, rate) { return BY_KEY[seq + '|' + cfg + '|' + rate]; }
function rowsOf(cfg, seqs, rates) {
  var out = [];
  (seqs || activeSeqs()).forEach(function (s) {
    (rates || activeRates()).forEach(function (r) {
      var c = rowFor(cfg, s, r);
      if (c) out.push(c);
    });
  });
  return out;
}
function shapeOf(fork, list) {
  var i = (list || []).indexOf(fork);
  return i === 1 ? 'square' : 'circle';
}

/* --------------------------- utilidades SVG ------------------------- */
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
function markerNode(shape, cx, cy, r, col, filled, key, parent) {
  var attrs = {
    fill: filled ? col : '#fff',
    stroke: col,
    'stroke-width': filled ? 1.4 : 2
  };
  if (key) attrs['data-anim-key'] = key;
  if (shape === 'square') {
    return el('rect', Object.assign({
      x: cx - r, y: cy - r, width: 2 * r, height: 2 * r, rx: 1.5
    }, attrs), parent);
  }
  return el('circle', Object.assign({cx: cx, cy: cy, r: r}, attrs), parent);
}
function niceTicks(min, max, n) {
  n = n || 6;
  if (!isFinite(min) || !isFinite(max) || max <= min) return [min];
  var raw = (max - min) / n;
  var mag = Math.pow(10, Math.floor(Math.log10(raw)));
  var norm = raw / mag;
  var step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
  var out = [];
  for (var v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) {
    out.push(Number(v.toPrecision(12)));
  }
  return out;
}
function logTicks(lo, hi) {
  var out = [];
  var e0 = Math.floor(Math.log10(lo)), e1 = Math.ceil(Math.log10(hi));
  for (var e = e0; e <= e1; e++) {
    [1, 2, 5].forEach(function (m) {
      var v = m * Math.pow(10, e);
      if (v >= lo && v <= hi) out.push(v);
    });
  }
  return out;
}
function domain(vals, padFrac) {
  var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
  if (!isFinite(lo)) return [0, 1];
  if (lo === hi) { var d = Math.abs(lo) * 0.05 || 1; return [lo - d, hi + d]; }
  var pad = (hi - lo) * (padFrac === undefined ? 0.07 : padFrac);
  return [lo - pad, hi + pad];
}

/* ------------------ transições e números animados ------------------- */
/* Mesma máquina do site do kvazaar: antes de cada render guarda os valores
   atuais (texto das tabelas e atributos dos SVG); depois interpola até os
   novos valores com requestAnimationFrame. */
var TWEEN_MS = 500;
var REDUCE_MOTION = window.matchMedia &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;
var tweenPrev = {}, tweenRuns = {};
var renderedViews = {};
var NUM_RE = /(^|[^A-Za-zÀ-ÿ\d])([-+]?(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?))(?=$|[^A-Za-zÀ-ÿ\d])/;

function parseNum(s) { return Number(s.replace(/,/g, '')); }
function tokenParts(text) {
  var re = new RegExp(NUM_RE.source, 'g'), m, out = [];
  while ((m = re.exec(text)) !== null) {
    var v = parseNum(m[2]);
    if (isFinite(v)) {
      out.push({start: m.index + m[1].length, end: re.lastIndex,
        text: m[2], value: v});
    }
  }
  return out;
}
function formatToken(v, sample) {
  var dot = sample.indexOf('.');
  var dec = dot < 0 ? 0 : sample.length - dot - 1;
  var s = fmt(v, dec);
  if (sample.charAt(0) === '+' && v >= 0 && s.charAt(0) !== '+') s = '+' + s;
  return s;
}
function assignTweenKeys(root) {
  Array.prototype.forEach.call(root.querySelectorAll('table.data'), function (t) {
    var tid = t.id || 'table';
    Array.prototype.forEach.call(t.querySelectorAll('thead tr, tbody tr'),
      function (tr, ri) {
        Array.prototype.forEach.call(tr.children, function (td, ci) {
          td.setAttribute('data-tween-key', 't|' + tid + '|' + ri + '|' + ci);
        });
      });
  });
}
function captureTween(root) {
  if (REDUCE_MOTION) return;
  assignTweenKeys(root);
  Array.prototype.forEach.call(root.querySelectorAll('[data-tween-key]'),
    function (n) {
      var p = tokenParts(n.textContent);
      if (p.length) {
        tweenPrev[n.getAttribute('data-tween-key')] =
          p.map(function (x) { return x.value; });
      }
    });
}
function applyTween(root) {
  assignTweenKeys(root);
  if (REDUCE_MOTION) return;
  Array.prototype.forEach.call(root.querySelectorAll('[data-tween-key]'),
    function (n) {
      var key = n.getAttribute('data-tween-key');
      var from = tweenPrev[key];
      if (!from) return;
      var parts = tokenParts(n.textContent);
      if (!parts.length || parts.length !== from.length) return;
      var finalText = n.textContent;
      var to = parts.map(function (x) { return x.value; });
      if (from.every(function (v, i) { return Math.abs(v - to[i]) < 1e-9; })) {
        return;
      }
      if (tweenRuns[key]) cancelAnimationFrame(tweenRuns[key]);
      var start = null;
      function frame(ts) {
        if (start === null) start = ts;
        var k = Math.min(1, (ts - start) / TWEEN_MS);
        var e = 1 - Math.pow(1 - k, 3);
        var out = finalText;
        for (var i = parts.length - 1; i >= 0; i--) {
          var p = parts[i];
          var s = formatToken(from[i] + (to[i] - from[i]) * e, p.text);
          out = out.slice(0, p.start) + s + out.slice(p.end);
        }
        n.textContent = out;
        if (k < 1) tweenRuns[key] = requestAnimationFrame(frame);
        else {
          n.textContent = finalText;
          delete tweenRuns[key];
          delete tweenPrev[key];
        }
      }
      tweenRuns[key] = requestAnimationFrame(frame);
    });
}

/* Movimento dos elementos SVG: mesmas chaves, atributos interpolados. */
var ANIM_ATTRS = ['x', 'y', 'width', 'height', 'cx', 'cy', 'r', 'x1', 'x2', 'y1', 'y2'];
var animPrev = {}, animRuns = {};
function pathNums(d) {
  var re = /-?\d+(?:\.\d+)?/g, m, out = [];
  while ((m = re.exec(d)) !== null) out.push(Number(m[0]));
  return out;
}
function assignAnimKeys(root) {
  Array.prototype.forEach.call(root.querySelectorAll('svg'), function (s) {
    var sid = s.id || 'svg', counters = {};
    Array.prototype.forEach.call(s.querySelectorAll('rect, circle, path'),
      function (n) {
        if (n.hasAttribute('data-anim-key')) return;
        var tag = n.nodeName.toLowerCase();
        counters[tag] = (counters[tag] || 0) + 1;
        n.setAttribute('data-anim-key', sid + '|' + tag + '|' + counters[tag]);
      });
  });
}
function captureAttrs(root) {
  if (REDUCE_MOTION) return;
  assignAnimKeys(root);
  Array.prototype.forEach.call(root.querySelectorAll('[data-anim-key]'),
    function (n) {
      var vals = {};
      ANIM_ATTRS.forEach(function (a) {
        var v = n.getAttribute(a);
        if (v !== null && isFinite(Number(v))) vals[a] = Number(v);
      });
      var d = n.getAttribute('d');
      if (d !== null) vals.d = pathNums(d);
      if (Object.keys(vals).length) {
        animPrev[n.getAttribute('data-anim-key')] = vals;
      }
    });
}
function applyAttrs(root) {
  if (REDUCE_MOTION) return;
  assignAnimKeys(root);
  Array.prototype.forEach.call(root.querySelectorAll('[data-anim-key]'),
    function (n) {
      var key = n.getAttribute('data-anim-key'), from = animPrev[key];
      if (!from) return;
      var to = {};
      ANIM_ATTRS.forEach(function (a) {
        var v = n.getAttribute(a);
        if (v !== null && isFinite(Number(v))) to[a] = Number(v);
      });
      var finalD = n.getAttribute('d');
      if (finalD !== null) to.d = pathNums(finalD);
      var attrs = Object.keys(from).filter(function (a) {
        if (a === 'd') return to.d && to.d.length === from.d.length;
        return a in to;
      });
      var changed = attrs.filter(function (a) {
        if (a === 'd') return from.d.some(function (v, i) {
          return Math.abs(v - to.d[i]) > .05;
        });
        return Math.abs(from[a] - to[a]) > .05;
      });
      if (!changed.length) return;
      if (animRuns[key]) cancelAnimationFrame(animRuns[key]);
      var start = null;
      function frame(ts) {
        if (start === null) start = ts;
        var k = Math.min(1, (ts - start) / TWEEN_MS);
        var e = 1 - Math.pow(1 - k, 3);
        changed.forEach(function (a) {
          if (a === 'd') {
            var i = 0;
            var out = finalD.replace(/-?\d+(?:\.\d+)?/g, function () {
              var v = from.d[i] + (to.d[i] - from.d[i]) * e;
              i++;
              return v.toFixed(1);
            });
            n.setAttribute('d', out);
          } else {
            n.setAttribute(a, from[a] + (to[a] - from[a]) * e);
          }
        });
        if (k < 1) animRuns[key] = requestAnimationFrame(frame);
        else {
          changed.forEach(function (a) {
            n.setAttribute(a, a === 'd' ? finalD : to[a]);
          });
          delete animRuns[key];
          delete animPrev[key];
        }
      }
      animRuns[key] = requestAnimationFrame(frame);
    });
}

/* ------------------------------ tooltip ----------------------------- */
var tip = document.getElementById('tooltip');
function showTip(html, ev) {
  tip.innerHTML = html;
  tip.style.display = 'block';
  moveTip(ev);
}
function moveTip(ev) {
  var x = ev.clientX + 14, y = ev.clientY + 14;
  var r = tip.getBoundingClientRect();
  if (x + r.width > window.innerWidth - 8) x = ev.clientX - r.width - 14;
  if (y + r.height > window.innerHeight - 8) y = ev.clientY - r.height - 14;
  tip.style.left = Math.max(4, x) + 'px';
  tip.style.top = Math.max(4, y) + 'px';
}
function hideTip() { tip.style.display = 'none'; }
function bindTip(node, html) {
  node.addEventListener('mouseenter', function (e) { showTip(html, e); });
  node.addEventListener('mousemove', moveTip);
  node.addEventListener('mouseleave', hideTip);
}

/* ---------------------------- agregações ---------------------------- */
function qAll(rows) {
  var out = {};
  METRICS.forEach(function (m) {
    if (m.mse) {
      var vals = rows.map(function (r) { return Number(r[m.mse]); })
        .filter(isFinite);
      if (!vals.length) { out[m.id] = NaN; return; }
      var mse = mean(vals);
      out[m.id] = m.geomFactor ?
        10 * Math.log10(3 * 1023 * 1023 / mse) : -10 * Math.log10(mse);
    } else {
      out[m.id] = mean(rows.map(function (r) {
        return Number(r[m.key]); }).filter(isFinite));
    }
  });
  return out;
}
function qAgg(rows, met) { return qAll(rows)[met.id]; }

function repsOf(cfg, seq, rate) {
  return REPS[seq + '|' + cfg + '|' + rate] || [];
}
function repMean(cfg, seq, rate, field) {
  var rs = repsOf(cfg, seq, rate);
  if (!rs.length) {
    var r = rowFor(cfg, seq, rate);
    return r && field === 'wall' ? Number(r.mean_wall_10rep) : NaN;
  }
  return mean(rs.map(function (x) { return Number(x[field]); }));
}
function meanTime(rows, field) {
  return mean(rows.map(function (r) {
    return repMean(r.cenario, r.seq, r.taxa, field);
  }).filter(isFinite));
}
function gainOf(cfg, seqs, rates, field) {
  var b = baseOf(cfg);
  if (!b) return 0;
  var wf = meanTime(rowsOf(cfg, seqs, rates), field);
  var wb = meanTime(rowsOf(b, seqs, rates), field);
  return (isFinite(wf) && isFinite(wb) && wb) ? 100 * (1 - wf / wb) : NaN;
}
function aggCfg(cfg, seqs, rates) {
  seqs = seqs || activeSeqs();
  rates = rates || activeRates();
  var b = baseOf(cfg);
  var rows = rowsOf(cfg, seqs, rates);
  var brows = b ? rowsOf(b, seqs, rates) : [];
  var q = qAll(rows), bq = qAll(brows);
  var kbps = mean(rows.map(rateValue));
  var bkbps = mean(brows.map(rateValue));
  var dq = {};
  METRICS.forEach(function (m) { dq[m.id] = q[m.id] - bq[m.id]; });
  return {
    cfg: cfg, ref: b || '—', n: rows.length, rows: rows,
    kbps: kbps, bKbps: bkbps,
    bytes: mean(rows.map(function (r) { return Number(r.mean_bytes_10rep); })),
    q: q, bq: bq, dq: dq,
    dBits: (b && isFinite(kbps) && isFinite(bkbps) && bkbps) ?
      100 * (kbps / bkbps - 1) : 0,
    wall: meanTime(rows, 'wall'), user: meanTime(rows, 'user'),
    gain: b ? gainOf(cfg, seqs, rates, 'wall') : 0,
    gainUser: b ? gainOf(cfg, seqs, rates, 'user') : 0,
    bd: b ? bdOf(cfg, seqs, metric(), axis()) : null
  };
}

/* ---------------------- PCHIP + Simpson (BD) ----------------------- */
/* Mesmo algoritmo do scipy.interpolate.PchipInterpolator: tangentes
   harmônicas nos pontos internos e fórmula unilateral nas pontas. */
function pchip(xs, ys) {
  var n = xs.length, i;
  var h = [], d = [], m = new Array(n);
  for (i = 0; i < n - 1; i++) {
    h.push(xs[i + 1] - xs[i]);
    d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  }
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
function bdOf(cfg, seqs, met, ax) {
  var b = baseOf(cfg);
  if (!b) return null;
  var pa = [], pt = [];
  (seqs || activeSeqs()).forEach(function (s) {
    var ar = RATES.map(function (r) { return rowFor(b, s, r); }).filter(Boolean);
    var tr = RATES.map(function (r) { return rowFor(cfg, s, r); }).filter(Boolean);
    if (ar.length === RATES.length && tr.length === RATES.length) {
      pa = pa.concat(ar);
      pt = pt.concat(tr);
    }
  });
  if (pa.length < RATES.length) return null;
  return bdRate(pa, pt, ax.key, met);
}

/* ---------------------------- controles ---------------------------- */
var SEG_FIELD = {
  'seg-metric': 'metric',
  'seg-rate': 'rateAxis', 'seg-time-ymode': 'timeYMode',
  'seg-time-field': 'timeField'
};
function makeSeg(id, items, field, labelFn) {
  var box = document.getElementById(id);
  clear(box);
  items.forEach(function (v) {
    var b = document.createElement('button');
    b.textContent = labelFn ? labelFn(v) : v;
    b.dataset.value = v;
    b.addEventListener('click', function () {
      state[field] = v;
      if (field === 'rateAxis') {
        var allowed = compatibleMetrics(v);
        if (allowed.indexOf(state.metric) < 0) state.metric = allowed[0];
        makeSeg('seg-metric', allowed, 'metric', metricLabel);
      }
      syncSeg(id);
      render();
    });
    box.appendChild(b);
  });
  syncSeg(id);
}
function syncSeg(id) {
  var box = document.getElementById(id);
  var field = SEG_FIELD[id];
  Array.prototype.forEach.call(box.children, function (b) {
    b.classList.toggle('on', b.dataset.value === state[field]);
  });
}
function hexRgb(hex) {
  var h = String(hex).replace('#', '');
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16)];
}
function withAlpha(hex, a) {
  var c = hexRgb(hex);
  return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
}
function paintCfgChip(b, cfg) {
  var col = color(cfg);
  var on = !!state.cfgs[cfg];
  b.style.borderColor = col;
  b.style.color = on ? '#fff' : col;
  b.style.background = on ? col : withAlpha(col, 0.14);
}
function makeChips(id, items, field, colored) {
  var box = document.getElementById(id);
  clear(box);
  items.forEach(function (v) {
    var b = document.createElement('button');
    b.className = 'chip' + (state[field][v] ? ' on' : '') +
      (field === 'cfgs' ? ' chip-cfg' : '');
    b.dataset.v = v;
    b.textContent = field === 'cfgs' ? shortCfg(v) : v;
    b.title = field === 'cfgs' ? v : v;
    if (colored && field === 'cfgs') paintCfgChip(b, v);
    b.addEventListener('click', function () {
      state[field][v] = !state[field][v];
      state.cellPage = 0;
      syncChips(id, field);
      refreshCounts();
      fillRepSelects();
      render();
    });
    box.appendChild(b);
  });
  refreshCounts();
}
function syncChips(id, field) {
  Array.prototype.forEach.call(document.getElementById(id).children, function (b) {
    b.classList.toggle('on', !!state[field][b.dataset.v]);
    if (field === 'cfgs') paintCfgChip(b, b.dataset.v);
  });
}
function refreshCounts() {
  document.getElementById('seq-count').textContent =
    '(' + activeSeqs().length + '/' + SEQS.length + ')';
  document.getElementById('cfg-count').textContent =
    '(' + activeForks().length + '/' + FORK_CFGS.length + ')';
  document.getElementById('rate-count').textContent =
    '(' + activeRates().length + '/' + RATES.length + ')';
}
function setAll(id, field, values) {
  state[field] = setOf(values);
  syncChips(id, field);
  refreshCounts();
  fillRepSelects();
  render();
}
function setNone(id, field) {
  state[field] = {};
  syncChips(id, field);
  refreshCounts();
  fillRepSelects();
  render();
}
function fillSelect(sel, values, selected, labelFn) {
  clear(sel);
  values.forEach(function (v) {
    var o = document.createElement('option');
    o.value = v;
    o.textContent = labelFn ? labelFn(v) : v;
    sel.appendChild(o);
  });
  sel.value = selected;
}
function fillRepSelects() {
  var cfgs = activeForks().length ? activeForks() : FORK_CFGS;
  var seqs = activeSeqs().length ? activeSeqs() : SEQS;
  var rates = activeRates().length ? activeRates() : RATES;
  if (cfgs.indexOf(state.repCfg) < 0) state.repCfg = cfgs[0];
  if (seqs.indexOf(state.repSeq) < 0) state.repSeq = seqs[0];
  if (rates.indexOf(state.repRate) < 0) state.repRate = rates[0];
  fillSelect(document.getElementById('rep-cfg'), cfgs, state.repCfg, shortCfg);
  fillSelect(document.getElementById('rep-seq'), seqs, state.repSeq);
  fillSelect(document.getElementById('rep-rate'), rates, state.repRate);
}
function switchTab(tab) {
  state.tab = tab;
  if (location.hash !== '#' + tab) history.replaceState(null, '', '#' + tab);
  Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) {
    b.classList.toggle('active', b.dataset.tab === tab);
  });
  Array.prototype.forEach.call(document.querySelectorAll('.panel'), function (p) {
    p.classList.toggle('active', p.id === 'panel-' + tab);
  });
  hideTip();
  render();
}
function initControls() {
  [
    ['rd-svg', 'Rate-distortion curves'],
    ['scatter-svg', 'Trade-offs between bitrate, quality, and encoding time'],
    ['bd-svg', 'BD-rate by configuration'],
    ['time-svg', 'Encoding time relative to baseline'],
    ['time-quality-svg', 'Encoding time versus quality'],
    ['time-bitrate-svg', 'Encoding time versus bitrate'],
    ['rep-svg', 'Timing across repeated runs']
  ].forEach(function (item) {
    document.getElementById(item[0]).setAttribute('aria-label', item[1]);
  });
  document.getElementById('subtitle').textContent =
    M.title + ' — ' + SEQS.length + ' sequences × ' + FORK_CFGS.length +
    ' forks × ' + RATES.length + ' rates, ' + M.frames + ' frames';
  document.getElementById('badge-cells').textContent = ROWS.length + ' cells';
  document.getElementById('badge-frames').textContent =
    M.frames + ' frames / ' + M.fps + ' fps';

  makeSeg('seg-metric', compatibleMetrics(state.rateAxis), 'metric', metricLabel);
  makeSeg('seg-rate', RATE_AXES.map(function (a) { return a.id; }), 'rateAxis',
    function (id) { return AXIS_BY_ID[id].short; });
  makeSeg('seg-time-ymode', ['absolute', 'delta'], 'timeYMode', function (v) {
    return v === 'absolute' ? 'Time (s)' : 'Δ% vs. baseline';
  });
  makeSeg('seg-time-field', ['wall', 'user'], 'timeField');

  makeChips('seq-chips', SEQS, 'seqs', false);
  makeChips('cfg-chips', FORK_CFGS, 'cfgs', true);
  makeChips('rate-chips', RATES, 'rates', false);

  document.getElementById('seq-all').onclick = function () {
    setAll('seq-chips', 'seqs', SEQS); };
  document.getElementById('seq-none').onclick = function () {
    setNone('seq-chips', 'seqs'); };
  document.getElementById('cfg-all').onclick = function () {
    setAll('cfg-chips', 'cfgs', FORK_CFGS); };
  document.getElementById('cfg-none').onclick = function () {
    setNone('cfg-chips', 'cfgs'); };
  document.getElementById('rate-all').onclick = function () {
    setAll('rate-chips', 'rates', RATES); };
  document.getElementById('rate-none').onclick = function () {
    setNone('rate-chips', 'rates'); };

  document.getElementById('rd-labels').checked = state.labels;
  document.getElementById('rd-labels').addEventListener('change', function () {
    state.labels = this.checked; render();
  });
  document.getElementById('bd-agg').addEventListener('change', function () {
    state.bdAgg = this.value; render();
  });
  Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) {
    b.onclick = function () { switchTab(b.dataset.tab); };
  });
  Array.prototype.forEach.call(document.querySelectorAll('#table-subtabs .subtab'),
    function (b) {
      b.onclick = function () { state.sub = b.dataset.sub; render(); };
    });
  document.getElementById('cell-search').addEventListener('input', function () {
    state.cellSearch = this.value.toLowerCase(); state.cellPage = 0; render();
  });
  document.getElementById('cell-page-size').addEventListener('change', function () {
    state.cellPage = 0; render();
  });
  document.getElementById('cells-prev').onclick = function () {
    state.cellPage = Math.max(0, state.cellPage - 1); render();
  };
  document.getElementById('cells-next').onclick = function () {
    state.cellPage += 1; render();
  };
  document.getElementById('cells-export').onclick = exportCells;
  document.getElementById('agg-export').onclick = exportAgg;
  document.getElementById('bd-export').onclick = exportBD;
  document.getElementById('time-seq').addEventListener('change', function () {
    state.timeSeq = this.value; render();
  });
  document.getElementById('rep-cfg').addEventListener('change', function () {
    state.repCfg = this.value; render();
  });
  document.getElementById('rep-seq').addEventListener('change', function () {
    state.repSeq = this.value; render();
  });
  document.getElementById('rep-rate').addEventListener('change', function () {
    state.repRate = this.value; render();
  });
  document.getElementById('reset-all').onclick = function () {
    state.metric = 'd1'; state.rateAxis = 'total';
    state.seqs = setOf(SEQS); state.cfgs = setOf(FORK_CFGS);
    state.rates = setOf(RATES); state.hidden = {};
    state.bdAgg = 'mean'; state.timeField = 'wall';
    state.timeYMode = 'absolute'; state.timeSeq = 'avg';
    state.aggSort = null; state.cellSort = {col: 'seq', dir: 1};
    state.cellPage = 0; state.cellSearch = '';
    makeSeg('seg-metric', compatibleMetrics(state.rateAxis), 'metric', metricLabel);
    ['seg-rate', 'seg-time-ymode', 'seg-time-field']
      .forEach(syncSeg);
    setAll('seq-chips', 'seqs', SEQS);
    setAll('cfg-chips', 'cfgs', FORK_CFGS);
    setAll('rate-chips', 'rates', RATES);
    document.getElementById('bd-agg').value = 'mean';
    document.getElementById('cell-search').value = '';
    document.getElementById('time-seq').value = 'avg';
    fillRepSelects();
    render();
  };
  document.getElementById('about-content').innerHTML = aboutHTML();
  fillRepSelects();
  fillSelect(document.getElementById('time-seq'), ['avg'].concat(SEQS),
    state.timeSeq, function (v) { return v === 'avg' ? 'Average across sequences' : v; });
}

/* ------------------------------- RD -------------------------------- */
function curveOf(cfg) {
  var met = metric();
  return activeRates().map(function (rate) {
    var rows = activeSeqs().map(function (s) { return rowFor(cfg, s, rate); })
      .filter(Boolean);
    if (!rows.length) return null;
    return {rate: rate, x: mean(rows.map(rateValue)), y: qAgg(rows, met),
      rows: rows};
  }).filter(function (p) { return p && isFinite(p.x) && p.x > 0 && isFinite(p.y); });
}
function rdSeries() {
  var forks = activeForks();
  var out = [], usedBases = {};
  forks.forEach(function (f) {
    var b = baseOf(f), shape = shapeOf(f, forks);
    if (b && !usedBases[b] && !state.hidden[b]) {
      usedBases[b] = true;
      var bp = curveOf(b);
      if (bp.length) out.push({cfg: b, base: true, shape: shape, pts: bp});
    }
    if (state.hidden[f]) return;
    var fp = curveOf(f);
    if (fp.length) out.push({cfg: f, base: false, shape: shape, pts: fp});
  });
  return out;
}
function rdTooltip(s, p) {
  var b = s.base ? null : baseOf(s.cfg);
  var bp = null;
  if (b) {
    var br = activeSeqs().map(function (sq) { return rowFor(b, sq, p.rate); })
      .filter(Boolean);
    if (br.length) {
      bp = {x: mean(br.map(rateValue)), y: qAgg(br, metric())};
    }
  }
  var s2 = '<div class="tt-title">' + esc(shortCfg(s.cfg)) + '</div>' +
    'Rate ' + p.rate.toUpperCase() + ' · ' + activeSeqs().length + ' sequences<br>' +
    axis().label + ': <b>' + fmt(p.x, 1) + '</b> kbps<br>' +
    metric().label + ': <b>' + fmt(p.y, metric().lower ? 5 : 3) + '</b>' +
    (metric().unit || '') + '<br>';
  if (bp) {
    s2 += 'Δbits: <b>' + pct(100 * (p.x / bp.x - 1), 1) + '</b> · ' +
      'Δ' + metric().label + ': <b>' + signed(p.y - bp.y,
        metric().lower ? 5 : 3) + '</b>';
  }
  return s2;
}
function legendEntriesOf(forks) {
  var out = [], used = {};
  forks.forEach(function (f) {
    var b = baseOf(f), shape = shapeOf(f, forks);
    if (b && !used[b]) { used[b] = true; out.push({cfg: b, base: true, shape: shape}); }
    out.push({cfg: f, base: false, shape: shape});
  });
  return out;
}
function legendEntries() {
  return legendEntriesOf(activeForks());
}
function renderLegend(elId, entries) {
  var legend = document.getElementById(elId);
  clear(legend);
  entries.forEach(function (s) {
    var b = document.createElement('button');
    if (state.hidden[s.cfg]) b.className = 'off';
    var mini = el('svg', {width: 16, height: 14, viewBox: '-8 -8 16 16',
      'class': 'shape'}, b);
    markerNode(s.shape, 0, 0, 5, color(s.cfg), !s.base, null, mini);
    b.appendChild(document.createTextNode(' ' + shortCfg(s.cfg) +
      (s.base ? ' (baseline)' : '')));
    b.onclick = function () {
      state.hidden[s.cfg] = !state.hidden[s.cfg];
      render();
    };
    legend.appendChild(b);
  });
}
function renderRD() {
  var met = metric(), ax = axis();
  var series = rdSeries();
  var svg = document.getElementById('rd-svg');
  clear(svg);
  var W = 980, H = 560, m = {l: 80, r: 30, t: 26, b: 66};
  var pw = W - m.l - m.r, ph = H - m.t - m.b;

  document.getElementById('rd-hint').textContent =
    met.label + ' × ' + ax.label + ' · ' +
    activeForks().length + ' configurations · ' +
    activeSeqs().length + ' sequences · average by SSE/MSE';

  renderLegend('rd-legend', legendEntries());

  if (!series.length) {
    svgText(svg, W / 2, H / 2,
      'Select at least one configuration.', 'axis-label', 'middle');
    clear(document.getElementById('rd-points-table'));
    clear(document.getElementById('rd-delta-table'));
    return;
  }

  var xs = [], ys = [];
  series.forEach(function (s) {
    s.pts.forEach(function (p) { xs.push(p.x); ys.push(p.y); });
  });
  var x0 = Math.log10(Math.min.apply(null, xs)) - 0.05;
  var x1 = Math.log10(Math.max.apply(null, xs)) + 0.05;
  var y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
  if (met.lower) { var tmp = y0; y0 = -y1; y1 = -tmp; }
  var pad = (y1 - y0) * 0.07 || 1; y0 -= pad; y1 += pad;
  var X = function (v) { return m.l + (Math.log10(v) - x0) / (x1 - x0) * pw; };
  var Y = function (v) {
    var q = met.lower ? -v : v;
    return m.t + (y1 - q) / (y1 - y0) * ph;
  };

  logTicks(Math.pow(10, x0), Math.pow(10, x1)).forEach(function (v) {
    var px = X(v);
    el('line', {x1: px, y1: m.t, x2: px, y2: m.t + ph, 'class': 'grid'}, svg);
    svgText(svg, px, m.t + ph + 20, v >= 1000 ? (v / 1000) + 'k' : String(v),
      'tick-text', 'middle');
  });
  niceTicks(y0, y1, 6).forEach(function (v) {
    var py = Y(met.lower ? -v : v);
    if (py < m.t - 1 || py > m.t + ph + 1) return;
    el('line', {x1: m.l, y1: py, x2: m.l + pw, y2: py, 'class': 'grid'}, svg);
    svgText(svg, m.l - 10, py + 4, fmt(met.lower ? -v : v, met.lower ? 4 : 1),
      'tick-text', 'end');
  });
  svgText(svg, m.l + pw / 2, H - 16, ax.label + ' (kbps, log scale)',
    'axis-label', 'middle');
  svgText(svg, 18, m.t + ph / 2, met.label + (met.unit || ''), 'axis-label', 'middle')
    .setAttribute('transform', 'rotate(-90 18 ' + (m.t + ph / 2) + ')');

  series.forEach(function (s) {
    var d = s.pts.map(function (p, i) {
      return (i ? 'L' : 'M') + X(p.x).toFixed(1) + ',' + Y(p.y).toFixed(1);
    }).join(' ');
    el('path', {
      d: d, fill: 'none', stroke: color(s.cfg),
      'stroke-width': s.base ? 2.6 : 2.2,
      'stroke-dasharray': s.base ? '7 4' : '',
      'stroke-linejoin': 'round',
      'data-anim-key': 'rd|curve|' + s.cfg
    }, svg);
    s.pts.forEach(function (p) {
      var dot = markerNode(s.shape, X(p.x), Y(p.y), s.base ? 5 : 5.2,
        color(s.cfg), !s.base, 'rd|pt|' + s.cfg + '|' + p.rate, svg);
      dot.style.cursor = 'pointer';
      bindTip(dot, rdTooltip(s, p));
      if (state.labels && !s.base) {
        var lab = svgText(svg, X(p.x) + 9, Y(p.y) - 9, p.rate.toUpperCase(),
          'point-label');
        lab.setAttribute('style', 'paint-order:stroke;stroke:#fff;' +
          'stroke-width:3px;stroke-linejoin:round');
      }
    });
  });
  renderRDTables(series);
}

function renderRDTables(series) {
  var met = metric(), ax = axis(), rates = activeRates();
  var cfgs = series.map(function (s) { return s.cfg; });
  var t1 = document.getElementById('rd-points-table');
  var h = '<thead><tr><th>Rate</th>' + cfgs.map(function (c) {
    return '<th class="num">' + esc(shortCfg(c)) + '</th>'; }).join('') +
    '</tr></thead><tbody>';
  rates.forEach(function (r) {
    h += '<tr><td>' + r.toUpperCase() + '</td>' + cfgs.map(function (c) {
      var p = series.filter(function (s) { return s.cfg === c; })[0]
        .pts.filter(function (q) { return q.rate === r; })[0];
      return '<td class="num">' + (p ?
        fmt(p.x, 0) + ' / ' + fmt(p.y, met.lower ? 4 : 2) : '—') + '</td>';
    }).join('') + '</tr>';
  });
  t1.innerHTML = h + '</tbody>';

  var forks = series.filter(function (s) { return !s.base; })
    .map(function (s) { return s.cfg; });
  var t2 = document.getElementById('rd-delta-table');
  var h2 = '<thead><tr><th>Rate</th>' + forks.map(function (c) {
    return '<th class="num">' + esc(shortCfg(c)) + '</th>'; }).join('') +
    '</tr></thead><tbody>';
  rates.forEach(function (r) {
    h2 += '<tr><td>' + r.toUpperCase() + '</td>' + forks.map(function (c) {
      var b = baseOf(c);
      var rowsT = activeSeqs().map(function (s) { return rowFor(c, s, r); })
        .filter(Boolean);
      var rowsB = activeSeqs().map(function (s) { return rowFor(b, s, r); })
        .filter(Boolean);
      if (!rowsT.length || !rowsB.length) return '<td class="num">—</td>';
      var d = 100 * (mean(rowsT.map(rateValue)) / mean(rowsB.map(rateValue)) - 1);
      var dq = qAgg(rowsT, met) - qAgg(rowsB, met);
      return '<td class="num ' + (d > 0 ? 'bad' : 'good') + '">' +
        fmt(d, 1) + '% / ' + signed(dq, met.lower ? 5 : 3) + '</td>';
    }).join('') + '</tr>';
  });
  t2.innerHTML = h2 + '</tbody>';
}

/* ---------------------------- visão geral --------------------------- */
var OV_COLS = [
  {key: 'dBits', label: 'Δ bits %', good: 'low', digits: 2},
  {key: 'd1', label: 'Δ D1 dB', good: 'high', digits: 3},
  {key: 'd2', label: 'Δ D2 dB', good: 'high', digits: 3},
  {key: 'y', label: 'Δ Y dB', good: 'high', digits: 3},
  {key: 'u', label: 'Δ U dB', good: 'high', digits: 3},
  {key: 'v', label: 'Δ V dB', good: 'high', digits: 3},
  {key: 'pcqm', label: 'Δ PCQM', good: 'low', digits: 5},
  {key: 'gain', label: 'Time gain %', good: 'high', digits: 1}
];
function ovValue(a, col) {
  if (col.key === 'dBits') return a.dBits;
  if (col.key === 'gain') return a.gain;
  return a.dq[col.key];
}
function heatStyle(v, maxAbs, good) {
  if (!isFinite(v)) return '';
  var score = good === 'high' ? v : -v;
  var alpha = Math.min(0.72, Math.abs(score) / (maxAbs || 1) * 0.72);
  return 'background:rgba(' + (score >= 0 ? '15,157,88' : '214,69,69') + ',' +
    alpha.toFixed(3) + ')';
}
function renderOverview() {
  var forks = activeForks();
  var data = forks.map(function (f) { return {cfg: f, a: aggCfg(f)}; });
  var table = document.getElementById('heat-table');
  clear(table);
  if (!data.length) {
    table.innerHTML = '<tbody><tr><td>Select at least one configuration.</td></tr></tbody>';
    clear(document.getElementById('scatter-svg'));
    document.getElementById('overview-notes').textContent =
      'Select at least one configuration.';
    return;
  }
  var maxAbs = {};
  OV_COLS.forEach(function (col) {
    maxAbs[col.key] = 0;
    data.forEach(function (d) {
      var v = ovValue(d.a, col);
      if (isFinite(v)) maxAbs[col.key] = Math.max(maxAbs[col.key], Math.abs(v));
    });
  });
  var h = '<thead><tr><th>Configuration</th><th>Cell</th>' +
    OV_COLS.map(function (c) { return '<th class="num">' + c.label + '</th>'; })
      .join('') + '</tr></thead><tbody>';
  data.forEach(function (d) {
    var cell = cellOf(d.cfg);
    h += '<tr><td class="clickable" data-cfg="' + esc(d.cfg) + '" title="' +
      esc(d.cfg) + '">' + esc(shortCfg(d.cfg)) + '</td>' +
      '<td>' + (cell ? cell.short : '—') + '</td>' +
      OV_COLS.map(function (c) {
        var v = ovValue(d.a, c);
        return '<td class="num" style="' + heatStyle(v, maxAbs[c.key], c.good) +
          '">' + (isFinite(v) ? fmt(v, c.digits) : '—') + '</td>';
      }).join('') + '</tr>';
  });
  table.innerHTML = h + '</tbody>';
  Array.prototype.forEach.call(table.querySelectorAll('td[data-cfg]'),
    function (td) {
      td.onclick = function () { switchTab('rd'); };
    });

  // Trade-off map: Δbits × active metric quality.
  var met = metric();
  var svg = document.getElementById('scatter-svg');
  clear(svg);
  var W = 980, H = 480, m = {l: 78, r: 40, t: 22, b: 56};
  var pts = data.map(function (d) {
    var q = d.a.dq[met.id];
    return {cfg: d.cfg, x: d.a.dBits, y: met.lower ? -q : q,
      q: q, gain: d.a.gain};
  }).filter(function (p) { return isFinite(p.x) && isFinite(p.y); });
  if (!pts.length) {
    svgText(svg, W / 2, H / 2, 'No data for the current filters.',
      'axis-label', 'middle');
  } else {
    var dx = domain(pts.map(function (p) { return p.x; }).concat([0]));
    var dy = domain(pts.map(function (p) { return p.y; }).concat([0]), 0.2);
    var sx = function (v) { return m.l + (v - dx[0]) / (dx[1] - dx[0]) *
      (W - m.l - m.r); };
    var sy = function (v) { return H - m.b - (v - dy[0]) / (dy[1] - dy[0]) *
      (H - m.t - m.b); };
    niceTicks(dx[0], dx[1]).forEach(function (v) {
      var x = sx(v);
      el('line', {x1: x, x2: x, y1: m.t, y2: H - m.b, 'class': 'grid'}, svg);
      svgText(svg, x, H - m.b + 16, fmt(v, 1), 'tick-text', 'middle');
    });
    niceTicks(dy[0], dy[1]).forEach(function (v) {
      var y = sy(v);
      el('line', {x1: m.l, x2: W - m.r, y1: y, y2: y, 'class': 'grid'}, svg);
      svgText(svg, m.l - 8, y + 3, fmt(v, met.lower ? 4 : 2), 'tick-text', 'end');
    });
    el('line', {x1: sx(0), x2: sx(0), y1: m.t, y2: H - m.b, 'class': 'zero'}, svg);
    el('line', {x1: m.l, x2: W - m.r, y1: sy(0), y2: sy(0), 'class': 'zero'}, svg);
    svgText(svg, (m.l + W - m.r) / 2, H - 16, 'Δ bits (%)', 'axis-label', 'middle');
    svgText(svg, 16, (m.t + H - m.b) / 2,
      'Δ ' + met.label + (met.unit || '') + ' vs. baseline',
      'axis-label', 'middle')
      .setAttribute('transform', 'rotate(-90 16 ' + (m.t + H - m.b) / 2 + ')');
    var placed = [];
    pts.forEach(function (p) {
      var c = markerNode('circle', sx(p.x), sy(p.y), 8, color(p.cfg), true,
        'scatter|' + p.cfg, svg);
      c.style.cursor = 'pointer';
      bindTip(c, '<div class="tt-title">' + esc(shortCfg(p.cfg)) + '</div>' +
        'Δbits: <b>' + pct(p.x, 2) + '</b><br>' +
        'Δ' + met.label + ': <b>' + signed(p.q, met.lower ? 5 : 3) + '</b><br>' +
        'Time gain: <b>' + pct(p.gain, 1) + '</b>');
      var lx = sx(p.x) + 11, ly = sy(p.y) - 2;
      for (var k = 0; k < 6; k++) {
        var clash = placed.some(function (q) {
          return Math.abs(q.x - lx) < 92 && Math.abs(q.y - ly) < 17;
        });
        if (!clash) break;
        ly += 17;
      }
      placed.push({x: lx, y: ly});
      svgText(svg, lx, ly, shortCfg(p.cfg), 'series-label');
      svgText(svg, lx, ly + 11, pct(p.gain, 1) + ' time gain', 'tick-text');
    });
  }
  document.getElementById('scatter-hint').textContent =
    'X = Δbits% (negative = fewer bits). Y = Δ' + met.label +
    (met.lower ? ' (inverted: higher is better)' : '') +
    '. Color identifies the configuration; the label shows wall-time gain.';

  var notes = document.getElementById('overview-notes');
  clear(notes);
  var valid = data.filter(function (d) { return isFinite(ovValue(d.a, OV_COLS[0])); });
  if (!valid.length) { notes.textContent = 'No data for the current filters.'; return; }
  function best(fn) {
    return valid.slice().sort(fn)[0];
  }
  var cheapest = best(function (a, b) { return a.a.dBits - b.a.dBits; });
  var fastest = best(function (a, b) { return b.a.gain - a.a.gain; });
  var bestQ = best(function (a, b) {
    return (b.a.dq[met.id] - a.a.dq[met.id]) * (met.lower ? -1 : 1);
  });
  [
    ['Fewest bits', cheapest.cfg, pct(cheapest.a.dBits, 2)],
    ['Best ' + met.label, bestQ.cfg,
      signed(bestQ.a.dq[met.id], met.lower ? 5 : 3) + (met.unit || '')],
    ['Highest time gain', fastest.cfg, pct(fastest.a.gain, 1)]
  ].forEach(function (n) {
    var d = document.createElement('div');
    d.innerHTML = n[0] + ': <b>' + esc(shortCfg(n[1])) + '</b> — ' + esc(n[2]) +
      ' <span style="color:#667085">(' + esc(n[1]) + ')</span>';
    notes.appendChild(d);
  });
}

/* ------------------------------- BD -------------------------------- */
function bdGroups() {
  return state.bdAgg === 'mean' ? ['Average'] : activeSeqs();
}
function bdValue(cfg, group) {
  var seqs = group === 'Average' ? activeSeqs() : [group];
  return bdOf(cfg, seqs, metric(), axis());
}
function renderBD() {
  var met = metric(), ax = axis();
  document.getElementById('bd-hint').textContent =
    'Monotonic cubic PCHIP + Simpson with 1,000 intervals over the overlapping ' +
    'quality domain. Each fork is compared with its paired baseline, ' +
    'always using all five rates.';
  document.getElementById('bd-title').textContent =
    'BD ' + met.label + ' — ' + ax.label + ' rate';
  document.getElementById('bd-note').textContent =
    'Negative BD-rate = fewer bits at the same quality. ' +
    'The "Cell" column shows each configuration\'s speed/mode pair.';

  var forks = activeForks();
  var groups = bdGroups();
  var rows = forks.map(function (f) {
    return {cfg: f, vals: groups.map(function (g) { return bdValue(f, g); })};
  });
  var svg = document.getElementById('bd-svg');
  clear(svg);
  var W = 980;
  var mt = 42, mb = 64, ml = 230, mr = 96;
  var rowH = state.bdAgg === 'mean' ? 56 : 96;
  var H = mt + mb + Math.max(1, rows.length) * rowH;
  svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);

  var vals = [];
  rows.forEach(function (r) {
    r.vals.forEach(function (v) { if (isFinite(v)) vals.push(v); });
  });
  if (!vals.length) {
    svgText(svg, W / 2, H / 2, 'Not enough pairs to calculate BD with the ' +
      'current filters.', 'axis-label', 'middle');
  } else {
    var vmin = Math.min(0, Math.min.apply(null, vals));
    var vmax = Math.max(0, Math.max.apply(null, vals));
    if (vmax - vmin < 1e-9) { vmin -= 1; vmax += 1; }
    var pad = (vmax - vmin) * 0.12 || 1;
    vmin -= pad; vmax += pad;
    var pw = W - ml - mr;
    var X = function (v) { return ml + (v - vmin) / (vmax - vmin) * pw; };
    niceTicks(vmin, vmax, 8).forEach(function (v) {
      var x = X(v);
      el('line', {x1: x, x2: x, y1: mt - 14, y2: H - mb, 'class': 'grid'}, svg);
      svgText(svg, x, H - mb + 18, fmt(v, 0) + '%', 'tick-text', 'middle');
    });
    el('line', {x1: X(0), x2: X(0), y1: mt - 14, y2: H - mb, 'class': 'zero'}, svg);
    svgText(svg, W / 2, H - 10,
      'BD-rate (%) — negative = fewer bits at the same quality',
      'axis-label', 'middle');

    rows.forEach(function (r, i) {
      var y0 = mt + i * rowH;
      var cell = cellOf(r.cfg);
      var labelX = state.bdAgg === 'mean' ? ml - 12 : ml - 104;
      svgText(svg, labelX, y0 + rowH / 2 - 4, shortCfg(r.cfg),
        'series-label', 'end');
      svgText(svg, labelX, y0 + rowH / 2 + 12,
        cell ? cell.short : '', 'tick-text', 'end');
      if (state.bdAgg === 'mean') {
        var v = r.vals[0];
        var h = 20, y = y0 + rowH / 2 - h / 2;
        if (isFinite(v)) {
          var xa = X(0), xb = X(v);
          el('rect', {
            x: Math.min(xa, xb), y: y, width: Math.max(1, Math.abs(xb - xa)),
            height: h, rx: 3,
            fill: color(r.cfg), 'fill-opacity': 0.9,
            'data-anim-key': 'bd|bar|' + r.cfg
          }, svg);
          svgText(svg, v <= 0 ? Math.min(xa, xb) - 8 : Math.max(xa, xb) + 8,
            y + h / 2 + 4, signed(v, 2) + '%', 'tick-text',
            v <= 0 ? 'end' : 'start');
        } else {
          svgText(svg, X(0) + 8, y + h / 2 + 4, 'no BD', 'tick-text', 'start');
        }
      } else {
        var h2 = 11, gap = 4;
        var top = y0 + (rowH - (h2 + gap) * r.vals.length) / 2;
        r.vals.forEach(function (v, gi) {
          var yy = top + gi * (h2 + gap);
          if (isFinite(v)) {
            var a = X(0), b = X(v);
            el('rect', {
              x: Math.min(a, b), y: yy, width: Math.max(1, Math.abs(b - a)),
              height: h2, rx: 2,
              fill: color(r.cfg), 'fill-opacity': 0.9 - gi * 0.13,
              'data-anim-key': 'bd|bar|' + r.cfg + '|' + groups[gi]
            }, svg);
            svgText(svg, v <= 0 ? Math.min(a, b) - 6 : Math.max(a, b) + 6,
              yy + h2 - 1, fmt(v, 1), 'tick-text', v <= 0 ? 'end' : 'start');
          }
          svgText(svg, ml - 8, yy + h2 - 1, groups[gi], 'tick-text', 'end');
        });
      }
    });
  }
  renderBDTables(rows, groups);
}

function renderBDTables(rows, groups) {
  var met = metric(), ax = axis();
  var t = document.getElementById('bd-table');
  var h = '<thead><tr><th>Configuration</th><th>Cell</th>' +
    groups.map(function (g) {
      return '<th class="num">BD ' + esc(g) + '</th>'; }).join('') +
    '</tr></thead><tbody>';
  rows.forEach(function (r) {
    var cell = cellOf(r.cfg);
    h += '<tr><td>' + esc(shortCfg(r.cfg)) + '</td><td>' +
      (cell ? cell.short : '—') + '</td>' + r.vals.map(function (v) {
        return '<td class="num ' + (!isFinite(v) ? '' : v <= 0 ? 'good' : 'bad') +
          '">' + (isFinite(v) ? signed(v, 2) : '—') + '</td>';
      }).join('') + '</tr>';
  });
  t.innerHTML = h + '</tbody>';

  var combos = [
    {ax: 'geom', met: 'd1'}, {ax: 'geom', met: 'd2'},
    {ax: 'attr', met: 'y'}, {ax: 'attr', met: 'u'}, {ax: 'attr', met: 'v'},
    {ax: 'total', met: 'd1'}, {ax: 'total', met: 'd2'},
    {ax: 'total', met: 'y'}, {ax: 'total', met: 'u'}, {ax: 'total', met: 'v'},
    {ax: 'total', met: 'pcqm'}
  ];
  var t2 = document.getElementById('bd-all-table');
  var h2 = '<thead><tr><th>Configuration</th>' + combos.map(function (c) {
    return '<th class="num">' + AXIS_BY_ID[c.ax].short + '/' +
      METRIC_BY_ID[c.met].label + '</th>'; }).join('') + '</tr></thead><tbody>';
  activeForks().forEach(function (f) {
    h2 += '<tr><td>' + esc(shortCfg(f)) + '</td>' + combos.map(function (c) {
      var v = bdOf(f, activeSeqs(), METRIC_BY_ID[c.met], AXIS_BY_ID[c.ax]);
      return '<td class="num ' + (!isFinite(v) ? '' : v <= 0 ? 'good' : 'bad') +
        '">' + (isFinite(v) ? signed(v, 2) : '—') + '</td>';
    }).join('') + '</tr>';
  });
  t2.innerHTML = h2 + '</tbody>';
}

/* ----------------------------- tabelas ------------------------------ */
function sortRows(rows, sort, getters) {
  if (!sort) return rows;
  return rows.slice().sort(function (a, b) {
    var va = getters[sort.col](a), vb = getters[sort.col](b);
    if (typeof va === 'string') return sort.dir * va.localeCompare(vb);
    if (!isFinite(va)) return 1;
    if (!isFinite(vb)) return -1;
    return sort.dir * (va - vb);
  });
}
function makeSortable(table, cols, getters, sort, onSort) {
  var head = document.createElement('thead');
  var tr = document.createElement('tr');
  cols.forEach(function (c) {
    var th = document.createElement('th');
    th.textContent = c.label;
    th.onclick = function () {
      onSort({col: c.key, dir: sort && sort.col === c.key ? -sort.dir : 1});
    };
    tr.appendChild(th);
  });
  head.appendChild(tr);
  table.appendChild(head);
  var body = document.createElement('tbody');
  table.appendChild(body);
  return body;
}
function deltaClass(v, goodPositive) {
  if (!isFinite(v) || Math.abs(v) < 1e-9) return '';
  return ((v > 0) === goodPositive) ? 'good' : 'bad';
}
var AGG_COLS = [
  {key: 'cfg', label: 'Configuration'}, {key: 'ref', label: 'Baseline'},
  {key: 'n', label: 'n'}, {key: 'kbps', label: 'kbps'},
  {key: 'dBits', label: 'Δbits %'}, {key: 'd1', label: 'ΔD1 dB'},
  {key: 'd2', label: 'ΔD2 dB'}, {key: 'y', label: 'ΔY dB'},
  {key: 'u', label: 'ΔU dB'}, {key: 'v', label: 'ΔV dB'},
  {key: 'pcqm', label: 'ΔPCQM'}, {key: 'gain', label: 'Time gain %'},
  {key: 'bd', label: 'BD %'}
];
var AGG_GET = {
  cfg: function (a) { return a.cfg; },
  ref: function (a) { return a.ref; },
  n: function (a) { return a.n; },
  kbps: function (a) { return a.kbps; },
  dBits: function (a) { return a.dBits; },
  d1: function (a) { return a.dq.d1; },
  d2: function (a) { return a.dq.d2; },
  y: function (a) { return a.dq.y; },
  u: function (a) { return a.dq.u; },
  v: function (a) { return a.dq.v; },
  pcqm: function (a) { return a.dq.pcqm; },
  gain: function (a) { return a.gain; },
  bd: function (a) { return a.bd === null ? NaN : a.bd; }
};
function aggRows() {
  var seqs = activeSeqs(), rates = activeRates();
  return activeForks().map(function (f) { return aggCfg(f, seqs, rates); });
}
function renderAggTable() {
  var table = document.getElementById('agg-table');
  clear(table);
  var body = makeSortable(table, AGG_COLS, AGG_GET, state.aggSort, function (s) {
    state.aggSort = s; render();
  });
  document.getElementById('agg-hint').textContent =
    'Δ vs. paired baseline · wall-time gain · BD ' +
    metric().label + ' / ' + axis().label;
  sortRows(aggRows(), state.aggSort, AGG_GET).forEach(function (a) {
    var base = a.cfg.indexOf('baseline_') === 0;
    var tr = document.createElement('tr');
    tr.innerHTML = [
      '<td' + (base ? ' class="base-row"' : '') + '>' + esc(shortCfg(a.cfg)) + '</td>',
      '<td>' + esc(a.ref === '—' ? '—' : shortCfg(a.ref)) + '</td>',
      '<td class="num">' + a.n + '</td>',
      '<td class="num">' + fmt(a.kbps, 1) + '</td>',
      '<td class="num ' + (base ? '' : deltaClass(a.dBits, false)) + '">' +
        (base ? '—' : signed(a.dBits, 2)) + '</td>',
      '<td class="num ' + (base ? '' : deltaClass(a.dq.d1, true)) + '">' +
        (base ? '—' : signed(a.dq.d1, 3)) + '</td>',
      '<td class="num ' + (base ? '' : deltaClass(a.dq.d2, true)) + '">' +
        (base ? '—' : signed(a.dq.d2, 3)) + '</td>',
      '<td class="num ' + (base ? '' : deltaClass(a.dq.y, true)) + '">' +
        (base ? '—' : signed(a.dq.y, 3)) + '</td>',
      '<td class="num ' + (base ? '' : deltaClass(a.dq.u, true)) + '">' +
        (base ? '—' : signed(a.dq.u, 3)) + '</td>',
      '<td class="num ' + (base ? '' : deltaClass(a.dq.v, true)) + '">' +
        (base ? '—' : signed(a.dq.v, 3)) + '</td>',
      '<td class="num ' + (base ? '' : deltaClass(a.dq.pcqm, false)) + '">' +
        (base ? '—' : signed(a.dq.pcqm, 5)) + '</td>',
      '<td class="num ' + (base ? '' : deltaClass(a.gain, true)) + '">' +
        (base ? '—' : signed(a.gain, 1)) + '</td>',
      '<td class="num ' + (a.bd === null ? '' : a.bd <= 0 ? 'good' : 'bad') + '">' +
        (a.bd === null ? '—' : signed(a.bd, 2)) + '</td>'
    ].join('');
    body.appendChild(tr);
  });
}
var CELL_COLS = [
  {key: 'config', label: 'Configuration'}, {key: 'seq', label: 'Sequence'},
  {key: 'rate', label: 'Rate'}, {key: 'kbps', label: 'kbps'},
  {key: 'd1', label: 'D1'}, {key: 'd2', label: 'D2'},
  {key: 'y', label: 'Y'}, {key: 'u', label: 'U'}, {key: 'v', label: 'V'},
  {key: 'pcqm', label: 'PCQM'}, {key: 'gain', label: 'Time gain %'},
  {key: 'dbits', label: 'Δbits %'}, {key: 'dq', label: 'Δ' + 'quality'}
];
function cellRows() {
  var q = state.cellSearch;
  var out = [];
  activeForks().forEach(function (f) {
    activeSeqs().forEach(function (s) {
      activeRates().forEach(function (r) {
        var row = rowFor(f, s, r);
        if (!row) return;
        if (q && (s + ' ' + f + ' ' + r).toLowerCase().indexOf(q) < 0) return;
        var b = baseOf(f);
        var brow = rowFor(b, s, r);
        var qa = qAll([row])[state.metric];
        var qb = brow ? qAll([brow])[state.metric] : NaN;
        out.push({
          config: f, seq: s, rate: r, row: row,
          kbps: rateValue(row), qa: qa,
          d1: Number(row.d1_psnr), d2: Number(row.d2_psnr),
          y: Number(row.y_psnr), u: Number(row.u_psnr), v: Number(row.v_psnr),
          pcqm: Number(row.pcqm),
          gain: brow ? 100 * (1 - repMean(f, s, r, 'wall') /
            repMean(b, s, r, 'wall')) : 0,
          dbits: brow ? 100 * (rateValue(row) / rateValue(brow) - 1) : 0,
          dq: brow ? qa - qb : 0
        });
      });
    });
  });
  return out;
}
var CELL_GET = {
  config: function (c) { return c.config; }, seq: function (c) { return c.seq; },
  rate: function (c) { return c.rate; }, kbps: function (c) { return c.kbps; },
  d1: function (c) { return c.d1; }, d2: function (c) { return c.d2; },
  y: function (c) { return c.y; }, u: function (c) { return c.u; },
  v: function (c) { return c.v; }, pcqm: function (c) { return c.pcqm; },
  gain: function (c) { return c.gain; }, dbits: function (c) { return c.dbits; },
  dq: function (c) { return c.dq; }
};
function renderCellsTable() {
  var table = document.getElementById('cells-table');
  clear(table);
  var met = metric();
  var cols = CELL_COLS.slice();
  cols[cols.length - 1] = {key: 'dq', label: 'Δ' + met.label};
  var body = makeSortable(table, cols, CELL_GET, state.cellSort, function (s) {
    state.cellSort = s; state.cellPage = 0; render();
  });
  var rows = sortRows(cellRows(), state.cellSort, CELL_GET);
  var size = Number(document.getElementById('cell-page-size').value) || 50;
  var pages = Math.max(1, Math.ceil(rows.length / size));
  state.cellPage = Math.min(state.cellPage, pages - 1);
  rows.slice(state.cellPage * size, (state.cellPage + 1) * size).forEach(function (c) {
    var base = c.config.indexOf('baseline_') === 0;
    var tr = document.createElement('tr');
    tr.innerHTML = [
      '<td' + (base ? ' class="base-row"' : '') + '>' + esc(shortCfg(c.config)) + '</td>',
      '<td>' + esc(c.seq) + '</td>',
      '<td>' + c.rate.toUpperCase() + '</td>',
      '<td class="num">' + fmt(c.kbps, 1) + '</td>',
      '<td class="num">' + fmt(c.d1, 3) + '</td>',
      '<td class="num">' + fmt(c.d2, 3) + '</td>',
      '<td class="num">' + fmt(c.y, 3) + '</td>',
      '<td class="num">' + fmt(c.u, 3) + '</td>',
      '<td class="num">' + fmt(c.v, 3) + '</td>',
      '<td class="num">' + fmt(c.pcqm, 5) + '</td>',
      '<td class="num ' + (base ? '' : deltaClass(c.gain, true)) + '">' +
        (base ? '—' : signed(c.gain, 1)) + '</td>',
      '<td class="num ' + (base ? '' : deltaClass(c.dbits, false)) + '">' +
        (base ? '—' : signed(c.dbits, 2)) + '</td>',
      '<td class="num ' + (base ? '' : deltaClass(c.dq, !met.lower)) + '">' +
        (base ? '—' : signed(c.dq, met.lower ? 5 : 3)) + '</td>'
    ].join('');
    body.appendChild(tr);
  });
  document.getElementById('cells-page-info').textContent =
    rows.length + ' rows · page ' + (state.cellPage + 1) + '/' + pages;
}
function downloadCSV(name, header, rows) {
  var q = function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; };
  var text = header.map(q).join(',') + '\n' +
    rows.map(function (r) { return r.map(q).join(','); }).join('\n') + '\n';
  var url = URL.createObjectURL(new Blob([text], {type: 'text/csv;charset=utf-8'}));
  var a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click();
  document.body.removeChild(a);
  setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
}
function exportCells() {
  var met = metric();
  var rows = sortRows(cellRows(), state.cellSort, CELL_GET).map(function (c) {
    return [c.config, c.seq, c.rate, c.kbps, c.d1, c.d2, c.y, c.u, c.v,
      c.pcqm, c.gain, c.dbits, c.dq];
  });
  downloadCSV('celulas_vpcc.csv', ['config', 'seq', 'taxa', 'kbps_' +
    axis().id, 'd1_db', 'd2_db', 'y_db', 'u_db', 'v_db', 'pcqm',
    'time_gain_pct', 'delta_bits_pct', 'delta_' + met.id], rows);
}
function exportAgg() {
  var met = metric();
  var rows = sortRows(aggRows(), state.aggSort, AGG_GET).map(function (a) {
    return [a.cfg, a.ref, a.n, a.kbps, a.dBits, a.dq.d1, a.dq.d2, a.dq.y,
      a.dq.u, a.dq.v, a.dq.pcqm, a.gain, a.bd === null ? '' : a.bd];
  });
  downloadCSV('agregados_vpcc.csv', ['config', 'baseline', 'n', 'kbps_' +
    axis().id, 'delta_bits_pct', 'delta_d1_db', 'delta_d2_db', 'delta_y_db',
    'delta_u_db', 'delta_v_db', 'delta_pcqm', 'time_gain_pct',
    'bd_' + met.id + '_' + axis().id], rows);
}
function exportBD() {
  var met = metric(), ax = axis(), groups = bdGroups();
  var rows = activeForks().map(function (f) {
    return [f].concat(groups.map(function (g) { return bdValue(f, g); }));
  });
  downloadCSV('bd_vpcc.csv', ['config'].concat(groups.map(function (g) {
    return 'bd_' + met.id + '_' + ax.id + '_' + g; })), rows);
}

/* ------------------------------ tempos ------------------------------ */
/* Escala fixa do gráfico de Δ tempo, calculada uma vez sobre todas as
   configurações (wall e user) para as barras serem comparáveis entre filtros.
   Mesma convenção do site do kvazaar: Δ = tempo do fork / tempo do baseline − 1,
   então tempo menor (mais rápido) dá valor negativo. */
var TIME_DOMAIN = (function () {
  var lo = 0, hi = 0;
  FORK_CFGS.forEach(function (f) {
    ['wall', 'user'].forEach(function (field) {
      var g = gainOf(f, SEQS, RATES, field);
      var d = -g;
      if (isFinite(d)) { lo = Math.min(lo, d); hi = Math.max(hi, d); }
    });
  });
  lo = Math.floor(lo / 5) * 5 - 5;
  hi = Math.ceil(hi / 5) * 5 + 5;
  return [lo, hi];
})();

function renderTimeBars() {
  var svg = document.getElementById('time-svg');
  clear(svg);
  var rows = activeForks().map(function (f) { return aggCfg(f); });
  var W = 980, m = {l: 160, r: 40, t: 46, b: 54};
  var rowH = 52;
  var H = m.t + m.b + Math.max(1, rows.length) * rowH;
  svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
  var lo = TIME_DOMAIN[0], hi = TIME_DOMAIN[1];
  var pw = W - m.l - m.r;
  var X = function (v) {
    return m.l + (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo) * pw;
  };
  niceTicks(lo, hi, 5).forEach(function (v) {
    var x = X(v);
    el('line', {x1: x, x2: x, y1: m.t - 14, y2: H - m.b, 'class': 'grid'}, svg);
    svgText(svg, x, H - m.b + 18, fmt(v, 0) + '%', 'tick-text', 'middle');
  });
  el('line', {x1: X(0), x2: X(0), y1: m.t - 14, y2: H - m.b, 'class': 'zero'}, svg);
  svgText(svg, (m.l + W - m.r) / 2, H - 12,
    'Δ time vs. baseline (%)',
    'axis-label', 'middle');
  var lx = W - m.r - 150;
  el('rect', {x: lx, y: m.t - 30, width: 14, height: 10, rx: 2,
    fill: '#475467'}, svg);
  svgText(svg, lx + 20, m.t - 21, 'wall', 'tick-text');
  el('rect', {x: lx + 74, y: m.t - 30, width: 14, height: 10, rx: 2,
    fill: '#475467', 'fill-opacity': .45}, svg);
  svgText(svg, lx + 94, m.t - 21, 'user', 'tick-text');
  if (!rows.length) {
    svgText(svg, W / 2, H / 2, 'Select at least one configuration.',
      'axis-label', 'middle');
    return;
  }
  rows.forEach(function (a, i) {
    var y0 = m.t + i * rowH;
    var cell = cellOf(a.cfg);
    svgText(svg, m.l - 12, y0 + rowH / 2 - 3, shortCfg(a.cfg), 'tick-text', 'end');
    svgText(svg, m.l - 12, y0 + rowH / 2 + 12, cell ? cell.short : '',
      'tick-text', 'end');
    [['wall', -a.gain, 0.9], ['user', -a.gainUser, 0.45]].forEach(function (b, k) {
      var v = b[1];
      if (!isFinite(v)) return;
      var y = y0 + 10 + k * 16, h = 13;
      var xa = X(0), xb = X(v);
      var rect = el('rect', {
        x: Math.min(xa, xb), y: y, width: Math.max(1, Math.abs(xb - xa)),
        height: h, rx: 2, fill: color(a.cfg), 'fill-opacity': b[2],
        'data-anim-key': 'time|' + a.cfg + '|' + b[0]
      }, svg);
      rect.style.cursor = 'pointer';
      bindTip(rect, '<div class="tt-title">' + esc(shortCfg(a.cfg)) + '</div>' +
        'Δ ' + b[0] + ' time: <b>' + signed(v, 2) + '%</b>' +
        (v < lo || v > hi ? ' (outside scale)' : '') + '<br>' +
        'Mean wall: ' + fmt(a.wall, 2) + ' s · mean user: ' +
        fmt(a.user, 2) + ' s');
      svgText(svg, v <= 0 ? Math.min(xa, xb) - 6 : Math.max(xa, xb) + 6,
        y + h - 2, signed(v, 1) + '%', 'tick-text', v <= 0 ? 'end' : 'start');
    });
  });
  document.getElementById('time-hint').textContent =
    activeSeqs().length + ' sequences · ' + activeRates().length +
    ' rates · ' + activeForks().length + ' configurations · fixed scale (' +
    fmt(TIME_DOMAIN[0], 0) + '% to ' + (TIME_DOMAIN[1] > 0 ? '+' : '') +
    fmt(TIME_DOMAIN[1], 0) + '%)';
}

function timeSeries(xmode) {
  var forks = activeForks();
  var out = [], usedBases = {};
  function rowsForRate(cfg, rate) {
    var seqs = state.timeSeq === 'avg' ? activeSeqs() : [state.timeSeq];
    return seqs.map(function (s) { return rowFor(cfg, s, rate); })
      .filter(Boolean);
  }
  function ptsOf(cfg, bCfg) {
    return activeRates().map(function (rate) {
      var rows = rowsForRate(cfg, rate);
      if (!rows.length) return null;
      var t = meanTime(rows, state.timeField);
      var tb = bCfg ? meanTime(rowsForRate(bCfg, rate), state.timeField) : NaN;
      var x = xmode === 'quality' ? qAgg(rows, metric()) :
        mean(rows.map(rateValue));
      var y = state.timeYMode === 'delta' ?
        (isFinite(t) && isFinite(tb) && tb ? 100 * (t / tb - 1) : 0) : t;
      if (!isFinite(x) || !isFinite(y)) return null;
      return {rate: rate, x: x, y: y, t: t, tb: tb};
    }).filter(Boolean);
  }
  forks.forEach(function (f) {
    var b = baseOf(f), shape = shapeOf(f, forks);
    if (b && !usedBases[b] && !state.hidden[b]) {
      usedBases[b] = true;
      var bp = ptsOf(b, null);
      if (bp.length) out.push({cfg: b, base: true, shape: shape, pts: bp});
    }
    if (state.hidden[f]) return;
    var fp = ptsOf(f, b);
    if (fp.length) out.push({cfg: f, base: false, shape: shape, pts: fp});
  });
  return out;
}
function drawTimeCurve(svgId, series, xmode, sharedY) {
  var svg = document.getElementById(svgId);
  clear(svg);
  var W = 620, H = 420, m = {l: 70, r: 20, t: 22, b: 60};
  var pw = W - m.l - m.r, ph = H - m.t - m.b;
  if (!series.length) {
    svgText(svg, W / 2, H / 2, 'No data for the current filters.',
      'axis-label', 'middle');
    return;
  }
  var xs = [], ys = [];
  series.forEach(function (s) {
    s.pts.forEach(function (p) { xs.push(p.x); ys.push(p.y); });
  });
  var dx = xmode === 'bitrate' ?
    [Math.log10(Math.min.apply(null, xs)) - 0.05,
     Math.log10(Math.max.apply(null, xs)) + 0.05] : domain(xs, 0.05);
  var dy = sharedY || domain(ys, 0.12);
  var X = function (v) {
    var t = xmode === 'bitrate' ? Math.log10(v) : v;
    return m.l + (t - dx[0]) / (dx[1] - dx[0]) * pw;
  };
  var Y = function (v) {
    return H - m.b - (v - dy[0]) / (dy[1] - dy[0]) * ph;
  };
  (xmode === 'bitrate' ? logTicks(Math.pow(10, dx[0]), Math.pow(10, dx[1])) :
    niceTicks(dx[0], dx[1])).forEach(function (v) {
    if (v < Math.pow(10, dx[0]) && xmode === 'bitrate') return;
    var x = X(v);
    el('line', {x1: x, x2: x, y1: m.t, y2: H - m.b, 'class': 'grid'}, svg);
    svgText(svg, x, H - m.b + 16, xmode === 'bitrate' && v >= 1000 ?
      (v / 1000) + 'k' : fmt(v, v < 10 ? 1 : 0), 'tick-text', 'middle');
  });
  niceTicks(dy[0], dy[1]).forEach(function (v) {
    if (v < dy[0] || v > dy[1]) return;
    var y = Y(v);
    el('line', {x1: m.l, x2: W - m.r, y1: y, y2: y, 'class': 'grid'}, svg);
    svgText(svg, m.l - 7, y + 3, fmt(v, state.timeYMode === 'delta' ? 1 : 2),
      'tick-text', 'end');
  });
  if (state.timeYMode === 'delta' && dy[0] <= 0 && dy[1] >= 0) {
    el('line', {x1: m.l, x2: W - m.r, y1: Y(0), y2: Y(0), 'class': 'zero'}, svg);
  }
  el('line', {x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b, 'class': 'axis'}, svg);
  el('line', {x1: m.l, x2: m.l, y1: m.t, y2: H - m.b, 'class': 'axis'}, svg);
  svgText(svg, (m.l + W - m.r) / 2, H - 14,
    xmode === 'quality' ? metric().label + (metric().unit || '') :
      axis().label + ' (kbps)', 'axis-label', 'middle');
  svgText(svg, 15, m.t + ph / 2, state.timeYMode === 'delta' ?
    'Δ ' + state.timeField + ' time vs. baseline (%)' : 'Time ' +
      state.timeField + ' (s)',
    'axis-label', 'middle')
    .setAttribute('transform', 'rotate(-90 15 ' + (m.t + ph / 2) + ')');

  series.forEach(function (s) {
    var d = s.pts.map(function (p, i) {
      return (i ? 'L' : 'M') + X(p.x).toFixed(1) + ',' + Y(p.y).toFixed(1);
    }).join(' ');
    el('path', {
      d: d, fill: 'none', stroke: color(s.cfg),
      'stroke-width': s.base ? 2.6 : 2,
      'stroke-dasharray': s.base ? '7 4' : '',
      'stroke-linejoin': 'round',
      'data-anim-key': svgId + '|curve|' + s.cfg
    }, svg);
    s.pts.forEach(function (p) {
      var dot = markerNode(s.shape, X(p.x), Y(p.y), s.base ? 4.6 : 4.2,
        color(s.cfg), !s.base, svgId + '|pt|' + s.cfg + '|' + p.rate, svg);
      dot.style.cursor = 'pointer';
      bindTip(dot, '<div class="tt-title">' + esc(shortCfg(s.cfg)) + '</div>' +
        'Rate ' + p.rate.toUpperCase() + ' · ' +
        (state.timeSeq === 'avg' ? activeSeqs().length + ' sequences (average)' :
          state.timeSeq) + '<br>' +
        metric().label + ': <b>' + fmt(p.x, metric().lower ? 5 : 3) + '</b><br>' +
        state.timeField + ' time: <b>' + fmt(p.t, 2) + '</b> s' +
        (isFinite(p.tb) ? ' (baseline ' + fmt(p.tb, 2) + ' s)' : '') + '<br>' +
        'Gain: <b>' + (isFinite(p.tb) && p.tb ?
          signed(100 * (1 - p.t / p.tb), 1) + '%' : '—') + '</b>');
    });
  });
}
function renderTimeCurves() {
  if (state.timeSeq !== 'avg' && activeSeqs().indexOf(state.timeSeq) < 0) {
    state.timeSeq = 'avg';
    document.getElementById('time-seq').value = 'avg';
  }
  var sq = timeSeries('quality'), sb = timeSeries('bitrate');
  var allY = [];
  [sq, sb].forEach(function (list) {
    list.forEach(function (s) {
      s.pts.forEach(function (p) { allY.push(p.y); });
    });
  });
  if (state.timeYMode === 'delta') allY.push(0);
  var sharedY = allY.length ? domain(allY, 0.12) : null;
  drawTimeCurve('time-quality-svg', sq, 'quality', sharedY);
  drawTimeCurve('time-bitrate-svg', sb, 'bitrate', sharedY);
  renderLegend('time-legend', legendEntriesOf(activeForks()));
  document.getElementById('time-curve-hint').textContent =
    activeForks().length + ' active configurations · ' +
    (state.timeSeq === 'avg' ?
      'average across ' + activeSeqs().length + ' sequences' : state.timeSeq) +
    ' · ' + state.timeField + ' time · shared Y-axis (' +
    (state.timeYMode === 'delta' ? 'Δ% vs. baseline' : 'seconds') + ')';
}
function renderReps() {
  var box = document.getElementById('rep-svg');
  clear(box);
  var stats = document.getElementById('rep-stats');
  clear(stats);
  var reps = repsOf(state.repCfg, state.repSeq, state.repRate);
  if (!reps.length) {
    svgText(box, 280, 140, 'No runs for this cell.', 'axis-label',
      'middle');
    return;
  }
  var field = state.timeField;
  var vals = reps.map(function (r) { return Number(r[field]); });
  var med = median(vals), mn = mean(vals);
  var d = domain(vals.concat([med]), 0.18);
  var W = 560, H = 280, m = {l: 56, r: 22, t: 22, b: 46};
  var Y = function (v) {
    return H - m.b - (v - d[0]) / (d[1] - d[0]) * (H - m.t - m.b);
  };
  var X = function (i) {
    return m.l + (i + 0.5) / reps.length * (W - m.l - m.r);
  };
  niceTicks(d[0], d[1]).forEach(function (v) {
    var y = Y(v);
    el('line', {x1: m.l, x2: W - m.r, y1: y, y2: y, 'class': 'grid'}, box);
    svgText(box, m.l - 6, y + 3, fmt(v, 1), 'tick-text', 'end');
  });
  el('line', {x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b, 'class': 'axis'}, box);
  el('line', {x1: m.l, x2: m.l, y1: m.t, y2: H - m.b, 'class': 'axis'}, box);
  var l1 = el('line', {x1: m.l, x2: W - m.r, y1: Y(med), y2: Y(med),
    stroke: '#2563eb', 'stroke-width': 2, 'data-anim-key': 'rep|median'}, box);
  bindTip(l1, 'Median: <b>' + fmt(med, 3) + ' s</b>');
  var l2 = el('line', {x1: m.l, x2: W - m.r, y1: Y(mn), y2: Y(mn),
    stroke: '#d97706', 'stroke-width': 1.5, 'stroke-dasharray': '5 4',
    'data-anim-key': 'rep|mean'}, box);
  bindTip(l2, 'Mean: <b>' + fmt(mn, 3) + ' s</b>');
  reps.forEach(function (r, i) {
    var dot = markerNode('circle', X(i), Y(Number(r[field])), 5,
      color(state.repCfg), true, 'rep|pt|' + i, box);
    bindTip(dot, 'rep ' + r.rep + ': <b>' + fmt(Number(r[field]), 3) +
      ' s</b> (' + field + ', ' + r.node + ')');
  });
  svgText(box, (m.l + W - m.r) / 2, H - 10,
    'Run (10 byte-identical encodes)', 'axis-label', 'middle');
  svgText(box, 10, (m.t + H - m.b) / 2, field + ' (s)', 'axis-label', 'middle')
    .setAttribute('transform', 'rotate(-90 10 ' + (m.t + H - m.b) / 2 + ')');

  [
    ['Configuration', shortCfg(state.repCfg)],
    ['Sequence · rate', state.repSeq + ' · ' + state.repRate.toUpperCase()],
    ['Field', field],
    ['Median', fmt(med, 3) + ' s'],
    ['Mean', fmt(mn, 3) + ' s'],
    ['Min / max', fmt(Math.min.apply(null, vals), 3) + ' / ' +
      fmt(Math.max.apply(null, vals), 3) + ' s'],
    ['Std. dev.', fmt(stdev(vals), 3) + ' s'],
    ['CV', fmt(100 * stdev(vals) / mn, 2) + '%']
  ].forEach(function (kv) {
    stats.innerHTML += '<tr><td>' + esc(kv[0]) + '</td><td class="num">' +
      esc(kv[1]) + '</td></tr>';
  });
}

/* ------------------------------ sobre ------------------------------- */
function aboutHTML() {
  var s = '';
  s += '<p><b>Campaign.</b> ' + esc(M.campaign_encode) + ' (encoding) and ' +
    esc(M.campaign_quality) + ' (quality), tag <code>' + esc(M.tag) +
    '</code>. ' + M.frames + ' frames per sequence at ' + M.fps +
    ' fps, 5 sequences, 9 configurations (4 baselines + 5 forks), 5 rates ' +
    '(R1 ' + M.rateLabels.R1 + ' … R5 ' + M.rateLabels.R5 + '), voxel size ' +
    M.resolution + '.</p>';
  s += '<p><b>Baseline.</b> Each fork is compared with its paired baseline: ' +
    'final_slow_ra → baseline_slow_ra; final_slow_ai → baseline_slow_ai; ' +
    'final_fast_ra_d1qp25 and final_fast_ra_skip → baseline_fast_ra; ' +
    'final_fast_ai → baseline_fast_ai.</p>';
  s += '<p><b>Quality.</b> D1 = point-to-point MSE (decoded → original); ' +
    'D2 = point-to-plane MSE; both use ground-truth normals and ' +
    'PSNR = 10·log10(3·1023²/MSE). Y/U/V are color PSNR with peak 1.0. ' +
    'PCQM is a perceptual quality metric (lower is better). Across sequences, ' +
    'quality is aggregated by error energy (mean MSE), never by averaging dB.</p>';
  s += '<p><b>Rate axes.</b> Total is the complete <code>.vpcc</code> file; ' +
    'GVD is the geometry payload; AVD is the attribute payload. GVD supports ' +
    'D1/D2, AVD supports Y/U/V, and Total supports all metrics—the quality ' +
    'selector is automatically filtered by the selected axis. OVD is not a ' +
    'BD-rate axis (it is identical across encodes), but is included in Total.</p>';
  s += '<p><b>BD-rate.</b> Monotonic cubic PCHIP (harmonic tangents) plus ' +
    'Simpson integration with 1,000 intervals over the intersection of the ' +
    'quality domains. All five rates are used for each active sequence. ' +
    'Negative = the fork uses fewer bits for the same quality.</p>';
  s += '<p><b>Time.</b> 10 runs per cell; bitstreams are byte-identical and ' +
    'only timing varies. <b>Gain</b> = 100 × (1 − fork time / baseline time), ' +
    'using <b>wall</b> time by default; <b>user</b> is CPU time summed across ' +
    'threads.</p>';
  s += '<p><b>Data.</b> <code>' + esc(M.source) + '/bd_inputs.csv</code> ' +
    '(225 cells) and <code>raw/*_encodings.csv</code> (2,250 measurements). ' +
    'Generated by <code>make_data.py</code>.</p>';
  return s;
}

/* ------------------------------ render ------------------------------ */
function render() {
  var main = document.querySelector('main');
  var tweenKey = state.tab === 'tables' ? state.tab + ':' + state.sub : state.tab;
  var tweenRoot = state.tab === 'tables' ?
    document.getElementById('sub-' + state.sub) :
    document.getElementById('panel-' + state.tab);
  var canTween = renderedViews[tweenKey];
  if (canTween) captureTween(tweenRoot);
  captureAttrs(main);
  var met = metric();
  document.getElementById('subtitle').textContent =
    met.label + ' · ' + axis().short + ' · ' +
    activeSeqs().length + '/' + SEQS.length + ' sequences · ' +
    activeRates().length + '/' + RATES.length + ' rates · ' +
    activeForks().length + '/' + FORK_CFGS.length + ' configurations';
  if (state.tab === 'rd') renderRD();
  if (state.tab === 'overview') renderOverview();
  if (state.tab === 'bd') renderBD();
  if (state.tab === 'tables') {
    document.getElementById('sub-agg').hidden = state.sub !== 'agg';
    document.getElementById('sub-cells').hidden = state.sub !== 'cells';
    Array.prototype.forEach.call(
      document.querySelectorAll('#table-subtabs .subtab'), function (b) {
        b.classList.toggle('active', b.dataset.sub === state.sub);
      });
    if (state.sub === 'agg') renderAggTable(); else renderCellsTable();
  }
  if (state.tab === 'time') {
    renderTimeBars();
    renderTimeCurves();
    renderReps();
  }
  if (canTween) applyTween(tweenRoot);
  applyAttrs(main);
  renderedViews[tweenKey] = true;
}
function init() {
  initControls();
  var requested = String(location.hash || '').replace('#', '');
  ['rd', 'overview', 'bd', 'tables', 'time', 'about'].forEach(function (t) {
    if (requested === t) switchTab(t);
  });
  render();
}
init();
})();
