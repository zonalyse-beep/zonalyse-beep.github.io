#!/usr/bin/env python3
"""Assemble une démo autonome (une seule page) à partir des données construites.

Usage : python3 build_demo.py <dossier data> <dossier sortie>
Les points de chaque département sont regroupés en un seul fichier (p/<dep>.json).
"""
import json, os, shutil, sys

data, out = sys.argv[1], sys.argv[2]
here = os.path.dirname(os.path.abspath(__file__))
assets = os.path.join(here, "..", "site", "assets")
if os.path.exists(out):
    shutil.rmtree(out)
os.makedirs(os.path.join(out, "assets"))
os.makedirs(os.path.join(out, "data", "p"))
for f in ("style.css", "zonalyse-core.js", "app.js"):
    shutil.copy(os.path.join(assets, f), os.path.join(out, "assets", f))
for f in ("meta.json", "bench.json", "bench_com.json"):
    shutil.copy(os.path.join(data, f), os.path.join(out, "data", f))
rows = []
for f in os.listdir(os.path.join(data, "s")):
    if not (f.startswith("n") and f != "n.json"):
        rows += json.load(open(os.path.join(data, "s", f), encoding="utf-8"))
rows.sort(key=lambda r: -r[4])
os.makedirs(os.path.join(out, "data", "s"))
with open(os.path.join(out, "data", "s", "all.json"), "w", encoding="utf-8") as fh:
    json.dump(rows, fh, ensure_ascii=False, separators=(",", ":"))
shutil.copytree(os.path.join(data, "d"), os.path.join(out, "data", "d"))
for dep in sorted(os.listdir(os.path.join(data, "p"))):
    merged = {}
    for f in sorted(os.listdir(os.path.join(data, "p", dep))):
        with open(os.path.join(data, "p", dep, f), encoding="utf-8") as fh:
            merged[f[:-5]] = json.load(fh)
    with open(os.path.join(out, "data", "p", dep + ".json"), "w", encoding="utf-8") as fh:
        json.dump(merged, fh, separators=(",", ":"))
meta = json.load(open(os.path.join(data, "meta.json"), encoding="utf-8"))
conf = {"root": "", "dataPath": "data/", "price": 19, "unlockAll": True, "noPrint": True, "tiles": False, "pointsMode": "merged", "searchFile": "s/all.json"}
html = f"""<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Zonalyse démo</title>
<meta name="claude:search" content="Démo de Zonalyse, un outil qui produit en quelques secondes une étude de marché locale pour ouvrir un commerce en France. On choisit un métier et une commune, puis on lit le niveau de concurrence, la demande locale, les communes voisines où l'offre manque et une carte. Outil d'aide à la décision fondé sur les données publiques de l'Insee.">
<link rel="stylesheet" href="assets/style.css">
<style>.demo-band{{background:#123c69;color:#fff;font-size:.9rem;padding:8px 0}}.demo-band .wrap{{display:flex;gap:12px;flex-wrap:wrap;justify-content:space-between}}</style>
</head>
<body>
<div class="demo-band"><div class="wrap"><span>Démo privée : toutes les études complètes sont débloquées pour évaluation.</span><span>Données Insee, mises à jour le {meta['built']}</span></div></div>
<header class="site-head"><div class="wrap"><span class="logo">Zonalyse</span><span class="z-note">{len(meta['trades'])} métiers · toutes les communes de France (hors Mayotte)</span></div></header>
<main class="wrap">
<section class="hero" style="padding:32px 0 8px">
<h1 style="font-size:2rem">Étude de marché locale instantanée</h1>
<p class="lead">Choisissez une activité et une commune : concurrence dans la zone de chalandise, comparaison avec les communes similaires, demande locale et communes voisines où l'offre manque.</p>
<form class="finder" id="finder" autocomplete="off">
<div><label for="finder-m">Votre activité</label><select id="finder-m" name="metier" required><option value="">Choisir un métier…</option></select></div>
<div class="ac"><label for="finder-c">Commune envisagée</label><input id="finder-c" name="commune_q" type="text" placeholder="Nom ou code postal" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="finder-l" required><input type="hidden" name="commune" id="finder-h"><ul class="ac-list" id="finder-l" role="listbox" hidden></ul></div>
<div><button class="btn" type="submit">Analyser</button></div>
</form>
<p class="z-note">Exemples : <a href="#" data-ex="boulangerie|29039">boulangerie à Concarneau</a> · <a href="#" data-ex="micro-creche|56078">micro-crèche à Guidel</a> · <a href="#" data-ex="restaurant|35238">restaurant à Rennes</a> · <a href="#" data-ex="kinesitherapeute|23096">kinésithérapeute à Guéret</a></p>
</section>
<article class="z-report" id="report"><p class="z-p">Le rapport s'affichera ici.</p></article>
</main>
<script>window.ZCONF={json.dumps(conf)};</script>
<script type="module">
import {{initFinder, renderStudyInto}} from './assets/app.js';
const root = document.getElementById('report');
const go = async (t, c) => {{
  try {{ await renderStudyInto(root, t, c); root.scrollIntoView({{behavior: 'smooth'}}); }}
  catch (e) {{ root.textContent = "Impossible de produire l'analyse : " + e.message; }}
}};
initFinder(document.getElementById('finder'), {{}}, go);
document.querySelectorAll('[data-ex]').forEach((a) => a.addEventListener('click', (e) => {{ e.preventDefault(); const [t, c] = a.dataset.ex.split('|'); go(t, c); }}));
</script>
</body>
</html>
"""
open(os.path.join(out, "index.html"), "w", encoding="utf-8").write(html)
n = sum(len(f) for _, _, f in os.walk(out))
size = sum(os.path.getsize(os.path.join(r, x)) for r, _, fs in os.walk(out) for x in fs)
print(f"démo : {n} fichiers, {size/1e6:.1f} Mo")
