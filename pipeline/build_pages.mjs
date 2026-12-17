// Génère toutes les pages HTML statiques de Zonalyse.
// Usage : node build_pages.mjs [--site <dossier de sortie>] [--data <dossier des données>]
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import crypto from 'node:crypto';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const SITE = path.resolve(opt('--site', path.join(ROOT, 'site')));
const DATA = path.resolve(opt('--data', path.join(SITE, 'data')));
const ASSETS_SRC = path.join(ROOT, 'site', 'assets');
const conf = JSON.parse(fs.readFileSync(path.join(here, 'site_config.json'), 'utf8'));
const Z = await import(url.pathToFileURL(path.join(ASSETS_SRC, 'zonalyse-core.js')).href);

const rd = (p) => JSON.parse(fs.readFileSync(path.join(DATA, p), 'utf8'));
const meta = rd('meta.json');
const bench = rd('bench.json');
const benchCom = rd('bench_com.json');
const esc = Z.esc;
const YEAR = new Date().getFullYear();
const written = [];

function write(rel, html) {
  const f = path.join(SITE, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, html);
  written.push(rel);
}
const slug = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const depOf = (code) => (code.startsWith('97') ? code.slice(0, 3) : code.slice(0, 2));
const cityPath = (c) => `villes/${slug(Z.cleanName(c.n))}-${c.c}.html`;
const tradePath = (t) => `metiers/${t.id}.html`;
const ouvrirPath = (t, c) => `ouvrir/${t.id}/${slug(Z.cleanName(c.n))}-${c.c}.html`;
const etudeHref = (rootRel, tid, code) => `${rootRel}etude.html?metier=${tid}&commune=${code}`;

// ------------------------------------------------------------------ gabarit
const LOGO = `<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="14" fill="none" stroke="#1f5f99" stroke-width="2.5" stroke-dasharray="4 3"/><circle cx="16" cy="16" r="8" fill="#123c69"/><circle cx="16" cy="16" r="3" fill="#e4572e"/></svg>`;

