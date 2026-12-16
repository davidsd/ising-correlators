// The interactive plot page. The reader puts an operator (σ, ε or T) at each of the four points 0, z, 1, ∞ and, for each
// stress tensor, a helicity q ∈ {−2,…,2} about the normal to the plane of the points. The page finds the stored surface
// that this correlator component is, or is related to, and says how:
//   - zero by the Ising Z2 symmetry (an odd number of σ), or by the reflection x² → −x² (odd total helicity; x² is the
//     normal to the plane in blocks_3d's frame, arXiv:2011.01959 eqs. (2.42)–(2.45));
//   - stored directly, or as the complex conjugate of the component with every helicity flipped (G[−q] = conj G[q]);
//   - for ⟨TTTT⟩, computed in the page from a stored representative by the permutations that keep z, with their phases;
//   - an arrangement of operators that is not stored itself is related to a stored one by those permutations; the stored
//     arrangement is transformed into the chosen ordering before drawing.
(() => {
const el = id => document.getElementById(id);
const colors = ['#23746d','#ae6238','#65549f','#a44969','#526ea2','#807335','#2f8f3a','#b33c3c','#3c6fb3','#8a5a2b','#5d5d5d','#c06fae','#4aa3a3'];
const config = {responsive:true, displaylogo:false,
  // drag mode (zoom or turntable rotation, z up; the highlighted one is active), reset and download; scroll also zooms
  showSendToCloud:false, showEditInChartStudio:false, showLink:false,
  modeBarButtonsToRemove:['sendDataToCloud', 'pan3d', 'orbitRotation', 'resetCameraDefault3d', 'hoverClosest3d']};  // reset returns to the page's own view, not Plotly's default
const base = {font:{family:'Inter, Arial, sans-serif',color:'#263e41'},paper_bgcolor:'white'};
const OPS = ['σ','ε','T'], POS = ['0','z','1','∞'], HEL = [2,1,0,-1,-2];
const SUB = {'-2':'₋₂','-1':'₋₁','0':'₀','1':'₊₁','2':'₊₂'};
const PARTS = {re:'Re', im:'Im', abs:'|·|'};
window.loadTimes = window.loadTimes || {};
let M = null, started = false, drawing = Promise.resolve();
const st = {ops:['σ','σ','σ','σ'], q:[2,2,2,2], parts:['re'], compact:false, pins:[]};
const cache = new Map();
const famOf = k => M.families.find(f => f.key === k);

// ---------- data access ----------
function resolveRefs(node, f) {
  if (Array.isArray(node)) return node.map(v => resolveRefs(v, f));
  if (node && typeof node === 'object') {
    if (node.o !== undefined && node.s !== undefined && Object.keys(node).length === 2) {
      const [r, c] = node.s.length === 2 ? node.s : [1, node.s[0]], out = new Array(r);
      for (let a = 0; a < r; a++) {
        const row = new Array(c);
        for (let b = 0; b < c; b++) { const x = f[node.o + a*c + b]; row[b] = Number.isNaN(x) ? null : x; }
        out[a] = row;
      }
      return node.s.length === 2 ? out : out[0];
    }
    return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, resolveRefs(v, f)]));
  }
  return node;
}
function loadPair(stem) {
  if (!cache.has(stem)) cache.set(stem, Promise.all([SITE.json(stem + '.json'), SITE.bin(stem + '.bin')]).then(([j, f]) => resolveRefs(j, f)));
  return cache.get(stem);
}

// ---------- the component index: family → helicity key → part → [{entry, name}] ----------
// Key: the helicities of the stress tensors in the order of their positions, joined by commas ('' with no T).
function parseName(name, nT) {
  let m;
  if (name === 'Scalar') return {key:'', part:'re'};
  if (nT === 1) {
    if (name === 'q = 0') return {key:'0', part:'re'};
    if ((m = name.match(/^(Re|Im) q = 2$/))) return {key:'2', part:m[1].toLowerCase()};
    if (name === '|q = 2|') return {key:'2', part:'abs'};
  }
  if ((m = name.match(/^(Re|Im) G\[([-\d,]+)\]$/))) return {key:m[2], part:m[1].toLowerCase()};
  if ((m = name.match(/^G\[([-\d,]+)\]: (Re|Im) G\/N$/))) return {key:m[1], part:m[2].toLowerCase()};
  if ((m = name.match(/^G\[([-\d,]+)\]: \|G\|\/N$/))) return {key:m[1], part:'abs'};
  return null;
}
const isCompact = v => /ompactified/.test(v);
let INDEX = {};
function buildIndex() {
  for (const f of M.families) {
    const nT = [...f.key].filter(c => c === 'T').length, idx = {};
    for (const e of M.entries.filter(x => x.family === f.key && x.normalization === 'G / N')) {
      e.structures.forEach(name => {
        const p = parseName(name, nT);
        if (p) ((idx[p.key] = idx[p.key] || {})[p.part] = idx[p.key][p.part] || []).push({entry:e, name});
      });
    }
    INDEX[f.key] = idx;
  }
}

