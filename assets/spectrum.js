// Spectrum explorer. Twist-spin view: τ = Δ − ℓ against ℓ for the clusters of one dataset and sector; tables view: the
// operators (or one sample's raw states) of one spin, a table; both with a panel with the details of the operator clicked.
// Data: data/spectrum/twist-spin.json and details-<dataset>.json (calc/site/spectrum_explorer.py); the raw views also
// raw-<dataset>.json and rawinfo-<dataset>-<sector>.json. State in the hash: v ('table' for the tables), s (sector),
// d (dataset), m (clusters or raw), sp (the plot's spin parity, when not all), l (the table's spin), k (the tables' raw
// sample), o (the operator or state shown), a (the samples shown in the plot's raw view, when not all). o is a cluster's
// index in its sector, 'r' + a reference's name, or (raw views) 's<sample>.<state>'.
(() => {
  const config = {responsive:true, displaylogo:false, modeBarButtonsToRemove:['sendDataToCloud', 'lasso2d', 'select2d', 'autoScale2d']};
  const math = {family:'STIX Two Math, Cambria Math, Latin Modern Math, Georgia, serif', size:18, color:'#182d31'};
  const font = {family:'Inter, Arial, sans-serif', color:'#263e41'};
  const hoverlabel = {bgcolor:'white', bordercolor:'#9fb2ab', font:{family:'Inter, Arial, sans-serif', size:13, color:'#182d31'}};
  const POINT = '#23746d', PICKED = '#c0392b', LINE = '#a3b2ad', LABEL_GAP = 17;  // label spacing, px
  const SECTOR = {PeZe:'parity-even ℤ₂-even', PeZo:'parity-even ℤ₂-odd', PoZe:'parity-odd ℤ₂-even', PoZo:'parity-odd ℤ₂-odd'};
  const st = {v:'plot', s:'PeZe', d:'26c', m:'clusters', p:'all', l:0, k:0, o:null};
  let D = null;
  const details = new Map();  // dataset → its details file (loaded on the first click)
  const raws = new Map();     // dataset → its raw states (loaded when the raw view is first chosen)
  const rawinfo = new Map();  // dataset|sector → each raw state's Δ and OPE vector (loaded on the first click there)
  const pad = (v, w, left) => `<span class="pad" style="min-width:${String(w).length}ch${left ? ';text-align:left' : ''}">${v}</span>`;  // v in the width of w
  const load = (map, key, path) => { if (!map.has(key)) map.set(key, SITE.json(path)); return map.get(key); };
  let drawn = 0, rawPts = null;  // rawPts: the raw states drawn, for the count of those in view
  const okSpin = l => st.p === 'all' || (l % 2 === 0) === (st.p === 'even');
  st.a = null;                // the samples shown in the raw view: null = all, else a Set of sample indices
  const active = n => st.a ? [...st.a].sort((a, b) => a - b) : [...Array(n).keys()];

  function press(id, v) { document.querySelectorAll('#' + id + ' button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === v))); }

  // ---------- numbers ----------
  const SUP = {'-':'⁻', '0':'⁰', '1':'¹', '2':'²', '3':'³', '4':'⁴', '5':'⁵', '6':'⁶', '7':'⁷', '8':'⁸', '9':'⁹'};
  const pow10 = e => '·10' + String(e).replace(/./g, c => SUP[c]);
  function sci(x, digits = 2) {  // 1.2·10⁻⁴
    if (!x) return '0';
    const [m, e] = x.toExponential(digits - 1).split('e');
    return +e === 0 ? m : m + pow10(+e);
  }
  function pdg(m, s) {  // value(uncertainty), two significant digits of the uncertainty (as operator_gui's pdg_format)
    if (!isFinite(m)) return '—';
    s = Math.abs(s);
    if (!s || !isFinite(s)) return String(+m.toPrecision(10));
    let p = Math.floor(Math.log10(s)) - 1, unc = Math.round(s / 10 ** p);
    if (unc >= 100) { unc = Math.floor(unc / 10); p += 1; }
    const dec = -p, me = m ? Math.floor(Math.log10(Math.abs(m))) : 0;
    if (dec >= 0 && dec <= 15 && me >= -4 && me <= 14) return m.toFixed(dec) + '(' + unc + ')';
    return (m / 10 ** me).toFixed(Math.max(0, me - p)) + '(' + unc + ')' + pow10(me);
  }
  const digits = sd => Math.min(12, Math.max(4, 2 - Math.floor(Math.log10(sd || 1e-4))));  // decimals that show a spread sd
  function stats(v) {
    const n = v.length, mean = v.reduce((a, b) => a + b, 0) / n, ss = v.reduce((a, b) => a + (b - mean) ** 2, 0);
    return {n, mean, sd:Math.sqrt(ss / n), min:Math.min(...v), max:Math.max(...v)};
  }

  // names of the OPE vector's components, where the correlator producers' readers establish them
  function pairs(s, spin, n) {
    if (s === 'PeZe' && spin % 2 === 0) return spin === 0 ? ['TT', 'σσ', 'εε'] : spin === 2 ? ['TT', 'σσ', 'εε', 'Tε'] : ['TT₁', 'TT₂', 'σσ', 'εε', 'Tε'];
    if (s === 'PeZo') return n === 1 ? ['σε'] : ['Tσ', 'σε'];
    if (s === 'PoZe' && spin !== 3) return ['TT', ''];
    return [];
  }

  // ---------- the double-twist labels ----------
  // positions closest to the sorted ys with spacing ≥ gap, kept inside [lo, hi] (as the paper's figures place their labels)
  function spread(ys, gap, lo, hi) {
    const blocks = [];
    ys.forEach((y, i) => {
      blocks.push([y - i * gap, 1]);
      while (blocks.length > 1 && blocks.at(-2)[0] / blocks.at(-2)[1] > blocks.at(-1)[0] / blocks.at(-1)[1]) {
        const [s, c] = blocks.pop(); blocks.at(-1)[0] += s; blocks.at(-1)[1] += c;
      }
    });
    const out = blocks.flatMap(([s, c]) => Array(c).fill(s / c)).map((f, i) => f + i * gap);
    for (let i = out.length - 1; i >= 0; i--) out[i] = Math.min(out[i], hi - (out.length - 1 - i) * gap);
    for (let i = 0; i < out.length; i++) out[i] = Math.max(out[i], lo + i * gap);
    return out;
  }
  // right of the plot, spread apart and joined to their lines (redone on zoom and resize)
  function labels(gd) {
    const lines = mftLines(), L = gd._fullLayout, [y0, y1] = L.yaxis.range, h = L._size.h;
    const px = t => h * (y1 - t) / (y1 - y0);
    const shown = lines.filter(([t]) => t >= y0 && t <= y1).reverse();  // top to bottom: spread wants increasing px
    if (!shown.length || shown.length * LABEL_GAP > h) return [];  // none, or too many to read: zoom in
    const at = spread(shown.map(([t]) => px(t)), LABEL_GAP, LABEL_GAP / 2, h - LABEL_GAP / 2);
    return shown.map(([t, text], i) => ({x:1, xref:'paper', y:t, yref:'y', text, xanchor:'left', yanchor:'middle',
      showarrow:true, arrowhead:0, arrowwidth:0.8, arrowcolor:LINE, standoff:0, ax:20, ay:at[i] - px(t),
      font:{size:12.5, color:'#4f625e'}}));
  }

  // ---------- the twist-spin plot ----------
  // the double-twist lines for the spin parity shown, labels at equal τ merged: [[τ, labels], …]
  function mftLines() {
    const out = [];
    for (const [t, lab, evenOnly] of D.mft[st.d][st.s]) {
      if (evenOnly && st.p === 'odd') continue;
      if (out.length && Math.abs(out.at(-1)[0] - t) < 1e-6) out.at(-1)[1] += ', ' + lab; else out.push([t, lab]);
    }
    return out;
  }

  function picked(R) {  // [spin, twist] of the operator or state shown, if it is drawn; else null
    const c = D.clusters[st.d][st.s], r = D.refs[st.d][st.s], o = st.o;
    if (o === null) return null;
    if (st.m === 'raw') {  // a state: s<sample>.<index in the sample's list>
      const m = /^s(\d+)\.(\d+)$/.exec(o), q = m && R.sectors[st.s][+m[1]];
      if (!q || +m[2] >= q.spin.length || !active(R.solutions).includes(+m[1]) || !okSpin(q.spin[+m[2]])) return null;
      return [q.spin[+m[2]], q.twist[+m[2]]];
    }
    if (/^\d+$/.test(o)) return +o < c.spin.length && okSpin(c.spin[+o]) ? [c.spin[+o], c.twist[+o]] : null;
    const ref = r.find(x => 'r' + x[0] === o);
    return ref && okSpin(ref[1]) ? [ref[1], ref[2]] : null;
  }

  // the state in the hash, and in the links to the two views
  function hashParams(v) {
    return {...(v === 'table' ? {v} : {}), s:st.s, d:st.d, m:st.m, ...(st.p === 'all' ? {} : {sp:st.p}), ...(st.l ? {l:st.l} : {}),
            ...(st.k ? {k:st.k} : {}), ...(st.a ? {a:[...st.a].sort((x, y) => x - y).join('.')} : {}), ...(st.o === null ? {} : {o:st.o})};
  }
  function save() {
    SITE.setParams(hashParams(st.v));
    document.querySelectorAll('#specViews a').forEach(a => {
      a.href = 'spectrum.html#' + new URLSearchParams(hashParams(a.dataset.view));
      a.classList.toggle('current', a.dataset.view === st.v);
    });
  }

  async function draw() {
    const table = st.v === 'table';
    for (const [id, show] of [['plotWrap', !table], ['aboutPlot', !table], ['spinSegPick', !table],
                              ['tableWrap', table], ['aboutTable', table], ['spinNavPick', table]]) document.getElementById(id).hidden = !show;
    document.querySelector('#samplePanel .sampbtns').hidden = table;  // the tables show one sample
    press('sectorSeg', st.s); press('datasetSeg', st.d); press('modeSeg', st.m); press('spinSeg', st.p);
    return table ? drawTable() : drawPlot();
  }

  let plotShown = false, plotReady = false;
  async function drawPlot() {
    const c = D.clusters[st.d][st.s], ds = D.datasets.find(x => x.id === st.d), n = ds.solutions;
    const refs = D.refs[st.d][st.s].filter(r => okSpin(r[1])), token = ++drawn, status = document.getElementById('specStatus');
    let first, count, R = null;
    if (st.m === 'raw') {
      if (!raws.has(st.d)) raws.set(st.d, SITE.json(`data/spectrum/raw-${st.d}.json`));
      status.textContent = 'Loading the raw states…';
      try { R = await raws.get(st.d); } catch (err) { status.textContent = 'Could not load the raw states: ' + err.message; return; }
      if (token !== drawn) return;  // a newer choice is being drawn
      status.textContent = '';
      const act = active(n), xs = [], ys = [], cd = [];
      for (const k of act) {
        const q = R.sectors[st.s][k];
        for (let i = 0; i < q.spin.length; i++) {
          if (okSpin(q.spin[i])) { xs.push(q.spin[i]); ys.push(q.twist[i]); cd.push([k, q.twist[i] + q.spin[i], i]); }
        }
      }
      first = {type:'scattergl', mode:'markers', x:xs, y:ys, customdata:cd, marker:{size:7, color:POINT, opacity:act.length ? 1 / act.length : 1},
               hovertemplate:'sample %{customdata[0]}<br>ℓ = %{x}<br>Δ = %{customdata[1]:.4f}<br>τ = %{y:.4f}<extra></extra>'};
      rawPts = {x:xs, y:ys, act:act.length, n};
      document.getElementById('samplePanel').hidden = false;  // before drawing the island in it
      sampleChips(n); islandPlot(n);
    } else {
      const idx = c.spin.map((_, i) => i).filter(i => okSpin(c.spin[i]));
      first = {type:'scatter', mode:'markers', x:idx.map(i => c.spin[i]), y:idx.map(i => c.twist[i]), marker:{size:7, color:POINT},
               customdata:idx.map(i => [c.twist[i] + c.spin[i], c.found[i], i]),
               hovertemplate:'ℓ = %{x}<br>Δ = %{customdata[0]:.4f}<br>τ = %{y:.4f}<br>found in %{customdata[1]} of ' + n + ' solutions<extra></extra>'};
      count = `${idx.length} operators · ${n} solutions`;
      rawPts = null;
    }
    const sel = picked(R);
    if (!sel) st.o = null;
    document.getElementById('samplePanel').hidden = st.m !== 'raw';
    const traces = [first,
      {type:'scatter', mode:'markers', x:refs.map(r => r[1]), y:refs.map(r => r[2]), marker:{size:7, color:POINT},
       customdata:refs.map(r => [r[0], r[2] + r[1]]), hovertemplate:'%{customdata[0]}<br>ℓ = %{x}<br>Δ = %{customdata[1]:.5f}<extra></extra>'},
      {type:'scatter', mode:'markers', x:sel ? [sel[0]] : [], y:sel ? [sel[1]] : [], hoverinfo:'skip',
       marker:{size:11, color:PICKED, line:{color:'white', width:1.5}}}];
    const shapes = mftLines().map(([t]) => ({type:'line', xref:'paper', x0:0, x1:1, yref:'y', y0:t, y1:t, layer:'below',
      line:{color:LINE, width:1, dash:'dot'}}));
    const axis = {zeroline:false, gridcolor:'#e6ece8', linecolor:'#9fb2ab', mirror:true, ticks:'outside', tickcolor:'#9fb2ab'};
    const gd = document.getElementById('twist'), wasHidden = !plotShown;
    plotShown = true;
    const done = Plotly.react(gd, traces, {font, paper_bgcolor:'white', plot_bgcolor:'white', hoverlabel,
      margin:{l:62, r:112, t:14, b:50}, showlegend:false, uirevision:st.s,  // a zoom survives a change of dataset, not of sector
      xaxis:{...axis, title:{text:'ℓ', font:math}, range:[-1, 51], dtick:5, minor:{dtick:1, ticks:'outside', tickcolor:'#c3cec9', showgrid:false}},
      yaxis:{...axis, title:{text:'τ = Δ − ℓ', font:math}, range:D.sectors[st.s].range},
      shapes, annotations:[]}, config).then(() => {
        if (!plotReady) { plotReady = true; plotHandlers(gd); }
        if (wasHidden) Plotly.Plots.resize(gd);  // its size may have changed while the table was shown
        rawCount(gd); return Plotly.relayout(gd, {annotations:labels(gd)});
      });
    if (count) document.getElementById('specCount').textContent = count;
    document.getElementById('specDims').textContent = `This dataset: ${n} solutions, mean Δσ = ${ds.dims['σ'].toFixed(6)}, Δε = ${ds.dims['ε'].toFixed(6)}.`;
    save();
    info();
    return done;
  }
  function plotHandlers(gd) {
    gd.on('plotly_relayout', ev => {  // zoom, pan, resize: place the labels again (but not after placing them)
      if (Object.keys(ev).every(k => k.startsWith('annotations'))) return;
      Plotly.relayout(gd, {annotations:labels(gd)});
      rawCount(gd);
    });
    gd.on('plotly_click', ev => {
      const pt = ev.points[0];
      st.lost = false;
      if (pt.curveNumber === 0) st.o = st.m === 'raw' ? `s${pt.customdata[0]}.${pt.customdata[2]}` : String(pt.customdata[2]);
      else if (pt.curveNumber === 1 && st.m !== 'raw') st.o = 'r' + pt.customdata[0];  // raw view: states only
      else return;
      draw();
    });
  }

  // ---------- the tables: the operators of one spin, or one sample's states of one spin ----------
  let tableSpins = [];  // the spins with entries, for ‹ and ›
  const stored = v => String(v).replace(/e\+?(-?\d+)$/, (_, e) => pow10(e));  // a raw value as stored, 1.2·10⁻⁵ for 1.2e-5
  function refRow(name, X, n) {  // 1, σ, ε, T in their tables
    const tex = {'1':'$1$', 'σ':'$\\sigma$', 'ε':'$\\varepsilon$', 'T':'$T$'}[name];
    if (name === '1' || name === 'T') { const d = name === '1' ? 0 : 3; return {o:'r' + name, d, name:tex, cells:[String(d), '—'], L:[]}; }
    const s = stats(X.external[name]);
    return {o:'r' + name, d:s.mean, name:tex, cells:[pdg(s.mean, s.sd), '—'], L:[]};
  }
  // the worst case over all spins (and samples) of the sector, so that nothing moves when the spin changes: each column's
  // widest entry, in characters, the most rows of one spin, the highest spin
  const worst = new Map();
  function worstCase(raw, X, R, I, n) {
    const key = [raw, st.d, st.s].join('|');
    if (worst.has(key)) return worst.get(key);
    const w = [], count = new Map(), see = (j, s) => { w[j] = Math.max(w[j] ?? 6, s.length); };
    const one = l => count.set(l, (count.get(l) ?? 0) + 1);
    if (raw) I.forEach(q => { q.D.forEach((d, i) => { see(0, stored(d)); q.L[i].forEach((v, j) => see(1 + j, stored(v))); }); });
    else {
      see(1, 'Found in');
      X.sectors[st.s].forEach(x => { const d = stats(x.D); see(0, pdg(d.mean, d.sd)); x.L.forEach((v, j) => see(2 + j, (s => pdg(s.mean, s.sd))(stats(v)))); });
      D.refs[st.d][st.s].forEach(r => see(0, refRow(r[0], X, n).cells[0]));
    }
    let most = 0, top = 0;  // rows of one spin: clusters and references, or one sample's states
    for (const spins of raw ? R.sectors[st.s].map(q => q.spin) : [[...D.clusters[st.d][st.s].spin, ...D.refs[st.d][st.s].map(r => r[1])]]) {
      count.clear(); spins.forEach(one);
      most = Math.max(most, ...count.values()); top = Math.max(top, ...count.keys());
    }
    worst.set(key, {w, most, top});
    return worst.get(key);
  }
  async function drawTable() {
    const n = D.datasets.find(x => x.id === st.d).solutions, token = ++drawn, raw = st.m === 'raw';
    const tab = document.getElementById('specTable'), msg = document.getElementById('tableMsg');
    plotShown = false; rawPts = null;
    document.getElementById('samplePanel').hidden = !raw;
    st.k = Math.min(st.k, n - 1);
    let X, R, I;
    if (!tab.rows.length) msg.textContent = 'Loading…';
    try {
      [X, R, I] = await Promise.all([load(details, st.d, `data/spectrum/details-${st.d}.json`),
        raw ? load(raws, st.d, `data/spectrum/raw-${st.d}.json`) : null,
        raw ? load(rawinfo, st.d + '|' + st.s, `data/spectrum/rawinfo-${st.d}-${st.s}.json`) : null]);
    } catch (err) { msg.textContent = 'Could not load the data: ' + err.message; return; }
    if (token !== drawn) return;  // a newer choice is being drawn
    // the operator or state shown sets the spin (and sample)
    const c = D.clusters[st.d][st.s], refs = D.refs[st.d][st.s], o = st.o ?? '', ref = refs.find(r => 'r' + r[0] === o);
    if (raw) {
      const m = /^s(\d+)\.(\d+)$/.exec(o), q = m && R.sectors[st.s][+m[1]];
      if (q && +m[2] < q.spin.length) { st.k = +m[1]; st.l = q.spin[+m[2]]; } else st.o = null;
    } else if (/^\d+$/.test(o) && +o < c.spin.length) st.l = c.spin[+o];
    else if (ref) st.l = ref[1];
    else st.o = null;
    const spins = [...new Set(raw ? R.sectors[st.s][st.k].spin : [...c.spin, ...refs.map(r => r[1])])].sort((a, b) => a - b);
    st.l = Math.min(st.l, spins.at(-1) ?? 0);
    let rows;  // {o, d (for sorting), name, cells, L}
    if (raw) {
      sampleChips(n); islandPlot(n);
      const q = R.sectors[st.s][st.k], inf = I[st.k], owner = new Map();  // state → the name of its cluster
      X.sectors[st.s].forEach(cl => cl.s.forEach((k, j) => { if (k === st.k && cl.name) owner.set(cl.r[j], cl.name); }));
      rows = q.spin.map((_, i) => i).filter(i => q.spin[i] === st.l).map(i => ({o:`s${st.k}.${i}`, d:inf.D[i], name:owner.get(i) ?? '',
        cells:[stored(inf.D[i])], L:inf.L[i].map(stored)}));
    } else {
      rows = c.spin.map((_, i) => i).filter(i => c.spin[i] === st.l).map(i => {
        const x = X.sectors[st.s][i], d = stats(x.D);
        return {o:String(i), d:d.mean, name:x.name, cells:[pdg(d.mean, d.sd), `${d.n}/${n}`],
                L:x.L.map(v => (s => pdg(s.mean, s.sd))(stats(v)))};
      });
      for (const r of refs) if (r[1] === st.l) rows.push(refRow(r[0], X, n));
    }
    rows.sort((a, b) => a.d - b.d);
    // columns: each as wide as its widest entry anywhere in the sector, so none moves when the spin changes; only the OPE
    // coefficients this spin has, and an empty last column taking the rest of the panel (no scrolling for columns not shown)
    const {w, most, top} = worstCase(raw, X, R, I, n), nl = Math.max(0, ...rows.map(r => r.L.length)), names = pairs(st.s, st.l, nl);
    const head = ['Operator', 'Δ', ...(raw ? [] : ['Found in']), ...Array.from({length:nl}, (_, j) => `λ<sub>${names[j] ? names[j] + '𝒪' : j + 1}</sub>`)];
    const widths = w.slice(0, head.length - 1);
    tab.style.minWidth = `calc(14em + ${widths.reduce((a, b) => a + b, 0)}ch + ${20 * widths.length}px)`;
    tab.innerHTML = '<colgroup><col style="width:14em">' + widths.map(c => `<col style="width:calc(${c}ch + 20px)">`).join('') + '<col></colgroup>'
      + '<thead><tr>' + head.map((h, j) => `<th${j ? ' class="num"' : ''}>${h}</th>`).join('') + '<th class="fill"></th></tr></thead><tbody>'
      + rows.map(r => `<tr data-o="${r.o}"${r.o === st.o ? ' class="sel"' : ''}><td class="name">${r.name}</td>`
        + widths.map((_, j) => `<td class="num">${j < r.cells.length ? r.cells[j] : r.L[j - r.cells.length] ?? ''}</td>`).join('')
        + '<td class="fill"></td></tr>').join('') + '</tbody>';
    if (window.renderMathInElement) renderMathInElement(tab, {delimiters:[{left:'$', right:'$', display:false}], throwOnError:false});
    msg.textContent = rows.length ? '' : raw ? `Sample ${st.k} has no states at ℓ = ${st.l} in this sector.` : `No operators at ℓ = ${st.l} in this sector.`;
    tableSpins = spins;
    const inp = document.getElementById('spinIn'), [prev, next] = document.querySelectorAll('#spinNav button');
    inp.max = spins.at(-1) ?? 0;
    if (+inp.value !== st.l) inp.value = st.l;
    prev.disabled = !spins.some(l => l < st.l); next.disabled = !spins.some(l => l > st.l);
    // the count, padded to its widest (so it does not move either)
    document.getElementById('specCount').innerHTML = '<span>' + (raw ? `${pad(rows.length, most)} states of sample ${pad(st.k, n - 1, 1)} at ℓ = ${pad(st.l, top, 1)}`
                                                                     : `${pad(rows.length, most)} operators at ℓ = ${pad(st.l, top, 1)} · ${n} solutions`) + '</span>';
    save();
    info();
  }

  // the raw view's count: all states drawn, those inside the axes (padded to the total's width, so nothing moves)
  function rawCount(gd) {
    if (st.m !== 'raw' || !rawPts) return;
    const [x0, x1] = gd._fullLayout.xaxis.range, [y0, y1] = gd._fullLayout.yaxis.range, {x, y, act, n} = rawPts;
    let k = 0;
    for (let i = 0; i < x.length; i++) if (x[i] >= x0 && x[i] <= x1 && y[i] >= y0 && y[i] <= y1) k++;
    document.getElementById('specCount').innerHTML =  // one element: the toolbar slot is a flex box, its items would get gaps
      `<span>${x.length} states ${pad('(' + k, '(' + x.length)} in view) · ${pad(act, n)} of ${n} samples</span>`;
  }

  // ---------- the operator panel ----------
  const row = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`;
  const opeRows = list => '<table class="opes"><tr><th></th><th>pair</th><th>mean (std)</th></tr>' + list.map(([k, pair, v]) =>
    `<tr><td>${k}</td><td>${pair}</td><td class="num">${pdg(...(s => [s.mean, s.sd])(stats(v)))}</td></tr>`).join('') + '</table>';

  function samplesPlot(xs, ys, label, n) {
    const wrap = document.getElementById('opSamplesWrap');
    if (!ys) { wrap.hidden = true; return; }
    wrap.hidden = false;
    const m = stats(ys).mean;
    Plotly.react('opSamples', [
      {type:'scatter', mode:'lines', x:[-0.5, n - 0.5], y:[m, m], line:{color:LINE, width:1, dash:'dot'}, hoverinfo:'skip'},
      {type:'scatter', mode:'markers', x:xs, y:ys, marker:{size:6, color:POINT}, hovertemplate:'sample %{x}<br>' + label + ' = %{y:.9f}<extra></extra>'}],
      {font:{...font, size:11}, paper_bgcolor:'white', plot_bgcolor:'white', hoverlabel, showlegend:false, margin:{l:78, r:12, t:22, b:38},
       annotations:[{text:label, xref:'paper', yref:'paper', x:0, y:1, xanchor:'right', yanchor:'bottom', xshift:-6, showarrow:false, font:{...math, size:15}}],
       xaxis:{title:{text:'sample index', font:{size:12}}, range:[-0.5, n - 0.5], zeroline:false, gridcolor:'#eef2ef', linecolor:'#9fb2ab', mirror:true},
       yaxis:{autorange:true, zeroline:false, gridcolor:'#eef2ef', linecolor:'#9fb2ab', mirror:true, exponentformat:'power'}},
      {responsive:true, displayModeBar:false});
  }

  async function info() {
    const box = document.getElementById('opInfo');
    document.getElementById('opClear').hidden = st.o === null;
    if (st.o === null) {
      box.innerHTML = st.lost ? '<p class="ophint">The operator shown has no counterpart in this dataset.<br>Click on an operator to see details.</p>'
                              : '<p class="ophint">Click on an operator to see details.</p>';
      samplesPlot(); return;
    }
    const want = st.d + '|' + st.s + '|' + st.o;
    if (st.o[0] === 's') return stateInfo(box, want);
    if (!details.has(st.d)) { box.innerHTML = '<p class="ophint">Loading…</p>'; details.set(st.d, SITE.json(`data/spectrum/details-${st.d}.json`)); }
    let X;
    try { X = await details.get(st.d); } catch (err) { box.innerHTML = '<p class="ophint">Could not load the details: ' + err.message + '</p>'; return; }
    if (want !== st.d + '|' + st.s + '|' + st.o) return;  // the choice changed while loading
    const N = X.solutions, sec = SECTOR[st.s];
    if (/^\d+$/.test(st.o)) {
      const c = X.sectors[st.s][+st.o], spin = D.clusters[st.d][st.s].spin[+st.o], d = stats(c.D), names = pairs(st.s, spin, c.L.length);
      box.innerHTML = `<div class="opname"><span>${c.name || `Operator at ℓ = ${spin}, Δ ≈ ${d.mean.toFixed(3)}`}</span></div>`
        + '<dl class="oplist">' + row('Δ', pdg(d.mean, d.sd)) + row('τ = Δ − ℓ', pdg(d.mean - spin, d.sd)) + row('ℓ', spin) + row('Sector', sec)
        + row('Found in', `${d.n} of ${N} solutions`) + row('Δ std dev', sci(d.sd))
        + row('Min Δ', d.min.toFixed(digits(d.sd))) + row('Max Δ', d.max.toFixed(digits(d.sd)))
        + '</dl><div class="tl opsub">OPE coefficients</div>'
        + opeRows(c.L.map((v, j) => [`λ<sub>${j + 1}</sub>`, names[j] ? names[j] + '𝒪' : '', v]));
      samplesPlot(c.s, c.D, 'Δ', N);
    } else {
      const E = X.external, all = [...Array(N).keys()];
      const ext = {
        '1':['Identity', row('Δ', '0 (exact)') + row('ℓ', 0) + row('Sector', sec), null, null],
        'T':['Stress tensor T', row('Δ', '3 (exact)') + row('ℓ', 2) + row('Sector', sec),
             [['λ<sub>TTT</sub>', 'boson structure', E.B], ['λ<sub>TTT</sub>', 'fermion structure', E.F]], null],
        'σ':['σ', row('Δ', pdg(stats(E['σ']).mean, stats(E['σ']).sd)) + row('ℓ', 0) + row('Sector', sec)
             + row('Δ std dev', sci(stats(E['σ']).sd)), null, 'σ'],
        'ε':['ε', row('Δ', pdg(stats(E['ε']).mean, stats(E['ε']).sd)) + row('ℓ', 0) + row('Sector', sec)
             + row('Δ std dev', sci(stats(E['ε']).sd)),
             [['λ<sub>σσε</sub>', '', E['λσσε']], ['λ<sub>εεε</sub>', '', E['λεεε']], ['λ<sub>TTε</sub>', '', E['λTTε']]], 'ε']}[st.o.slice(1)];
      box.innerHTML = `<div class="opname"><span>${ext[0]}</span></div><dl class="oplist">${ext[1]}</dl>`
        + (ext[2] ? '<div class="tl opsub">OPE coefficients</div>' + opeRows(ext[2]) : '');
      samplesPlot(ext[3] ? all : null, ext[3] ? E[ext[3]] : null, 'Δ' + (ext[3] === 'σ' ? 'σ' : 'ε'), N);
    }
    if (window.renderMathInElement) renderMathInElement(box, {delimiters:[{left:'$', right:'$', display:false}], throwOnError:false});
    const nm = box.querySelector('.opname'), inner = nm && nm.firstElementChild;  // a long name: smaller type, same box
    for (let f = 18; inner && nm.scrollHeight > nm.clientHeight && f > 12; f--) inner.style.fontSize = (f - 1) + 'px';
  }

  // a raw state: its own values only
  async function stateInfo(box, want) {
    const key = st.d + '|' + st.s, [k, i] = st.o.slice(1).split('.').map(Number);
    samplesPlot();
    if (!rawinfo.has(key)) { box.innerHTML = '<p class="ophint">Loading…</p>'; rawinfo.set(key, SITE.json(`data/spectrum/rawinfo-${st.d}-${st.s}.json`)); }
    let I;
    try { I = await rawinfo.get(key); } catch (err) { box.innerHTML = '<p class="ophint">Could not load the state: ' + err.message + '</p>'; return; }
    if (want !== st.d + '|' + st.s + '|' + st.o) return;  // the choice changed while loading
    const R = await raws.get(st.d), spin = R.sectors[st.s][k].spin[i], delta = I[k].D[i], lam = I[k].L[i], names = pairs(st.s, spin, lam.length);
    box.innerHTML = `<div class="opname"><span>State of sample ${k} at ℓ = ${spin}</span></div>`
      + '<dl class="oplist">' + row('Δ', String(delta)) + row('τ = Δ − ℓ', String(+(delta - spin).toPrecision(13))) + row('ℓ', spin)
      + row('Sector', SECTOR[st.s]) + row('Sample', k) + '</dl><div class="tl opsub">OPE coefficients</div>'
      + '<table class="opes"><tr><th></th><th>pair</th><th>value</th></tr>' + lam.map((v, j) =>
        `<tr><td>λ<sub>${j + 1}</sub></td><td>${names[j] ? names[j] + '𝒪' : ''}</td><td class="num">${v}</td></tr>`).join('') + '</table>';
  }

  // ---------- controls ----------
  function pick(id, key) {
    document.getElementById(id).addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b || b.disabled || b.dataset.v === st[key]) return;
      const was = st.d, row = key === 'd' && /^\d+$/.test(st.o ?? '') ? D.clusters[was][st.s].match[+st.o] : null;
      st[key] = b.dataset.v;
      st.lost = false;
      if (key === 'd') st.a = null;                      // other samples
      if (key === 's' || key === 'm' || (st.o ?? '')[0] === 's') st.o = null;  // another sector, view, or a raw state
      else if (row !== null) {                           // another dataset: the same operator, if it is identified there
        const j = D.clusters[st.d][st.s].match.indexOf(row);
        st.o = j < 0 ? null : String(j); st.lost = j < 0;
      }
      draw();
    });
  }

  // the raw view's samples: one toggle each, all, none
  function sampleChips(n) {
    const box = document.getElementById('sampChips');
    const S = D.datasets.find(x => x.id === st.d).samples;  // ▲ / ▼: the sample's upper or lower bound on C_T, as in the island
    if (box.dataset.d !== st.d) {
      box.dataset.d = st.d;
      box.innerHTML = Array.from({length:n}, (_, k) => `<button type="button" data-k="${k}">${k}${S ? `<sub>${S[k].up ? '▲' : '▼'}</sub>` : ''}</button>`).join('');
    }
    const on = new Set(shown(n));
    box.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(on.has(+b.dataset.k))));
  }
  const shown = n => st.v === 'table' ? [st.k] : active(n);  // the samples switched on: the tables show one
  function chooseSample(k) {  // tables: show sample k (plot: switch it on or off)
    if (st.v !== 'table') return toggleSample(k);
    if (k === st.k) return;
    st.k = k;
    if ((st.o ?? '')[0] === 's') st.o = null;
    draw();
  }
  function toggleSample(k) {
    const n = D.datasets.find(x => x.id === st.d).solutions;
    st.a = st.a || new Set(active(n));
    st.a.has(k) ? st.a.delete(k) : st.a.add(k);
    if (st.a.size === n) st.a = null;
    draw();
  }
  // each sample at its point of the island, in the affine coordinates of the paper; ▲ upper, ▼ lower bound on C_T
  let islandReady = false;
  function islandPlot(n) {
    const ds = D.datasets.find(x => x.id === st.d), el = document.getElementById('islandPlot');
    el.parentElement.hidden = !ds.samples;
    if (!ds.samples) return;
    const S = ds.samples, ix = ds.island.map(p => p[0]), iy = ds.island.map(p => p[1]), on = new Set(shown(n));
    const span = v => { const a = Math.min(...v), b = Math.max(...v), m = 0.08 * (b - a); return [a - m, b + m]; };
    const xr = span(ix), yr = span(iy);
    // ▲ and ▼ of one point 6 px apart, whatever the island's size (equal scales: the tighter axis sets the pixels per unit)
    const ppu = Math.min((el.clientWidth - 12) / (xr[1] - xr[0]), (el.clientHeight - 12) / (yr[1] - yr[0])), dy = 3 / ppu;
    const marks = up => {
      const k = S.map((_, i) => i).filter(i => S[i].up === up);
      return {type:'scatter', mode:'markers', x:k.map(i => S[i].x), y:k.map(i => S[i].y + (up ? dy : -dy)), customdata:k, hoverinfo:'none',
              marker:{symbol:up ? 'triangle-up' : 'triangle-down', size:6.3, color:POINT, opacity:k.map(i => on.has(i) ? 1 : 0.22)}};
    };
    Plotly.react(el, [
      {type:'scatter', mode:'lines', x:[...ix, ix[0]], y:[...iy, iy[0]], fill:'toself',
       fillcolor:'rgba(35,116,109,0.10)', line:{color:'#8fb5ad', width:1}, hoverinfo:'skip'},
      marks(true), marks(false)],
      {paper_bgcolor:'rgba(0,0,0,0)', plot_bgcolor:'rgba(0,0,0,0)', margin:{l:6, r:6, t:6, b:6}, showlegend:false, hovermode:'closest',
       xaxis:{visible:false, fixedrange:true, range:xr}, yaxis:{visible:false, fixedrange:true, range:yr, scaleanchor:'x', scaleratio:1}},
      {displayModeBar:false, responsive:true}).then(() => {
        if (islandReady) return;
        islandReady = true;
        el.on('plotly_click', ev => { const k = ev.points[0].customdata; if (k !== undefined) chooseSample(k); });
      });
  }
  function samplesControls() {
    document.getElementById('sampChips').addEventListener('click', e => {
      const b = e.target.closest('button'); if (b) chooseSample(+b.dataset.k);
    });
    document.getElementById('sampAll').addEventListener('click', () => { st.a = null; draw(); });
    document.getElementById('sampNone').addEventListener('click', () => { st.a = new Set(); draw(); });
  }

  let started = false;
  async function start() {
    const p = SITE.params();
    if (p.s in SECTOR) st.s = p.s;
    if (p.d in {'22c':1, '26c':1, '26a':1}) st.d = p.d;
    st.o = p.o ?? null;
    st.m = p.m === 'raw' ? 'raw' : 'clusters';
    st.p = p.sp === 'even' || p.sp === 'odd' ? p.sp : 'all';
    st.a = p.a !== undefined ? new Set(p.a.split('.').filter(x => x !== '').map(Number)) : null;
    st.v = p.v === 'table' ? 'table' : 'plot';
    st.l = /^\d+$/.test(p.l ?? '') ? +p.l : 0;
    st.k = /^\d+$/.test(p.k ?? '') ? +p.k : 0;
    if (started) { if (D) draw(); return; }
    started = true;
    pick('sectorSeg', 's'); pick('datasetSeg', 'd'); pick('modeSeg', 'm'); pick('spinSeg', 'p'); samplesControls();
    document.getElementById('opClear').addEventListener('click', () => { st.o = null; st.lost = false; draw(); });
    tableControls();
    try { D = await SITE.json('data/spectrum/twist-spin.json'); }
    catch (err) { document.getElementById('specStatus').textContent = 'Could not load the spectrum data: ' + err.message; return; }
    await draw();
  }
  function tableControls() {
    document.getElementById('spinNav').addEventListener('click', e => {  // ‹ ›: the previous or next spin with entries
      const b = e.target.closest('button'); if (!b || b.disabled) return;
      const to = +b.dataset.step > 0 ? tableSpins.find(l => l > st.l) : tableSpins.findLast(l => l < st.l);
      if (to === undefined) return;
      st.l = to; st.o = null; st.lost = false; draw();
    });
    document.getElementById('spinIn').addEventListener('input', e => {
      const v = e.target.value; if (!/^\d+$/.test(v) || +v === st.l) return;
      st.l = +v; st.o = null; st.lost = false; draw();
    });
    document.getElementById('specTable').addEventListener('click', e => {  // a row: its details, without drawing again
      const tr = e.target.closest('tr[data-o]'); if (!tr) return;
      st.o = tr.dataset.o; st.lost = false;
      document.querySelectorAll('#specTable tr.sel').forEach(r => r.classList.remove('sel'));
      tr.classList.add('sel');
      save(); info();
    });
  }
  SITE.onShow('spectrum', start);
  if (!SITE.bundle) window.addEventListener('hashchange', start);
})();
