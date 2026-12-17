// Zonalyse — interface du site (recherche, étude, pré-commande). Aucun cookie, aucun traceur.
import * as Z from './zonalyse-core.js';

const CONF = Object.assign({ dataPath: 'data/', price: 19, contactEmail: null, unlockAll: false, examples: [] }, window.ZCONF || {});
const cache = new Map();

function getJSON(path) {
  if (!cache.has(path)) {
    cache.set(path, fetch(CONF.dataPath + path).then((r) => {
      if (!r.ok) throw new Error(`Données introuvables (${path})`);
      return r.json();
    }));
  }
  return cache.get(path);
}

export function norm(s) {
  return String(s || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
    .replace(/^st /, 'saint ').replace(/^ste /, 'sainte ').replace(/ st /g, ' saint ').replace(/ ste /g, ' sainte ');
}
const depOf = (code) => (code.startsWith('97') ? code.slice(0, 3) : code.slice(0, 2));

export async function searchCommunes(q, limit = 12) {
  const n = norm(q);
  if (n.length < 2) return [];
  let list;
  const numeric = /^[0-9]/.test(n) || /^2[ab][0-9]/.test(n);
  if (CONF.searchFile) {
    // index unique (démo) : une seule liste triée par population
    list = await getJSON(CONF.searchFile).catch(() => []);
    const k = n.replace(/\s/g, '').toUpperCase();
    const out = [];
    for (const r of list) {
      if (numeric ? r[0].startsWith(k) || (r[3] || '').startsWith(k) : (norm(r[1]).startsWith(n) || norm(r[1]).includes(' ' + n))) out.push(r);
      if (out.length >= limit) break;
    }
    return out;
  }
  if (numeric) {
    const key = n.slice(0, 2).toUpperCase();
    list = await getJSON(`s/n${key}.json`).catch(() => []);
    const k = n.replace(/\s/g, '').toUpperCase();
    return list.filter((r) => r[0].startsWith(k) || (r[3] || '').startsWith(k)).slice(0, limit);
  }
  list = await getJSON(`s/${n[0]}.json`).catch(() => []);
  const out = [];
  for (const r of list) {
    const nn = norm(r[1]);
    if (nn.startsWith(n) || nn.includes(' ' + n)) out.push(r);
    if (out.length >= limit) break;
  }
  return out;
}

// ------------------------------------------------------------------ formulaire de recherche
export async function initFinder(form, preset = {}, onChoose = null) {
  const sel = form.querySelector('select[name=metier]');
  const inp = form.querySelector('input[name=commune_q]');
  const hid = form.querySelector('input[name=commune]');
  const list = form.querySelector('.ac-list');
  const meta = await getJSON('meta.json');
  if (sel && sel.options.length <= 1) {
    const byCat = {};
    meta.trades.forEach((t) => (byCat[t.cat] = byCat[t.cat] || []).push(t));
    for (const [cat, label] of Object.entries(meta.cats)) {
      if (!byCat[cat]) continue;
      const og = document.createElement('optgroup');
      og.label = label;
      byCat[cat].sort((a, b) => a.nom.localeCompare(b.nom, 'fr')).forEach((t) => {
        const o = document.createElement('option');
        o.value = t.id;
        o.textContent = t.nom;
        og.appendChild(o);
      });
      sel.appendChild(og);
    }
  }
  if (preset.metier) sel.value = preset.metier;
  if (preset.commune && preset.communeLabel) {
    hid.value = preset.commune;
    inp.value = preset.communeLabel;
  }
  let items = [];
  let active = -1;
  let timer;
  const close = () => { list.hidden = true; inp.setAttribute('aria-expanded', 'false'); active = -1; };
  const choose = (r) => {
    hid.value = r[0];
    inp.value = `${Z.cleanName(r[1])} (${r[2]})`;
    close();
  };
  const render = () => {
    list.innerHTML = items.map((r, i) => `<li role="option" id="ac-${i}" aria-selected="${i === active}" data-i="${i}">${Z.esc(Z.cleanName(r[1]))} <small>${Z.esc(r[3] || r[2])} · ${Z.fmt(r[4])} hab.</small></li>`).join('');
    list.hidden = !items.length;
    inp.setAttribute('aria-expanded', String(!!items.length));
    if (active >= 0) inp.setAttribute('aria-activedescendant', `ac-${active}`);
  };
  inp.addEventListener('input', () => {
    hid.value = '';
    clearTimeout(timer);
    timer = setTimeout(async () => {
      items = await searchCommunes(inp.value);
      active = items.length ? 0 : -1;
      render();
    }, 120);
  });
  inp.addEventListener('keydown', (e) => {
    if (list.hidden) return;
    if (e.key === 'ArrowDown') { active = Math.min(items.length - 1, active + 1); render(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { active = Math.max(0, active - 1); render(); e.preventDefault(); }
    else if (e.key === 'Enter' && active >= 0) { choose(items[active]); e.preventDefault(); }
    else if (e.key === 'Escape') close();
  });
  list.addEventListener('mousedown', (e) => {
    const li = e.target.closest('li');
    if (li) { choose(items[+li.dataset.i]); e.preventDefault(); }
  });
  inp.addEventListener('blur', () => setTimeout(close, 150));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!hid.value && inp.value) {
      const r = await searchCommunes(inp.value, 1);
      if (r.length) choose(r[0]);
    }
    if (!sel.value) { sel.focus(); return; }
    if (!hid.value) { inp.focus(); return; }
    if (onChoose) onChoose(sel.value, hid.value);
    else location.href = `${CONF.root || ''}etude.html?metier=${encodeURIComponent(sel.value)}&commune=${encodeURIComponent(hid.value)}`;
  });
}