function layout({ rel, title, description, body, canonical, scripts = '', noindex = false, head = '' }) {
  const r = '../'.repeat(rel.split('/').length - 1);
  const canon = conf.baseUrl && canonical !== false ? `<link rel="canonical" href="${conf.baseUrl}${(canonical || rel).replace(/index\.html$/, '')}">` : '';
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${noindex ? '<meta name="robots" content="noindex">' : ''}
${canon}
<link rel="icon" href="${r}assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="${r}assets/style.css">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="website">
${head}
</head>
<body>
<header class="site-head"><div class="wrap">
<a class="logo" href="${r}index.html">${LOGO}Zonalyse</a>
<nav class="nav" aria-label="Navigation principale">
<a href="${r}index.html#etude">Lancer une étude</a>
<a href="${r}exemple.html">Exemple</a>
<a href="${r}metiers/index.html">Métiers</a>
<a href="${r}tarifs.html">Tarifs</a>
<a href="${r}pro.html">Professionnels</a>
<a href="${r}methodologie.html">Méthode</a>
</nav></div></header>
<main>
${body}
</main>
<footer class="site-foot"><div class="wrap cols">
<div><strong>Zonalyse</strong><br>Études de marché locales instantanées pour créer ou reprendre un commerce.<br>Données : Insee (Licence Ouverte 2.0), fond de carte © IGN.</div>
<div><a href="${r}methodologie.html">Méthode et sources</a><br><a href="${r}tarifs.html">Tarifs</a><br><a href="${r}pro.html">Offre professionnels</a></div>
<div><a href="${r}mentions-legales.html">Mentions légales</a><br><a href="${r}confidentialite.html">Données personnelles</a>${conf.contactEmail ? `<br><a href="mailto:${esc(conf.contactEmail)}">Contact</a>` : ''}</div>
<div>© ${YEAR} Zonalyse</div>
</div></footer>
${scripts}
</body>
</html>`;
}

function zconf(rootRel, extra = {}) {
  const codes = (() => {
    try {
      const hf = path.resolve(here, conf.accessHashesFile || 'access_hashes.json');
      if (fs.existsSync(hf)) return JSON.parse(fs.readFileSync(hf, 'utf8'));
      const f = path.resolve(here, conf.accessCodesFile);
      return JSON.parse(fs.readFileSync(f, 'utf8')).codes.map((c) => crypto.createHash('sha256').update(c.code.toUpperCase()).digest('hex'));
    } catch (e) { return []; }
  })();
  const o = Object.assign({ root: rootRel, dataPath: rootRel + 'data/', price: conf.price, contactEmail: conf.contactEmail, examples: conf.examples, accessHashes: codes }, extra);
  return `<script>window.ZCONF=${JSON.stringify(o)};</script>`;
}

function finderForm(id = 'finder') {
  return `<form class="finder" id="${id}" autocomplete="off">
<div><label for="${id}-m">Votre activité</label><select id="${id}-m" name="metier" required><option value="">Choisir un métier…</option></select></div>
<div class="ac"><label for="${id}-c">Commune envisagée</label><input id="${id}-c" name="commune_q" type="text" placeholder="Nom ou code postal" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${id}-l" required><input type="hidden" name="commune"><ul class="ac-list" id="${id}-l" role="listbox" hidden></ul></div>
<div><button class="btn" type="submit">Analyser</button></div>
</form>`;
}

// ------------------------------------------------------------------ données
const deps = Object.keys(meta.deps);
const depData = {};
for (const d of deps) depData[d] = rd(`d/${d}.json`);
const allCommunes = deps.flatMap((d) => depData[d].communes);
const byCode = new Map(allCommunes.map((c) => [c.c, c]));
const loadPoints = (dc, groups) => {
  const pts = {};
  for (const g of groups) {
    const f = path.join(DATA, 'p', dc, g + '.json');
    if (fs.existsSync(f)) pts[g] = JSON.parse(fs.readFileSync(f, 'utf8'));
  }
  return pts;
};
function study(code, tid, withPoints = false) {
  const dc = depOf(code);
  const T = meta.trades.find((t) => t.id === tid);
  const points = withPoints ? loadPoints(dc, [tid, ...(T.ind || []), ...(T.cpl || [])]) : null;
  return Z.computeStudy({ meta, bench, benchCom, dep: depData[dc], points, code, tradeId: tid });
}
const cities = allCommunes.filter((c) => c.pop >= conf.seoMinPopCity).sort((a, b) => b.pop - a.pop);
const bigCities = cities.filter((c) => c.pop >= conf.seoMinPopTrade);
const lvClass = { aucune: 'lv-none', faible: 'lv-low', moyenne: 'lv-mid', forte: 'lv-high', nd: '' };
const lvShort = { aucune: 'Aucune', faible: 'Faible', moyenne: 'Moyenne', forte: 'Forte', nd: 'n.d.' };
const ouvrirSet = new Set();
for (const c of bigCities) for (const tid of conf.seoTrades) ouvrirSet.add(`${tid}|${c.c}`);

// ------------------------------------------------------------------ copie des fichiers statiques
fs.mkdirSync(path.join(SITE, 'assets'), { recursive: true });
if (path.resolve(path.join(SITE, 'assets')) !== path.resolve(ASSETS_SRC)) {
  for (const f of fs.readdirSync(ASSETS_SRC)) fs.copyFileSync(path.join(ASSETS_SRC, f), path.join(SITE, 'assets', f));
}
fs.writeFileSync(path.join(SITE, 'assets', 'favicon.svg'), LOGO.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '));

// ------------------------------------------------------------------ accueil
const nTrades = meta.trades.length;
const nCommunes = allCommunes.length;
const exampleLinks = conf.examples.map(([tid, code]) => {
  const t = meta.trades.find((x) => x.id === tid);
  const c = byCode.get(code);
  return `<li><a href="etude.html?metier=${tid}&commune=${code}">${esc(t.nom)} ${esc(Z.aName(Z.cleanName(c.n)))}</a></li>`;
}).join('');
write('index.html', layout({
  rel: 'index.html',
  title: 'Zonalyse : étude de marché locale instantanée pour ouvrir un commerce',
  description: `Concurrence, population, revenus et communes voisines où l'offre manque : ${nTrades} métiers analysés dans ${Z.fmt(nCommunes)} communes à partir des données de l'Insee. Aperçu gratuit.`,
  body: `<section class="hero wrap" id="etude">
<h1>Avant de signer le bail, mesurez la concurrence et la demande autour de votre future adresse</h1>
<p class="lead">Zonalyse analyse en quelques secondes ${nTrades} métiers dans les ${Z.fmt(nCommunes)} communes de France à partir des données publiques de l'Insee : concurrents dans votre zone, densité comparée aux communes similaires, population, revenus et communes voisines où l'offre manque.</p>
${finderForm('finder')}
<p class="z-note">Aperçu gratuit et immédiat, sans inscription. Données Insee 2025.</p>
</section>
<section class="wrap">
<div class="points">
<div class="point"><h3>La concurrence, chiffrée</h3><p>Nombre d'établissements dans la commune et dans votre zone de chalandise, distance du plus proche, concurrence indirecte.</p></div>
<div class="point"><h3>Comparée à des communes similaires</h3><p>Votre zone est-elle sous-équipée ou saturée par rapport aux communes de même densité et de même taille ?</p></div>
<div class="point"><h3>La demande locale</h3><p>Population et son évolution, âges, revenus, naissances, résidences secondaires, emplois : de quoi justifier votre prévisionnel.</p></div>
<div class="point"><h3>Où s'implanter</h3><p>Les communes voisines où l'offre est la plus en retrait, une carte de la concurrence et un texte prêt pour votre business plan.</p></div>
</div>
<h2 class="section-title">Des exemples réels</h2>
<ul class="chips">${exampleLinks}</ul>
<h2 class="section-title">Pourquoi Zonalyse ?</h2>
<div class="prose"><p>Les études sectorielles vendues aux créateurs d'entreprise décrivent un marché national. Or la réussite d'un commerce de proximité se joue dans un rayon de quelques centaines de mètres à quelques kilomètres. Zonalyse croise la Base permanente des équipements 2025, le recensement 2023 et les données carroyées à 200 m de l'Insee pour répondre à une question simple : <strong>y a-t-il de la place pour mon activité ici ?</strong></p>
<p>Chaque chiffre est sourcé et la méthode est publique. Zonalyse ne remplace pas une visite de terrain, mais vous dit où regarder et vous donne des arguments chiffrés pour votre banque.</p></div>
<h2 class="section-title">Métiers analysés</h2>
<ul class="chips">${meta.trades.map((t) => `<li><a href="${tradePath(t)}">${esc(t.nom)}</a></li>`).join('')}</ul>
<h2 class="section-title">Grandes villes</h2>
<ul class="chips">${bigCities.slice(0, 60).map((c) => `<li><a href="${cityPath(c)}">${esc(Z.cleanName(c.n))}</a></li>`).join('')}</ul>
</section>`,
  scripts: `${zconf('')}<script type="module">import {initFinder} from './assets/app.js'; const p=new URLSearchParams(location.search); initFinder(document.getElementById('finder'), {metier: p.get('metier')||''});</script>`,
}));

// ------------------------------------------------------------------ page d'étude
write('etude.html', layout({
  rel: 'etude.html',
  title: 'Étude de marché locale | Zonalyse',
  description: "Analyse de la concurrence et de la demande locale pour ouvrir un commerce, à partir des données de l'Insee.",
  noindex: true,
  body: `<div class="wrap"><div class="no-print" style="margin-top:20px">${finderForm('finder')}</div><article class="z-report" id="report"><p class="loading">Analyse en cours…</p></article></div>`,
  scripts: `${zconf('')}<script type="module">import {initStudy} from './assets/app.js'; initStudy(document.getElementById('report'), document.getElementById('finder'));</script>`,
}));

// ------------------------------------------------------------------ exemple complet (prérendu)
{
  const [tid, code] = conf.examples[0];
  const s = study(code, tid, true);
  write('exemple.html', layout({
    rel: 'exemple.html',
    title: `Exemple d'étude complète : ${s.T.nom} ${Z.aName(s.name)} | Zonalyse`,
    description: `Exemple réel d'étude de marché locale Zonalyse : ${s.T.nom.toLowerCase()} ${Z.aName(s.name)}, concurrence, demande, communes voisines et carte.`,
    body: `<div class="wrap"><p class="notice" style="margin-top:20px">Exemple réel d'étude complète, calculé avec les données Insee 2025. Les autres exemples : ${conf.examples.slice(1).map(([t2, c2]) => `<a href="etude.html?metier=${t2}&commune=${c2}">${esc(meta.trades.find((x) => x.id === t2).nom)} ${esc(Z.aName(Z.cleanName(byCode.get(c2).n)))}</a>`).join(', ')}.</p>
<article class="z-report">${Z.renderSnapshot(s)}${Z.renderFull(s)}</article></div>`,
  }));
}

