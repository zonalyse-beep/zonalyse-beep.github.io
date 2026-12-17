// Zonalyse — moteur d'analyse (fonctionne dans le navigateur et sous Node).
// Aucune dépendance. Toutes les données viennent des fichiers produits par
// pipeline/build_data.py (sources Insee, Licence Ouverte 2.0).

export const BASE_KEYS = ['pop', 'p0_3', 'p0_17', 'p65', 'log'];
const HIST_ALPHA = 'abcdefghijklmnopqrstuvwxyzA';
const IGN_TILES = 'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/png';

// ---------------------------------------------------------------- formats
const NF0 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const NF1 = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const fmt = (v) => (v == null || !isFinite(v) ? 'n.d.' : NF0.format(v));
export const fmt1 = (v) => (v == null || !isFinite(v) ? 'n.d.' : NF1.format(v));
export const pct = (v, d = 1) => (v == null || !isFinite(v) ? 'n.d.' : (d ? NF1 : NF0).format(v * 100) + ' %');
export const signedPct = (v) => (v == null || !isFinite(v) ? 'n.d.' : (v > 0 ? '+' : v < 0 ? '−' : '') + NF1.format(Math.abs(v * 100)) + ' %');
export const fmtKm = (km) => (km < 1 ? NF0.format(Math.round(km * 1000 / 50) * 50) + ' m' : NF1.format(km).replace(',0', '') + ' km');
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function densClass(d7) {
  return d7 === 1 ? 0 : d7 <= 4 ? 1 : 2;
}

// « à Rennes », « au Mans », « aux Sables-d'Olonne »
export function aName(n) {
  if (/^Le /.test(n)) return 'au ' + n.slice(3);
  if (/^Les /.test(n)) return 'aux ' + n.slice(4);
  return 'à ' + n;
}
// « de Rennes », « du Mans », « des Sables-d'Olonne », « d'Angers »
export function deName(n) {
  if (/^Le /.test(n)) return 'du ' + n.slice(3);
  if (/^Les /.test(n)) return 'des ' + n.slice(4);
  if (/^[AEIOUYÉÈÊÂÎÔŒ]/i.test(n)) return "d'" + n;
  return 'de ' + n;
}
export const DENS7_SG = {
  1: 'grand centre urbain', 2: 'centre urbain intermédiaire', 3: 'ceinture urbaine', 4: 'petite ville',
  5: 'bourg rural', 6: 'commune rurale à habitat dispersé', 7: 'commune rurale à habitat très dispersé',
};
export function cleanName(n) {
  return n.replace(/ Arrondissement$/, ' arrondissement');
}

function isFem(t) {
  return /^une /.test(t.un);
}
// nom au singulier ou au pluriel selon une valeur décimale (« 0,8 micro-crèche », « 2,5 micro-crèches »)
export function nounFor(v, t) {
  return v != null && Math.abs(v) < 2 ? t.sg : t.pl;
}
// « aucune boulangerie », « 1 boulangerie », « 12 boulangeries »
export function countPhrase(n, t) {
  if (!n) return (isFem(t) ? 'aucune ' : 'aucun ') + t.sg;
  if (n === 1) return '1 ' + t.sg;
  return fmt(n) + ' ' + t.pl;
}

export function decodeHist(ch) {
  if (!ch || ch === '-') return null;
  const i = HIST_ALPHA.indexOf(ch);
  if (i < 0) return null;
  const v = [Math.floor(i / 9), Math.floor(i / 3) % 3, i % 3];
  return v.map((x) => (x === 2 ? null : x === 1));
}

// Rang centile approximatif d'une valeur dans une distribution décrite par ses déciles.
export function pctRank(v, q, zero) {
  if (v == null || !q) return null;
  if (v <= 0) return Math.round(zero * 50);
  const pts = [[0, zero]];
  q.forEach((qq, i) => { if (qq > 0) pts.push([qq, (i + 1) / 10]); });
  if (v >= pts[pts.length - 1][0]) {
    const [qa, xa] = pts[pts.length - 1];
    return Math.min(99, Math.round((xa + (1 - xa) * (1 - qa / v)) * 100));
  }
  for (let k = 1; k < pts.length; k++) {
    if (v <= pts[k][0]) {
      const [q0, x0] = pts[k - 1];
      const [q1, x1] = pts[k];
      return Math.round((x0 + (x1 - x0) * ((v - q0) / (q1 - q0 || 1))) * 100);
    }
  }
  return 50;
}