// ------------------------------------------------------------------ accès complet
async function sha256(txt) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function hasAccess(tradeId, code) {
  if (CONF.unlockAll) return true;
  if ((CONF.examples || []).some((x) => x[0] === tradeId && x[1] === code)) return true;
  const p = new URLSearchParams(location.search);
  const given = p.get('acces');
  try {
    if (given && (CONF.accessHashes || []).includes(await sha256(given.trim().toUpperCase()))) {
      localStorage.setItem('zonalyse_acces', given.trim().toUpperCase());
    }
    const kept = localStorage.getItem('zonalyse_acces');
    if (kept && (CONF.accessHashes || []).includes(await sha256(kept))) return true;
  } catch (e) { /* stockage indisponible */ }
  return false;
}

function preorderBox(s) {
  const subject = `Pré-commande étude Zonalyse : ${s.T.nom} – ${Z.cleanName(s.C.n)} (${s.C.c})`;
  const body = [
    'Bonjour,',
    '',
    `Je souhaite recevoir l'étude complète « ${s.T.nom} » pour ${Z.cleanName(s.C.n)} (${s.C.c}) au prix annoncé de ${CONF.price} €.`,
    "J'ai bien compris qu'aucun paiement n'est demandé aujourd'hui et que je pourrai ne pas donner suite.",
    '',
    'Mon projet (facultatif) :',
    '',
  ].join('\n');
  const mail = CONF.contactEmail
    ? `<a class="btn" href="mailto:${encodeURIComponent(CONF.contactEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}">Pré-commander par e-mail</a>`
    : '<p class="notice">Les pré-commandes ouvrent très prochainement.</p>';
  return `<div class="z-cta"><div class="box">
<span class="badge">Étude complète</span>
<h3>${Z.esc(s.T.nom)} ${Z.esc(Z.aName(Z.cleanName(s.C.n)))} : ${CONF.price} €</h3>
<ul>
<li>Offre détaillée et position face aux communes comparables</li>
<li>Demande : âges, revenus, naissances, saisonnalité, emplois</li>
<li>Concurrence indirecte et activités complémentaires</li>
<li>Classement des communes voisines où s'implanter</li>
<li>Carte de la concurrence et texte prêt pour votre business plan</li>
<li>Export PDF</li>
</ul>
${mail}
<p class="small">Phase de lancement : aucun paiement n'est demandé aujourd'hui. Nous vous écrirons à l'ouverture des paiements ; vous resterez libre de ne pas donner suite. <a href="${CONF.root || ''}confidentialite.html">Données personnelles</a> · <a href="${CONF.root || ''}exemple.html">Voir un exemple complet</a></p>
</div></div>`;
}