// ------------------------------------------------------------------ tarifs et pro
const mailTo = (subject) => (conf.contactEmail ? `mailto:${conf.contactEmail}?subject=${encodeURIComponent(subject)}` : null);
const ctaMail = (subject, label) => (mailTo(subject) ? `<a class="btn" href="${mailTo(subject)}">${label}</a>` : `<span class="notice">Ouverture très prochaine</span>`);
write('tarifs.html', layout({
  rel: 'tarifs.html',
  title: 'Tarifs | Zonalyse',
  description: 'Aperçu gratuit, étude complète à 19 €, offre professionnels pour les cabinets et réseaux d’accompagnement.',
  body: `<section class="wrap"><h1 class="section-title" style="font-size:2rem">Tarifs</h1>
<p class="notice">Zonalyse est en phase de lancement : les paiements ne sont pas encore ouverts. Vous pouvez pré-commander sans engagement ni paiement ; nous vous écrirons à l'ouverture.</p>
<div class="pricing" style="margin-top:20px">
<div class="price"><span class="badge">Gratuit</span><div class="amt">0 €</div><ul><li>Niveau de concurrence dans votre zone</li><li>Chiffres clés et comparaison aux communes similaires</li><li>Communes voisines les plus en retrait (aperçu)</li></ul><a class="btn alt" href="index.html#etude">Lancer un aperçu</a></div>
<div class="price hl"><span class="badge">Étude complète</span><div class="amt">${conf.price} €</div><ul><li>Offre, demande, revenus, âges, saisonnalité</li><li>Concurrence indirecte et complémentaire</li><li>Classement des communes voisines</li><li>Carte et texte prêt pour le business plan</li><li>Export PDF</li></ul><a class="btn" href="index.html#etude">Choisir mon étude</a></div>
<div class="price"><span class="badge">Professionnels</span><div class="amt">${conf.proPrice} €<small style="font-size:1rem;font-weight:600"> / mois</small></div><ul><li>Études complètes illimitées</li><li>Pour experts-comptables, réseaux d'accompagnement, chambres consulaires, banques</li><li>Sans engagement de durée</li></ul><a class="btn alt" href="pro.html">Découvrir l'offre</a></div>
</div>
<p class="z-note" style="margin-top:16px">Prix indicatifs de lancement. Les conditions générales de vente seront publiées avant l'ouverture des paiements.</p></section>`,
}));