// ---------- symmetry ----------
// The permutations of the four points that keep z: π maps the arrangement s to s∘π.
const V4 = [{name:'', p:[0,1,2,3]}, {name:'(12)(34)', p:[1,0,3,2]}, {name:'(13)(24)', p:[2,3,0,1]}, {name:'(14)(23)', p:[3,2,1,0]}];
const permute = (arr, p) => p.map(i => arr[i]);
const tq = (ops, q) => ops.map((o, i) => o === 'T' ? q[i] : null).filter(v => v !== null);
// ⟨TTTT⟩: G[q] = exp(−i(α arg z + β arg(1−z))) · G[πq] for the generators below (closed forms of the frame rotations).
const GEN = [
  {name:'(12)(34)', p:[1,0,3,2], ab:q => [0, q[0]-q[1]-q[2]+q[3]]},
  {name:'(13)(24)', p:[2,3,0,1], ab:q => [-(q[0]-q[2])+(q[3]-q[1]), (q[0]-q[2])+(q[3]-q[1])]},
];
function route(fam, key) {
  // How the component `key` of `fam` is obtained from stored data: {key, conj, ab:[α,β], steps:[…]}, or null.
  const idx = INDEX[fam] || {};
  const has = k => Object.hasOwn(idx, k);
  if (has(key)) return {key, conj:false, ab:[0,0], steps:[]};
  const neg = key.split(',').map(v => String(-+v)).join(',');
  if (key !== '' && has(neg)) return {key:neg, conj:true, ab:[0,0], steps:['conj']};
  if ([...fam].filter(c => c === 'T').length !== 4) return null;
  // breadth-first over the permutations and the helicity flip, tracking G[q] = A · C^c(G[s]), A = e^{−i(α arg z + β arg(1−z))}
  const start = {s:key.split(',').map(Number), c:false, ab:[0,0], steps:[]};
  const seen = new Set([start.s + '|' + start.c]), queue = [start];
  while (queue.length) {
    const cur = queue.shift();
    const moves = GEN.map(g => { const [a, b] = g.ab(cur.s), sg = cur.c ? -1 : 1;
      return {s:permute(cur.s, g.p), c:cur.c, ab:[cur.ab[0] + sg*a, cur.ab[1] + sg*b], steps:[...cur.steps, g.name]}; })
      .concat([{s:cur.s.map(v => -v), c:!cur.c, ab:cur.ab, steps:[...cur.steps, 'conj']}]);
    for (const n of moves) {
      const k = n.s.join(',');
      if (seen.has(k + '|' + n.c)) continue;
      seen.add(k + '|' + n.c);
      if (has(k)) return {key:k, conj:n.c, ab:n.ab, steps:n.steps};
      queue.push(n);
    }
  }
  return null;
}
function resolve(ops, q) {
  const nS = ops.filter(o => o === 'σ').length;
  if (nS % 2) return {zero:'z2'};
  const tot = tq(ops, q).reduce((a, b) => a + b, 0);
  if (Math.abs(tot) % 2) return {zero:'parity'};
  for (const v of V4) {
    const fam = permute(ops, v.p).join('');
    if (!famOf(fam)) continue;
    const key = tq(permute(ops, v.p), permute(q, v.p)).join(',');
    const r = route(fam, key);
    return {fam, via:v.name, key, src:r};
  }
  return {missing:true};
}

// ---------- notation ----------
const opText = (o, q) => o === 'T' ? 'T' + SUB[q] : o;
const corrText = (ops, q) => '⟨' + ops.map((o, i) => opText(o, q[i]) + '(' + POS[i] + ')').join(' ') + '⟩';
const ZERO = {z2:'an odd number of σ: zero by the Ising ℤ₂ symmetry σ → −σ',
  parity:'odd total helicity: zero by the reflection x² → −x² (x² is the normal to the plane), which keeps the four points and flips the sign of every T component with one x² index (q = ±1)'};

// ---------- the slot pickers ----------
function symHTML(o, q, i) {
  const name = '<i>' + o + '</i>';
  const sub = o === 'T' ? '<sub>' + (q > 0 ? '+' + q : q < 0 ? '−' + (-q) : '0') + '</sub>' : '';
  const pos = POS[i] === 'z' ? '<i>z</i>' : POS[i];
  return name + sub + '(' + pos + ')';
}
function slots(r) {
  const zero = r.zero;
  const box = el('slots'); box.replaceChildren();
  const br = t => { const b = document.createElement('span'); b.className = 'br'; b.textContent = t; return b; };
  box.append(br('⟨'));
  POS.forEach((pos, i) => {
    const col = document.createElement('div'); col.className = 'col';
    const row = document.createElement('div'); row.className = 'seg';
    OPS.forEach(o => {
      const ops = st.ops.slice(); ops[i] = o;
      const pick = bestQ(ops, i);
      row.append(seg(o, st.ops[i] === o, pick.zero, () => { st.ops[i] = o; st.q[i] = pick.q; update(); }));
    });
    const sym = document.createElement('div'); sym.className = 'sym'; sym.innerHTML = '<span>' + symHTML(st.ops[i], st.q[i], i) + '</span>';  // inline inside the fixed-height box, so the subscript drops
    sym.title = 'The operator at ' + pos;
    const hrow = document.createElement('div'); hrow.className = 'seg hel';
    if (st.ops[i] === 'T') {
      HEL.forEach(h => {
        const q = st.q.slice(); q[i] = h;
        const r = resolve(st.ops, q);
        hrow.append(seg(h > 0 ? '+' + h : h === 0 ? '0' : '−' + (-h), st.q[i] === h, r.zero, () => { st.q[i] = h; update(); }));
      });
      hrow.title = 'Helicity q of this T about the normal to the plane of the points';
    } else hrow.classList.add('none');
    col.append(row, sym, hrow);
    box.append(col);
  });
  // '= 0' hangs off the closing bracket (absolutely placed), so it takes no space and the correlator stays centred
  const close = br('⟩'); close.classList.add('closebr');
  const z = document.createElement('span'); z.className = 'eq0' + (zero ? '' : ' off'); z.textContent = '= 0';
  close.append(z); box.append(close);

}
function bestQ(ops, i) {
  // the helicity a slot gets when its operator is chosen: its current one if that is nonzero, else the first nonzero one
  if (ops[i] !== 'T') return {q:st.q[i], zero:resolve(ops, st.q).zero};
  for (const h of [st.q[i], 2, 0, 1, -1, -2]) { const q = st.q.slice(); q[i] = h; if (!resolve(ops, q).zero) return {q:h, zero:null}; }
  const q = st.q.slice(); return {q:st.q[i], zero:resolve(ops, q).zero};
}
function seg(text, on, zero, click) {
  const b = document.createElement('button'); b.type = 'button'; b.textContent = text;
  b.setAttribute('aria-pressed', String(on));
  if (zero && !on) { b.classList.add('zero'); b.title = 'With the other operators as they are, this gives zero (' + ZERO[zero].split(':')[0] + ')'; }
  b.onclick = click;
  return b;
}
// ---------- choosing the entry ----------
const runScore = r => (/solution A/.test(r) ? 100 : 0) + (/radial order 20/.test(r) ? 10 : 0) + (/Δ < 24/.test(r) ? 2 : /Δ < 20/.test(r) ? 1 : 0);
function pickEntry(r, compact) {
  const entries = INDEX[r.fam][r.src.key].re.filter(x => isCompact(x.entry.view) === compact);
  return entries.reduce((best, x) => !best || runScore(x.entry.spectrum) > runScore(best.spectrum) ? x.entry : best, null);
}

