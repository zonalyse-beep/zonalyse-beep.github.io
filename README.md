# Zonalyse

Études de marché locales instantanées pour ouvrir un commerce, un service ou un cabinet en France, à partir des données publiques de l'Insee.

## Organisation

| Dossier | Contenu |
|---|---|
| `pipeline/config_trades.py` | Catalogue des 61 métiers : codes BPE, rayons par type de commune, base de demande, concurrence indirecte, mises en garde |
| `pipeline/fetch_sources.sh` | Téléchargement des sources Insee (BPE 2025, RP 2023, Filosofi 2021 carroyé, comparateur, évolution BPE) |
| `pipeline/build_data.py` | Calcule toutes les données du site (environ 100 s, 4 cœurs) : `meta.json`, `bench.json`, `bench_com.json`, `s/`, `d/<dep>.json`, `p/<dep>/<groupe>.json` |
| `pipeline/build_pages.mjs` | Génère les 4 896 pages HTML (accueil, outil, exemple, tarifs, pros, méthode, légal, villes, métiers, « ouvrir… ») |
| `pipeline/build_demo.py` | Assemble la démo d'une seule page (artefact privé) |
| `pipeline/site_config.json` | Adresse du site, contact, éditeur, prix, exemples, pages SEO |
| `pipeline/tests/` | `smoke.mjs` (contrôles de cohérence, bloque la publication en cas d'anomalie) et `study_cli.mjs` (étude en ligne de commande) |
| `site/assets/` | `zonalyse-core.js` (moteur d'analyse, navigateur et Node), `app.js` (interface), `style.css` |
| `.github/workflows/deploy.yml` | Construction et publication automatiques (GitHub Pages) |

## Reconstruire

```bash
bash pipeline/fetch_sources.sh /tmp/zdata/raw
python3 pipeline/build_data.py --raw /tmp/zdata/raw --out site/data
node pipeline/tests/smoke.mjs site/data
node pipeline/build_pages.mjs --site site --data site/data
```

Dépendances : Python 3.12+ avec duckdb, pandas, numpy, scipy, pyproj, pyarrow ; Node 22.

## Principes

- Aucune donnée personnelle : pas de nom d'entreprise affiché, positions arrondies à 100 m, aucun cookie ni traceur.
- Tous les calculs d'étude sont faits dans le navigateur à partir de fichiers statiques.
- Chaque chiffre est sourcé ; la méthode est publique (`methodologie.html`).
- Les données Insee sont réutilisées sous Licence Ouverte 2.0.