write('pro.html', layout({
  rel: 'pro.html',
  title: 'Zonalyse pour les professionnels de l’accompagnement à la création',
  description: 'Experts-comptables, réseaux d’accompagnement, CCI, CMA, banques : des études de marché locales sourcées en quelques secondes pour vos porteurs de projet.',
  body: `<section class="wrap prose"><h1>Pour les professionnels qui accompagnent les créateurs</h1>
<p>Vos porteurs de projet doivent justifier leur marché local dans leur business plan, souvent sans données fiables. Zonalyse produit en quelques secondes une étude sourcée (Insee 2025) pour ${nTrades} métiers et toutes les communes de France.</p>
<h2>Ce que vous obtenez</h2>
<ul><li>Des études complètes illimitées, imprimables en PDF</li><li>Un texte de synthèse prêt à intégrer au dossier de financement</li><li>Une méthode publique et des sources citées, défendables devant un banquier</li><li>Le classement des communes voisines où l'offre manque, pour orienter le choix d'implantation</li></ul>
<h2>Tarif de lancement</h2>
<p><strong>${conf.proPrice} € par mois</strong>, sans engagement. Accès d'essai gratuit de 30 jours sur demande pendant la phase de lancement.</p>
<p>${ctaMail("Demande d'accès d'essai Zonalyse Pro", "Demander un accès d'essai")}</p>
<p class="z-note">Aucun paiement n'est demandé pendant la phase de lancement. Les informations transmises servent uniquement à vous répondre (voir <a href="confidentialite.html">données personnelles</a>).</p>
</section>`,
}));