// ---------- update: controls, verdict, then draw ----------
let current = null, revision = 0, drawnEntry = null;
function update() {
  const r = resolve(st.ops, st.q);
  current = r;
  el('pin').disabled = !!r.zero;
  slots(r);
  // parts: keep what is ticked and available; only if a change of correlator removed every ticked part, fall back to Re
  const av = availParts(r), kept = st.parts.filter(p => av.includes(p));
  st.parts = [kept[0] || 're'];  // exactly one part; a real function has only Re
  drawing = draw(++revision);
  return drawing;
}
function obtainedFrom(r) {
  const notes = [];
  const s = r.src, steps = s.steps.filter(x => x !== 'conj'), conj = s.conj;
  if (s.steps.length) {
    if (!steps.length) notes.push('The complex conjugate of the stored component with every helicity flipped (G[−q] = conj G[q] on the plane).');
    else notes.push('Computed from the stored component G[' + esc(s.key) + '] by the permutations of the points that keep z' + (conj ? ' and complex conjugation' : '') +
      (s.ab[0] || s.ab[1] ? ': G = e<sup>i(' + phaseText(s.ab) + ')</sup> · ' + (conj ? 'conj ' : '') + 'G[' + esc(s.key) + '].' : ' (no phase for these helicities).'));
  }
  if (r.via) notes.push('From the stored ⟨' + esc(r.fam) + '⟩, whose points are those of this arrangement swapped in pairs ' + esc(r.via) +
    ': a conformal map that keeps z, applied with its factor (powers of |z| and |1 − z| and, for stress tensors, helicity phases).');
  return notes.join(' ');
}
const phaseText = ([a, b]) => {  // the phase e^{−i(a arg z + b arg(1−z))}, written as e^{i(…)}
  const term = (c, t) => !c ? '' : (Math.abs(c) === 1 ? '' : Math.abs(c) + ' ') + t;
  const parts = [[-a, 'arg z'], [-b, 'arg(1 − z)']].filter(([c]) => c);
  return parts.map(([c, t], k) => (c < 0 ? (k ? ' − ' : '−') : (k ? ' + ' : '')) + term(c, t)).join('') || '0';
};
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

// ---------- building the traces of one selection ----------
function zAt(q, a, b) {
  const re = q.zre ? q.zre[a][b] : (q.two ? q.x[a][b] : q.x[b]), im = q.zim ? q.zim[a][b] : (q.two ? q.y[a][b] : q.y[a]);
  return [re, im];
}
function pieceList(mesh, s) {
  const X = mesh.x, two = Array.isArray(X[0]);
  return [{x:X, y:mesh.y, zre:mesh.zre, zim:mesh.zim, values:s.values, two, part:'main'}]
    .concat((mesh.patches || []).map((p, k) => ({x:p.x, y:p.y, zre:p.zre, zim:p.zim, values:s.patches[k], two:true, part:p.name, meta:{limit:p.limit, limit_row:p.limit_row}})));
}
async function selectionItems(sel) {
  const r = resolve(sel.ops, sel.q);
  if (r.zero) return {r};
  if (!r.src) throw new Error('Missing helicity component for ' + corrText(sel.ops, sel.q));
  const e = pickEntry(r, sel.compact);
  if (!e) throw new Error('Missing normalized surface for ' + corrText(sel.ops, sel.q));
  const [data, mesh] = await Promise.all([loadPair('data/e/' + e.id), loadPair('data/m/' + e.mesh)]);
  const byName = n => data.structures[e.structures.indexOf(n)];
  const items = [];
  const parts = INDEX[r.fam][r.src.key];
  const get = p => { const x = (parts[p] || []).find(y => y.entry === e); return x ? byName(x.name) : null; };
  const re = get('re'), im = get('im'), ab = get('abs');
  const {conj, ab:[al, be]} = r.src, phased = al !== 0 || be !== 0;
  // not stored as chosen: G_chosen/N_chosen = F · G_drawn/N_drawn, F = swap factor · N_drawn/N_chosen (z-dependent)
  const via = r.via ? (() => {
    const drawn = [...r.fam], qs = sel.ops.map((o, i) => o === 'T' ? sel.q[i] : 0), dims = sel.ops.map(dimOf);
    return (zr, zi) => { const [fr, fi] = swapFactor(r.via, zr, zi, dims, qs), k = Nnum(drawn, zr, zi)/Nnum(sel.ops, zr, zi); return [fr*k, fi*k]; };
  })() : null;
  for (const p of sel.parts) {
    const c = corrText(sel.ops, sel.q);  // named by the correlator drawn: Re ⟨…⟩, Im ⟨…⟩, |⟨…⟩|
    const nm = !r.key ? c : p === 'abs' ? '|' + c + '|' : PARTS[p] + ' ' + c;
    if (!phased && !via && p === 're' && re) { items.push({name:nm, mesh, pieces:pieceList(mesh, re)}); continue; }
    if (!phased && !via && p === 'abs' && ab) { items.push({name:nm, mesh, pieces:pieceList(mesh, ab)}); continue; }
    if (!phased && !via && p === 'im' && !conj) {
      if (im) items.push({name:nm, mesh, pieces:pieceList(mesh, im)});
      else if (re) items.push({name:nm, mesh, pieces:pieceList(mesh, re).map(q => ({...q, values:q.values.map(row => row.map(v => v === null ? null : 0))}))});
      continue;
    }
    // computed point by point: G = A · C^c(re + i im), then the part
    const R = pieceList(mesh, re), I = im ? pieceList(mesh, im) : null;
    const pieces = R.map((q, k) => {
      const values = q.values.map((row, a) => row.map((x, b) => {
        let y = I ? I[k].values[a][b] : 0;
        if (x === null || y === null) return null;
        if (conj) y = -y;
        if (phased || via) {
          const [zr, zi] = zEff(q, a, b);
          if (phased) {
            const th = al*Math.atan2(zi, zr) + be*Math.atan2(-zi, 1 - zr), c = Math.cos(th), sn = Math.sin(th);
            [x, y] = [x*c + y*sn, y*c - x*sn];  // (x + iy) e^{−iθ}
          }
          if (via) { const [fr, fi] = via(zr, zi); [x, y] = [x*fr - y*fi, x*fi + y*fr]; }
        }
        return p === 're' ? x : p === 'im' ? y : Math.hypot(x, y);
      }));
      return {...q, values};
    });
    items.push({name:nm, mesh, pieces});
  }
  return {r, entry:e, mesh, items};
}

