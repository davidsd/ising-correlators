// Shared by every page. Data access: the site fetches its files by relative path; the one-file bundle
// carries the same files in an inline store (JSON as is, .bin as base64) and shows one page at a time.
window.SITE = (() => {
  const storeEl = document.getElementById('store');
  let store = null;
  const getStore = () => store || (store = JSON.parse(storeEl.textContent));
  const bundle = document.body.dataset.sitePage === 'bundle';
  const PAGES = 'index|plot|spectrum';  // the bundle's pages
  async function json(path) {
    if (storeEl) { const v = getStore()[path]; if (v === undefined) throw new Error('missing ' + path); return v; }
    const r = await fetch(path); if (!r.ok) throw new Error(path + ': HTTP ' + r.status); return r.json();
  }
  async function bin(path) {
    if (storeEl) {
      const s = getStore()[path]; if (s === undefined) throw new Error('missing ' + path);
      const raw = atob(s), bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      return new Float32Array(bytes.buffer);
    }
    const r = await fetch(path); if (!r.ok) throw new Error(path + ': HTTP ' + r.status);
    return new Float32Array(await r.arrayBuffer());
  }
  // Page state lives in the hash: plot.html#c=…&v=… on the site, #plot&c=…&v=… in the bundle (likewise spectrum).
  const hooks = {};
  function current() { return bundle ? ((location.hash.match(new RegExp('^#(' + PAGES + ')')) || [, 'index'])[1]) : document.body.dataset.sitePage; }
  function params() {
    const h = location.hash.replace(/^#/, '').replace(new RegExp('^(' + PAGES + ')&?'), '');
    return Object.fromEntries(new URLSearchParams(h));
  }
  function setParams(p) {
    const q = new URLSearchParams(p).toString();
    history.replaceState(null, '', (bundle ? '#' + current() + (q ? '&' + q : '') : (q ? '#' + q : location.pathname + location.search)));
  }
  function show() {
    const page = current();
    if (bundle) document.querySelectorAll('[data-page]').forEach(d => d.hidden = d.dataset.page !== page);
    document.querySelectorAll('nav [data-nav]').forEach(a => a.classList.toggle('current', a.dataset.nav === page && !a.classList.contains('brand')));
    (hooks[page] || []).forEach(f => f());
    if (bundle) {  // a link to an anchor (index.html#ref-chang becomes #index&ref-chang) scrolls to it, any other to the top
      const id = location.hash.slice(1).replace(new RegExp('^(' + PAGES + ')&?'), ''), el = /^[\w-]+$/.test(id) && document.getElementById(id);
      el ? el.scrollIntoView() : window.scrollTo(0, 0);
    }
  }
  if (bundle) {
    // links between the pages become hash changes
    document.addEventListener('click', e => {
      const a = e.target.closest('a[href]'); if (!a) return;
      const m = a.getAttribute('href').match(new RegExp('^(' + PAGES + ')\\.html(#.*)?$')); if (!m) return;
      e.preventDefault();
      location.hash = m[1] + (m[2] ? '&' + m[2].slice(1) : '');
    });
    window.addEventListener('hashchange', show);
  }
  function onShow(page, f) { (hooks[page] = hooks[page] || []).push(f); }
  // The references, shared by the pages: the landing page lists them (ol.refs), every page cites them as
  // [<a class="cite" href="index.html#ref-KEY">n</a>]; numbers follow this list, and hovering shows the reference.
  const REFS = [
    ['new', `C.-H. Chang, V. Dommes, R.S. Erramilli, P. Kravchuk, M.S. Mitchell, D. Poland and D. Simmons-Duffin, <i>Spectra and Correlators in the 3d Ising CFT</i>, [<a href="https://arxiv.org/abs/2612.29505"><code>2612.29505</code></a>].`],
    ['chang', `C.-H. Chang, V. Dommes, R.S. Erramilli, A. Homrich, P. Kravchuk, A. Liu et al., <i>Bootstrapping the 3d Ising stress tensor</i>, <a href="https://doi.org/10.1007/JHEP03(2025)136"><i>JHEP</i> <b>03</b> (2025) 136</a>, [<a href="https://arxiv.org/abs/2411.15300"><code>2411.15300</code></a>].`],
    ['blocks3d', `R.S. Erramilli, L.V. Iliesiu, P. Kravchuk, W. Landry, D. Poland and D. Simmons-Duffin, <i>blocks_3d: software for general 3d conformal blocks</i>, <a href="https://doi.org/10.1007/JHEP11(2021)006"><i>JHEP</i> <b>11</b> (2021) 006</a>, [<a href="https://arxiv.org/abs/2011.01959"><code>2011.01959</code></a>].`],
    ['ksd', `P. Kravchuk and D. Simmons-Duffin, <i>Counting Conformal Correlators</i>, <a href="https://doi.org/10.1007/JHEP02(2018)096"><i>JHEP</i> <b>02</b> (2018) 096</a>, [<a href="https://arxiv.org/abs/1612.08987"><code>1612.08987</code></a>].`],
    ['op', `H. Osborn and A.C. Petkou, <i>Implications of conformal invariance in field theories for general dimensions</i>, <a href="https://doi.org/10.1006/aphy.1994.1045"><i>Annals Phys.</i> <b>231</b> (1994) 311</a>, [<a href="https://arxiv.org/abs/hep-th/9307010"><code>hep-th/9307010</code></a>].`],
    ['rsz', `S. Rychkov, D. Simmons-Duffin and B. Zan, <i>Non-gaussianity of the critical 3d Ising model</i>, <a href="https://doi.org/10.21468/SciPostPhys.2.1.001"><i>SciPost Phys.</i> <b>2</b> (2017) 001</a>, [<a href="https://arxiv.org/abs/1612.02436"><code>1612.02436</code></a>].`],
    ['efm', `S. El-Showk and M.F. Paulos, <i>Bootstrapping Conformal Field Theories with the Extremal Functional Method</i>, <a href="https://doi.org/10.1103/PhysRevLett.111.241601"><i>Phys. Rev. Lett.</i> <b>111</b> (2013) 241601</a>, [<a href="https://arxiv.org/abs/1211.2810"><code>1211.2810</code></a>].`],
    ['hr', `M. Hogervorst and S. Rychkov, <i>Radial Coordinates for Conformal Blocks</i>, <a href="https://doi.org/10.1103/PhysRevD.87.106004"><i>Phys. Rev. D</i> <b>87</b> (2013) 106004</a>, [<a href="https://arxiv.org/abs/1303.1111"><code>1303.1111</code></a>].`],
    ['zenodo', `C.-H. Chang, V. Dommes, R. Erramilli, P. Kravchuk, M. Mitchell, D. Poland and D. Simmons-Duffin, <i>Extremal spectra of 3d Ising CFT from the Sigma-Epsilon-T system</i>, Zenodo (2026), <a href="https://doi.org/10.5281/zenodo.25297979">doi:10.5281/zenodo.25297979</a>.`],
  ];
  const refNum = Object.fromEntries(REFS.map(([k], i) => [k, i + 1]));
  const refKey = a => (a.getAttribute('href').match(/#ref-([\w-]+)$/) || [])[1];
  const cite = (...keys) => '[' + keys.map(k => `<a class="cite" href="index.html#ref-${k}">${refNum[k]}</a>`).join(', ') + ']';
  function refs() {
    document.querySelectorAll('ol.refs').forEach(ol => ol.innerHTML = REFS.map(([k, h]) => `<li id="ref-${k}">${h}</li>`).join(''));
    document.querySelectorAll('a.cite').forEach(a => { if (refNum[refKey(a)]) a.textContent = refNum[refKey(a)]; });
    const el = !bundle && /^#ref-[\w-]+$/.test(location.hash) && document.getElementById(location.hash.slice(1));
    if (el) el.scrollIntoView();  // the list did not exist when the browser looked for index.html#ref-…
  }
  function tip(e) {  // added on first hover or focus, so citations written later by the page scripts get one too
    const a = e.target.closest && e.target.closest('a.cite'); if (!a || a.querySelector('.tip') || !refNum[refKey(a)]) return;
    const s = document.createElement('span'); s.className = 'tip';
    s.innerHTML = REFS[refNum[refKey(a)] - 1][1].replace(/<\/?a\b[^>]*>/g, '');
    a.appendChild(s);
  }
  document.addEventListener('mouseover', tip); document.addEventListener('focusin', tip);
  window.addEventListener('DOMContentLoaded', () => { refs(); show(); });
  if (document.readyState !== 'loading') setTimeout(() => { refs(); show(); });
  return {json, bin, params, setParams, onShow, bundle, cite};
})();