// ------------------------------------------------------------------ méthode
write('methodologie.html', layout({
  rel: 'methodologie.html',
  title: 'Méthode et sources | Zonalyse',
  description: "Comment Zonalyse calcule la concurrence, la demande et les repères de comparaison à partir des données de l'Insee.",
  body: `<section class="wrap prose"><h1>Méthode et sources</h1>
<h2>Les établissements</h2>
<p>Les commerces, services et professionnels de santé proviennent de la <a href="https://www.insee.fr/fr/statistiques/8217525">Base permanente des équipements (BPE) 2025</a> de l'Insee, construite notamment à partir du répertoire Sirene et de sources administratives. Chaque métier Zonalyse correspond à un ou plusieurs types d'équipements de la BPE ; les restaurants et la restauration rapide sont distingués grâce au code d'activité. Les positions sont arrondies à environ 100 m sur nos cartes et aucun nom d'entreprise n'est affiché.</p>
<h2>Le centre et le rayon d'analyse</h2>
<p>Le centre d'une commune est sa mairie (à défaut, le centre de ses équipements). Le rayon d'analyse dépend du métier et du type de commune selon la <a href="https://www.insee.fr/fr/information/6439600">grille communale de densité à 7 niveaux</a> de l'Insee : par exemple 800 m pour une boulangerie dans un grand centre urbain, 3 km dans une petite ville et 8 km dans un bourg rural.</p>
<h2>La population dans le rayon</h2>
<p>Elle est calculée à partir des <a href="https://www.insee.fr/fr/statistiques/8735162">données carroyées à 200 m de Filosofi 2021</a> (habitants, âges, logements, niveau de vie). Pour la Guadeloupe et la Guyane, non couvertes par ces carreaux, la population des communes dont le centre est dans le rayon est utilisée. Mayotte n'est pas couverte (positions des équipements indisponibles).</p>
<h2>Les repères de comparaison</h2>
<ul><li><strong>Densité dans le rayon</strong> : nombre d'établissements pour 10 000 habitants (ou enfants, seniors, logements selon le métier), comparé à toutes les communes de France du même niveau de densité analysées avec le même rayon. Le niveau de concurrence est « faible » sous le 33<sup>e</sup> centile et « fort » au-dessus du 67<sup>e</sup>.</li>
<li><strong>Repère des communes comparables</strong> : nombre d'établissements rapporté à la population dans les communes du même niveau de densité et de la même tranche de population (valeur médiane lorsque la majorité de ces communes sont équipées, ratio d'ensemble sinon), appliqué à la population de la commune.</li>
<li><strong>Communes voisines</strong> : classées par écart entre leur nombre d'établissements et ce repère.</li></ul>
<h2>La demande</h2>
<p>Population 2023 et 2017 et structure par âge (<a href="https://www.insee.fr/fr/statistiques/9005956">recensement de la population</a>), niveau de vie médian et taux de pauvreté 2023, naissances 2016 à 2025, logements et emplois (<a href="https://www.insee.fr/fr/statistiques/2521169">base du comparateur de territoires</a>).</p>
<h2>Limites</h2>
<ul><li>La BPE décrit l'offre à une date donnée : des ouvertures ou fermetures récentes peuvent manquer.</li><li>Certains établissements n'ont pas de local ouvert au public (artisans du bâtiment, mandataires immobiliers).</li><li>Les comparaisons dans le temps entre millésimes de la BPE sont à interpréter avec prudence.</li><li>Les indicateurs ne prennent en compte ni les flux de passage, ni la qualité des emplacements, ni les loyers.</li><li>Zonalyse est un outil d'aide à la décision : il ne constitue ni un conseil en investissement ni une garantie de résultat.</li></ul>
<h2>Licence</h2>
<p>Les données de l'Insee sont réutilisées sous <a href="https://www.etalab.gouv.fr/licence-ouverte-open-licence/">Licence Ouverte 2.0</a>. Les traitements et indicateurs sont ceux de Zonalyse et n'engagent pas l'Insee. Fond de carte : © IGN, Plan IGN (Géoplateforme). Données mises à jour le ${esc(meta.built)}.</p>
<h2>Les ${nTrades} métiers et leurs rayons</h2>
<table class="z-tab"><thead><tr><th>Métier</th><th>Grand centre urbain</th><th>Ville moyenne, périphérie, petite ville</th><th>Rural</th><th>Base</th></tr></thead><tbody>
${meta.trades.map((t) => `<tr><td>${esc(t.nom)}</td><td>${Z.fmtKm(t.r[0])}</td><td>${Z.fmtKm(t.r[1])}</td><td>${Z.fmtKm(t.r[2])}</td><td>${esc(meta.bases[t.base].label)}</td></tr>`).join('')}
</tbody></table></section>`,
}));

