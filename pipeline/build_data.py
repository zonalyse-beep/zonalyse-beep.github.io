#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Construit les données statiques de Zonalyse à partir des fichiers Insee.

Entrées (répertoire --raw) :
  BPE25.parquet                         Base permanente des équipements 2025 (géolocalisée)
  comparateur.parquet                   Base du comparateur de territoires (Insee)
  rp/DS_RP_POPULATION_PRINC_2023.parquet  Recensement 2023, population par âge
  grid/csv/carreaux_200m_*.csv          Filosofi 2021, données carroyées à 200 m
  evol/ds_bpe_evolution_com_2015_2025_geo_2026.csv  Présence d'équipements 2015/2020/2025

Sorties (répertoire --out) :
  meta.json, bench.json, communes.json, d/<dep>.json, p/<dep>.json

Toutes les sources sont publiées par l'Insee sous Licence Ouverte 2.0.
"""
import argparse
import datetime as dt
import json
import math
import os
import re
import sys
import time

import duckdb
import numpy as np
import pandas as pd
from pyproj import Transformer
from scipy.spatial import cKDTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from config_trades import (AUX, BASES, CATEGORIES, DENS7_LABELS, RADII_MENU,  # noqa: E402
                           TRADES, check, dens_class)

BASE_KEYS = ["pop", "p0_3", "p0_17", "p65", "log"]
ZONE_CRS = {"MET": 3035, "971": 5490, "972": 5490, "973": 2972, "974": 2975, "976": 4471}
GRID_FILES = {"MET": "carreaux_200m_met.csv", "972": "carreaux_200m_mart.csv", "974": "carreaux_200m_reun.csv"}
POP_BANDS = [0, 500, 1000, 2000, 5000, 10000, 20000, 50000, 10**9]
HALO_M = 20000          # communes voisines incluses dans chaque fichier départemental
HIST_ALPHA = "abcdefghijklmnopqrstuvwxyzA"  # 27 combinaisons (0/1/?)^3
CLASS_RADII = None      # rempli dans main() : rayons utilisés par classe de densité

T0 = time.time()


def log(*a):
    print(f"[{time.time() - T0:7.1f}s]", *a, flush=True)


def zone_of(dep):
    return dep if dep.startswith("97") else "MET"


# ---------------------------------------------------------------------------
# 1. Communes
# ---------------------------------------------------------------------------
def load_communes(con, raw):
    bpe = f"{raw}/BPE25.parquet"
    comp = f"{raw}/comparateur.parquet"
    rp = f"{raw}/rp/DS_RP_POPULATION_PRINC_2023.parquet"

    attrs = con.sql(f"""
        select DEPCOM as code, any_value(DEP) as dep, any_value(REG) as reg,
               any_value(DENS7) as dens7, any_value(BV2022) as bv, any_value(EPCI) as epci,
               mode(CODPOS) as cp, any_value(LIBCOM) as libcom
        from '{bpe}' group by 1""").df()

    # Centre : la mairie la plus proche du barycentre médian des équipements.
    pts = con.sql(f"""
        select DEPCOM as code, median(LONGITUDE) as mlon, median(LATITUDE) as mlat
        from '{bpe}' where LONGITUDE is not null group by 1""").df()
    mairies = con.sql(f"""
        select DEPCOM as code, LONGITUDE as lon, LATITUDE as lat
        from '{bpe}' where TYPEQU = 'A129' and LONGITUDE is not null""").df()
    mairies = mairies.merge(pts, on="code", how="left")
    mairies["d2"] = (mairies.lon - mairies.mlon) ** 2 * 0.5 + (mairies.lat - mairies.mlat) ** 2
    mairies = mairies.sort_values("d2").drop_duplicates("code")[["code", "lon", "lat"]]
    centers = pts.rename(columns={"mlon": "lon", "mlat": "lat"}).set_index("code")
    centers.update(mairies.set_index("code"))
    centers = centers.reset_index()
    com = attrs.merge(centers, on="code", how="left")

    labels = con.sql(f"""
        select GEO as code, any_value(GEO_LABEL) as name from '{comp}'
        where GEO_OBJECT in ('COM','ARM') group by 1""").df()
    com = com.merge(labels, on="code", how="left")
    com["name"] = com["name"].fillna(com["libcom"].str.title())

    # Recensement 2023 / 2017 par âge
    rpdf = con.sql(f"""
        select GEO as code, year(TIME_PERIOD) as yr, AGE as age, OBS_VALUE as v
        from '{rp}' where GEO_OBJECT in ('COM','ARM') and SEX = '_T'""").df()
    piv = rpdf.pivot_table(index="code", columns=["yr", "age"], values="v", aggfunc="sum")
    out = pd.DataFrame(index=piv.index)
    for col, (yr, age) in {"pop": (2023, "_T"), "pop17": (2017, "_T"), "a_lt15": (2023, "Y_LT15"),
                           "a_15_24": (2023, "Y15T24"), "a_25_39": (2023, "Y25T39"), "a_40_54": (2023, "Y40T54"),
                           "a_55_64": (2023, "Y55T64"), "a_65_79": (2023, "Y65T79"), "a_80p": (2023, "Y_GE80"),
                           "a_lt20": (2023, "Y_LT20")}.items():
        out[col] = piv.get((yr, age))
    com = com.merge(out.reset_index(), on="code", how="left")

    cmp = con.sql(f"""
        select GEO as code, TAB_MEASURE as m, TIME_PERIOD as yr, OBS_VALUE as v from '{comp}'
        where GEO_OBJECT in ('COM','ARM') and TAB_MEASURE in
          ('SUP','MED_SL','PR_MD60','LVB','DTH','DWELLINGS','DWELLINGS_OCS_DW_SEC_DW_OCC',
           'DWELLINGS_OCS_DW_MAIN','DWELLINGS_OCS_DW_VAC','NBEMP_EMPFORM_2','POP')""").df()
    cp = cmp.pivot_table(index="code", columns=["m", "yr"], values="v", aggfunc="first")

    def g(m, yr):
        return cp[(m, yr)] if (m, yr) in cp.columns else np.nan

    ext = pd.DataFrame(index=cp.index)
    ext["sup"] = g("SUP", "2023")
    ext["med"] = g("MED_SL", "2023")
    ext["pr"] = g("PR_MD60", "2023")
    for y in range(2016, 2026):
        ext[f"lvb{y}"] = g("LVB", str(y))
        ext[f"dth{y}"] = g("DTH", str(y))
    ext["dw"] = g("DWELLINGS", "2023")
    ext["dw_sec"] = g("DWELLINGS_OCS_DW_SEC_DW_OCC", "2023")
    ext["dw_main"] = g("DWELLINGS_OCS_DW_MAIN", "2023")
    ext["dw_vac"] = g("DWELLINGS_OCS_DW_VAC", "2023")
    ext["jobs"] = g("NBEMP_EMPFORM_2", "2023")
    ext["jobs17"] = g("NBEMP_EMPFORM_2", "2017")
    ext["pop_c23"] = g("POP", "2023")
    ext["pop_c17"] = g("POP", "2017")
    com = com.merge(ext.reset_index(), on="code", how="left")
    com["pop"] = com["pop"].fillna(com["pop_c23"])
    com["pop17"] = com["pop17"].fillna(com["pop_c17"])
    com = com[com.lon.notna() & com.lat.notna()].copy()
    com["dens7"] = pd.to_numeric(com["dens7"], errors="coerce").fillna(6).astype(int)
    com["zone"] = com["dep"].map(zone_of)
    log("communes:", len(com))
    return com


def territory_aggregates(con, raw):
    comp = f"{raw}/comparateur.parquet"
    rp = f"{raw}/rp/DS_RP_POPULATION_PRINC_2023.parquet"
    lab = con.sql(f"""
        select GEO_OBJECT as lvl, GEO as code, any_value(GEO_LABEL) as name from '{comp}'
        where GEO_OBJECT in ('DEP','REG','FRANCE','BV2022') group by 1,2""").df()
    vals = con.sql(f"""
        select GEO_OBJECT as lvl, GEO as code, TAB_MEASURE as m, TIME_PERIOD as yr, OBS_VALUE as v
        from '{comp}' where GEO_OBJECT in ('DEP','FRANCE') and
        ((TAB_MEASURE in ('MED_SL','PR_MD60')) or (TAB_MEASURE='POP' and TIME_PERIOD in ('2017','2023'))
         or (TAB_MEASURE='DWELLINGS_OCS_DW_MAIN' and TIME_PERIOD='2023'))""").df()
    rpv = con.sql(f"""
        select GEO_OBJECT as lvl, GEO as code, AGE as age, OBS_VALUE as v from '{rp}'
        where GEO_OBJECT in ('DEP','FRANCE') and SEX='_T' and year(TIME_PERIOD)=2023""").df()
    return lab, vals, rpv


# ---------------------------------------------------------------------------
# 2. Projection
# ---------------------------------------------------------------------------
_TRANS = {}


def project(zone, lon, lat):
    if zone not in _TRANS:
        _TRANS[zone] = Transformer.from_crs(4326, ZONE_CRS[zone], always_xy=True)
    x, y = _TRANS[zone].transform(np.asarray(lon, dtype=float), np.asarray(lat, dtype=float))
    return np.asarray(x), np.asarray(y)


# ---------------------------------------------------------------------------
# 3. Population au carreau de 200 m dans un disque
# ---------------------------------------------------------------------------
def grid_sums(raw, zone, cx, cy):
    """Renvoie {base: array(n_centres, n_rayons)} et le niveau de vie (somme)."""
    path = f"{raw}/grid/csv/{GRID_FILES[zone]}"
    usecols = ["idcar_200m", "ind", "ind_snv", "ind_0_3", "ind_4_5", "ind_6_10", "ind_11_17",
               "ind_65_79", "ind_80p", "log_av45", "log_45_70", "log_70_90", "log_ap90", "log_inc"]
    g = pd.read_csv(path, usecols=usecols, dtype={c: "float64" for c in usecols if c != "idcar_200m"})
    idc = g["idcar_200m"].str.extract(r"N(\d+)E(\d+)").astype(np.int64)
    n_ = idc[0].to_numpy()
    e_ = idc[1].to_numpy()
    bases = {
        "pop": g["ind"].to_numpy(),
        "p0_3": g["ind_0_3"].to_numpy(),
        "p0_17": (g["ind_0_3"] + g["ind_4_5"] + g["ind_6_10"] + g["ind_11_17"]).to_numpy(),
        "p65": (g["ind_65_79"] + g["ind_80p"]).to_numpy(),
        "log": (g["log_av45"] + g["log_45_70"] + g["log_70_90"] + g["log_ap90"] + g["log_inc"]).to_numpy(),
        "snv": g["ind_snv"].to_numpy(),
    }
    pad = int(math.ceil(max(RADII_MENU) * 1000 / 200)) + 2
    e0, n0 = e_.min(), n_.min()
    jj = ((e_ - e0) // 200).astype(np.int64) + pad
    ii = ((n_ - n0) // 200).astype(np.int64) + pad
    H, W = ii.max() + pad + 1, jj.max() + pad + 1
    # centre des carreaux = coin sud-ouest + 100 m
    ci = np.floor((cy - (n0 + 100) + 100) / 200).astype(np.int64) + pad
    cj = np.floor((cx - (e0 + 100) + 100) / 200).astype(np.int64) + pad
    inside = (ci >= pad) & (ci < H - pad) & (cj >= pad) & (cj < W - pad)
    ci = np.clip(ci, pad, H - pad - 1)
    cj = np.clip(cj, pad, W - pad - 1)
    res = {}
    for k, vals in bases.items():
        rast = np.zeros((H, W), dtype=np.float64)
        np.add.at(rast, (ii, jj), vals)
        S = np.zeros((H, W + 1), dtype=np.float64)
        np.cumsum(rast, axis=1, out=S[:, 1:])
        del rast
        out = np.zeros((len(cx), len(RADII_MENU)), dtype=np.float64)
        for ri, R in enumerate(RADII_MENU):
            Rc = R * 1000 / 200
            m = int(math.floor(Rc))
            acc = np.zeros(len(cx))
            for dy in range(-m, m + 1):
                w = int(math.floor(math.sqrt(max(Rc * Rc - dy * dy, 0))))
                rows = ci + dy
                acc += S[rows, cj + w + 1] - S[rows, cj - w]
            out[:, ri] = acc
        out[~inside] = np.nan
        res[k] = out
        del S
    log(f"grille {zone}: {len(g)} carreaux, {inside.sum()}/{len(cx)} centres couverts")
    res["_mean_sl"] = float(bases["snv"].sum() / bases["pop"].sum())
    return res


def fallback_sums(com_zone, cx, cy):
    """Sans grille (Guadeloupe, Guyane, Mayotte) : somme des communes dont le centre est dans le disque."""
    tree = cKDTree(np.c_[cx, cy])
    births = com_zone[[f"lvb{y}" for y in (2023, 2024, 2025)]].mean(axis=1).fillna(0).to_numpy()
    vals = {
        "pop": com_zone["pop"].fillna(0).to_numpy(),
        "p0_3": births * 3.5,
        "p0_17": com_zone["a_lt20"].fillna(0).to_numpy() * 0.9,
        "p65": (com_zone["a_65_79"].fillna(0) + com_zone["a_80p"].fillna(0)).to_numpy(),
        "log": com_zone["dw_main"].fillna(0).to_numpy(),
        "snv": (com_zone["med"].fillna(0) * com_zone["pop"].fillna(0)).to_numpy(),
    }
    res = {k: np.zeros((len(cx), len(RADII_MENU))) for k in vals}
    for ri, R in enumerate(RADII_MENU):
        nb = tree.query_ball_point(np.c_[cx, cy], R * 1000)
        for i, lst in enumerate(nb):
            for k, v in vals.items():
                res[k][i, ri] = v[lst].sum()
    return res


# ---------------------------------------------------------------------------
# 4. Équipements
# ---------------------------------------------------------------------------
def load_points(con, raw, com):
    bpe = f"{raw}/BPE25.parquet"
    codes = sorted({c for t in TRADES for c in t["codes"]} | set(AUX))
    q = ",".join(f"'{c}'" for c in codes)
    df = con.sql(f"""
        select TYPEQU as typequ, TYPERESTO as resto, DEPCOM as code, DEP as dep,
               LONGITUDE as lon, LATITUDE as lat
        from '{bpe}' where TYPEQU in ({q})""").df()
    df["geo"] = df.lon.notna() & df.lat.notna()
    c = com.set_index("code")
    miss = ~df.geo
    df.loc[miss, "lon"] = df.loc[miss, "code"].map(c["lon"])
    df.loc[miss, "lat"] = df.loc[miss, "code"].map(c["lat"])
    df = df[df.lon.notna()].copy()
    df["zone"] = df["dep"].map(zone_of)
    df["x"] = np.nan
    df["y"] = np.nan
    for z in df.zone.unique():
        m = df.zone == z
        x, y = project(z, df.loc[m, "lon"], df.loc[m, "lat"])
        df.loc[m, "x"] = x
        df.loc[m, "y"] = y
    # groupes : métiers + codes auxiliaires
    groups = {}
    for t in TRADES:
        m = df.typequ.isin(t["codes"])
        if t.get("resto"):
            m &= df.resto == t["resto"]
        groups[t["id"]] = df.index[m].to_numpy()
    for a in AUX:
        groups[a] = df.index[df.typequ == a].to_numpy()
    log("équipements retenus:", len(df))
    return df, groups


# ---------------------------------------------------------------------------
# 5. Historique de présence 2015 / 2020 / 2025
# ---------------------------------------------------------------------------
def load_history(con, raw):
    f = f"{raw}/evol/ds_bpe_evolution_com_2015_2025_geo_2026.csv"
    codes = [t["codes"][0] for t in TRADES if len(t["codes"]) == 1 and not t.get("resto")]
    q = ",".join(f"'{c}'" for c in codes)
    h = con.sql(f"""
        select GEO as code, FACILITY_TYPE as typequ, TIME_PERIOD as yr, OBS_VALUE as v
        from read_csv('{f}', delim=';', header=true, all_varchar=true)
        where GEO_OBJECT in ('COM','ARM') and FACILITY_TYPE in ({q})""").df()
    h["v"] = h["v"].map({"1": "1", "0": "0"}).fillna("?")
    piv = h.pivot_table(index=["code", "typequ"], columns="yr", values="v", aggfunc="first").fillna("?")
    piv["s"] = piv.get("2015", "?") + piv.get("2020", "?") + piv.get("2025", "?")
    return piv["s"].to_dict()


# ---------------------------------------------------------------------------
# Utilitaires JSON
# ---------------------------------------------------------------------------
def rnd(v, nd=0):
    if v is None or (isinstance(v, float) and (math.isnan(v) or math.isinf(v))):
        return None
    if nd == 0:
        return int(round(v))
    return round(float(v), nd)


def dump(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(obj, fh, ensure_ascii=False, separators=(",", ":"))


# ---------------------------------------------------------------------------
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", default="/tmp/zdata/raw")
    ap.add_argument("--out", default=os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "site", "data"))
    ap.add_argument("--work", default="/tmp/zdata/work")
    args = ap.parse_args()
    check()
    os.makedirs(args.work, exist_ok=True)
    con = duckdb.connect()
    con.sql("SET threads TO 4")

    global CLASS_RADII
    CLASS_RADII = [sorted({t["r"][k] for t in TRADES}) for k in range(3)]
    log("rayons par classe:", CLASS_RADII)

    com = load_communes(con, args.raw)
    com["cls"] = com["dens7"].map(dens_class)
    com["x"] = np.nan
    com["y"] = np.nan
    for z in com.zone.unique():
        m = com.zone == z
        x, y = project(z, com.loc[m, "lon"], com.loc[m, "lat"])
        com.loc[m, "x"] = x
        com.loc[m, "y"] = y
    com = com.reset_index(drop=True)

    # --- population dans les disques
    bsum = {k: np.full((len(com), len(RADII_MENU)), np.nan) for k in BASE_KEYS + ["snv"]}
    grid_mean_sl = None
    for z in sorted(com.zone.unique()):
        idx = com.index[com.zone == z].to_numpy()
        cx, cy = com.loc[idx, "x"].to_numpy(), com.loc[idx, "y"].to_numpy()
        if z in GRID_FILES:
            r = grid_sums(args.raw, z, cx, cy)
            if z == "MET":
                grid_mean_sl = r.pop("_mean_sl")
            else:
                r.pop("_mean_sl")
        else:
            r = fallback_sums(com.loc[idx], cx, cy)
        for k in bsum:
            bsum[k][idx] = r[k]
    # Centres hors grille dans une zone couverte : repli sur la commune
    for k in BASE_KEYS:
        miss = np.isnan(bsum[k][:, 0])
        if miss.any():
            log(f"base {k}: {miss.sum()} centres sans carreau, repli communal")

    # --- équipements
    pts, groups = load_points(con, args.raw, com)
    trade_ids = [t["id"] for t in TRADES]
    ncom = np.zeros((len(com), len(TRADES)), dtype=np.int32)
    nR = np.zeros((len(com), len(TRADES)), dtype=np.int32)
    near = np.full((len(com), len(TRADES)), -1, dtype=np.int64)
    code_idx = pd.Series(com.index, index=com.code)
    radius_of = np.array([[t["r"][k] for k in range(3)] for t in TRADES])  # (T,3)
    for ti, t in enumerate(TRADES):
        sub = pts.loc[groups[t["id"]]]
        cnt = sub.groupby("code").size()
        ncom[code_idx.reindex(cnt.index).dropna().astype(int).to_numpy(), ti] = \
            cnt[cnt.index.isin(code_idx.index)].to_numpy()
        for z in com.zone.unique():
            ci = com.index[com.zone == z].to_numpy()
            sz = sub[sub.zone == z]
            if len(sz) == 0:
                continue
            tree = cKDTree(np.c_[sz.x.to_numpy(), sz.y.to_numpy()])
            cxy = np.c_[com.loc[ci, "x"].to_numpy(), com.loc[ci, "y"].to_numpy()]
            rr = radius_of[ti][com.loc[ci, "cls"].to_numpy()] * 1000.0
            nR[ci, ti] = tree.query_ball_point(cxy, rr, return_length=True)
            d, _ = tree.query(cxy, k=1)
            near[ci, ti] = np.round(d).astype(np.int64)
    log("comptages par métier terminés")

    hist = load_history(con, args.raw)
    log("historique de présence:", len(hist))

    # --- base de demande au rayon du métier
    def base_at(ti, rows):
        t = TRADES[ti]
        cls = com.loc[rows, "cls"].to_numpy()
        rad = np.array([t["r"][k] for k in cls])
        ri = np.array([RADII_MENU.index(r) for r in rad])
        return bsum[t["base"]][rows, ri]

    allrows = com.index.to_numpy()
    BR = np.zeros((len(com), len(TRADES)))
    for ti in range(len(TRADES)):
        BR[:, ti] = base_at(ti, allrows)

    # --- repères nationaux par niveau de densité
    bench = {}
    qs = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]
    for ti, t in enumerate(TRADES):
        bench[t["id"]] = {}
        minb = 20 if t["base"] in ("p0_3",) else 100
        for d7 in range(1, 8):
            m = (com.dens7.to_numpy() == d7) & np.isfinite(BR[:, ti]) & (BR[:, ti] >= minb)
            if m.sum() < 20:
                continue
            rho = nR[m, ti] / BR[m, ti] * 1e4
            bench[t["id"]][str(d7)] = {
                "n": int(m.sum()),
                "q": [round(float(v), 3) for v in np.quantile(rho, qs)],
                "pool": round(float(nR[m, ti].sum() / BR[m, ti].sum() * 1e4), 3),
                "zero": round(float((nR[m, ti] == 0).mean()), 3),
            }

    # --- repères au niveau communal (même niveau de densité et même tranche de population)
    births_avg = com[[f"lvb{y}" for y in (2023, 2024, 2025)]].mean(axis=1)
    com_base = {
        "pop": com["pop"].to_numpy(dtype=float),
        "p0_3": (births_avg * 4).to_numpy(dtype=float),
        "p0_17": (com["a_lt15"] + 0.3 * com["a_15_24"]).to_numpy(dtype=float),
        "p65": (com["a_65_79"] + com["a_80p"]).to_numpy(dtype=float),
        "log": com["dw_main"].to_numpy(dtype=float),
    }
    band = np.digitize(com["pop"].fillna(0).to_numpy(), POP_BANDS[1:-1])
    com["band"] = band
    bench_com = {}
    d7a = com.dens7.to_numpy()
    for ti, t in enumerate(TRADES):
        bb = com_base[t["base"]]
        res = {}
        for b in range(len(POP_BANDS) - 1):
            for d7 in list(range(1, 8)) + [None]:
                m = (band == b) & np.isfinite(bb) & (bb > 0)
                if d7 is not None:
                    m &= d7a == d7
                if m.sum() < 15:
                    continue
                n = ncom[m, ti]
                ratios = n / bb[m] * 1e4
                anyv = float((n > 0).mean())
                pool = float(n.sum() / bb[m].sum() * 1e4)
                med = float(np.median(ratios))
                res[f"{d7 or ''}_{b}"] = {
                    "n": int(m.sum()),
                    "pool": round(pool, 3),
                    "med": round(med, 3),
                    # repère : médiane des ratios si la majorité des communes sont équipées,
                    # sinon ratio global de la tranche (évite un repère nul)
                    "ref": round(med if anyv >= 0.5 else pool, 3),
                    "any": round(anyv, 3),
                    "mean": round(float(n.mean()), 2),
                }
        bench_com[t["id"]] = res

    # --- agrégats départementaux et France
    lab, vals, rpv = territory_aggregates(con, args.raw)
    names = {(r.lvl, r.code): r.name for r in lab.itertuples()}
    vv = {(r.lvl, r.code, r.m, r.yr): r.v for r in vals.itertuples()}
    ra = {(r.lvl, r.code, r.age): r.v for r in rpv.itertuples()}
    deps = sorted(com.dep.unique())
    dep_info = {}
    fr_counts = ncom.sum(axis=0)
    for d in deps:
        m = (com.dep == d).to_numpy()
        pop = ra.get(("DEP", d, "_T")) or float(com.loc[m, "pop"].sum())
        dep_info[d] = {
            "code": d, "name": names.get(("DEP", d), d), "pop": rnd(pop),
            "pop17": rnd(vv.get(("DEP", d, "POP", "2017"))),
            "med": rnd(vv.get(("DEP", d, "MED_SL", "2023"))), "pr": rnd(vv.get(("DEP", d, "PR_MD60", "2023")), 1),
            "p65": rnd(ra.get(("DEP", d, "Y_GE65"))),
            "n": [int(v) for v in ncom[m].sum(axis=0)],
        }
    age_keys = ["Y_LT15", "Y15T24", "Y25T39", "Y40T54", "Y55T64", "Y65T79", "Y_GE80"]
    for d in deps:
        dep_info[d]["age"] = [rnd(ra.get(("DEP", d, k))) for k in age_keys]
    fr = {
        "pop": rnd(ra.get(("FRANCE", "F", "_T")) or com["pop"].sum()),
        "pop17": rnd(vv.get(("FRANCE", "F", "POP", "2017")) or com["pop17"].sum()),
        "med": rnd(vv.get(("FRANCE", "FM", "MED_SL", "2023"))),
        "pr": rnd(vv.get(("FRANCE", "FM", "PR_MD60", "2023")), 1),
        "age": [rnd(ra.get(("FRANCE", "F", k))) for k in age_keys],
        "n": [int(v) for v in fr_counts],
    }

    # --- écriture
    out = os.path.abspath(args.out)
    os.makedirs(out, exist_ok=True)
    today = dt.date.today().isoformat()
    meta = {
        "built": today,
        "radii": RADII_MENU,
        "class_radii": CLASS_RADII,
        "pop_bands": POP_BANDS[:-1],
        "bases": BASES,
        "cats": CATEGORIES,
        "dens7": {str(k): v for k, v in DENS7_LABELS.items()},
        "aux": AUX,
        "trades": [{k: t[k] for k in ("id", "nom", "un", "sg", "pl", "cat", "codes", "base", "r") } |
                   {k: t[k] for k in ("ind", "cpl", "note", "kw", "resto") if k in t} for t in TRADES],
        "france": fr,
        "grid_mean_sl": rnd(grid_mean_sl),
        "deps": {d: {"name": v["name"]} for d, v in dep_info.items()},
        "sources": [
            {"id": "bpe", "label": "Insee, Base permanente des équipements (BPE) 2025, données géolocalisées", "url": "https://www.insee.fr/fr/statistiques/8217525"},
            {"id": "bpe_evol", "label": "Insee, BPE : présence des équipements en 2015, 2020 et 2025", "url": "https://www.insee.fr/fr/statistiques/8217532"},
            {"id": "rp", "label": "Insee, Recensement de la population 2023 (population par âge)", "url": "https://www.insee.fr/fr/statistiques/9005956"},
            {"id": "filo200", "label": "Insee, Filosofi 2021, données carroyées à 200 m", "url": "https://www.insee.fr/fr/statistiques/8735162"},
            {"id": "comp", "label": "Insee, Base du comparateur de territoires (revenus 2023, naissances, logements, emplois)", "url": "https://www.insee.fr/fr/statistiques/2521169"},
        ],
    }
    dump(f"{out}/meta.json", meta)
    dump(f"{out}/bench.json", bench)
    dump(f"{out}/bench_com.json", bench_com)

    # index de recherche : par initiale du nom et par préfixe numérique (code Insee ou postal)
    import unicodedata

    def norm(x):
        x = unicodedata.normalize("NFD", str(x)).encode("ascii", "ignore").decode().lower()
        return re.sub(r"[^a-z0-9]+", " ", x).strip()

    idx = com.sort_values("pop", ascending=False)
    rows_idx = [[r.code, r.name, r.dep, (r.cp or ""), rnd(r.pop) or 0] for r in idx.itertuples()]
    by_letter, by_num = {}, {}
    for row in rows_idx:
        k = norm(row[1])[:1] or "_"
        by_letter.setdefault(k, []).append(row)
        for key in {row[0][:2], (row[3] or "")[:2]}:
            if key:
                by_num.setdefault(key, []).append(row)
    for k, v in by_letter.items():
        dump(f"{out}/s/{k}.json", v)
    for k, v in by_num.items():
        dump(f"{out}/s/n{k}.json", v)

    # halo : communes d'autres départements à moins de HALO_M d'une commune du département
    halo = {d: set() for d in deps}
    for z in com.zone.unique():
        ci = com.index[com.zone == z].to_numpy()
        tree = cKDTree(np.c_[com.loc[ci, "x"], com.loc[ci, "y"]])
        pairs = tree.query_pairs(HALO_M, output_type="ndarray")
        if len(pairs) == 0:
            continue
        dz = com.loc[ci, "dep"].to_numpy()
        a, b = ci[pairs[:, 0]], ci[pairs[:, 1]]
        da, db = dz[pairs[:, 0]], dz[pairs[:, 1]]
        diff = da != db
        for i, j, di, dj in zip(a[diff], b[diff], da[diff], db[diff]):
            halo[di].add(j)
            halo[dj].add(i)

    hist_codes = {t["id"]: t["codes"][0] for t in TRADES if len(t["codes"]) == 1 and not t.get("resto")}
    ages = ["a_lt15", "a_15_24", "a_25_39", "a_40_54", "a_55_64", "a_65_79", "a_80p"]
    hv = {"0": 0, "1": 1, "?": 2}

    def tflat(i):
        o = []
        for ti in range(len(TRADES)):
            nr = int(near[i, ti])
            o += [int(ncom[i, ti]), int(nR[i, ti]), -1 if nr < 0 else int(round(nr / 100))]
        return o

    def bmat(i):
        cls = int(com.at[i, "cls"])
        b = []
        for R in CLASS_RADII[cls]:
            ri = RADII_MENU.index(R)
            row = [rnd(bsum[k][i, ri], 1 if k in ("p0_3",) else 0) for k in BASE_KEYS]
            snv, popg = bsum["snv"][i, ri], bsum["pop"][i, ri]
            row.append(rnd(snv / popg) if popg and popg > 0 and np.isfinite(snv) else None)
            b.append(row)
        return b

    def commune_light(i):
        r = com.loc[i]
        return {"c": r.code, "n": r["name"], "dep": r.dep, "la": round(float(r.lat), 5),
                "lo": round(float(r.lon), 5), "d7": int(r.dens7), "pop": rnd(r["pop"]),
                "b": bmat(i), "t": tflat(i),
                "bc": [rnd(com_base[k][i], 1 if k == "p0_3" else 0) for k in BASE_KEYS]}

    def commune_full(i):
        r = com.loc[i]
        o = commune_light(i)
        hs = []
        for t in TRADES:
            code = hist_codes.get(t["id"])
            s3 = hist.get((r.code, code)) if code else None
            hs.append(HIST_ALPHA[hv[s3[0]] * 9 + hv[s3[1]] * 3 + hv[s3[2]]] if s3 else "-")
        o.update({
            "cp": r.cp, "bv": r.bv, "epci": r.epci, "p17": rnd(r.pop17), "sup": rnd(r.sup, 2),
            "med": rnd(r.med), "pr": rnd(r.pr, 1), "nai": [rnd(r[f"lvb{y}"]) for y in range(2016, 2026)],
            "dc": [rnd(r[f"dth{y}"]) for y in range(2023, 2026)], "dw": rnd(r.dw), "sec": rnd(r.dw_sec),
            "vac": rnd(r.dw_vac), "emp": rnd(r.jobs), "emp17": rnd(r.jobs17),
            "age": [rnd(r[a]) for a in ages], "h": "".join(hs),
        })
        return o

    sizes = []
    for d in deps:
        own = com.index[com.dep == d].to_numpy()
        hl = np.array(sorted(halo[d]), dtype=int)
        obj = {"dep": dep_info[d], "communes": [commune_full(i) for i in own],
               "halo": [commune_light(i) for i in hl]}
        dump(f"{out}/d/{d}.json", obj)
        rows = np.concatenate([own, hl]) if len(hl) else own
        codes = set(com.loc[rows, "code"])
        sub = pts[pts.code.isin(codes) & pts.geo]
        psize = 0
        for gid, ix in groups.items():
            s_ = sub[sub.index.isin(ix)]
            if len(s_) == 0:
                continue
            la = np.round(s_.lat.to_numpy() * 1000).astype(int)
            lo = np.round(s_.lon.to_numpy() * 1000).astype(int)
            o = np.lexsort((lo, la))
            fn = f"{out}/p/{d}/{gid}.json"
            dump(fn, [la[o].tolist(), lo[o].tolist()])
            psize += os.path.getsize(fn)
        sizes.append((d, os.path.getsize(f"{out}/d/{d}.json"), psize))
    tot_d = sum(s_[1] for s_ in sizes)
    tot_p = sum(s_[2] for s_ in sizes)
    big = sorted(sizes, key=lambda s_: -s_[1])[:5]
    log(f"fichiers départementaux: {len(sizes)}, d={tot_d/1e6:.1f} Mo, p={tot_p/1e6:.1f} Mo, plus gros d: {big}")
    log("terminé")


if __name__ == "__main__":
    main()
