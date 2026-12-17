#!/usr/bin/env bash
# Télécharge les sources Insee utilisées par Zonalyse (Licence Ouverte 2.0).
# Usage : bash fetch_sources.sh <dossier>
# Les adresses correspondent aux millésimes en vigueur en décembre 2026 (BPE 2025, RP 2023,
# Filosofi 2021 carroyé). À la sortie d'un nouveau millésime, mettre à jour les adresses ci-dessous.
set -euo pipefail
RAW="${1:-/tmp/zdata/raw}"
mkdir -p "$RAW/rp" "$RAW/grid/csv" "$RAW/evol"
get() { # url fichier
  echo "-> $2"
  curl -fsSL --retry 4 --retry-delay 5 -o "$2.part" "$1"
  mv "$2.part" "$2"
}
get https://www.insee.fr/fr/statistiques/fichier/8217525/BPE25.parquet "$RAW/BPE25.parquet"
get https://www.insee.fr/fr/statistiques/fichier/2521169/comparateur.parquet "$RAW/comparateur.parquet"
get https://www.insee.fr/fr/statistiques/fichier/9005956/DS_RP_POPULATION_PRINC_2023.parquet "$RAW/rp/DS_RP_POPULATION_PRINC_2023.parquet"
get https://www.insee.fr/fr/statistiques/fichier/8735162/Filosofi2021_carreaux_200m_csv.zip "$RAW/grid/filosofi.zip"
get https://www.insee.fr/fr/statistiques/fichier/8217532/ds_bpe_evolution_com_2015_2025_geo_2026.zip "$RAW/evol/evol.zip"
unzip -o -q "$RAW/grid/filosofi.zip" -d "$RAW/grid/csv"
unzip -o -q "$RAW/evol/evol.zip" -d "$RAW/evol"
for f in "$RAW/BPE25.parquet" "$RAW/comparateur.parquet" "$RAW/rp/DS_RP_POPULATION_PRINC_2023.parquet"; do
  [ "$(tail -c 4 "$f")" = "PAR1" ] || { echo "Fichier incomplet : $f" >&2; exit 1; }
done
ls -la "$RAW" "$RAW/grid/csv" "$RAW/evol"
echo "Sources prêtes dans $RAW"