// ---------- drawing ----------
// A mesh with refinement patches carries one triangulation over all its points (made when the site is built: main grid
// first, row-major, then each patch); the surface is drawn as those triangles, dropping any with a missing value. A mesh
// without patches is a plain grid, drawn as a grid surface.
const fmt = v => v === null || v === undefined ? '' : (+v).toPrecision(6).replace(/\.?0+(e|$)/, '$1');
// two triangles per grid cell, for meshes without a stored triangulation (plain grids; Plotly's grid surfaces mis-index
// their hover data when the grid is not square, so every surface is drawn as a triangle mesh)
function gridTri(pieces) {
  const tri = []; let off = 0;
  for (const q of pieces) {
    const rows = q.values.length, cols = q.values[0].length;
    for (let a = 0; a + 1 < rows; a++) for (let b = 0; b + 1 < cols; b++) {
      const i = off + a*cols + b;
      tri.push([i, i + 1, i + cols + 1], [i, i + cols + 1, i + cols]);
    }
    off += rows*cols;
  }
  return tri;
}
function triangulated(pieces, tri) {
  const X = [], Y = [], V = [], ZR = [], ZI = [];
  for (const q of pieces) q.values.forEach((row, a) => row.forEach((v, b) => {
    X.push(q.two ? q.x[a][b] : q.x[b]); Y.push(q.two ? q.y[a][b] : q.y[a]); V.push(v);
    const [zr, zi] = zAt(q, a, b); ZR.push(zr); ZI.push(zi);
  }));
  const I = [], J = [], K = [];
  for (const [i, j, k] of tri) if (V[i] !== null && V[j] !== null && V[k] !== null) { I.push(i); J.push(j); K.push(k); }
  return {x:X, y:Y, v:V, zr:ZR, zi:ZI, i:I, j:J, k:K};
}
function minmax(a) { let lo = Infinity, hi = -Infinity; for (const v of a) if (v !== null) { if (v < lo) lo = v; if (v > hi) hi = v; } return [lo, hi]; }
const snapshot = () => ({ops:st.ops.slice(), q:st.q.slice(), parts:st.parts.slice(), compact:st.compact});
// ⟨TTTT⟩: a component that the permutations keeping z map to its own conjugate with no phase is real (Im G = 0)
function selfReal(fam, key) {
  if ([...fam].filter(c => c === 'T').length !== 4 || !key) return false;
  const q0 = key.split(',').map(Number), target = q0.map(v => -v).join(',');
  const seen = new Set([q0.join(',')]), queue = [{s:q0, ab:[0, 0]}];
  while (queue.length) {
    const cur = queue.shift();
    for (const g of GEN) {
      const [a, b] = g.ab(cur.s), n = {s:permute(cur.s, g.p), ab:[cur.ab[0] + a, cur.ab[1] + b]};
      const k = n.s.join(',');
      if (k === target && n.ab[0] === 0 && n.ab[1] === 0) return true;
      if (!seen.has(k)) { seen.add(k); queue.push(n); }
    }
  }
  return false;
}
function availParts(r) {
  if (!r || r.zero || r.missing || !r.src) return ['re'];
  if (selfReal(r.fam, r.key)) return ['re', 'abs'];
  const key = r.src.key;
  if (key === '') return ['re'];
  // every helicity 0: flipping them all is the identity, so G = conj G is real (a stored Im is zero up to round-off)
  const selfConj = key.split(',').every(v => +v === 0);
  return selfConj ? ['re'] : ['re', 'im', 'abs'];
}
function partsBox(res) {
  // Re, Im, |·| always shown (disabled for a real function), so the toolbar never changes shape
  const box = el('parts'); box.replaceChildren();
  const avail = availParts(res && res.r);
  for (const p of ['re', 'im', 'abs']) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = PARTS[p];
    const ok = avail.includes(p);
    b.disabled = !ok; b.setAttribute('aria-pressed', String(ok && st.parts.includes(p)));
    if (!ok) b.title = 'This component is real';
    b.onclick = () => { st.parts = [p]; update(); };  // one part at a time; overlays go through Keep on plot
    box.append(b);
  }
}
function legendBox(items) {
  // our own legend, in the plot's corner: one entry per surface when there are several; kept ones can be removed
  const box = el('legend'); box.replaceChildren();
  box.hidden = items.length < 2;
  items.forEach((it, i) => {
    const row = document.createElement('div'); row.className = 'lg';
    const sw = document.createElement('span'); sw.className = 'sw'; sw.style.background = colors[i % colors.length];
    const nm = document.createElement('span'); nm.textContent = it.name;
    row.append(sw, nm);
    if (it.pin !== undefined) {
      const x = document.createElement('button'); x.type = 'button'; x.textContent = '×'; x.title = 'Remove from the plot';
      x.onclick = () => { st.pins.splice(it.pin, 1); update(); };
      row.append(x);
    }
    box.append(row);
  });
}
function syncTools() {
  el('planeSeg').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.v === '1') === st.compact)));
}
const lastMesh = [null, null];
async function zeroItem() {
  let mesh = lastMesh[st.compact ? 1 : 0];
  if (!mesh) {
    const e = M.entries.find(x => x.family === 'TTTT' && isCompact(x.view) === st.compact) || M.entries[0];
    mesh = await loadPair('data/m/' + e.mesh);
  }
  const zeros = a => a.map(r => Array.isArray(r) ? r.map(() => 0) : 0);
  const two = Array.isArray(mesh.x[0]);
  const values = two ? zeros(mesh.x) : mesh.y.map(() => mesh.x.map(() => 0));
  const s = {values, patches:(mesh.patches || []).map(p => zeros(p.x))};
  return {name:corrText(st.ops, st.q) + ' = 0', zero:true, mesh, pieces:pieceList(mesh, s)};
}
let pointLabels = [];
let zpin = null, hoverAttached = false, hoverFrame = 0, dragging = false;
// project a point of the 3D scene to pixels in the plot (as Plotly places its own scene annotations)
function project3d(x, y, z) {
  const gd = el('surface'), sc = gd._fullLayout.scene._scene, cp = sc.glplot.cameraParams, ds = sc.dataScale;
  const mul = (m, v) => { const o = [0, 0, 0, 0]; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) o[j] += m[4*i + j]*v[i]; return o; };
  const q = mul(cp.projection, mul(cp.view, mul(cp.model, [x*ds[0], y*ds[1], z*ds[2], 1])));
  const s = gd._fullLayout._size, d = gd._fullLayout.scene.domain;
  const left = s.l + d.x[0]*s.w, w = s.w*(d.x[1] - d.x[0]), top = s.t + (1 - d.y[1])*s.h, h = s.h*(d.y[1] - d.y[0]);
  return [left + (q[0]/q[3] + 1)/2*w, top + (1 - q[1]/q[3])/2*h];
}
function hideZpin() {
  cancelAnimationFrame(hoverFrame);
  el('zlabel').hidden = true; el('zpinsvg').style.display = 'none';
}
function attachHover() {
  const gd = el('surface');
  if (hoverAttached || !gd.on) return;
  hoverAttached = true;
  // while a button is down or the wheel turns, the camera moves: the pin steps aside (DOM only, Plotly untouched)
  gd.addEventListener('mousedown', () => { dragging = true; hideZpin(); });
  window.addEventListener('mouseup', () => { dragging = false; });
  gd.addEventListener('wheel', hideZpin, {passive:true});
  gd.on('plotly_hover', ev => {
    if (dragging || !zpin) return;
    const pt = (ev.points || []).find(q => q.data.type === 'mesh3d' || q.data.type === 'surface');
    if (!pt) return;
    cancelAnimationFrame(hoverFrame);
    hoverFrame = requestAnimationFrame(() => {
      const [x0, y0] = project3d(pt.x, pt.y, pt.z), [x1, y1] = project3d(pt.x, pt.y, zpin.hi);
      const svg = el('zpinsvg'), ln = svg.querySelector('line'), dot = svg.querySelector('circle');
      svg.setAttribute('width', gd.clientWidth); svg.setAttribute('height', gd.clientHeight);
      ln.setAttribute('x1', x0); ln.setAttribute('y1', y0); ln.setAttribute('x2', x1); ln.setAttribute('y2', y1);
      dot.setAttribute('cx', x1); dot.setAttribute('cy', y1);
      svg.style.display = '';
      const lab = el('zlabel');
      if (lab.innerHTML) { lab.style.left = x1 + 'px'; lab.style.top = y1 + 'px'; lab.hidden = false; }
    });
  });  gd.on('plotly_unhover', () => { if (!dragging) hideZpin(); });
}
// the label of the operator at position i, or '' when the surfaces on the plot (current and kept) differ there
function sharedLabel(i) {
  const one = (o, q) => '<i>' + o + '</i>' + (o === 'T' ? '<sub>' + (q > 0 ? '+' + q : q < 0 ? '−' + (-q) : '0') + '</sub>' : '') + '(' + POS[i] + ')';
  const lab = sel => one(sel.ops[i], sel.q[i]);
  const all = new Set([lab(st), ...st.pins.map(lab)]);
  return all.size === 1 ? [...all][0] : '';
}
async function draw(stamp) {
  syncTools();
  const mine = snapshot();
  saveHash();
  el('status').textContent = 'Loading …';
  const res = await selectionItems(mine);
  const pinned = [];
  for (const [k, p] of st.pins.entries()) {
    const x = await selectionItems({...p, compact:mine.compact});
    if (x.items) pinned.push(...x.items.map(it => ({...it, pin:k})));
  }
  if (revision !== stamp) return;
  drawnEntry = res.entry ? res.entry.id : null;
  // a correlator that vanishes is drawn as the zero surface, on the grid last drawn in this plane (or a default one)
  if (res.r && res.r.zero) res.items = [await zeroItem()];  // drawn with kept surfaces too, so the legend says it is zero
  else if (res.mesh) lastMesh[st.compact ? 1 : 0] = res.mesh;
  if (revision !== stamp) return;
  el('status').textContent = '';
  partsBox(res);

  const items = [...pinned, ...(res.items || [])];
  legendBox(items);
  aboutBox(res);
  const surfaces = [];
  const all = items.flatMap(it => it.pieces.flatMap(q => q.values.flat()));
  const [shownLo, shownHi] = all.length ? minmax(all) : [-1, 1];
  items.forEach((it, i) => {
    const color = colors[i % colors.length], solo = items.length === 1;
    const common = {name:it.name, showscale:solo && !it.zero, colorbar:{len:.68, thickness:12, x:.98, tickformat:'.3~g'},
      cmin:shownLo, cmax:shownHi, colorscale:solo ? 'Viridis' : [[0, color], [1, color]], opacity:1, showlegend:false};
    {
      const m = triangulated(it.pieces, it.mesh && it.mesh.tri ? it.mesh.tri : gridTri(it.pieces));
      surfaces.push({type:'mesh3d', x:m.x, y:m.y, z:m.v, i:m.i, j:m.j, k:m.k, intensity:m.v, ...common,
        text:m.v.map((v, n) => 'Re z ' + fmt(m.zr[n]) + '<br>Im z ' + fmt(m.zi[n]) + '<br>Value ' + fmt(v)), hoverinfo:'text', flatshading:false});
    }
  });
  // the two fixed points, z = 0 and 1: a dashed vertical line through the surface, labelled above it with its operator
  {
    const lo3 = shownLo - .02*((shownHi - shownLo) || 1), hi3 = shownHi + .04*((shownHi - shownLo) || 1);
    const at = st.compact ? [.1, .9] : [0, 1];  // ζ = ½ ∓ 0.4 in the compactified plane
    // labels are scene annotations (SVG text, the page's math font, real subscripts), not WebGL text
    const label = i => sharedLabel(i);
    pointLabels = [];
    [0, 2].forEach((i, k) => {
      surfaces.push({type:'scatter3d', mode:'lines', x:[at[k], at[k]], y:[0, 0], z:[lo3, hi3], showlegend:false, hoverinfo:'skip',
        line:{color:'#2c4440', width:3, dash:'dash'}});
      surfaces.push({type:'scatter3d', mode:'markers', x:[at[k]], y:[0], z:[hi3], marker:{size:4, color:'#182d31'}, showlegend:false, hoverinfo:'skip'});
      if (label(i)) pointLabels.push({x:at[k], y:0, z:hi3, text:label(i), showarrow:false, yshift:16,
        font:{family:'STIX Two Math, Cambria Math, Latin Modern Math, Georgia, serif', size:17, color:'#182d31'}});
    });
  }
  // the operator at infinity: the rim (a dashed ring) in the compactified plane; an arrow out to infinity in the Euclidean one
  if (res.mesh || items.length) {
    const lo3 = shownLo - .02*((shownHi - shownLo) || 1), hi3 = shownHi + .04*((shownHi - shownLo) || 1);
    const lab = sharedLabel(3);
    const font = {family:'STIX Two Math, Cambria Math, Latin Modern Math, Georgia, serif', size:17, color:'#182d31'};
    if (st.compact) {
      const t = [...Array(181).keys()].map(k => 2*Math.PI*k/180);
      surfaces.push({type:'scatter3d', mode:'lines', x:t.map(a => .5 + 2*Math.cos(a)), y:t.map(a => 2*Math.sin(a)), z:t.map(() => hi3),
        line:{color:'#2c4440', width:3, dash:'dash'}, showlegend:false, hoverinfo:'skip'});
      if (lab) pointLabels.push({x:.5 + 2*Math.cos(5*Math.PI/4), y:2*Math.sin(5*Math.PI/4), z:hi3, text:lab, showarrow:false, yshift:16, font});  // far side of the ring in the default view
    } else {
      // the label alone, at the end of the real axis beyond 1, as 0, 1, ∞ are usually drawn
      const m = (items.find(it => it.mesh) || {}).mesh || res.mesh;
      if (m && !Array.isArray(m.x[0])) {
        if (lab) pointLabels.push({x:Math.max(...m.x), y:0, z:hi3, text:lab, showarrow:false, yshift:16, font});
      }
    }
  }
  // a pin that follows the mouse over the surface, drawn by the page over the plot (no Plotly calls while hovering)
  zpin = {hi:shownHi + .04*((shownHi - shownLo) || 1)};
  const ax = (items.at(-1)?.mesh.axes) || ['Re z', 'Im z'];
  el('zlabel').innerHTML = sharedLabel(1); el('zlabel').hidden = true;
  const sceneLabels = pointLabels;
  const axis = text => ({title:{text}, backgroundcolor:'#f3f5f2', showbackground:true, gridcolor:'#d2dcd6', showspikes:false});  // no hover drop-lines: the pin marks the point
  window.loadTimes.drawStart = window.loadTimes.drawStart || performance.now();
  const span = (shownHi - shownLo) || 1;
  const msg = !items.length ? (res.r && res.r.zero ? 'Zero: nothing to draw.' : 'Nothing selected to display.') : null;
  const p = Plotly.react('surface', surfaces, {...base, margin:{l:14, r:24, t:10, b:30},
    uirevision:'surface-camera', hoverlabel:{bgcolor:'white', bordercolor:'#9fb2ab', font:{family:'Inter, Arial, sans-serif', size:13, color:'#182d31'}}, legend:{x:.02, y:.98, bgcolor:'rgba(255,255,255,.8)'}, scene:{dragmode:'turntable', aspectmode:'manual', aspectratio:{x:1.35, y:1, z:.75}, camera:{eye:{x:1.6, y:1.6, z:1.25}},
    xaxis:axis(ax[0]), yaxis:axis(ax[1]), annotations:sceneLabels,
    zaxis:{...axis(res.entry ? res.entry.normalization : 'G / N'), tickformat:'.3~g', range:[shownLo - .02*span, shownHi + .07*span]}},
    annotations:msg ? [{text:msg, showarrow:false, x:.5, y:.5, xref:'paper', yref:'paper', font:{size:16}}] : []}, config)
    .then(() => { window.loadTimes.drawn = window.loadTimes.drawn || performance.now(); });
  await p;
  attachHover();
}