// ------------------------------------------------------------------ étude
async function loadPoints(dc, groups) {
  const points = {};
  if (CONF.pointsMode === 'merged') {
    const all = await getJSON(`p/${dc}.json`).catch(() => ({}));
    for (const g of groups) if (all[g]) points[g] = all[g];
    return points;
  }
  await Promise.all(groups.map((g) => getJSON(`p/${dc}/${g}.json`).then((v) => { points[g] = v; }).catch(() => {})));
  return points;
}

export async function renderStudyInto(root, tradeId, code) {
  root.innerHTML = '<p class="loading">Analyse en cours…</p>';
  const [meta, bench, benchCom] = await Promise.all([getJSON('meta.json'), getJSON('bench.json'), getJSON('bench_com.json')]);
  const T = meta.trades.find((t) => t.id === tradeId);
  if (!T) throw new Error('Métier inconnu.');
  const dc = depOf(code);
  const dep = await getJSON(`d/${dc}.json`);
  const full = await hasAccess(tradeId, code);
  const points = full ? await loadPoints(dc, [T.id, ...(T.ind || []), ...(T.cpl || [])]) : null;
  const s = Z.computeStudy({ meta, bench, benchCom, dep, points, code, tradeId });
  s.mapTiles = CONF.tiles !== false;
  const name = Z.cleanName(s.C.n);
  let html = Z.renderSnapshot(s);
  if (full) {
    html += `<div class="toolbar no-print">${CONF.noPrint ? '' : '<button class="btn alt" id="z-print">Imprimer ou enregistrer en PDF</button>'}<button class="btn ghost" id="z-copy">Copier le texte pour le business plan</button></div>`;
    html += Z.renderFull(s);
  } else {
    html += `<div class="z-locked"><div class="z-blur" aria-hidden="true">${Z.renderFull(s).split('<section class="z-sec z-map-sec">')[0]}</div>${preorderBox(s)}</div>`;
    html += Z.renderMethod(s);
  }
  root.innerHTML = html;
  const pr = root.querySelector('#z-print');
  if (pr) pr.onclick = () => { try { window.print(); } catch (e) { /* impression indisponible */ } };
  const cp = root.querySelector('#z-copy');
  if (cp) cp.onclick = async () => {
    const txt = [...root.querySelectorAll('#z-bp p')].map((x) => x.textContent).join('\n\n');
    try { await navigator.clipboard.writeText(txt); cp.textContent = 'Texte copié'; } catch (e) { cp.textContent = 'Copie impossible : sélectionnez le texte'; }
  };
  return { s, name, T };
}

export async function initStudy(root, finderForm) {
  const p = new URLSearchParams(location.search);
  const tradeId = p.get('metier');
  const code = p.get('commune');
  if (!tradeId || !code) {
    root.innerHTML = '<p class="z-p">Choisissez un métier et une commune pour lancer l’analyse.</p>';
    if (finderForm) initFinder(finderForm);
    return;
  }
  try {
    const { s, name, T } = await renderStudyInto(root, tradeId, code);
    document.title = `Ouvrir ${T.un} ${Z.aName(name)} : concurrence et potentiel | Zonalyse`;
    if (finderForm) initFinder(finderForm, { metier: tradeId, commune: code, communeLabel: `${name} (${s.C.dep})` });
  } catch (e) {
    root.innerHTML = `<div class="error">Impossible de produire l'analyse : ${Z.esc(e.message)}</div>`;
    if (finderForm) initFinder(finderForm);
  }
}