// ------------------------------------------------------------------ légal
const editor = conf.editorName ? esc(conf.editorName) : 'Zonalyse';
const contact = conf.contactEmail ? `<a href="mailto:${esc(conf.contactEmail)}">${esc(conf.contactEmail)}</a>` : '<em>[adresse de contact : à compléter avant mise en ligne]</em>';
write('mentions-legales.html', layout({
  rel: 'mentions-legales.html',
  title: 'Mentions légales | Zonalyse',
  description: 'Mentions légales du site Zonalyse.',
  body: `<section class="wrap prose"><h1>Mentions légales</h1>
<h2>Éditeur</h2><p>${editor}<br>${esc(conf.editorStatus)}<br>Contact : ${contact}<br>Responsable de la publication : ${conf.editorName ? editor : 'l’éditeur (voir ci-dessus)'}</p>
<h2>Hébergement</h2><p>${esc(conf.host.name)}<br>${esc(conf.host.address)}<br><a href="${esc(conf.host.url)}">${esc(conf.host.url)}</a></p>
<h2>Données et contenus</h2><p>Les statistiques proviennent de l'Insee et sont réutilisées sous Licence Ouverte 2.0 ; les traitements sont ceux de Zonalyse et n'engagent pas l'Insee. Fond de carte © IGN (Plan IGN, Géoplateforme). Les textes et la mise en forme du site sont la propriété de l'éditeur.</p>
<h2>Responsabilité</h2><p>Les études sont des outils d'aide à la décision fondés sur la statistique publique. Elles ne constituent ni un conseil en investissement, ni une garantie de chiffre d'affaires, ni une attestation opposable à un tiers.</p>
</section>`,
}));
write('confidentialite.html', layout({
  rel: 'confidentialite.html',
  title: 'Données personnelles | Zonalyse',
  description: 'Politique de confidentialité de Zonalyse : pas de cookie, pas de traceur.',
  body: `<section class="wrap prose"><h1>Données personnelles</h1>
<h2>Pas de cookie, pas de traceur</h2><p>Zonalyse ne dépose aucun cookie et n'utilise aucun outil de mesure d'audience ni aucun traceur publicitaire. Les recherches de communes et les calculs des études sont réalisés dans votre navigateur.</p>
<h2>Ce qui transite par des tiers</h2><ul><li>L'hébergeur du site (${esc(conf.host.name)}) peut enregistrer des journaux techniques (adresse IP, date, page demandée) pour assurer la sécurité du service.</li><li>Le fond de carte est chargé depuis les serveurs de l'IGN (Géoplateforme), qui reçoivent à cette occasion votre adresse IP.</li></ul>
<h2>Si vous nous écrivez</h2><p>Lorsque vous pré-commandez une étude ou demandez un accès d'essai par e-mail, nous traitons votre adresse e-mail et le contenu de votre message.</p>
<ul><li><strong>Responsable du traitement</strong> : l'éditeur du site (voir <a href="mentions-legales.html">mentions légales</a>).</li>
<li><strong>Finalités</strong> : répondre à votre demande et vous prévenir de l'ouverture des paiements pour l'étude demandée.</li>
<li><strong>Base légale</strong> : mesures précontractuelles prises à votre demande (article 6.1.b du RGPD).</li>
<li><strong>Destinataires</strong> : l'éditeur uniquement ; le fournisseur de messagerie intervient comme prestataire technique.</li>
<li><strong>Durée de conservation</strong> : 12 mois après notre dernier échange si aucune commande n'est passée.</li>
<li><strong>Vos droits</strong> : accès, rectification, effacement, limitation et opposition, en écrivant à ${contact}. Vous pouvez introduire une réclamation auprès de la <a href="https://www.cnil.fr/fr/plaintes">CNIL</a>.</li></ul>
<p>Nous n'envoyons pas de prospection commerciale aux particuliers sans leur consentement et ne cédons aucune donnée.</p>
</section>`,
}));
write('404.html', layout({ rel: '404.html', title: 'Page introuvable | Zonalyse', description: 'Page introuvable.', noindex: true, canonical: false,
  body: `<section class="wrap prose"><h1>Page introuvable</h1><p><a href="index.html">Revenir à l'accueil</a> pour lancer une étude.</p></section>` }));