// ---------- arrangements that are not stored: the double swap that keeps z ----------
// The stored ordering B = πA of the chosen arrangement A is related to it by a Möbius map f of the plane that keeps z
// ((12)(34): f = (x − z)/(x − 1); (13)(24): f = z(x − 1)/(x − z); (14)(23): f = z/x). Each operator picks up a scale and,
// for a stress tensor, a helicity phase:  G_A[q](z) = S(z) · exp(−i Σ q_i a_i(z)) · G_B[πq](z),  with a = arg f′(x_i) and scale
// |f′(x_i)|^Δ_i at finite points; a = π − arg c and |c|^(−Δ) where f ≈ c/(x − x_i) sends O_i to ∞; a = arg c + π and |c|^Δ
// where f ≈ y + c/x brings O_i from ∞. Checked on exact free-boson ⟨T, φ²⟩ correlators to 1e−7 (scripts/check_dswap_free.py).
function swapFactor(name, zr, zi, dims, qs) {
  const az = Math.atan2(zi, zr), a1 = Math.atan2(-zi, 1 - zr), lz = Math.log(Math.hypot(zr, zi)), l1 = Math.log(Math.hypot(1 - zr, zi)), P = Math.PI;
  const t = {'(12)(34)':[[a1 + P, -a1 - P, P - a1, a1 + P], [l1, -l1, -l1, l1]],
             '(13)(24)':[[a1 - az, -az - a1, az - a1, az + a1], [l1 - lz, -(lz + l1), lz - l1, lz + l1]],
             '(14)(23)':[[P - az, P - az, P + az, az + P], [-lz, -lz, lz, lz]]}[name];
  const S = Math.exp(dims.reduce((s, d, i) => s + d*t[1][i], 0)), th = qs.reduce((s, q, i) => s + q*t[0][i], 0);
  return [S*Math.cos(th), -S*Math.sin(th)];
}
const dimOf = o => M.dims[o];
function Nnum(ops, zr, zi) {  // the standard N, numerically (as stdnorm.N)
  const [a, b, c, d] = ops, D = x => x[0] + x[1]*dimOf('σ') + x[2]*dimOf('ε');
  const ps = D(add(leadingSym(a, b, c, d), neg(DS[a]), neg(DS[b]))), pt = D(add(leadingSym(b, c, a, d), neg(DS[b]), neg(DS[c])));
  const pu = D(add(DS[d], neg(DS[b]), neg(leadingSym(b, d, a, c)))), far = (1 + zr*zr + zi*zi + (1 - zr)**2 + zi*zi)/2;  // 1 at z = 0, 1; |z|² at ∞
  return Math.hypot(zr, zi)**ps + Math.hypot(1 - zr, zi)**pt + far**(pu/2);
}
// a usable z at every node: z = ∞ (rim) along its direction in the compactified plane, collision points just beside the point
function zEff(q, a, b) {
  let [zr, zi] = zAt(q, a, b);
  if (zr === null || zi === null || !isFinite(zr) || !isFinite(zi)) {
    const x = q.two ? q.x[a][b] : q.x[b], y = q.two ? q.y[a][b] : q.y[a], ph = Math.atan2(y, x - .5);
    return [.5 + 1e7*Math.cos(ph), 1e7*Math.sin(ph)];
  }
  if (Math.hypot(zr, zi) < 1e-12) return [1e-9, 0];
  if (Math.hypot(1 - zr, zi) < 1e-12) return [1 + 1e-9, 0];
  return [zr, zi];
}

