(function () {
  'use strict';
  const D = JSON.parse(document.getElementById('atlas-data').textContent);
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const $ = (id) => document.getElementById(id);
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function fill(node, attrs, kids) {
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'text') node.textContent = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) node.append(kid);
    return node;
  }
  const h = (tag, attrs, ...kids) => fill(document.createElement(tag), attrs, kids);
  const s = (tag, attrs, ...kids) => fill(document.createElementNS(SVG_NS, tag), attrs, kids);
  const clear = (node) => { while (node.firstChild) node.removeChild(node.firstChild); return node; };
  const cut = (t, n) => (t.length > n ? t.slice(0, n - 1) + '…' : t);
  function wrap(text, width) {
    const out = []; let line = '';
    for (const w of String(text).split(/\s+/)) {
      if (line && (line + ' ' + w).length > width) { out.push(line); line = w; } else line = line ? line + ' ' + w : w;
    }
    if (line) out.push(line);
    return out;
  }

  // ---------------------------------------------------------------- model
  const index = new Map();
  const add = (type, el, parent) => index.set(el.id, { type, el, parent });
  add('system', D.system, null);
  D.people.forEach((p) => add('person', p, null));
  D.externals.forEach((x) => add('external', x, null));
  D.containers.forEach((c) => { add('container', c, D.system.id); (c.components || []).forEach((k) => add('component', k, c.id)); });
  const typeOf = (id) => index.get(id).type;
  const parentOf = (id) => index.get(id).parent;
  const nameOf = (id) => index.get(id).el.name;
  const TAG = { person: 'Person', system: 'Software system', external: 'External system', container: 'Container', component: 'Component' };
  const processById = (id) => D.processes.find((p) => p.id === id);
  const uniq = (xs) => [...new Set(xs.filter(Boolean))];

  function lift(id, level, cid) {
    const x = index.get(id);
    if (level === 'context') return x.type === 'container' || x.type === 'component' ? D.system.id : id;
    if (level === 'container') return x.type === 'component' ? x.parent : id;
    if (level === 'component') return x.type === 'component' && x.parent !== cid ? x.parent : id;
    return id;
  }
  const keeps = (from, to, level, cid) => {
    if (from === to) return false;
    if (level !== 'context' && (from === D.system.id || to === D.system.id)) return false;
    if (level === 'component') return [from, to].some((id) => typeOf(id) === 'component' && parentOf(id) === cid);
    return true;
  };
  function relationEdges(level, cid) {
    const groups = new Map();
    for (const r of D.relations) {
      const from = lift(r.from, level, cid); const to = lift(r.to, level, cid);
      if (!keeps(from, to, level, cid)) continue;
      const key = from + '>' + to;
      if (!groups.has(key)) groups.set(key, { from, to, exact: [], lifted: [] });
      groups.get(key)[from === r.from && to === r.to ? 'exact' : 'lifted'].push(r);
    }
    return [...groups.values()].map((g) => {
      const rels = g.exact.length ? g.exact : g.lifted;
      const descs = uniq(rels.map((r) => r.description));
      return { from: g.from, to: g.to, label: descs[0] + (descs.length > 1 ? ` (+${descs.length - 1})` : ''), cls: '',
        info: { kind: 'relation', descs, technology: uniq(rels.map((r) => r.technology)).join(', '), evidence: uniq([...g.exact, ...g.lifted].map((r) => r.evidence)) } };
    });
  }
  function importEdges(level, cid) {
    const groups = new Map();
    for (const e of [...D.imports, ...D.externalUse]) {
      const from = lift(e.from, level, cid); const to = lift(e.to, level, cid);
      if (!keeps(from, to, level, cid)) continue;
      const key = from + '>' + to;
      if (!groups.has(key)) groups.set(key, { from, to, count: 0, declared: true, cycle: false, samples: [] });
      const g = groups.get(key);
      g.count += e.count; g.declared = g.declared && e.declared; g.cycle = g.cycle || Boolean(e.cycle);
      if (g.samples.length < 4) g.samples.push(e.sample);
    }
    return [...groups.values()].map((g) => ({ from: g.from, to: g.to, label: g.count + (g.count === 1 ? ' import' : ' imports'), cls: g.cycle ? 'bad' : g.declared ? '' : 'warn',
      info: { kind: 'import', count: g.count, declared: g.declared, cycle: g.cycle, samples: g.samples } }));
  }

  // ---------------------------------------------------------------- state and routing
  const state = { view: { kind: 'context', id: null }, sel: null, lit: '', imports: false, showEx: false, pos: 0, timer: null, reach: null };
  function parseHash() {
    const x = decodeURIComponent(location.hash.replace(/^#/, ''));
    if (x === 'containers') return { kind: 'containers', id: null };
    if (x === 'structure') return { kind: 'structure', id: null };
    if (x.startsWith('c/') && index.has(x.slice(2)) && typeOf(x.slice(2)) === 'container') return { kind: 'components', id: x.slice(2) };
    if (x.startsWith('p/') && processById(x.slice(2))) return { kind: 'process', id: x.slice(2) };
    if (x === 'processes' && D.processes.length) return { kind: 'process', id: D.processes[0].id };
    return { kind: 'context', id: null };
  }
  const go = (hash) => { if (location.hash === '#' + hash) route(); else location.hash = hash; };
  function stop() { if (state.timer) { clearInterval(state.timer); state.timer = null; } }
  function route() {
    stop();
    state.view = parseHash(); state.sel = null; state.pos = 0; state.reach = null;
    if (state.view.kind === 'context') state.imports = false;
    render();
  }
  const zoomTarget = (id) => {
    const x = index.get(id);
    if (x.type === 'system') return 'containers';
    if (x.type === 'container' && (x.el.components || []).length) return 'c/' + id;
    return null;
  };

  // ---------------------------------------------------------------- views
  function buildView() {
    const v = state.view;
    if (v.kind === 'process') {
      const p = processById(v.id);
      const pairs = new Map();
      for (const st of p.steps) {
        if (!st.to || st.to === st.at) continue;
        const key = st.at + '>' + st.to;
        if (!pairs.has(key)) pairs.set(key, { from: st.at, to: st.to, nums: [], cls: '', info: { kind: 'steps', steps: [] } });
        pairs.get(key).nums.push(st.n); pairs.get(key).info.steps.push(st);
      }
      const edges = [...pairs.values()].map((e) => ({ ...e, label: e.nums.join(', ') }));
      if (state.showEx) for (const x of p.exceptions) {
        const at = p.steps.find((st) => st.n === x.step).at;
        if (!x.to || x.to === at || edges.some((e) => e.from === at && e.to === x.to)) continue;
        edges.push({ from: at, to: x.to, label: x.kind === 'error' ? 'error' : 'edge case', cls: 'ex', ex: true, info: { kind: 'exception', x } });
      }
      const nodes = uniq([...p.steps.flatMap((st) => [st.at, st.to]), ...edges.map((e) => e.to)]);
      const inner = new Set(nodes.filter((id) => typeOf(id) !== 'person' && typeOf(id) !== 'external'));
      return { level: 'element', nodes, inner, boundary: null, edges, process: p };
    }
    if (v.kind === 'structure') {
      const edges = D.imports.map((e) => ({ from: e.from, to: e.to, label: String(e.count), cls: e.cycle ? 'bad' : e.declared ? '' : 'warn',
        info: { kind: 'import', count: e.count, declared: e.declared, cycle: Boolean(e.cycle), samples: [e.sample] } }));
      const used = new Set(edges.flatMap((e) => [e.from, e.to]));
      const nodes = D.containers.flatMap((c) => (c.components || []).map((k) => k.id)).filter((id) => used.has(id) || (D.stats[id] && D.stats[id].files));
      return { level: 'element', nodes, inner: new Set(nodes), boundary: null, edges };
    }
    const level = v.kind === 'context' ? 'context' : v.kind === 'containers' ? 'container' : 'component';
    const edges = state.imports ? importEdges(level, v.id) : relationEdges(level, v.id);
    const used = new Set(edges.flatMap((e) => [e.from, e.to]));
    let innerIds; let boundary = null;
    if (level === 'context') innerIds = [D.system.id];
    else if (level === 'container') { innerIds = D.containers.map((c) => c.id); boundary = D.system.name; }
    else { const c = index.get(v.id).el; innerIds = c.components.map((k) => k.id); boundary = `${c.name} [${c.technology}]`; }
    const outside = level === 'context' ? [...D.people, ...D.externals].map((x) => x.id) : [...used].filter((id) => !innerIds.includes(id));
    return { level, cid: v.id, nodes: [...outside.filter((id) => typeOf(id) === 'person'), ...innerIds, ...outside.filter((id) => typeOf(id) !== 'person')], inner: new Set(innerIds), boundary, edges };
  }

  // ---------------------------------------------------------------- layout: rows, dummies for long edges, barycenter ordering
  const DENSE_LABELS = 24; const DENSE_ROUTING = 40; const MIN_SCALE = 0.8;
  const W = 188; const H = 74; const DW = 26; const GX = 34; const GY = 92; const PAD = 30; const MAXROW = 5;
  function layout(view) {
    const { nodes, inner, edges } = view;
    const innerIds = nodes.filter((id) => inner.has(id));
    const outer = nodes.filter((id) => !inner.has(id));
    const top = outer.filter((id) => edges.some((e) => e.from === id) && !edges.some((e) => e.to === id && inner.has(e.from)));
    const bottom = outer.filter((id) => !top.includes(id));

    const adj = new Map(innerIds.map((id) => [id, []]));
    for (const e of edges) if (!e.ex && inner.has(e.from) && inner.has(e.to) && e.from !== e.to) adj.get(e.from).push(e.to);
    const preds = new Map(innerIds.map((id) => [id, []]));
    const mark = new Map();
    const dfs = (v) => {
      mark.set(v, 1);
      for (const w of adj.get(v)) { if (mark.get(w) === 1) continue; preds.get(w).push(v); if (!mark.has(w)) dfs(w); }
      mark.set(v, 2);
    };
    const hasIncoming = new Set([...adj.values()].flat());
    for (const id of [...innerIds.filter((x) => !hasIncoming.has(x)), ...innerIds]) if (!mark.has(id)) dfs(id);
    const rank = new Map();
    const rankOf = (v) => { if (!rank.has(v)) { rank.set(v, 0); rank.set(v, preds.get(v).length ? Math.max(...preds.get(v).map(rankOf)) + 1 : 0); } return rank.get(v); };
    innerIds.forEach(rankOf);

    const chunk = (ids) => { const out = []; for (let i = 0; i < ids.length; i += MAXROW) out.push(ids.slice(i, i + MAXROW)); return out; };
    const rows = []; const innerRows = [];
    for (const r of chunk(top)) rows.push(r);
    const maxRank = innerIds.length ? Math.max(...innerIds.map((id) => rank.get(id))) : -1;
    // Dense graphs with long dependency chains would draw one box per row: pack them into a near-square grid, still in rank order.
    const wanted = Math.ceil(Math.sqrt(innerIds.length) * 1.2);
    if (edges.length > DENSE_ROUTING && maxRank + 1 > wanted) {
      const sorted = [...innerIds].sort((a, b) => rank.get(a) - rank.get(b));
      const per = Math.min(MAXROW, Math.ceil(sorted.length / wanted));
      for (let i = 0; i < sorted.length; i += per) { innerRows.push(rows.length); rows.push(sorted.slice(i, i + per)); }
    } else for (let k = 0; k <= maxRank; k++) for (const r of chunk(innerIds.filter((id) => rank.get(id) === k))) { innerRows.push(rows.length); rows.push(r); }
    for (const r of chunk(bottom)) rows.push(r);
    const rowOf = new Map(); rows.forEach((r, i) => r.forEach((id) => rowOf.set(id, i)));

    const width = new Map(nodes.map((id) => [id, W]));
    const links = [];
    edges.forEach((e, n) => {
      e.chain = [];
      if (edges.length > DENSE_ROUTING || !rowOf.has(e.from) || !rowOf.has(e.to)) return;
      const a = rowOf.get(e.from); const b = rowOf.get(e.to); const dir = Math.sign(b - a);
      let prev = e.from;
      for (let r = a + dir; dir && r !== b; r += dir) {
        const d = `~${n}:${r}`; rows[r].push(d); rowOf.set(d, r); width.set(d, DW); e.chain.push(d);
        links.push([prev, d]); prev = d;
      }
      if (dir) links.push([prev, e.to]);
    });
    const near = new Map();
    for (const [a, b] of links) { for (const [x, y] of [[a, b], [b, a]]) { if (!near.has(x)) near.set(x, []); near.get(x).push(y); } }
    const place = () => { const at = new Map(); rows.forEach((r) => r.forEach((id, i) => at.set(id, (i + 0.5) / r.length))); return at; };
    for (let sweep = 0; sweep < 6; sweep++) {
      const down = sweep % 2 === 0;
      for (let i = down ? 1 : rows.length - 2; i >= 0 && i < rows.length; i += down ? 1 : -1) {
        const at = place(); const ref = i + (down ? -1 : 1);
        const score = (id) => { const ns = (near.get(id) || []).filter((x) => rowOf.get(x) === ref); return ns.length ? ns.reduce((t, x) => t + at.get(x), 0) / ns.length : at.get(id); };
        const scored = rows[i].map((id, k) => [id, score(id), k]).sort((p, q) => p[1] - q[1] || p[2] - q[2]);
        rows[i] = scored.map((x) => x[0]);
      }
    }

    const rowWidth = (r) => r.reduce((t, id) => t + width.get(id), 0) + (r.length - 1) * GX;
    const side = PAD + (view.boundary ? PAD : 0) + 20;
    const total = Math.max(...rows.map(rowWidth), W) + side * 2;
    const pos = new Map(); let y = PAD;
    rows.forEach((r, i) => {
      if (view.boundary && i === innerRows[0]) y += 30;
      let x = (total - rowWidth(r)) / 2;
      for (const id of r) { pos.set(id, { x, y, w: width.get(id), row: i }); x += width.get(id) + GX; }
      y += H + GY;
      if (view.boundary && i === innerRows[innerRows.length - 1]) y += 14;
    });
    let box = null;
    if (view.boundary && innerRows.length) {
      const real = innerIds.map((id) => pos.get(id));
      const x0 = Math.min(...real.map((p) => p.x)) - PAD; const x1 = Math.max(...real.map((p) => p.x + W)) + PAD;
      const y0 = Math.min(...real.map((p) => p.y)) - 34; const y1 = Math.max(...real.map((p) => p.y + H)) + 20;
      box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }
    return { pos, width: total, height: y - GY + PAD, box };
  }

  function clip(p, tx, ty) {
    const cx = p.x + W / 2; const cy = p.y + H / 2; const dx = tx - cx; const dy = ty - cy;
    if (!dx && !dy) return { x: cx, y: cy };
    const k = Math.min(dx ? (W / 2 + 3) / Math.abs(dx) : Infinity, dy ? (H / 2 + 3) / Math.abs(dy) : Infinity);
    return { x: cx + dx * k, y: cy + dy * k };
  }
  function smooth(pts) {
    let d = `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i]; const p1 = pts[i]; const p2 = pts[i + 1]; const p3 = pts[i + 2] || p2;
      d += ` C${(p1.x + (p2.x - p0.x) / 6).toFixed(1)},${(p1.y + (p2.y - p0.y) / 6).toFixed(1)} ${(p2.x - (p3.x - p1.x) / 6).toFixed(1)},${(p2.y - (p3.y - p1.y) / 6).toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
    }
    return d;
  }
  function edgeGeometry(e, L, twin) {
    const a = L.pos.get(e.from); const b = L.pos.get(e.to);
    const ca = { x: a.x + W / 2, y: a.y + H / 2 }; const cb = { x: b.x + W / 2, y: b.y + H / 2 };
    if (e.chain.length) {
      const mids = e.chain.map((d) => { const p = L.pos.get(d); return { x: p.x + DW / 2, y: p.y + H / 2 }; });
      const p0 = clip(a, mids[0].x, mids[0].y); const p1 = clip(b, mids[mids.length - 1].x, mids[mids.length - 1].y);
      return { d: smooth([p0, ...mids, p1]), mid: { x: (p0.x + mids[0].x) / 2, y: (p0.y + mids[0].y) / 2 } };
    }
    const dx = cb.x - ca.x; const dy = cb.y - ca.y; const len = Math.hypot(dx, dy) || 1;
    let bow = twin ? 26 : 0;
    if (a.row === b.row && Math.abs(dx) > W + GX + 1) bow += 70;
    const mx = (ca.x + cb.x) / 2 - (dy / len) * bow; const my = (ca.y + cb.y) / 2 + (dx / len) * bow;
    const p0 = clip(a, mx, my); const p1 = clip(b, mx, my);
    return { d: `M${p0.x.toFixed(1)},${p0.y.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${p1.x.toFixed(1)},${p1.y.toFixed(1)}`,
      mid: { x: 0.25 * p0.x + 0.5 * mx + 0.25 * p1.x, y: 0.25 * p0.y + 0.5 * my + 0.25 * p1.y } };
  }

  // ---------------------------------------------------------------- drawing
  let svg = null; let view = null; const nodeEls = new Map(); const edgeEls = new Map(); let flight = 0; let nodeBoxes = [];
  const marker = (name) => s('marker', { id: 'mk-' + name, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, s('path', { d: 'M0,0 L10,5 L0,10 z', class: 'm-' + name }));
  function subLabel(id) {
    const { type, el } = index.get(id);
    if ((state.view.kind === 'process' || state.view.kind === 'structure') && type === 'component') return nameOf(parentOf(id));
    if (type === 'container') return el.technology;
    if (type === 'component') return el.technology || TAG.component;
    return TAG[type];
  }
  function drawNode(id, p) {
    const { type, el } = index.get(id);
    const kind = type === 'person' ? 'person' : el.kind;
    const act = () => (state.view.kind === 'process' ? jumpTo(id) : select(id));
    const g = s('g', { class: `node t-${type}`, transform: `translate(${p.x},${p.y})`, tabindex: 0, role: 'button', 'aria-label': `${el.name}, ${TAG[type]}`,
      onclick: act, ondblclick: () => { const t = zoomTarget(id); if (t && state.view.kind !== 'process') go(t); },
      onkeydown: (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); act(); } } });
    const body = s('g', { class: 'body' }, s('rect', { class: 'shape', width: W, height: H, rx: kind === 'person' ? H / 2 : 8 }));
    if (kind === 'database' || kind === 'storage') body.append(s('path', { class: 'lid', d: `M10,13 Q${W / 2},25 ${W - 10},13` }));
    if (kind === 'queue') body.append(s('rect', { class: 'lid', x: 5, y: 5, width: W - 10, height: H - 10, rx: 5 }));
    const lines = wrap(el.name, 24); const shown = lines.slice(0, 2); if (lines.length > 2) shown[1] = cut(shown[1] + ' ' + lines[2], 24);
    const y0 = shown.length === 1 ? 31 : 24;
    shown.forEach((t, i) => body.append(s('text', { class: 'name', x: W / 2, y: y0 + i * 16, 'text-anchor': 'middle', text: t })));
    body.append(s('text', { class: 'sub', x: W / 2, y: y0 + shown.length * 16 + 3, 'text-anchor': 'middle', text: cut(subLabel(id), 30) }));
    g.append(body, s('rect', { class: 'ring', x: -4, y: -4, width: W + 8, height: H + 8, rx: kind === 'person' ? H / 2 + 4 : 11 }));
    if (D.stats[id] && D.stats[id].cycle) g.append(s('circle', { class: 'dot', cx: W - 4, cy: 4, r: 6 }, s('title', { text: 'In an import cycle' })));
    if (zoomTarget(id) && state.view.kind !== 'process' && state.view.kind !== 'structure') {
      g.append(s('circle', { class: 'more', cx: W - 14, cy: H - 14, r: 9 }), s('text', { class: 'moretext', x: W - 14, y: H - 9.5, 'text-anchor': 'middle', text: '+' }));
    }
    return g;
  }
  function draw() {
    const canvas = clear($('canvas')); nodeEls.clear(); edgeEls.clear(); flight += 1;
    if (!view.nodes.length) { canvas.append(h('p', { class: 'note', text: 'Nothing to draw at this level.' })); svg = null; return; }
    const L = layout(view);
    svg = s('svg', { viewBox: `0 0 ${L.width} ${L.height}`, width: L.width, height: L.height, class: view.edges.length > DENSE_LABELS ? 'dense' : '', style: `min-width:${Math.round(L.width * MIN_SCALE)}px`, role: 'img', 'aria-label': 'Diagram' },
      s('defs', {}, ['arr', 'lit', 'warn', 'bad', 'sel'].map(marker)));
    if (L.box) svg.append(s('rect', { class: 'boundary', x: L.box.x, y: L.box.y, width: L.box.w, height: L.box.h, rx: 10 }), s('text', { class: 'boundary-title', x: L.box.x + 12, y: L.box.y + 18, text: view.boundary }));
    const keys = new Set(view.edges.map((e) => e.from + '>' + e.to));
    for (const e of view.edges) {
      if (!L.pos.has(e.from) || !L.pos.has(e.to)) continue;
      const key = e.from + '>' + e.to;
      const geo = edgeGeometry(e, L, keys.has(e.to + '>' + e.from));
      const label = cut(e.label, 28); const tw = label.length * 6.1 + 10;
      const wire = s('path', { class: 'wire', d: geo.d });
      const rect = s('rect', { width: tw, height: 17, rx: 4 }); const text = s('text', { 'text-anchor': 'middle', text: label });
      const g = s('g', { class: 'edge', onclick: () => select(key) }, s('path', { class: 'hit', d: geo.d }), wire, rect, text);
      svg.append(g); edgeEls.set(key, { g, wire, e, rect, text, tw, mid: geo.mid });
    }
    for (const id of view.nodes) { const g = drawNode(id, L.pos.get(id)); svg.append(g); nodeEls.set(id, g); }
    canvas.append(svg);
    nodeBoxes = view.nodes.map((id) => { const p = L.pos.get(id); return { x: p.x, y: p.y, w: W, h: H }; });
    placeLabels([...edgeEls.keys()]);
  }
  // Puts each label on its own arrow, clear of the boxes and of the labels already placed.
  function placeLabels(keys) {
    const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    const placed = [];
    for (const k of keys) {
      const { wire, rect, text, tw, mid } = edgeEls.get(k);
      const len = wire.getTotalLength(); let best = null;
      for (const t of [0.5, 0.4, 0.6, 0.3, 0.7, 0.22, 0.78, 0.15, 0.85, 0.45, 0.55, 0.35, 0.65]) {
        const pt = len ? wire.getPointAtLength(len * t) : mid;
        const box = { x: pt.x - tw / 2, y: pt.y - 9, w: tw, h: 17 };
        if (!best) best = box;
        if (!nodeBoxes.some((b) => hit(box, b)) && !placed.some((b) => hit(box, b))) { best = box; break; }
      }
      placed.push(best);
      rect.setAttribute('x', best.x); rect.setAttribute('y', best.y);
      text.setAttribute('x', best.x + tw / 2); text.setAttribute('y', best.y + 12.5);
    }
  }

  function sequence() {
    const p = view.process; const out = [];
    for (const st of p.steps) {
      out.push({ type: 'step', st });
      if (state.showEx) for (const x of p.exceptions) if (x.step === st.n) out.push({ type: 'ex', st, x });
    }
    return out;
  }
  function litSets() {
    const nodes = new Set(); const edges = new Set();
    if (state.view.kind === 'structure' && state.reach !== null) {
      const e = D.entrypoints[state.reach];
      e.reach.forEach((id) => nodes.add(id));
      for (const k of edgeEls.keys()) { const [a, b] = k.split('>'); if (nodes.has(a) && nodes.has(b)) edges.add(k); }
      return { nodes, edges };
    }
    const p = state.lit && view.level !== 'element' ? processById(state.lit) : null;
    if (!p) return null;
    p.elements.forEach((id) => nodes.add(lift(id, view.level, view.cid)));
    const pair = (a, b) => { const x = lift(a, view.level, view.cid); const y = lift(b, view.level, view.cid); for (const k of [x + '>' + y, y + '>' + x]) if (edgeEls.has(k)) edges.add(k); };
    for (const st of p.steps) if (st.to) pair(st.at, st.to);
    return { nodes, edges };
  }
  function decorate(animate) {
    if (!svg) return;
    const nodeCls = new Map([...nodeEls.keys()].map((id) => [id, []]));
    const edgeCls = new Map([...edgeEls.keys()].map((k) => [k, []]));
    const lit = litSets();
    if (lit) {
      for (const [id, c] of nodeCls) c.push(lit.nodes.has(id) ? 'lit' : 'dim');
      for (const [k, c] of edgeCls) c.push(lit.edges.has(k) ? 'lit' : 'dim');
    }
    if (!lit && !view.process && state.sel && nodeCls.has(state.sel)) {
      const near = new Set([state.sel]);
      for (const [k, c] of edgeCls) {
        const [a, b] = k.split('>');
        if (a === state.sel || b === state.sel) { c.push('focus'); near.add(a); near.add(b); } else c.push('dim');
      }
      for (const [id, c] of nodeCls) if (!near.has(id)) c.push('dim');
    }
    let fly = null;
    if (view.process) {
      const seq = sequence(); const cur = seq[state.pos];
      for (const item of seq.slice(0, state.pos)) for (const id of [item.st.at, item.st.to]) if (nodeCls.has(id)) nodeCls.get(id).push('done');
      if (cur && cur.type === 'step') {
        const { at, to } = cur.st; const moves = to && to !== at;
        if (nodeCls.has(at)) nodeCls.get(at).push('active', moves ? '' : 'stay');
        if (moves && nodeCls.has(to)) nodeCls.get(to).push('target');
        if (moves && edgeCls.has(at + '>' + to)) { edgeCls.get(at + '>' + to).push('lit'); fly = { key: at + '>' + to, cls: '' }; }
      } else if (cur) {
        const at = cur.st.at;
        if (nodeCls.has(at)) nodeCls.get(at).push(cur.x.kind === 'error' ? 'err' : 'edgecase');
        const key = at + '>' + cur.x.to;
        if (cur.x.to && edgeCls.has(key)) { edgeCls.get(key).push('lit'); fly = { key, cls: cur.x.kind }; }
        if (cur.x.to && nodeCls.has(cur.x.to)) nodeCls.get(cur.x.to).push('target');
      }
    }
    if (state.sel && nodeCls.has(state.sel)) nodeCls.get(state.sel).push('sel');
    if (state.sel && edgeCls.has(state.sel)) edgeCls.get(state.sel).push('sel');
    for (const [id, c] of nodeCls) nodeEls.get(id).setAttribute('class', [`node t-${typeOf(id)}`, ...c].filter(Boolean).join(' '));
    for (const [k, c] of edgeCls) {
      const { g, wire, e } = edgeEls.get(k); const all = [e.cls, ...c].filter(Boolean);
      g.setAttribute('class', ['edge', ...all].join(' '));
      const m = all.includes('sel') ? 'sel' : all.includes('lit') ? 'lit' : all.includes('bad') || all.includes('ex') ? 'bad' : all.includes('warn') ? 'warn' : 'arr';
      wire.setAttribute('marker-end', `url(#mk-${m})`);
    }
    if (view.edges.length > DENSE_LABELS) placeLabels([...edgeCls].filter(([, c]) => c.some((x) => x === 'focus' || x === 'lit' || x === 'sel')).map(([k]) => k));
    flight += 1;
    if (fly && animate && !reduceMotion) {
      const run = flight; const path = edgeEls.get(fly.key).wire; const total = path.getTotalLength();
      const dot = s('circle', { class: 'token ' + fly.cls, r: 7 }); svg.append(dot);
      const t0 = performance.now();
      const tick = (now) => {
        if (run !== flight || !dot.isConnected) { dot.remove(); return; }
        const t = Math.min(1, (now - t0) / 700); const pt = path.getPointAtLength(total * t);
        dot.setAttribute('cx', pt.x); dot.setAttribute('cy', pt.y);
        if (t < 1) requestAnimationFrame(tick); else setTimeout(() => dot.remove(), 400);
      };
      requestAnimationFrame(tick);
    }
  }

  // ---------------------------------------------------------------- panel
  const codeLink = (p, line) => h('a', { class: 'code', href: D.codeBase + '/' + (p.endsWith('*') ? p.slice(0, p.lastIndexOf('/')) : p).split('/').map(encodeURIComponent).join('/') + (line ? '#L' + line : ''), text: p + (line ? ':' + line : '') });
  const evidenceLink = (ev) => { const m = /^(.*?)(?::(\d+))?$/.exec(ev); return codeLink(m[1], m[2] ? Number(m[2]) : null); };
  const section = (title, ...kids) => [h('h3', { text: title }), ...kids];
  const listOf = (items) => h('ul', {}, items.map((x) => h('li', {}, x)));
  const processesThrough = (id) => D.processes.filter((p) => p.elements.some((e) => e === id || parentOf(e) === id || (typeOf(id) === 'system' && typeOf(e) !== 'person' && typeOf(e) !== 'external')));
  const processButtons = (ps) => listOf(ps.map((p) => h('button', { type: 'button', class: 'ghost', text: p.name, onclick: () => go('p/' + p.id) })));

  function panelNode(id) {
    const { type, el } = index.get(id); const st = D.stats[id]; const out = [];
    out.push(h('h2', { text: el.name }), h('p', { class: 'tag', text: TAG[type] + (el.technology ? ': ' + el.technology : '') }), h('p', { text: el.description }));
    const target = zoomTarget(id);
    if (target && state.view.kind !== 'structure') out.push(h('button', { type: 'button', class: 'primary', text: type === 'system' ? 'Open its containers' : 'Open its components', onclick: () => go(target) }));
    if (st && st.files) {
      out.push(...section('Measured by the scan', h('dl', {},
        h('dt', { text: 'Files' }), h('dd', { text: st.files }), h('dt', { text: 'Lines' }), h('dd', { text: st.loc }),
        type === 'component' ? [h('dt', { text: 'Imported by' }), h('dd', { text: st.fanIn + ' components' }), h('dt', { text: 'Imports' }), h('dd', { text: st.fanOut + ' components' }),
          h('dt', { text: 'Entrypoints' }), h('dd', { text: st.entrypoints })] : null)));
      if (st.cycle) out.push(h('p', {}, h('span', { class: 'flag bad', text: 'in an import cycle' })));
    }
    if (el.code) out.push(...section('Code', listOf(el.code.map((c) => [codeLink(c.path, c.line), c.symbol ? h('span', { class: 'sym', text: ' ' + c.symbol }) : null]))));
    else if (el.path) out.push(...section('Code', listOf([[codeLink(el.path)]])));
    else if (el.evidence) out.push(...section('Evidence', listOf([[evidenceLink(el.evidence)]])));
    const rel = view.edges.filter((e) => e.from === id || e.to === id);
    if (rel.length) out.push(...section(state.imports || state.view.kind === 'structure' ? 'Imports here' : 'Relations here',
      listOf(rel.map((e) => [h('a', { href: '#', text: e.from === id ? '→ ' + nameOf(e.to) : '← ' + nameOf(e.from), onclick: (ev) => { ev.preventDefault(); select(e.from + '>' + e.to); } }), ' ', e.label]))));
    const ps = processesThrough(id);
    if (ps.length) out.push(...section('Processes through it', processButtons(ps)));
    return out;
  }
  function panelEdge(e) {
    const out = [h('h2', { text: `${nameOf(e.from)} → ${nameOf(e.to)}` })]; const i = e.info;
    if (i.kind === 'relation') {
      out.push(listOf(i.descs));
      if (i.technology) out.push(h('p', { class: 'tag', text: i.technology }));
      if (i.evidence.length) out.push(...section('Evidence', listOf(i.evidence.map((ev) => [evidenceLink(ev)]))));
    } else if (i.kind === 'import') {
      out.push(h('p', { text: `${i.count} import${i.count === 1 ? '' : 's'} between files, measured by the scan.` }));
      out.push(h('p', {}, i.cycle ? h('span', { class: 'flag bad', text: 'part of an import cycle' }) : null, ' ', i.declared ? null : h('span', { class: 'flag', text: 'no declared relation' })));
      out.push(...section('Example', listOf(i.samples.map((sm) => [codeLink(sm[0]), ' → ', h('span', { class: 'code', text: sm[1] })]))));
    } else if (i.kind === 'steps') {
      out.push(listOf(i.steps.map((st) => [h('b', { text: st.n + '. ' }), st.say])));
    } else out.push(h('p', { text: i.x.say }));
    return out;
  }
  function panelDefault() {
    const v = state.view; const out = [];
    if (v.kind === 'structure') {
      if (state.reach !== null) {
        const e = D.entrypoints[state.reach];
        out.push(h('h2', { text: e.names[0] }), h('p', { class: 'tag', text: e.kind }), h('p', {}, codeLink(e.file, e.line)),
          ...section(`Components reached by imports, ${D.meta.reach} levels deep`, e.reach.length ? listOf(e.reach.map((id) => [nameOf(id)])) : h('p', { text: 'None: the file belongs to no component.' })),
          h('p', { class: 'tag', text: 'Imports show what the code can reach, not the order of calls. The processes show the order.' }));
        return out;
      }
      out.push(h('h2', { text: 'Structure' }), h('p', { text: 'Imports between components, measured by the scan. Dashed: no declared relation. Red: part of a cycle.' }),
        h('p', { class: 'tag', text: 'Select a component or an arrow, or an entrypoint in the table below.' }));
      return out;
    }
    const p = state.lit && processById(state.lit);
    if (p) {
      out.push(h('h2', { text: p.name }), h('p', { class: 'tag', text: p.trigger }),
        h('p', { text: `${p.steps.length} steps, ${p.exceptions.length} errors and edge cases. The lit path is where this process passes at this level.` }),
        h('button', { type: 'button', class: 'primary', text: 'Play it step by step', onclick: () => go('p/' + p.id) }));
      return out;
    }
    const title = v.kind === 'context' ? D.system.name : v.kind === 'containers' ? 'Containers' : nameOf(v.id);
    const text = v.kind === 'context' ? D.system.description : v.kind === 'containers' ? 'What runs or stores data on its own inside ' + D.system.name + '.' : index.get(v.id).el.description;
    out.push(h('h2', { text: title }), h('p', { text }), h('p', { class: 'tag', text: 'Select a box or an arrow for details. A box with + opens the next level.' }));
    if (D.processes.length) out.push(...section('Processes', processButtons(v.kind === 'components' ? processesThrough(v.id) : D.processes)));
    return out;
  }
  function panelProcess() {
    const p = view.process; const seq = sequence(); const out = [];
    out.push(h('h2', { text: p.name }), h('p', { class: 'tag', text: p.trigger }));
    out.push(h('div', { class: 'player' },
      h('button', { type: 'button', text: 'Restart', onclick: () => { stop(); setPos(0); } }),
      h('button', { type: 'button', text: 'Previous', disabled: state.pos === 0, onclick: () => { stop(); setPos(state.pos - 1); } }),
      h('button', { type: 'button', class: 'primary', text: state.timer ? 'Pause' : 'Play', onclick: togglePlay }),
      h('button', { type: 'button', text: 'Next', disabled: state.pos >= seq.length - 1, onclick: () => { stop(); setPos(state.pos + 1); } }),
      h('span', { class: 'count', text: `${state.pos + 1} / ${seq.length}` })));
    const items = seq.map((item, i) => {
      const on = i === state.pos; const st = item.st;
      if (item.type === 'ex') {
        return h('li', { class: `ex ${item.x.kind}${on ? ' on' : ''}`, onclick: () => { stop(); setPos(i); } },
          h('span', { class: 'n', text: item.x.kind === 'error' ? 'Error' : 'Edge case' }), item.x.say,
          item.x.to ? h('span', { class: 'where', text: 'sent to ' + nameOf(item.x.to) }) : null,
          on ? h('span', { class: 'where' }, codeLink(item.x.code.path, item.x.code.line), h('span', { class: 'sym', text: ' ' + item.x.code.symbol })) : null);
      }
      const where = nameOf(st.at) + (st.to && st.to !== st.at ? (st.kind === 'loop' ? ' ↺ back to ' : ' → ') + nameOf(st.to) : '');
      return h('li', { class: on ? 'on' : '', onclick: () => { stop(); setPos(i); } },
        h('span', { class: 'n', text: st.n + '.' }), st.say, h('span', { class: 'where', text: where }),
        on && st.code ? h('span', { class: 'where' }, codeLink(st.code.path, st.code.line), h('span', { class: 'sym', text: ' ' + st.code.symbol })) : null);
    });
    out.push(h('ol', { class: 'steps' }, items));
    return out;
  }
  function renderPanel() {
    const panel = clear($('panel'));
    let kids;
    if (view.process) kids = panelProcess();
    else if (state.sel && index.has(state.sel) && nodeEls.has(state.sel)) kids = panelNode(state.sel);
    else if (state.sel && edgeEls.has(state.sel)) kids = panelEdge(edgeEls.get(state.sel).e);
    else kids = panelDefault();
    panel.append(...kids.flat().filter(Boolean));
    const on = panel.querySelector('.steps li.on');
    if (on) panel.scrollTop = Math.max(0, on.offsetTop - panel.clientHeight / 2);
  }
  function select(key) { state.sel = state.sel === key ? null : key; if (state.view.kind === 'structure') state.reach = null; decorate(false); renderPanel(); markRows(); }
  function setPos(i) { const n = sequence().length; state.pos = Math.max(0, Math.min(n - 1, i)); decorate(true); renderPanel(); }
  function jumpTo(id) { const i = sequence().findIndex((item) => item.st.at === id || item.st.to === id); if (i >= 0) { stop(); setPos(i); } }
  function togglePlay() {
    if (state.timer) { stop(); renderPanel(); return; }
    if (state.pos >= sequence().length - 1) state.pos = -1;
    const step = () => { if (state.pos >= sequence().length - 1) { stop(); renderPanel(); return; } setPos(state.pos + 1); };
    state.timer = setInterval(step, 2400); step();
  }

  // ---------------------------------------------------------------- chrome: nav, crumbs, tools, legend, tables
  function renderChrome() {
    const v = state.view;
    const tabs = [['context', 'System context', ''], ['containers', 'Containers', 'containers'], ['process', 'Processes', 'processes'], ['structure', 'Structure', 'structure']];
    clear($('nav')).append(...tabs.map(([kind, label, hash]) => h('button', { type: 'button', text: label, disabled: kind === 'process' && !D.processes.length,
      'aria-current': kind === v.kind || (kind === 'containers' && v.kind === 'components') ? 'page' : null, onclick: () => go(hash) })));
    const link = (label, hash) => h('a', { href: '#' + hash, text: label });
    const crumbs = clear($('crumbs'));
    if (v.kind === 'context') crumbs.append(h('b', { text: 'System context' }));
    else if (v.kind === 'containers') crumbs.append(link('System context', ''), ' / ', h('b', { text: 'Containers' }));
    else if (v.kind === 'components') crumbs.append(link('System context', ''), ' / ', link('Containers', 'containers'), ' / ', h('b', { text: nameOf(v.id) }));
    else if (v.kind === 'process') crumbs.append(link('System context', ''), ' / ', h('b', { text: 'Process: ' + view.process.name }));
    else crumbs.append(link('System context', ''), ' / ', h('b', { text: 'Structure' }));

    const tools = clear($('tools'));
    const check = (label, on, fn) => h('label', {}, h('input', { type: 'checkbox', checked: on, onchange: fn }), label);
    if (v.kind === 'process') {
      tools.append(h('label', {}, 'Process ', h('select', { onchange: (ev) => go('p/' + ev.target.value) }, D.processes.map((p) => h('option', { value: p.id, selected: p.id === v.id, text: p.name })))),
        check('Errors and edge cases', state.showEx, (ev) => { stop(); state.showEx = ev.target.checked; state.pos = 0; render(); }));
    } else if (v.kind === 'structure') {
      if (state.reach !== null) tools.append(h('button', { type: 'button', text: 'Clear the lit path', onclick: () => { state.reach = null; decorate(false); renderPanel(); markRows(); renderChrome(); } }));
      else tools.append(h('span', { class: 'tag', text: 'Pick an entrypoint in the table below to light what its imports reach.' }));
    } else {
      if (D.processes.length) tools.append(h('label', {}, 'Light a process ', h('select', { onchange: (ev) => { state.lit = ev.target.value; state.sel = null; decorate(false); renderPanel(); } },
        h('option', { value: '', text: 'None' }), D.processes.map((p) => h('option', { value: p.id, selected: p.id === state.lit, text: p.name })))));
      if (v.kind !== 'context') tools.append(check('Real imports instead of declared relations', state.imports, (ev) => { state.imports = ev.target.checked; state.sel = null; render(); }));
    }
    const legend = clear($('legend')); const key = (cls, label) => h('span', {}, h('i', { class: cls }), label);
    if (v.kind === 'process') legend.append(key('lit', 'current step'), state.showEx ? key('bad', 'error or edge case') : null, h('span', { text: 'Numbers on arrows are step numbers. Select a box to jump to it.' }));
    else if (v.kind === 'structure' || state.imports) legend.append(key('', 'import with a declared relation'), key('warn', 'import without a declared relation'), key('bad', 'import cycle'));
    else legend.append(key('', 'declared relation'), key('lit', 'path of the lit process'));
    if (view.edges.length > DENSE_LABELS) legend.append(h('span', { text: 'Many arrows: select a box to keep only its arrows and show their labels.' }));
    $('footer').textContent = `Generated by archi-atlas${D.meta.sha ? ' at commit ' + D.meta.sha : ''}: ${D.meta.files} source files, ${D.meta.imports} imports. Edit atlas.json and run render.mjs again; this page is never edited by hand.`;
  }
  function tableOf(head, rows) {
    if (!rows.length) return h('p', { class: 'note', text: 'None.' });
    return h('table', {}, h('thead', {}, h('tr', {}, head.map((t) => h('th', { text: t })))),
      h('tbody', {}, rows.map((r) => h('tr', { class: r.pick ? 'pick' : null, 'data-key': r.key, tabindex: r.pick ? 0 : null, onclick: r.pick,
        onkeydown: r.pick ? (ev) => { if (ev.key === 'Enter') r.pick(); } : null }, r.cells.map((c) => h('td', { class: typeof c === 'number' ? 'num' : null }, c === null || c === undefined ? '' : c instanceof Node ? c : String(c)))))));
  }
  const block = (title, note, body) => h('section', {}, h('h2', { text: title }), note ? h('p', { class: 'note', text: note }) : null, body);
  function markRows() {
    for (const tr of $('below').querySelectorAll('tr[data-key]')) {
      const k = tr.getAttribute('data-key');
      tr.classList.toggle('on', k === 'n:' + state.sel || k === 'e:' + state.reach);
    }
  }
  function renderBelow() {
    const v = state.view; const below = clear($('below'));
    const processTable = (ps) => tableOf(['Process', 'Trigger', 'Steps', 'Errors and edge cases'], ps.map((p) => ({ pick: () => go('p/' + p.id), cells: [p.name, p.trigger, p.steps.length, p.exceptions.length] })));
    const componentRows = (ids) => ids.map((id) => { const st = D.stats[id]; return { key: 'n:' + id, pick: () => select(id), cells: [nameOf(id), nameOf(parentOf(id)), st.files, st.loc, st.fanIn, st.fanOut, st.entrypoints, st.cycle ? 'yes' : ''] }; });
    const COMP_HEAD = ['Component', 'Container', 'Files', 'Lines', 'Imported by', 'Imports', 'Entrypoints', 'In a cycle'];
    if (v.kind === 'context' || v.kind === 'containers') { if (D.processes.length) below.append(block('Processes', 'Select a row to replay the process step by step.', processTable(D.processes))); }
    else if (v.kind === 'components') {
      below.append(block('Components', 'Counts come from the scan.', tableOf(COMP_HEAD, componentRows(index.get(v.id).el.components.map((k) => k.id)))));
      const ps = processesThrough(v.id); if (ps.length) below.append(block('Processes through this container', null, processTable(ps)));
    } else if (v.kind === 'structure') {
      const cov = D.drift.coverage; const kpi = (n, label) => h('div', {}, h('b', { text: n }), h('span', { text: label }));
      below.append(block('Measures', null, h('div', { class: 'kpis' }, kpi(D.meta.files, 'source files'), kpi(D.meta.imports, 'imports between files'), kpi(`${cov.owned}/${cov.inContainers}`, 'files in a component'),
        kpi(D.cycles.length, 'component cycles'), kpi(D.drift.undeclared.length, 'undeclared imports'), kpi(D.entrypoints.length, 'entrypoint files'))));
      below.append(block('Components', 'Select a row to find the component in the diagram.', tableOf(COMP_HEAD, componentRows(view.nodes))));
      below.append(block('Entrypoints', `Select a row to light the components its imports reach, ${D.meta.reach} levels deep.`, tableOf(['Kind', 'Name', 'File', 'Component', 'Reaches'],
        D.entrypoints.map((e, i) => ({ key: 'e:' + i, pick: () => { state.reach = state.reach === i ? null : i; state.sel = null; decorate(false); renderPanel(); markRows(); renderChrome(); },
          cells: [e.kind, cut(e.names.join(', '), 60), e.file, e.owner ? nameOf(e.owner) : '', e.reach.length + ' components'] })))));
      below.append(block('Imports without a declared relation', 'The code imports across these components and the model declares nothing between them.',
        tableOf(['From', 'To', 'Imports', 'Example'], D.drift.undeclared.map((e) => ({ cells: [nameOf(e.from), nameOf(e.to), e.count, h('span', {}, codeLink(e.sample[0]), ' → ', h('span', { class: 'code', text: e.sample[1] }))] })))));
      below.append(block('Declared relations without an import', 'Both components are in one container and no file of one imports the other.',
        tableOf(['From', 'To', 'Description', 'Evidence'], D.drift.noImport.map((r) => ({ cells: [nameOf(r.from), nameOf(r.to), r.description, r.evidence ? evidenceLink(r.evidence) : ''] })))));
      below.append(block('Import cycles between components', null, tableOf(['Components'], D.cycles.map((c) => ({ cells: [c.map(nameOf).join(' ↔ ')] })))));
      below.append(block('Import cycles between files', null, tableOf(['Files'], D.fileCycles.map((c) => ({ cells: [c.join(', ')] })))));
      below.append(block('Files outside every component', null, tableOf(['Directory', 'Files'], D.drift.unowned.map((u) => ({ cells: [u.dir, u.files] })))));
      below.append(block('Packages reaching outside, mapped to no external system or data store', null, tableOf(['Package', 'Kind', 'Files'], D.drift.unmappedPackages.map((p) => ({ cells: [p.name, p.kind, p.files] })))));
    }
    markRows();
  }

  function render() { view = buildView(); draw(); decorate(false); renderChrome(); renderPanel(); renderBelow(); }

  // ---------------------------------------------------------------- theme and start
  const root = document.documentElement;
  const setTheme = (t) => { root.setAttribute('data-theme', t); $('theme').textContent = t === 'dark' ? 'Light theme' : 'Dark theme'; };
  let saved = null; try { saved = localStorage.getItem('archi-atlas-theme'); } catch (e) { /* storage unavailable */ }
  setTheme(saved || (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  $('theme').addEventListener('click', () => { const t = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'; setTheme(t); try { localStorage.setItem('archi-atlas-theme', t); } catch (e) { /* storage unavailable */ } });
  window.addEventListener('hashchange', route);
  route();
}());