// ------------------------------------------------------------------ pages villes
const t0 = Date.now();
for (const c of cities) {
  const rel = cityPath(c);
  const rows = [];
  let s0 = null;
  for (const T of meta.trades) {
    const s = study(c.c, T.id);
    s0 = s0 || s;
    rows.push({ T, s });
  }
  rows.sort((a, b) => (b.s.mc.gap ?? -1e9) - (a.s.mc.gap ?? -1e9));
  const name = Z.cleanName(c.n);
  const top = rows.filter((x) => x.s.mc.gap >= 0.8 && x.s.level !== 'forte').slice(0, 5).map((x) => x.T.nom.toLowerCase());
  const desc = `${name} (${c.dep}) : ${Z.fmt(c.pop)} habitants. Concurrence et potentiel de ${nTrades} commerces et services d'après l'Insee${top.length ? ` ; offre en retrait : ${top.slice(0, 3).join(', ')}` : ''}.`;
  const link = (T) => (ouvrirSet.has(`${T.id}|${c.c}`) ? `../${ouvrirPath(T, c)}` : etudeHref('../', T.id, c.c));
  write(rel, layout({
    rel,
    title: `Quel commerce ouvrir ${Z.aName(name)} (${c.dep}) ? Concurrence de ${nTrades} métiers | Zonalyse`,
    description: desc,
    body: `<section class="wrap"><p class="crumbs"><a href="../index.html">Accueil</a> › ${esc(meta.deps[c.dep].name)} › ${esc(name)}</p>
<h1 class="section-title" style="font-size:2rem">Quel commerce ouvrir ${esc(Z.aName(name))} ?</h1>
<p class="z-p">${esc(Z.cleanName(c.n))} compte ${Z.fmt(c.pop)} habitants en 2023${s0.growth != null ? ` (${Z.signedPct(s0.growth)} par an depuis 2017)` : ''}, ${c.med ? `un niveau de vie médian de ${Z.fmt(c.med)} € par an, ` : ''}et appartient aux ${esc(s0.densLabel)}. Le tableau compare, pour chaque activité, le nombre d'établissements de la commune au repère des communes de même densité et de même taille, et indique le niveau de concurrence dans la zone de chalandise.${top.length ? ` Activités dont l'offre est la plus en retrait : ${esc(top.join(', '))}.` : ''}</p>
<table class="z-tab z-rank"><thead><tr><th>Activité</th><th>Dans la commune</th><th>Repère des comparables</th><th>Écart</th><th>Concurrence dans la zone</th></tr></thead><tbody>
${rows.map(({ T, s }) => `<tr><td><a href="${link(T)}">${esc(T.nom)}</a></td><td>${Z.fmt(s.mc.nCom)}</td><td>${s.mc.expected != null ? Z.fmt1(s.mc.expected) : 'n.d.'}</td><td class="${s.mc.gap >= 0.5 ? 'pos' : s.mc.gap <= -0.5 ? 'neg' : ''}">${s.mc.gap != null ? (s.mc.gap > 0 ? '+' : '') + Z.fmt1(s.mc.gap) : 'n.d.'}</td><td><span class="lvl ${lvClass[s.level]}">${lvShort[s.level]}</span> <small class="z-note">${Z.fmtKm(s.m.R)}</small></td></tr>`).join('')}
</tbody></table>
<p class="z-note">Source : Insee, BPE 2025, recensement 2023, Filosofi. Écart positif : moins d'établissements que le repère des communes comparables. Ces repères ne remplacent pas une étude de terrain. <a href="../methodologie.html">Méthode</a>.</p>
<p><a class="btn" href="../index.html#etude">Analyser une autre commune</a></p></section>`,
  }));
}
console.log(`villes : ${cities.length} pages (${((Date.now() - t0) / 1000).toFixed(1)} s)`);

// ------------------------------------------------------------------ pages « ouvrir »
const t1 = Date.now();
let nOuvrir = 0;
for (const c of bigCities) {
  for (const tid of conf.seoTrades) {
    const s = study(c.c, tid);
    const rel = ouvrirPath(s.T, c);
    const name = s.name;
    const kf = Z.keyFindings(s);
    const secs = Z.renderSections(s);
    write(rel, layout({
      rel,
      title: `Ouvrir ${s.T.un} ${Z.aName(name)} : concurrence et potentiel (${c.dep}) | Zonalyse`,
      description: kf.slice(0, 2).join(' ').slice(0, 300),
      body: `<div class="wrap"><p class="crumbs"><a href="../../index.html">Accueil</a> › <a href="../../${tradePath(s.T)}">${esc(s.T.nom)}</a> › <a href="../../${cityPath(c)}">${esc(name)}</a></p>
<article class="z-report">${Z.renderSnapshot(s)}${secs.demande}
<div class="toolbar"><a class="btn" href="${etudeHref('../../', tid, c.c)}">Voir l'étude complète</a><a class="btn ghost" href="../../${cityPath(c)}">Autres activités ${esc(Z.aName(name))}</a></div>
${secs.methode}</article></div>`,
    }));
    nOuvrir++;
  }
}
console.log(`ouvrir : ${nOuvrir} pages (${((Date.now() - t1) / 1000).toFixed(1)} s)`);

// ------------------------------------------------------------------ pages métiers
const fr = meta.france;
for (const [ti, T] of meta.trades.entries()) {
  const rel = tradePath(T);
  const depRows = deps.map((d) => ({ d, name: meta.deps[d].name, n: depData[d].dep.n[ti], pop: depData[d].dep.pop }))
    .map((x) => ({ ...x, r: x.pop ? (x.n / x.pop) * 1e4 : null })).sort((a, b) => a.r - b.r);
  const cityRows = bigCities.map((c) => ({ c, s: study(c.c, T.id) }));
  const under = cityRows.filter((x) => x.s.mc.gap != null).sort((a, b) => b.s.mc.gap - a.s.mc.gap);
  const link = (c) => (ouvrirSet.has(`${T.id}|${c.c}`) ? `../${ouvrirPath(T, c)}` : etudeHref('../', T.id, c.c));
  write(rel, layout({
    rel,
    title: `Ouvrir ${T.un} : où la concurrence est-elle la plus faible ? | Zonalyse`,
    description: `${Z.fmt(fr.n[ti])} ${T.pl} en France (Insee, BPE 2025). Densité par département, grandes villes où l'offre est en retrait et analyse de votre commune.`,
    body: `<section class="wrap"><p class="crumbs"><a href="../index.html">Accueil</a> › <a href="index.html">Métiers</a> › ${esc(T.nom)}</p>
<h1 class="section-title" style="font-size:2rem">Ouvrir ${esc(T.un)} : où s'implanter ?</h1>
<p class="z-p">La France compte ${Z.fmt(fr.n[ti])} ${esc(T.pl)} selon la Base permanente des équipements 2025 de l'Insee, soit ${Z.fmt1((fr.n[ti] / fr.pop) * 1e4)} pour 10 000 habitants. La densité varie fortement d'un territoire à l'autre : l'analyse de votre commune compare votre zone aux communes de même densité et de même taille.</p>
${T.note ? `<p class="notice">${esc(T.note)}</p>` : ''}
<p><a class="btn" href="../index.html?metier=${T.id}#etude">Analyser ma commune</a></p>
<h2 class="section-title">Grandes villes où l'offre est la plus en retrait</h2>
<table class="z-tab z-rank"><thead><tr><th>Ville</th><th>Habitants</th><th>Établissements</th><th>Repère des comparables</th><th>Écart</th></tr></thead><tbody>
${under.slice(0, 15).map(({ c, s }) => `<tr><td><a href="${link(c)}">${esc(Z.cleanName(c.n))}</a> <span class="z-dep">(${c.dep})</span></td><td>${Z.fmt(c.pop)}</td><td>${Z.fmt(s.mc.nCom)}</td><td>${Z.fmt1(s.mc.expected)}</td><td class="${s.mc.gap >= 0.5 ? 'pos' : s.mc.gap <= -0.5 ? 'neg' : ''}">${s.mc.gap > 0 ? '+' : ''}${Z.fmt1(s.mc.gap)}</td></tr>`).join('')}
</tbody></table>
<h2 class="section-title">Densité par département</h2>
<table class="z-tab"><thead><tr><th>Département</th><th>Établissements</th><th>Pour 10 000 habitants</th></tr></thead><tbody>
${depRows.map((x) => `<tr><td>${esc(x.name)} (${x.d})</td><td>${Z.fmt(x.n)}</td><td>${Z.fmt1(x.r)}</td></tr>`).join('')}
</tbody></table>
<p class="z-note">Source : Insee, BPE 2025 et recensement 2023. <a href="../methodologie.html">Méthode</a>.</p></section>`,
  }));
}
write('metiers/index.html', layout({
  rel: 'metiers/index.html',
  title: `Les ${nTrades} métiers analysés | Zonalyse`,
  description: `Commerces, restauration, services, santé, petite enfance et artisans du bâtiment : ${nTrades} activités analysées par Zonalyse.`,
  body: `<section class="wrap"><h1 class="section-title" style="font-size:2rem">Les ${nTrades} métiers analysés</h1>
${Object.entries(meta.cats).map(([k, lab]) => `<h2 class="section-title">${esc(lab)}</h2><ul class="chips">${meta.trades.filter((t) => t.cat === k).map((t) => `<li><a href="${t.id}.html">${esc(t.nom)}</a></li>`).join('')}</ul>`).join('')}
<h2 class="section-title">Villes de plus de ${Z.fmt(conf.seoMinPopCity)} habitants</h2>
<ul class="grid-list">${cities.slice().sort((a, b) => a.n.localeCompare(b.n, 'fr')).map((c) => `<li><a href="../${cityPath(c)}">${esc(Z.cleanName(c.n))}</a> <span class="z-dep">(${c.dep})</span></li>`).join('')}</ul>
</section>`,
}));

// ------------------------------------------------------------------ sitemap et robots
if (conf.baseUrl) {
  const urls = written.filter((p) => !['etude.html', '404.html'].includes(p)).map((p) => `<url><loc>${conf.baseUrl}${p.replace(/index\.html$/, '')}</loc></url>`);
  write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`);
  write('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${conf.baseUrl}sitemap.xml\n`);
} else {
  write('robots.txt', 'User-agent: *\nAllow: /\n');
}
console.log(`pages écrites : ${written.length}`);