// ---------- About this surface: a short list, built for what is drawn ----------
const DS = {'1':[0,0,0], 'σ':[0,1,0], 'ε':[0,0,1], 'T':[3,0,0]};  // [constant, coefficient of Δσ, of Δε]
const OPE_LEAD = {'σσ':'1εT', 'εε':'1εT', 'TT':'1εT', 'σε':'σ', 'σT':'σ', 'εT':'εT'};
const sortPair = (a, b) => [a, b].sort((x, y) => 'σεT'.indexOf(x) - 'σεT'.indexOf(y)).join('');
function leadingSym(a, b, c, d) {  // the lightest operator in both a × b and c × d, as [const, Δσ, Δε]
  const x = OPE_LEAD[sortPair(a, b)], y = OPE_LEAD[sortPair(c, d)];
  const common = [...x].filter(k => y.includes(k));
  const val = k => ({'1':0, 'σ':.518, 'ε':1.41, 'T':3})[k];
  return DS[common.sort((u, v) => val(u) - val(v))[0]];
}
const add = (...xs) => xs.reduce((a, b) => a.map((v, i) => v + b[i]), [0, 0, 0]);
const neg = x => x.map(v => -v);
function fmtExp(x) {
  const t = [];
  const coef = (c, sym) => c === 0 ? '' : (c === 1 ? sym : c === -1 ? '−' + sym : (c < 0 ? '−' : '') + Math.abs(c) + sym);
  if (x[1]) t.push(coef(x[1], 'Δ<sub>σ</sub>'));
  if (x[2]) t.push(coef(x[2], 'Δ<sub>ε</sub>'));
  if (x[0] || !t.length) t.push((x[0] < 0 ? '−' : '') + Math.abs(x[0]));
  return t.map((v, i) => i === 0 ? v : (v[0] === '−' ? ' − ' + v.slice(1) : ' + ' + v)).join('');
}
function normText(ops) {
  const [a, b, c, d] = ops;
  const ps = add(leadingSym(a, b, c, d), neg(DS[a]), neg(DS[b]));
  const pt = add(leadingSym(b, c, a, d), neg(DS[b]), neg(DS[c]));
  const pu = add(DS[d], neg(DS[b]), neg(leadingSym(b, d, a, c)));
  const pow = (base, x) => x.every(v => v === 0) ? '1' : base + '<sup>' + fmtExp(x) + '</sup>';
  const usym = pu[1] || pu[2] ? '(' + fmtExp(pu) + ')/2' : (pu[0] % 2 ? (pu[0] < 0 ? '−' : '') + Math.abs(pu[0]) + '/2' : String(pu[0] / 2).replace('-', '−'));
  const uterm = pu.every(v => v === 0) ? '1' : '[(1 + |z|² + |1 − z|²)/2]<sup>' + usym + '</sup>';
  return 'N = ' + [pow('|z|', ps), pow('|1 − z|', pt), uterm].join(' + ');
}
function aboutBox(res) {
  const r = res.r || current, rows = [];
  const row = (k, v) => rows.push('<dt>' + k + '</dt><dd>' + v + '</dd>');
  if (r && r.zero) {
    row('Zero', esc(ZERO[r.zero][0].toUpperCase() + ZERO[r.zero].slice(1)) + '.');
  } else if (r && r.fam && res.entry) {
    const drawn = st.ops, part = st.parts[0], hasT = st.ops.includes('T');
    const what = (r.key ? {re:'The real part of ', im:'The imaginary part of ', abs:'The modulus of '}[part] : '') + esc(corrText(st.ops, st.q));
    row('Plotted', what + ', divided by N, as a function of z. The operators sit at 0, z, 1 and ∞ in a plane.');
    row('N', normText(drawn) + '. Each term is the leading power of one OPE channel (z → 0, 1, ∞), the power of the lightest operator exchanged there, so G/N stays finite and nonzero everywhere.');
    if (hasT) row('Helicity', 'T<sub>q</sub> (q = −2, …, 2) is the coefficient of (s₁)<sup>2+q</sup>(s₂)<sup>2−q</sup> in T(x, s) = T<sub>μν</sub>z<sup>μ</sup>z<sup>ν</sup>, with the null polarization z(s) = (s₁² + s₂², s₁² − s₂², −2s₁s₂)/√2 in the frame (x⁰, x¹, x²) of ' + SITE.cite('blocks3d', 'ksd') + ' (x¹ = Re z, Euclidean time t<sub>E</sub> = Im z, normal x²). ' +
      'With z<sub>±</sub> = (1, ±1, 0)/√2: T<sub>±2</sub> = z<sub>±</sub><sup>μ</sup>z<sub>±</sub><sup>ν</sup>T<sub>μν</sub>, T<sub>±1</sub> = −2√2 z<sub>±</sub><sup>μ</sup>T<sub>μ2</sub>, T<sub>0</sub> = 3 T<sub>22</sub>; q is the spin about the normal. ' +
      'T is the unit-normalized stress tensor T̂ of ' + SITE.cite('chang') + '. At ∞, T<sub>q</sub>(∞) = lim L⁶ T<sub>q</sub>(L x̂¹). <a href="index.html#what">Definitions</a>.');
    const sp = res.entry.spectrum || '', m = k => (sp.match(k) || [])[1];
    row('Data', 'Bootstrap solution ' + (m(/solution (\w)/) || 'A') + ' (n<sub>max</sub> = ' + (m(/nmax (\d+)/) || '26') + ')' +
      (m(/Δ < (\d+)/) ? ', operators with Δ < ' + m(/Δ < (\d+)/) : '') + (m(/radial order (\d+)/) ? ', blocks to radial order ' + m(/radial order (\d+)/) : '') +
      '. <a href="index.html#accuracy">How accurate</a>.');
    const explanation = obtainedFrom(r);
    if (explanation) row('Obtained', explanation);
  }
  if (st.compact) row('Plane', 'Compactified: ζ = ½ + (z − ½)·2/(2 + |z − ½|), so z = ∞ is the rim and z = 0, 1 sit at ζ = 0.1, 0.9.');
  el('about').innerHTML = rows.join('');
}
// ---------- URL state ----------
function saveHash() {
  SITE.setParams({o:st.ops.join(''), q:st.q.join(','),
    p:st.parts.join(','), ...(st.compact ? {cpt:'1'} : {})});
}
function loadHash(p) {
  const ops = [...(p.o || '')];
  if (ops.length === 4 && ops.every(o => OPS.includes(o))) st.ops = ops;
  else if (p.c && famOf(p.c)) st.ops = [...p.c];  // old links: #c=<family>
  if (p.q) { const q = p.q.split(',').map(Number); if (q.length === 4 && q.every(v => HEL.includes(v))) st.q = q; }
  st.parts = (p.p || 're').split(',').filter(x => Object.hasOwn(PARTS, x));
  st.compact = p.cpt === '1';
}
async function start() {
  if (started) {
    if (!M) return;
    loadHash(SITE.params());
    return update();
  }
  started = true;
  window.loadTimes.start = performance.now();
  M = await SITE.json('data/manifest.json');
  window.loadTimes.manifest = performance.now();
  window.SITE_MANIFEST = M;
  buildIndex();
  el('planeSeg').querySelectorAll('button').forEach(b => b.onclick = () => { st.compact = b.dataset.v === '1'; update(); });
  el('pin').onclick = () => {
    const sn = snapshot(), same = p => p.ops.join() === sn.ops.join() && p.q.join() === sn.q.join() && p.parts.join() === sn.parts.join();
    if (!current.zero && !st.pins.some(same)) { st.pins.push(sn); update(); }
  };
  loadHash(SITE.params());
  await update();
}
window.SITE_DRAWN = async () => drawing;
window.SITE_STATE = () => ({...snapshot(), resolved:current, entry:drawnEntry});  // for the browser test
window.SITE_RESOLVE = resolve;
window.SITE_ROUTE = route;
SITE.onShow('plot', start);
if (!SITE.bundle) window.addEventListener('hashchange', start);
})();