export function distKm(a, b) {
  const R = 6371.0088;
  const toR = Math.PI / 180;
  const dLa = (b.la - a.la) * toR;
  const dLo = (b.lo - a.lo) * toR;
  const s = Math.sin(dLa / 2) ** 2 + Math.cos(a.la * toR) * Math.cos(b.la * toR) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

function refRatio(bm) {
  if (!bm) return null;
  return bm.q[4] > 0 ? bm.q[4] : bm.pool;
}

function tradeMetrics(meta, bench, x, ti) {
  const T = meta.trades[ti];
  const cls = densClass(x.d7);
  const R = T.r[cls];
  const ri = meta.class_radii[cls].indexOf(R);
  const bi = BASE_KEYS.indexOf(T.base);
  const row = x.b && x.b[ri];
  const BR = row ? row[bi] : null;
  const nCom = x.t[3 * ti];
  const nR = x.t[3 * ti + 1];
  const nearHm = x.t[3 * ti + 2];
  const bm = bench[T.id] && bench[T.id][String(x.d7)];
  const ref = refRatio(bm);
  const rho = BR > 0 ? (nR / BR) * 1e4 : null;
  const expected = BR > 0 && ref != null ? (BR * ref) / 1e4 : null;
  return {
    R, ri, cls, BR, popR: row ? row[0] : null, slR: row ? row[5] : null, nCom, nR,
    nearKm: nearHm >= 0 ? nearHm / 10 : null, bm, ref, rho, expected,
    gap: expected != null ? expected - nR : null,
    rank: rho != null && bm ? pctRank(rho, bm.q, bm.zero) : null,
  };
}

export function popBand(meta, pop) {
  const b = meta.pop_bands;
  let k = 0;
  for (let i = 1; i < b.length; i++) if (pop >= b[i]) k = i;
  return k;
}
export function bandLabel(meta, k) {
  const b = meta.pop_bands;
  const f = (v) => fmt(v);
  if (k === 0) return `de moins de ${f(b[1])} habitants`;
  if (k === b.length - 1) return `de ${f(b[k])} habitants ou plus`;
  return `de ${f(b[k])} à ${f(b[k + 1])} habitants`;
}

// Comparaison au niveau de la commune : communes de même densité et de même taille.
function communeMetrics(meta, benchCom, x, ti) {
  const T = meta.trades[ti];
  const bi = BASE_KEYS.indexOf(T.base);
  const base = x.bc ? x.bc[bi] : null;
  const band = popBand(meta, x.pop || 0);
  const tb = benchCom && benchCom[T.id];
  let bm = tb && tb[`${x.d7}_${band}`];
  let scope = 'dens';
  if (!bm && tb) { bm = tb[`_${band}`]; scope = 'band'; }
  const nCom = x.t[3 * ti];
  const expected = bm && base > 0 ? (base * (bm.ref ?? bm.pool)) / 1e4 : null;
  return { base, band, bm, scope, nCom, expected, gap: expected != null ? expected - nCom : null, any: bm ? bm.any : null };
}

function countWithin(points, c, km) {
  if (!points) return null;
  const [las, los] = points;
  const cosl = Math.cos((c.la * Math.PI) / 180);
  const dLa = km / 110.574;
  const lim2 = km * km;
  let n = 0;
  for (let i = 0; i < las.length; i++) {
    const la = las[i] / 1000;
    if (la < c.la - dLa || la > c.la + dLa) continue;
    const dy = (la - c.la) * 110.574;
    const dx = (los[i] / 1000 - c.lo) * 111.32 * cosl;
    if (dx * dx + dy * dy <= lim2) n++;
  }
  return n;
}

function label(meta, id) {
  const t = meta.trades.find((x) => x.id === id);
  return t ? t.pl : meta.aux[id] || id;
}

// ---------------------------------------------------------------- étude
export function computeStudy({ meta, bench, benchCom, dep, points, code, tradeId }) {
  const ti = meta.trades.findIndex((t) => t.id === tradeId);
  if (ti < 0) throw new Error('Métier inconnu : ' + tradeId);
  const T = meta.trades[ti];
  const C = dep.communes.find((c) => c.c === code);
  if (!C) throw new Error('Commune inconnue : ' + code);
  const D = dep.dep;
  const F = meta.france;
  const m = tradeMetrics(meta, bench, C, ti);
  const mc = communeMetrics(meta, benchCom, C, ti);
  const name = cleanName(C.n);

  // Demande
  const growth = C.p17 > 0 && C.pop > 0 ? Math.pow(C.pop / C.p17, 1 / 6) - 1 : null;
  const growthDep = D.pop17 > 0 ? Math.pow(D.pop / D.pop17, 1 / 6) - 1 : null;
  const growthFr = F.pop17 > 0 ? Math.pow(F.pop / F.pop17, 1 / 6) - 1 : null;
  const nai = C.nai || [];
  const avg = (a) => { const v = a.filter((x) => x != null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
  const birthsRecent = avg(nai.slice(7, 10));
  const birthsOld = avg(nai.slice(0, 3));
  const birthsTrend = birthsOld > 0 && birthsRecent != null ? birthsRecent / birthsOld - 1 : null;
  const ageTot = (C.age || []).reduce((s, x) => s + (x || 0), 0);
  const share65 = ageTot > 0 ? (C.age[5] + C.age[6]) / ageTot : null;
  const share0_14 = ageTot > 0 ? C.age[0] / ageTot : null;
  const frAgeTot = F.age ? F.age.reduce((s, x) => s + (x || 0), 0) : 0;
  const share65Fr = frAgeTot ? (F.age[5] + F.age[6]) / frAgeTot : null;
  const share0_14Fr = frAgeTot ? F.age[0] / frAgeTot : null;
  const secShare = C.dw > 0 && C.sec != null ? C.sec / C.dw : null;
  const vacShare = C.dw > 0 && C.vac != null ? C.vac / C.dw : null;
  const jobsRatio = C.pop > 0 && C.emp != null ? C.emp / C.pop : null;
  const density = C.sup > 0 ? C.pop / C.sup : null;

  // Densités pour 10 000 habitants
  const per10k = (n, p) => (p > 0 ? (n / p) * 1e4 : null);
  const ratioCom = per10k(m.nCom, C.pop);
  const ratioDep = per10k(D.n[ti], D.pop);
  const ratioFr = per10k(F.n[ti], F.pop);

  // Concurrence indirecte et complémentaire (à partir des points géolocalisés)
  const indirect = (T.ind || []).map((g) => ({ id: g, label: label(meta, g), n: countWithin(points && points[g], C, m.R) }));
  const complements = (T.cpl || []).map((g) => ({ id: g, label: label(meta, g), n: countWithin(points && points[g], C, m.R) }));

  // Historique de présence dans la commune
  const hist = decodeHist(C.h && C.h[ti]);

  // Communes voisines : où l'offre est-elle la plus en retrait par rapport aux communes comparables ?
  const pool = dep.communes.concat(dep.halo || []);
  const maxD = Math.max(12, Math.min(30, 2.5 * m.R));
  const neigh = [];
  for (const x of pool) {
    if (x.c === C.c || !(x.pop >= 500)) continue;
    const d = distKm(C, x);
    if (d > maxD) continue;
    const mx = communeMetrics(meta, benchCom, x, ti);
    if (mx.expected == null) continue;
    neigh.push({ c: x.c, n: cleanName(x.n), dep: x.dep, pop: x.pop, d, nCom: mx.nCom, expected: mx.expected, gap: mx.gap, any: mx.any, la: x.la, lo: x.lo });
  }
  neigh.sort((a, b) => b.gap - a.gap);

  // Niveau de concurrence
  let level, levelText;
  if (m.nR === 0) {
    level = 'aucune';
    levelText = 'Aucune concurrence directe dans le rayon';
  } else if (m.rank == null) {
    level = 'nd';
    levelText = 'Niveau de concurrence non calculable';
  } else if (m.rank < 33) {
    level = 'faible';
    levelText = 'Concurrence faible';
  } else if (m.rank <= 67) {
    level = 'moyenne';
    levelText = 'Concurrence dans la moyenne';
  } else {
    level = 'forte';
    levelText = 'Concurrence forte';
  }

  return {
    builtOn: meta.built, T, ti, C, name, D, F, meta, m, mc, level, levelText,
    bandLabel: bandLabel(meta, mc.band),
    densLabel: meta.dens7[String(C.d7)], baseLabel: meta.bases[T.base],
    growth, growthDep, growthFr, birthsRecent, birthsOld, birthsTrend, share65, share0_14, share65Fr, share0_14Fr,
    secShare, vacShare, jobsRatio, density, ratioCom, ratioDep, ratioFr, indirect, complements, hist,
    neighbours: neigh, maxD, points,
  };
}

// ---------------------------------------------------------------- textes
function inv(rho) {
  // « 1 pour X » à partir d'un ratio pour 10 000
  if (!rho || rho <= 0) return null;
  const v = 1e4 / rho;
  if (v >= 1000) return Math.round(v / 100) * 100;
  if (v >= 100) return Math.round(v / 10) * 10;
  return Math.round(v);
}
function cap(x) {
  return x.charAt(0).toUpperCase() + x.slice(1);
}
function compLabel(s) {
  // « petites villes de 5 000 à 10 000 habitants »
  return s.mc.scope === 'dens' ? `${s.densLabel} ${s.bandLabel}` : `communes ${s.bandLabel}`;
}
function densFem(d7) {
  return ![1, 2, 5].includes(d7);
}
function compPronoun(s) {
  // « d'entre eux » (centres urbains, bourgs ruraux) ou « d'entre elles » (villes, ceintures, communes)
  return s.mc.scope === 'dens' && [1, 2, 5].includes(s.C.d7) ? "d'entre eux" : "d'entre elles";
}

export function keyFindings(s) {
  const { T, m, mc, C, name } = s;
  const out = [];
  out.push(`${cap(aName(name))}, on compte ${countPhrase(m.nCom, T)} (Insee, BPE 2025) et ${countPhrase(m.nR, T)} dans un rayon de ${fmtKm(m.R)} autour du centre.`);
  if (m.rho != null && m.nR > 0 && m.rank != null) {
    const pos = m.rank >= 50
      ? `plus élevée que dans ${m.rank} % des ${s.densLabel}`
      : `plus faible que dans ${100 - m.rank} % des ${s.densLabel}`;
    out.push(`Dans ce rayon : 1 ${T.sg} pour ${fmt(inv(m.rho))} ${s.baseLabel.label}, une densité ${pos} de France (même rayon).`);
  } else if (m.nR === 0 && m.bm) {
    out.push(`Aucun établissement dans ce rayon, comme dans ${pct(m.bm.zero, 0)} des ${s.densLabel}.${m.nearKm != null ? ` Le plus proche est à ${fmtKm(m.nearKm)} à vol d'oiseau.` : ''}`);
  }
  if (mc.expected != null && mc.bm) {
    const any = mc.any != null ? ` ; ${pct(mc.any, 0)} ${compPronoun(s)} en ont au moins ${isFem(T) ? 'une' : 'un'}` : '';
    out.push(`Parmi les ${compLabel(s)}, le repère est d'environ ${fmt1(mc.expected)} ${nounFor(mc.expected, T)} pour une population comme celle ${deName(name)}${any}. ${cap(name)} en compte ${fmt(mc.nCom)}.`);
  }
  if (s.growth != null) {
    out.push(`Population : ${fmt(C.pop)} habitants en 2023, ${signedPct(s.growth)} par an depuis 2017 (France : ${signedPct(s.growthFr)}).`);
  }
  const top = s.neighbours.filter((n) => n.gap >= 0.8).slice(0, 3);
  if (top.length) out.push(`Communes voisines où l'offre est la plus en retrait : ${top.map((n) => `${n.n} (${fmtKm(n.d)})`).join(', ')}.`);
  return out;
}

export function businessPlanText(s) {
  const { T, m, mc, C, D, F, name } = s;
  const p = [];
  p.push(
    `${cap(name)} (${D.name}, ${D.code}) compte ${fmt(C.pop)} habitants au recensement de 2023` +
      (s.growth != null ? `, soit une évolution annuelle moyenne de ${signedPct(s.growth)} depuis 2017 (département : ${signedPct(s.growthDep)} ; France : ${signedPct(s.growthFr)})` : '') +
      `. La commune appartient à la catégorie des ${s.densLabel} de la grille communale de densité de l'Insee.` +
      (m.popR ? ` Dans un rayon de ${fmtKm(m.R)} autour de son centre, on dénombre environ ${fmt(m.popR)} habitants (données carroyées Filosofi 2021).` : '') +
      (C.med ? ` Le niveau de vie médian des habitants de la commune s'élève à ${fmt(C.med)} € par an en 2023, contre ${fmt(D.med)} € dans le département et ${fmt(F.med)} € en France métropolitaine.` : '')
  );
  let off = `Selon la Base permanente des équipements 2025 de l'Insee, la commune compte ${countPhrase(m.nCom, T)} et ${m.nR === 1 ? 'un établissement est implanté' : m.nR === 0 ? "aucun établissement n'est implanté" : `${fmt(m.nR)} établissements sont implantés`} dans un rayon de ${fmtKm(m.R)} autour du centre.`;
  if (m.rho != null && m.nR > 0) {
    off += ` Cela représente 1 ${T.sg} pour ${fmt(inv(m.rho))} ${s.baseLabel.label} dans ce rayon`;
    if (m.ref) off += `, contre 1 pour ${fmt(inv(m.ref))} en valeur médiane dans les ${s.densLabel} ${densFem(C.d7) ? 'analysées' : 'analysés'} avec le même rayon`;
    off += '.';
  }
  const ind = s.indirect.filter((x) => x.n);
  if (ind.length) off += ` À cette offre directe s'ajoute une concurrence indirecte : ${ind.map((x) => `${fmt(x.n)} ${x.label}`).join(', ')} dans le même rayon.`;
  p.push(off);
  if (mc.expected != null) {
    p.push(
      `Parmi les ${compLabel(s)}, le repère est d'environ ${fmt1(mc.expected)} ${nounFor(mc.expected, T)} pour une population équivalente, contre ${fmt(mc.nCom)} ${aName(name)}. ` +
        `Ces repères statistiques ne tiennent compte ni de la qualité des emplacements, ni des flux de passage, ni du positionnement des concurrents : ils doivent être complétés par une observation de terrain et une étude des loyers commerciaux.`
    );
  }
  return p;
}

// ---------------------------------------------------------------- rendu HTML
function row(label, value, note) {
  return `<tr><th scope="row">${label}</th><td>${value}</td>${note != null ? `<td class="note">${note}</td>` : '<td></td>'}</tr>`;
}

export function renderSnapshot(s) {
  const { T, m, mc, C, name } = s;
  const lv = { aucune: 'lv-none', faible: 'lv-low', moyenne: 'lv-mid', forte: 'lv-high', nd: 'lv-mid' }[s.level];
  const kf = keyFindings(s).map((x) => `<li>${esc(x)}</li>`).join('');
  return `
<section class="z-head">
  <p class="z-kicker">Étude de marché locale · données Insee 2025</p>
  <h1>Ouvrir ${esc(T.un)} ${esc(aName(name))} <span class="z-dep">(${esc(C.dep)})</span></h1>
  <p class="z-sub">${esc(cap(DENS7_SG[C.d7] || ''))} · ${fmt(C.pop)} habitants · rayon d'analyse ${fmtKm(m.R)}</p>
</section>
<section class="z-verdict ${lv}">
  <div class="z-level">${esc(s.levelText)}</div>
  <div class="z-kpis">
    <div><b>${fmt(m.nCom)}</b><span>dans la commune</span></div>
    <div><b>${fmt(m.nR)}</b><span>à moins de ${fmtKm(m.R)}</span></div>
    <div><b>${m.rho != null && m.nR > 0 ? fmt(inv(m.rho)) : '–'}</b><span>${esc(s.baseLabel.label)} par ${esc(T.sg)} dans le rayon</span></div>
    <div><b>${mc.expected != null ? fmt1(mc.expected) : '–'}</b><span>repère des communes comparables</span></div>
  </div>
</section>
<section class="z-find"><h2>À retenir</h2><ul>${kf}</ul></section>`;
}

export function renderSections(s) {
  const { T, m, mc, C, D, F, name } = s;
  const parts = {};
  const histTxt = s.hist
    ? ['2015', '2020', '2025'].map((y, i) => `${y} : ${s.hist[i] == null ? 'n.d.' : s.hist[i] ? 'oui' : 'non'}`).join(' · ')
    : null;
  parts.offre = (`
<section class="z-sec"><h2>L'offre existante</h2>
<table class="z-tab"><tbody>
${row(`${cap(T.pl)} dans la commune`, fmt(m.nCom), `soit ${fmt1(s.ratioCom)} pour 10 000 habitants`)}
${row(`À moins de ${fmtKm(m.R)} du centre`, fmt(m.nR), m.rho != null ? `${fmt1(m.rho)} pour 10 000 ${esc(s.baseLabel.label)}` : '')}
${row('Établissement le plus proche du centre', m.nearKm == null ? 'n.d.' : m.nearKm < 0.05 ? 'au centre' : fmtKm(m.nearKm), "à vol d'oiseau, position arrondie à 100 m")}
${mc.bm ? row(`Repère des ${esc(compLabel(s))}`, fmt1(mc.expected), `pour une population équivalente · ${pct(mc.any, 0)} en ont au moins ${isFem(T) ? 'une' : 'un'} · ${fmt(mc.bm.n)} communes`) : ''}
${row(`Département (${esc(D.name)})`, fmt(D.n[s.ti]), `${fmt1(s.ratioDep)} pour 10 000 habitants`)}
${row('France', fmt(F.n[s.ti]), `${fmt1(s.ratioFr)} pour 10 000 habitants`)}
${histTxt ? row('Présence dans la commune', histTxt, 'comparaisons dans le temps à interpréter avec prudence (Insee)') : ''}
</tbody></table>
${m.bm ? `<p class="z-p">Repère de densité dans le rayon : parmi les ${fmt(m.bm.n)} ${esc(s.densLabel)} ${densFem(C.d7) ? 'analysées' : 'analysés'} avec un rayon de ${fmtKm(m.R)}, ${m.bm.q[4] > 0 ? `la densité médiane est de 1 ${esc(T.sg)} pour ${fmt(inv(m.bm.q[4]))} ${esc(s.baseLabel.label)}${m.bm.q[6] > 0 ? ` ; elle dépasse 1 pour ${fmt(inv(m.bm.q[6]))} dans 30 % ${densFem(C.d7) ? "d'entre elles" : "d'entre eux"}` : ''}` : `plus de la moitié n'en comptent ${isFem(T) ? 'aucune' : 'aucun'} dans ce rayon`}. ${m.rank != null && m.nR > 0 ? `La zone étudiée se situe au ${m.rank}<sup>e</sup> centile (0 = la moins équipée, 100 = la plus équipée).` : ''}${m.expected != null ? ` À densité médiane, le rayon compterait environ ${fmt1(m.expected)} ${esc(nounFor(m.expected, T))} (observé : ${fmt(m.nR)}).` : ''}</p>` : ''}
</section>`);

  parts.demande = (`
<section class="z-sec"><h2>La demande locale</h2>
<table class="z-tab"><tbody>
${row('Population 2023', fmt(C.pop), s.growth != null ? `${signedPct(s.growth)} par an depuis 2017 (France : ${signedPct(s.growthFr)})` : '')}
${m.popR ? row(`Habitants à moins de ${fmtKm(m.R)}`, fmt(m.popR), 'Filosofi 2021, carreaux de 200 m') : ''}
${T.base !== 'pop' && m.BR != null ? row(`${cap(s.baseLabel.label)} à moins de ${fmtKm(m.R)}`, fmt(m.BR), 'base de calcul pour ce métier') : ''}
${row('Densité de population', s.density != null ? fmt(s.density) + ' hab./km²' : 'n.d.', esc(DENS7_SG[C.d7] || ''))}
${row('Part des 65 ans ou plus', pct(s.share65), `France : ${pct(s.share65Fr)}`)}
${row('Part des moins de 15 ans', pct(s.share0_14), `France : ${pct(s.share0_14Fr)}`)}
${row('Naissances par an (2023-2025)', s.birthsRecent != null ? fmt(s.birthsRecent) : 'n.d.', s.birthsTrend != null ? `${signedPct(s.birthsTrend)} par rapport à 2016-2018` : '')}
${row('Niveau de vie médian 2023', C.med ? fmt(C.med) + ' €' : 'non diffusé', `département : ${fmt(D.med)} € · France métro. : ${fmt(F.med)} €`)}
${m.slR ? row(`Niveau de vie moyen à moins de ${fmtKm(m.R)}`, fmt(m.slR) + ' €', `moyenne France métro. (Filosofi 2021) : ${fmt(s.meta.grid_mean_sl)} €`) : ''}
${row('Taux de pauvreté 2023', C.pr != null ? fmt1(C.pr) + ' %' : 'non diffusé', `département : ${fmt1(D.pr)} % · France métro. : ${fmt1(F.pr)} %`)}
${row('Résidences secondaires', pct(s.secShare), 'part des logements : indicateur de fréquentation saisonnière')}
${row('Logements vacants', pct(s.vacShare), '')}
${row('Emplois salariés dans la commune', fmt(C.emp), s.jobsRatio != null ? `${fmt(s.jobsRatio * 100)} pour 100 habitants : ${s.jobsRatio > 0.6 ? "pôle d'emploi, population de jour élevée" : s.jobsRatio < 0.25 ? 'commune plutôt résidentielle' : 'profil mixte'}` : '')}
</tbody></table></section>`);

  if (s.indirect.length || s.complements.length) {
    parts.indirect = (`
<section class="z-sec"><h2>Concurrence indirecte et activités complémentaires</h2>
<table class="z-tab"><tbody>
${s.indirect.map((x) => row(cap(esc(x.label)), x.n == null ? 'n.d.' : fmt(x.n), `concurrence indirecte à moins de ${fmtKm(m.R)}`)).join('')}
${s.complements.map((x) => row(cap(esc(x.label)), x.n == null ? 'n.d.' : fmt(x.n), `activité complémentaire (prescripteurs, flux) à moins de ${fmtKm(m.R)}`)).join('')}
</tbody></table></section>`);
  }

  const nb = s.neighbours.slice(0, 8);
  parts.voisins = (`
<section class="z-sec"><h2>Où s'implanter autour ${esc(deName(name))} ?</h2>
<p class="z-p">Communes de 500 habitants ou plus à moins de ${fmtKm(s.maxD)}, classées selon l'écart entre leur nombre d'établissements et le repère des communes de même densité et de même taille.</p>
${nb.length ? `<table class="z-tab z-rank"><thead><tr><th>Commune</th><th>Distance</th><th>Habitants</th><th>Établissements</th><th>Repère des comparables</th><th>Écart</th><th>Comparables équipées</th></tr></thead><tbody>
${nb.map((x) => `<tr><td>${esc(x.n)} <span class="z-dep">(${esc(x.dep)})</span></td><td>${fmtKm(x.d)}</td><td>${fmt(x.pop)}</td><td>${fmt(x.nCom)}</td><td>${fmt1(x.expected)}</td><td class="${x.gap >= 0.5 ? 'pos' : x.gap <= -0.5 ? 'neg' : ''}">${x.gap > 0 ? '+' : ''}${fmt1(x.gap)}</td><td>${pct(x.any, 0)}</td></tr>`).join('')}
</tbody></table><p class="z-note">Écart positif : la commune compte moins d'établissements que le repère des communes comparables (offre en retrait). Écart négatif : offre déjà supérieure au repère. « Comparables équipées » : part des communes comparables qui comptent au moins un établissement.</p>` : '<p class="z-p">Aucune commune voisine de 500 habitants ou plus dans ce périmètre.</p>'}
</section>`);

  parts.carte = (`
<section class="z-sec z-map-sec"><h2>Carte de la concurrence</h2>
${renderMap(s)}
<p class="z-note">Positions arrondies à environ 100 m. Cercle : rayon d'analyse de ${fmtKm(m.R)}. Les établissements non géolocalisés par l'Insee sont comptés dans leur commune mais n'apparaissent pas sur la carte.${s.mapTiles !== false ? ' Fond de carte : © IGN – Plan IGN (Géoplateforme).' : ''}</p>
</section>`);

  parts.bp = (`
<section class="z-sec"><h2>Texte prêt à intégrer à votre business plan</h2>
<div class="z-bp" id="z-bp">${businessPlanText(s).map((x) => `<p>${esc(x)}</p>`).join('')}
<p class="z-src">Sources : Insee, Base permanente des équipements 2025 ; Recensement de la population 2023 ; Filosofi 2021 (données carroyées) et 2023 ; Base du comparateur de territoires. Traitement : Zonalyse, ${esc(s.builtOn)}.</p></div>
</section>`);

  const notes = [];
  if (T.note) notes.push(T.note);
  notes.push("Les données décrivent l'offre recensée par l'Insee à une date donnée : des ouvertures ou fermetures récentes peuvent ne pas y figurer. Vérifiez sur le terrain.");
  notes.push("Le rayon d'analyse est une hypothèse de zone de chalandise selon le type de commune ; il ne remplace pas l'analyse des flux, du stationnement et de la visibilité du local.");
  if (C.pop >= 50000) notes.push("Dans une grande ville, l'analyse autour du centre ne reflète pas tous les quartiers : la concurrence peut être très différente à quelques rues près.");
  notes.push("Ce rapport est un outil d'aide à la décision fondé sur la statistique publique. Il ne constitue ni un conseil en investissement ni une garantie de chiffre d'affaires.");
  parts.vigilance = (`<section class="z-sec"><h2>Points de vigilance</h2><ul class="z-list">${notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul></section>`);

  parts.methode = renderMethod(s);
  return parts;
}

export function renderFull(s) {
  return Object.values(renderSections(s)).join('\n');
}

export function renderMethod(s) {
  const src = s.meta.sources.map((x) => `<li><a href="${esc(x.url)}" rel="noopener">${esc(x.label)}</a></li>`).join('');
  return `<section class="z-sec z-method"><h2>Méthode et sources</h2>
<p class="z-p">Les établissements proviennent de la Base permanente des équipements (BPE) 2025 de l'Insee, qui recense notamment les commerces, services et professionnels de santé à partir du répertoire Sirene et de sources administratives. Le centre de la commune est la mairie (ou, à défaut, le centre des équipements). Le rayon d'analyse dépend du métier et du type de commune (grille communale de densité de l'Insee à 7 niveaux). La population dans le rayon est calculée à partir des carreaux de 200 m de Filosofi 2021. Les repères comparent la zone à toutes les communes françaises de même niveau de densité, analysées avec le même rayon. Données publiées sous Licence Ouverte 2.0 ; les traitements et les indicateurs sont ceux de Zonalyse et n'engagent pas l'Insee.</p>
<ul class="z-list">${src}</ul></section>`;
}

// ---------------------------------------------------------------- carte (SVG + tuiles IGN)
function lon2x(lon, z) { return ((lon + 180) / 360) * 256 * 2 ** z; }
function lat2y(lat, z) {
  const r = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 256 * 2 ** z;
}

export function renderMap(s, opts = {}) {
  const { C, m, T } = s;
  const W = opts.width || 640;
  const H = opts.height || 480;
  const extentKm = m.R * 1.35;
  // zoom tel que le diamètre 2*extent tienne dans la hauteur
  const mPerPxAt0 = (156543.03392 * Math.cos((C.la * Math.PI) / 180));
  let z = Math.floor(Math.log2((mPerPxAt0 * H) / (2 * extentKm * 1000)));
  z = Math.max(5, Math.min(17, z));
  const cx = lon2x(C.lo, z);
  const cy = lat2y(C.la, z);
  const x0 = cx - W / 2;
  const y0 = cy - H / 2;
  const tiles = [];
  if (opts.tiles !== false && s.mapTiles !== false) {
    for (let tx = Math.floor(x0 / 256); tx <= Math.floor((x0 + W) / 256); tx++) {
      for (let ty = Math.floor(y0 / 256); ty <= Math.floor((y0 + H) / 256); ty++) {
        tiles.push(`<image href="${IGN_TILES}&amp;TILEMATRIX=${z}&amp;TILEROW=${ty}&amp;TILECOL=${tx}" x="${(tx * 256 - x0).toFixed(1)}" y="${(ty * 256 - y0).toFixed(1)}" width="256" height="256" opacity="0.55"/>`);
      }
    }
  }
  const mpp = mPerPxAt0 / 2 ** z;
  const rPx = (m.R * 1000) / mpp;
  const proj = (la, lo) => [lon2x(lo, z) - x0, lat2y(la, z) - y0];
  const dots = [];
  const drawGroup = (g, cls) => {
    const p = s.points && s.points[g];
    if (!p) return 0;
    let n = 0;
    for (let i = 0; i < p[0].length; i++) {
      const [x, y] = proj(p[0][i] / 1000, p[1][i] / 1000);
      if (x < -5 || y < -5 || x > W + 5 || y > H + 5) continue;
      dots.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${cls === 'd' ? 4.2 : 3.2}" class="mp-${cls}"/>`);
      n++;
    }
    return n;
  };
  (T.ind || []).forEach((g) => drawGroup(g, 'i'));
  drawGroup(T.id, 'd');
  const labels = s.neighbours
    .filter((x) => x.gap >= 0.8)
    .slice(0, 5)
    .map((x) => {
      const [px, py] = proj(x.la, x.lo);
      if (px < 10 || py < 10 || px > W - 10 || py > H - 10) return '';
      return `<g class="mp-nb"><rect x="${(px - 4).toFixed(1)}" y="${(py - 4).toFixed(1)}" width="8" height="8"/><text x="${(px + 7).toFixed(1)}" y="${(py + 4).toFixed(1)}">${esc(x.n)}</text></g>`;
    })
    .join('');
  const sbKm = niceScale(extentKm / 2.5);
  const sbPx = (sbKm * 1000) / mpp;
  return `<svg class="z-map" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Carte des ${esc(T.pl)} autour ${esc(deName(s.name))}">
<rect width="${W}" height="${H}" class="mp-bg"/>
${tiles.join('')}
<circle cx="${W / 2}" cy="${H / 2}" r="${rPx.toFixed(1)}" class="mp-r"/>
${dots.join('')}
${labels}
<g class="mp-c"><circle cx="${W / 2}" cy="${H / 2}" r="7"/><circle cx="${W / 2}" cy="${H / 2}" r="2.5" class="mp-c2"/></g>
<g class="mp-leg" transform="translate(12,${H - 58})"><rect width="${Math.max(210, sbPx + 24)}" height="48" rx="6"/>
<circle cx="14" cy="14" r="4.2" class="mp-d"/><text x="24" y="18">${esc(cap(T.pl))}</text>
${(T.ind || []).length ? `<circle cx="14" cy="32" r="3.2" class="mp-i"/><text x="24" y="36">Concurrence indirecte</text>` : ''}
</g>
<g class="mp-sb" transform="translate(${W - sbPx - 20},${H - 22})"><line x1="0" y1="0" x2="${sbPx.toFixed(1)}" y2="0"/><text x="${(sbPx / 2).toFixed(1)}" y="-6">${fmtKm(sbKm)}</text></g>
</svg>`;
}

function niceScale(km) {
  const steps = [0.1, 0.2, 0.25, 0.5, 1, 2, 2.5, 5, 10, 20, 25, 50];
  let best = steps[0];
  for (const s of steps) if (s <= km) best = s;
  return best;
}
