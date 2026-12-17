"""
02_build_dataset.py
Pipeline ETL geoelectoral para Ahome 2024 (Ayuntamiento):
- Extrae localidades, colonias/ejidos y puntos públicos de referencia del Encarte 2024.
- Cruza Lista Nominal oficial por sección del Catálogo INE PEF 2024 y tipología Urbano/Mixto/Rural.
- Agrega resultados oficiales por casilla (Cómputo Municipal y Post-TESIN sin casillas anuladas,
  además de desglose de casillas Especiales).
- Reproyecta polígonos seccionales del INE (UTM 13N -> WGS84 EPSG:4326), excluye secciones del
  nuevo municipio Juan José Ríos (2024) y subdivide geométricamente la ex-sección 347 en las
  nuevas secciones 3975, 3976 y 3977 proporcional a su Lista Nominal.
- Valida sumas exactas contra el cómputo oficial municipal y exporta GeoJSON + resumen JSON
  listos para servirse en GitHub Pages.
"""

from __future__ import annotations

import csv
import io
import json
import math
import re
import zipfile
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

from pypdf import PdfReader
from pyproj import Transformer
import shapefile

ROOT_DIR = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT_DIR / "data" / "raw"
OUT_DIR = ROOT_DIR / "data"

COAL_COMBO_COLS = [
    "pan-pri-prd-pas",
    "pan-pri-prd",
    "pan-pri-pas",
    "pan-prd-pas",
    "pri-prd-pas",
    "pan-pri",
    "pan-prd",
    "pan-pas",
    "pri-prd",
    "pri-pas",
    "prd-pas",
]

CANDIDATES_META = [
    {
        "key": "morena",
        "short": "MORENA",
        "name": "Gerardo Vargas Landeros",
        "party_label": "Morena",
        "color": "#8B1E3F",
    },
    {
        "key": "oposicion",
        "short": "PAN-PRI-PRD-PAS",
        "name": "José Domingo Vázquez Márquez",
        "party_label": "Fuerza y Corazón por Sinaloa (PAN-PRI-PRD-PAS)",
        "color": "#1D4ED8",
    },
    {
        "key": "mc",
        "short": "MC",
        "name": "Héctor Álvarez Ortiz",
        "party_label": "Movimiento Ciudadano",
        "color": "#EA580C",
    },
    {
        "key": "pvem",
        "short": "PVEM",
        "name": "Rosa Margarita Velázquez Valdez",
        "party_label": "Partido Verde (PVEM)",
        "color": "#16A34A",
    },
    {
        "key": "pt",
        "short": "PT",
        "name": "Dolores Margarita Paino Villegas",
        "party_label": "Partido del Trabajo (PT)",
        "color": "#DC2626",
    },
    {
        "key": "pes",
        "short": "PES",
        "name": "Maribel Flores Islas",
        "party_label": "Partido Encuentro Solidario (PES)",
        "color": "#7C3AED",
    },
]


def _int(val: Any) -> int:
    if val is None:
        return 0
    s = str(val).strip()
    if not s or s == "\\N" or s.upper() == "NA":
        return 0
    return int(float(s))


def _clean_ine_token(val: str) -> str:
    s = val.strip()
    if s.startswith('="'):
        s = s[2:]
    if s.endswith('"'):
        s = s[:-1]
    return s.strip("'").strip()


def _title_es(text: str) -> str:
    if not text:
        return ""
    small = {"de", "del", "la", "las", "el", "los", "y", "en", "a", "al", "con"}
    words = text.lower().split()
    out = []
    for idx, w in enumerate(words):
        if w in {"ii", "iii", "iv", "vi", "c.p.", "imss", "issste", "uas", "cbtis", "cobaes"}:
            out.append(w.upper())
        elif idx > 0 and w in small:
            out.append(w)
        else:
            out.append(w.capitalize())
    return " ".join(out)


def extract_encarte_metadata() -> dict[int, dict[str, Any]]:
    """Extrae localidad, colonia/ejido, CP y referencia pública por sección desde el Encarte 2024."""
    pdf_path = RAW_DIR / "encarte_sinaloa_2024.pdf"
    print(f"[02_build_dataset] Extrayendo colonias y localidades desde {pdf_path.name}...")
    reader = PdfReader(str(pdf_path))

    ahome_pages_text: list[str] = []
    for page in reader.pages:
        txt = page.extract_text() or ""
        if "1) AHOME" in txt or (ahome_pages_text and "Municipio:" in txt and "2)" not in txt[:250]):
            ahome_pages_text.append(txt)

    full_text = "\n".join(ahome_pages_text)
    block_re = re.compile(
        r"Municipio:\s*1\)\s*AHOME\s+"
        r"Localidad:\s*\d+\)\s*([^\n]+)\s+"
        r"Sección:\s*(\d+)\s+([^\n]+)\s+"
        r"Ubicación:\s*(.+?)(?=\s+Presidenta/e:|\s+Distrito Federal:|\Z)",
        re.S,
    )

    sec_locs: dict[int, Counter[str]] = defaultdict(Counter)
    sec_cols: dict[int, Counter[str]] = defaultdict(Counter)
    sec_cps: dict[int, Counter[str]] = defaultdict(Counter)
    sec_places: dict[int, list[str]] = defaultdict(list)

    col_prefix_re = re.compile(
        r"\b((?:COLONIA|FRACCIONAMIENTO|EJIDO|INFONAVIT|FOVISSSTE|POBLADO|CAMPO|BARRIO|"
        r"COMUNIDAD|CONJUNTO HABITACIONAL|RESIDENCIAL|AMPLIACIÓN|AMPLIACION|VILLA|NUEVO)\s+[^,]+)",
        re.I,
    )
    cp_re = re.compile(r"C[ÓO]DIGO\s+POSTAL\s*(\d{5})", re.I)

    matched_blocks = 0
    for m in block_re.finditer(full_text):
        loc_raw = " ".join(m.group(1).split()).strip(" .")
        sec = int(m.group(2))
        ubi = " ".join(m.group(4).split())
        matched_blocks += 1

        sec_locs[sec][_title_es(loc_raw)] += 1

        cp_m = cp_re.search(ubi)
        if cp_m:
            sec_cps[sec][cp_m.group(1)] += 1

        # Extraer colonia: segmento inmediatamente anterior a CÓDIGO POSTAL o por prefijo conocido
        col_name = ""
        if cp_m:
            before_cp = ubi[: cp_m.start()].rstrip(" ,.")
            parts = [p.strip() for p in before_cp.split(",") if p.strip()]
            if parts:
                candidate_col = parts[-1]
                if not any(k in candidate_col.upper() for k in ["NÚMERO", "NUMERO", "SIN NÚMERO", "CALLE ", "BULEVAR"]):
                    col_name = candidate_col
        if not col_name:
            pm = col_prefix_re.search(ubi)
            if pm:
                col_name = pm.group(1).strip()

        if col_name:
            col_clean = re.sub(r"^COLONIA\s+", "Col. ", col_name, flags=re.I)
            col_clean = re.sub(r"^FRACCIONAMIENTO\s+", "Fracc. ", col_clean, flags=re.I)
            col_clean = re.sub(r"^EJIDO\s+", "Ejido ", col_clean, flags=re.I)
            sec_cols[sec][_title_es(col_clean)] += 1

        # Referencia pública (omite domicilios particulares por privacidad)
        first_seg = ubi.split(",")[0].strip(" .")
        if first_seg and "DOMICILIO PARTICULAR" not in first_seg.upper():
            place_clean = _title_es(first_seg)
            if place_clean not in sec_places[sec]:
                sec_places[sec].append(place_clean)

    print(f"  Bloques de casilla procesados en Encarte Ahome: {matched_blocks}")
    result: dict[int, dict[str, Any]] = {}
    all_secs = set(sec_locs.keys()) | set(sec_cols.keys())
    for sec in all_secs:
        loc = sec_locs[sec].most_common(1)[0][0] if sec_locs[sec] else "Ahome"
        col = sec_cols[sec].most_common(1)[0][0] if sec_cols[sec] else loc
        cp = sec_cps[sec].most_common(1)[0][0] if sec_cps[sec] else ""
        ref = sec_places[sec][0] if sec_places[sec] else ""
        result[sec] = {
            "localidad": loc,
            "colonia": col,
            "cp": cp,
            "referencia": ref,
        }
    return result


def load_ine_catalogo() -> dict[int, dict[str, Any]]:
    """Carga Lista Nominal oficial 2024 y Distrito Local por sección desde el catálogo del INE."""
    zip_path = RAW_DIR / "20240602_CATALOGO_CASILLAS_PEF24.zip"
    with zipfile.ZipFile(zip_path, "r") as zf:
        raw_bytes = zf.read("20240602_CATALOGO_CASILLAS_PEF24.csv")
    text = raw_bytes.decode("latin1", errors="replace")
    lines = text.splitlines()
    if lines and lines[0].startswith("sep="):
        lines = lines[1:]

    by_sec: dict[int, dict[str, Any]] = {}
    reader = csv.DictReader(lines, delimiter="|")
    for row in reader:
        ent = _int(_clean_ine_token(row["ID_ENTIDAD"]))
        mun = _int(_clean_ine_token(row["ID_MUNICIPIO"]))
        if ent != 25 or mun != 1:
            continue
        sec = _int(_clean_ine_token(row["SECCION"]))
        tipo_cas = _clean_ine_token(row["TIPO_CASILLA"]).upper()
        ln = _int(_clean_ine_token(row["LISTA_NOMINAL"]))
        dl = _int(_clean_ine_token(row["ID_DISTRITO_LOCAL"]))

        info = by_sec.setdefault(
            sec,
            {
                "lista_nominal": 0,
                "casillas_catalogo": 0,
                "casillas_especiales_cat": 0,
                "distrito_local": dl,
            },
        )
        info["casillas_catalogo"] += 1
        if tipo_cas == "S":
            info["casillas_especiales_cat"] += 1
        else:
            info["lista_nominal"] += ln
    return by_sec


def load_tipo_seccion() -> dict[int, str]:
    """Carga clasificación Urbano / Mixto / Rural de secciones de Sinaloa."""
    cat_path = RAW_DIR / "Catalogo-sin.csv"
    mapping = {
        "URBANO(A)": "Urbana",
        "MIXTO(A)": "Mixta",
        "RURAL": "Rural",
    }
    out: dict[int, str] = {}
    with cat_path.open(encoding="utf-8-sig", errors="replace") as f:
        for row in csv.DictReader(f):
            if _int(row.get("ENTIDAD")) == 25 and _int(row.get("MUNICIPIO")) == 1:
                sec = _int(row.get("SECCION"))
                raw_t = (row.get("TIPO_NOMBRE") or "").strip().upper()
                out[sec] = mapping.get(raw_t, raw_t.capitalize() or "Urbana")
    return out


def _empty_bucket() -> dict[str, int]:
    return {
        "morena": 0,
        "oposicion": 0,
        "pan": 0,
        "pri": 0,
        "prd": 0,
        "pas": 0,
        "coal_combos": 0,
        "mc": 0,
        "pvem": 0,
        "pt": 0,
        "pes": 0,
        "nr": 0,
        "nulos": 0,
        "total": 0,
        "casillas": 0,
    }


def _add_row_to_bucket(bucket: dict[str, int], row: dict[str, str]) -> None:
    pan = _int(row.get("pan"))
    pri = _int(row.get("pri"))
    prd = _int(row.get("prd"))
    pas = _int(row.get("pas"))
    combos = sum(_int(row.get(c)) for c in COAL_COMBO_COLS)
    oposicion = pan + pri + prd + pas + combos

    bucket["morena"] += _int(row.get("morena"))
    bucket["oposicion"] += oposicion
    bucket["pan"] += pan
    bucket["pri"] += pri
    bucket["prd"] += prd
    bucket["pas"] += pas
    bucket["coal_combos"] += combos
    bucket["mc"] += _int(row.get("mc"))
    bucket["pvem"] += _int(row.get("pvem"))
    bucket["pt"] += _int(row.get("pt"))
    bucket["pes"] += _int(row.get("pes"))
    bucket["nr"] += _int(row.get("nr"))
    bucket["nulos"] += _int(row.get("nul"))
    bucket["total"] += _int(row.get("tot"))
    bucket["casillas"] += 1


def aggregate_electoral_data() -> tuple[dict[int, dict[str, Any]], dict[str, int], dict[str, int]]:
    """Agrega resultados de Ahome 2024 por sección y valida contra el cómputo oficial."""
    cas_path = RAW_DIR / "sin2024aycasilla-post-trife.csv"
    mu_path = RAW_DIR / "sin2024aymu-post-trife.csv"

    official_ctrl: dict[str, int] = {}
    with mu_path.open(encoding="utf-8-sig", errors="replace") as f:
        for row in csv.DictReader(f):
            if (row.get("mun") or "").strip().upper() == "AHOME":
                official_ctrl = {
                    "morena": _int(row["morena"]),
                    "oposicion": (
                        _int(row["pan"])
                        + _int(row["pri"])
                        + _int(row["prd"])
                        + _int(row["pas"])
                        + _int(row["pan.pri.prd.pas"])
                    ),
                    "mc": _int(row["mc"]),
                    "pvem": _int(row["pvem"]),
                    "pt": _int(row["pt"]),
                    "pes": _int(row["pes"]),
                    "nr": _int(row["nr"]),
                    "nulos": _int(row["nul"]),
                    "total": _int(row["tot"]),
                    "casillas_anuladas_tesin": _int(row["nnul"]),
                }
                break

    by_sec: dict[int, dict[str, Any]] = {}
    voto_anticipado = _empty_bucket()

    with cas_path.open(encoding="utf-8-sig", errors="replace") as f:
        for row in csv.DictReader(f):
            if (row.get("mun") or "").strip().upper() != "AHOME":
                continue
            sec_raw = (row.get("seccion") or "").strip()
            cas_type = (row.get("casilla") or "").strip().upper()
            is_annulled = (row.get("dnul") or "").strip() == "1"
            is_special = cas_type.startswith("S")

            if not sec_raw.isdigit():
                _add_row_to_bucket(voto_anticipado, row)
                continue

            sec = int(sec_raw)
            rec = by_sec.setdefault(
                sec,
                {
                    "computo": _empty_bucket(),
                    "territorial": _empty_bucket(),  # Sin casillas especiales
                    "post_tesin": _empty_bucket(),   # Sin casillas anuladas por TESIN
                    "especiales": _empty_bucket(),
                    "casillas_anuladas": 0,
                    "tiene_especial": False,
                    "lista_casillas": [],
                    "nota_tesin": "",
                },
            )
            rec["lista_casillas"].append(cas_type)
            _add_row_to_bucket(rec["computo"], row)

            if is_special:
                rec["tiene_especial"] = True
                _add_row_to_bucket(rec["especiales"], row)
            else:
                _add_row_to_bucket(rec["territorial"], row)

            if is_annulled:
                rec["casillas_anuladas"] += 1
                if row.get("nota"):
                    rec["nota_tesin"] = row["nota"].strip()
            else:
                _add_row_to_bucket(rec["post_tesin"], row)

    # Verificación estricta al 100% contra el cómputo municipal oficial
    calc_tot = sum(s["computo"]["total"] for s in by_sec.values()) + voto_anticipado["total"]
    calc_mor = sum(s["computo"]["morena"] for s in by_sec.values()) + voto_anticipado["morena"]
    calc_opo = sum(s["computo"]["oposicion"] for s in by_sec.values()) + voto_anticipado["oposicion"]
    calc_anul = sum(s["casillas_anuladas"] for s in by_sec.values())

    assert calc_tot == official_ctrl["total"], f"Descuadre total: {calc_tot} != {official_ctrl['total']}"
    assert calc_mor == official_ctrl["morena"], f"Descuadre Morena: {calc_mor} != {official_ctrl['morena']}"
    assert calc_opo == official_ctrl["oposicion"], f"Descuadre Oposición: {calc_opo} != {official_ctrl['oposicion']}"
    assert calc_anul == official_ctrl["casillas_anuladas_tesin"], "Descuadre casillas anuladas"

    print(
        f"[02_build_dataset] Validación exitosa al 100%: {calc_tot:,} votos totales | "
        f"Morena {calc_mor:,} vs Fuerza y Corazón {calc_opo:,} | "
        f"{len(by_sec)} secciones + Voto Anticipado ({voto_anticipado['total']} votos)."
    )
    return by_sec, voto_anticipado, official_ctrl


def _clip_ring_halfplane(
    ring: list[tuple[float, float]],
    axis: int,
    bound: float,
    keep_geq: bool,
) -> list[tuple[float, float]]:
    """Recorte Sutherland-Hodgman de un anillo 2D contra x >= bound / x <= bound (o eje Y)."""
    if not ring:
        return []
    pts = ring[:-1] if len(ring) > 1 and ring[0] == ring[-1] else list(ring)
    if not pts:
        return []

    def inside(p: tuple[float, float]) -> bool:
        return p[axis] >= bound - 1e-9 if keep_geq else p[axis] <= bound + 1e-9

    def intersect(p1: tuple[float, float], p2: tuple[float, float]) -> tuple[float, float]:
        d = p2[axis] - p1[axis]
        if abs(d) < 1e-12:
            return p1
        t = (bound - p1[axis]) / d
        t = max(0.0, min(1.0, t))
        return (p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1]))

    out: list[tuple[float, float]] = []
    prev = pts[-1]
    prev_in = inside(prev)
    for curr in pts:
        curr_in = inside(curr)
        if curr_in:
            if not prev_in:
                out.append(intersect(prev, curr))
            out.append(curr)
        elif prev_in:
            out.append(intersect(prev, curr))
        prev, prev_in = curr, curr_in

    if len(out) >= 3 and out[0] != out[-1]:
        out.append(out[0])
    return out if len(out) >= 4 else []


def _split_utm_geojson_into_three(
    geo: dict[str, Any],
    weights: list[float],
) -> list[dict[str, Any]]:
    """Subdivide el polígono UTM de la ex-sección 347 en 3 franjas contiguas según pesos de Lista Nominal."""
    if geo["type"] == "Polygon":
        outer = [tuple(pt) for pt in geo["coordinates"][0]]
    else:
        # Tomar el anillo exterior más grande
        best_poly = max(geo["coordinates"], key=lambda p: len(p[0]))
        outer = [tuple(pt) for pt in best_poly[0]]

    xs = [p[0] for p in outer]
    ys = [p[1] for p in outer]
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    axis = 0 if (max_x - min_x) >= (max_y - min_y) else 1
    lo = min_x if axis == 0 else min_y
    hi = max_x if axis == 0 else max_y

    tot_w = sum(weights) or 3.0
    f1 = weights[0] / tot_w
    f2 = (weights[0] + weights[1]) / tot_w
    cut1 = lo + (hi - lo) * f1
    cut2 = lo + (hi - lo) * f2

    r1 = _clip_ring_halfplane(outer, axis, cut1, keep_geq=False)
    mid = _clip_ring_halfplane(outer, axis, cut1, keep_geq=True)
    r2 = _clip_ring_halfplane(mid, axis, cut2, keep_geq=False)
    r3 = _clip_ring_halfplane(outer, axis, cut2, keep_geq=True)

    out_geos = []
    for r in (r1, r2, r3):
        ring_use = r if r else outer
        out_geos.append({"type": "Polygon", "coordinates": [[list(pt) for pt in ring_use]]})
    return out_geos


def _transform_coords(coords: Any, transformer: Transformer) -> Any:
    if isinstance(coords[0], (int, float)):
        lon, lat = transformer.transform(coords[0], coords[1])
        return [round(lon, 5), round(lat, 5)]
    return [_transform_coords(c, transformer) for c in coords]


def _compute_bounds_and_centroid(wgs_geo: dict[str, Any]) -> tuple[list[float], list[float]]:
    lons: list[float] = []
    lats: list[float] = []

    def collect(c: Any) -> None:
        if isinstance(c[0], (int, float)):
            lons.append(c[0])
            lats.append(c[1])
        else:
            for item in c:
                collect(item)

    collect(wgs_geo["coordinates"])
    min_lon, max_lon = min(lons), max(lons)
    min_lat, max_lat = min(lats), max(lats)
    centroid = [round((min_lon + max_lon) / 2, 5), round((min_lat + max_lat) / 2, 5)]
    bbox = [round(min_lon, 5), round(min_lat, 5), round(max_lon, 5), round(max_lat, 5)]
    return centroid, bbox


def _compute_metrics(bucket: dict[str, int], lista_nominal: int, usar_territorial_ln: int | None = None) -> dict[str, Any]:
    tot = bucket["total"]
    cand_keys = ["morena", "oposicion", "mc", "pvem", "pt", "pes"]
    ranked = sorted(((k, bucket[k]) for k in cand_keys), key=lambda x: x[1], reverse=True)
    win_k, win_v = ranked[0]
    sec_k, sec_v = ranked[1]

    if tot == 0:
        ganador = "SIN_VOTOS"
    elif win_v == sec_v:
        ganador = "EMPATE"
    else:
        ganador = win_k

    pct = lambda v: round((v / tot * 100.0), 2) if tot > 0 else 0.0
    pct_morena = pct(bucket["morena"])
    pct_oposicion = pct(bucket["oposicion"])
    margen_votos = win_v - sec_v
    margen_pct = round(pct(win_v) - pct(sec_v), 2)
    ventaja_morena_pct = round(pct_morena - pct_oposicion, 2)

    votos_base_part = usar_territorial_ln if usar_territorial_ln is not None else tot
    participacion_pct = round(min(100.0, (votos_base_part / lista_nominal * 100.0)), 2) if lista_nominal > 0 else 0.0
    abstencion_votos = max(0, lista_nominal - votos_base_part)
    abstencion_pct = round(max(0.0, 100.0 - participacion_pct), 2) if lista_nominal > 0 else 0.0

    if tot == 0:
        clasificacion = "Anulada / Sin cómputo"
    elif margen_pct < 5.0:
        clasificacion = "Bisagra (<5%)"
    elif margen_pct < 12.0:
        clasificacion = "Competida (5-12%)"
    else:
        clasificacion = "Bastión (≥12%)"

    return {
        "ganador": ganador,
        "segundo": sec_k,
        "pct_morena": pct_morena,
        "pct_oposicion": pct_oposicion,
        "pct_mc": pct(bucket["mc"]),
        "pct_pvem": pct(bucket["pvem"]),
        "pct_pt": pct(bucket["pt"]),
        "pct_pes": pct(bucket["pes"]),
        "pct_nulos": pct(bucket["nulos"]),
        "margen_votos": margen_votos,
        "margen_pct": margen_pct,
        "ventaja_morena_pct": ventaja_morena_pct,
        "participacion_pct": participacion_pct,
        "abstencion_pct": abstencion_pct,
        "abstencion_votos": abstencion_votos,
        "clasificacion": clasificacion,
    }


def build_all() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    encarte_meta = extract_encarte_metadata()
    ine_cat = load_ine_catalogo()
    tipo_sec_map = load_tipo_seccion()
    elec_by_sec, voto_anticipado, official_ctrl = aggregate_electoral_data()

    # Leer Shapefile y extraer geometrías UTM para secciones de Ahome 2024 + ex-sección 347
    shp_path = RAW_DIR / "SECCION.shp"
    sf = shapefile.Reader(str(shp_path), encoding="latin1")
    field_names = [f[0] for f in sf.fields[1:]]

    utm_geoms: dict[int, dict[str, Any]] = {}
    target_secs = set(elec_by_sec.keys()) | {347}
    for sr in sf.iterShapeRecords():
        rec_dict = dict(zip(field_names, sr.record))
        sec = _int(rec_dict.get("SECCION"))
        if sec in target_secs:
            utm_geoms[sec] = sr.shape.__geo_interface__

    # Subdividir ex-sección 347 en 3975, 3976 y 3977 si no están individualizadas en el shp
    resecc_children = [3975, 3976, 3977]
    resecc_set: set[int] = set()
    if 347 in utm_geoms and any(c not in utm_geoms for c in resecc_children):
        weights = [float(ine_cat.get(c, {}).get("lista_nominal", 1000) or 1000) for c in resecc_children]
        sub_polys = _split_utm_geojson_into_three(utm_geoms[347], weights)
        for child_sec, sub_geo in zip(resecc_children, sub_polys):
            utm_geoms[child_sec] = sub_geo
            resecc_set.add(child_sec)

    transformer = Transformer.from_crs("EPSG:32613", "EPSG:4326", always_xy=True)

    total_ln_municipio = sum(ine_cat.get(s, {}).get("lista_nominal", 0) for s in elec_by_sec)
    max_ln_sec = max((ine_cat.get(s, {}).get("lista_nominal", 0) for s in elec_by_sec), default=1)

    features: list[dict[str, Any]] = []
    for sec in sorted(elec_by_sec.keys()):
        if sec not in utm_geoms:
            raise RuntimeError(f"Sección {sec} de Ahome 2024 sin geometría cartográfica.")

        wgs_coords = _transform_coords(utm_geoms[sec]["coordinates"], transformer)
        wgs_geo = {"type": utm_geoms[sec]["type"], "coordinates": wgs_coords}
        centroid, bbox = _compute_bounds_and_centroid(wgs_geo)

        edata = elec_by_sec[sec]
        cat_info = ine_cat.get(sec, {})
        enc_info = encarte_meta.get(sec, {})

        ln = cat_info.get("lista_nominal", 0)
        dl = cat_info.get("distrito_local", 0)
        tipo_sec = tipo_sec_map.get(sec, "Urbana")

        comp = edata["computo"]
        terr = edata["territorial"]
        ptesin = edata["post_tesin"]

        m_comp = _compute_metrics(comp, ln, usar_territorial_ln=terr["total"])
        m_tesin = _compute_metrics(ptesin, ln, usar_territorial_ln=min(ptesin["total"], terr["total"]))

        # Índice Estratégico de Prioridad Territorial (0 - 100):
        # Pondera: 45% competitividad (menor margen = mayor retorno),
        #          35% volumen de abstencionismo movilizable,
        #          20% peso total de Lista Nominal en la sección.
        comp_factor = max(0.0, 1.0 - min(m_comp["margen_pct"], 25.0) / 25.0)
        abst_factor = min(1.0, m_comp["abstencion_votos"] / max(1.0, max_ln_sec * 0.55))
        size_factor = min(1.0, ln / max(1.0, max_ln_sec))
        prioridad_score = round((0.45 * comp_factor + 0.35 * abst_factor + 0.20 * size_factor) * 100.0, 1)

        peso_padron_pct = round((ln / total_ln_municipio * 100.0), 3) if total_ln_municipio > 0 else 0.0

        props = {
            "seccion": sec,
            "distrito_local": dl,
            "tipo_seccion": tipo_sec,
            "localidad": enc_info.get("localidad", "Ahome"),
            "colonia": enc_info.get("colonia", "Ahome"),
            "cp": enc_info.get("cp", ""),
            "referencia": enc_info.get("referencia", ""),
            "lista_nominal": ln,
            "peso_padron_pct": peso_padron_pct,
            "casillas_total": comp["casillas"],
            "casillas_anuladas": edata["casillas_anuladas"],
            "tiene_especial": edata["tiene_especial"],
            "votos_especiales": edata["especiales"]["total"],
            "nota_tesin": edata["nota_tesin"],
            "reseccionada_de": 347 if sec in resecc_set else None,
            "centroid": centroid,
            "bbox": bbox,
            # Votos Cómputo Municipal Oficial
            "votos": {
                "morena": comp["morena"],
                "oposicion": comp["oposicion"],
                "pan": comp["pan"],
                "pri": comp["pri"],
                "prd": comp["prd"],
                "pas": comp["pas"],
                "coal_combos": comp["coal_combos"],
                "mc": comp["mc"],
                "pvem": comp["pvem"],
                "pt": comp["pt"],
                "pes": comp["pes"],
                "nr": comp["nr"],
                "nulos": comp["nulos"],
                "total": comp["total"],
            },
            # Métricas Cómputo Oficial
            **m_comp,
            "indice_prioridad": prioridad_score,
            # Vista alternativa Post-TESIN (excluyendo 11 casillas anuladas)
            "post_tesin": {
                "votos": {
                    "morena": ptesin["morena"],
                    "oposicion": ptesin["oposicion"],
                    "pan": ptesin["pan"],
                    "pri": ptesin["pri"],
                    "prd": ptesin["prd"],
                    "pas": ptesin["pas"],
                    "coal_combos": ptesin["coal_combos"],
                    "mc": ptesin["mc"],
                    "pvem": ptesin["pvem"],
                    "pt": ptesin["pt"],
                    "pes": ptesin["pes"],
                    "nr": ptesin["nr"],
                    "nulos": ptesin["nulos"],
                    "total": ptesin["total"],
                },
                **m_tesin,
            },
        }

        features.append(
            {
                "type": "Feature",
                "properties": props,
                "geometry": wgs_geo,
            }
        )

    geojson_obj = {
        "type": "FeatureCollection",
        "features": features,
    }

    geojson_path = OUT_DIR / "ahome_secciones_2024.geojson"
    geojson_path.write_text(json.dumps(geojson_obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    # Construir resumen global municipal para carga instantánea del dashboard
    tot_post_tesin = _empty_bucket()
    for s in elec_by_sec.values():
        for k in tot_post_tesin:
            tot_post_tesin[k] += s["post_tesin"][k]
    for k in tot_post_tesin:
        tot_post_tesin[k] += voto_anticipado[k]

    tot_computo = _empty_bucket()
    for s in elec_by_sec.values():
        for k in tot_computo:
            tot_computo[k] += s["computo"][k]
    for k in tot_computo:
        tot_computo[k] += voto_anticipado[k]

    tot_especiales = sum(s["especiales"]["total"] for s in elec_by_sec.values())
    votos_territoriales = tot_computo["total"] - tot_especiales - voto_anticipado["total"]

    ganadas_computo = Counter(f["properties"]["ganador"] for f in features)
    bisagra_count = sum(1 for f in features if f["properties"]["clasificacion"].startswith("Bisagra"))
    localidades_top = Counter(f["properties"]["localidad"] for f in features).most_common(15)

    resumen = {
        "municipio": "Ahome",
        "estado": "Sinaloa",
        "eleccion": "Ayuntamiento 2024 (Presidencia Municipal)",
        "fecha_jornada": "2024-06-02",
        "secciones_total": len(features),
        "casillas_territoriales": sum(s["computo"]["casillas"] for s in elec_by_sec.values()),
        "mesa_voto_anticipado": voto_anticipado,
        "casillas_anuladas_tesin": official_ctrl["casillas_anuladas_tesin"],
        "votos_casillas_especiales": tot_especiales,
        "lista_nominal_total": total_ln_municipio,
        "participacion_municipal_pct": round(votos_territoriales / total_ln_municipio * 100.0, 2),
        "abstencion_municipal_votos": total_ln_municipio - votos_territoriales,
        "secciones_bisagra_5pct": bisagra_count,
        "secciones_ganadas_por_fuerza": dict(ganadas_computo),
        "candidaturas": CANDIDATES_META,
        "totales_computo_oficial": tot_computo,
        "totales_post_tesin": tot_post_tesin,
        "localidades_principales": [{"nombre": k, "secciones": v} for k, v in localidades_top],
        "fuentes": [
            "Instituto Electoral del Estado de Sinaloa (IEES) - Cómputos Municipales PEL 2023-2024 y sentencias TESIN",
            "Instituto Nacional Electoral (INE) - Catálogo de Casillas y Lista Nominal Definitiva PEF 2024",
            "INE / IEES Sinaloa - Encarte Oficial de Ubicación de Casillas 2024 y Marco Geográfico Electoral",
        ],
    }

    resumen_path = OUT_DIR / "ahome_resumen_2024.json"
    resumen_path.write_text(json.dumps(resumen, ensure_ascii=False, indent=2), encoding="utf-8")

    # También exportar bundle JS estático para que index.html funcione incluso con doble clic (file://) sin servidor ni API
    bundle_js_path = OUT_DIR / "ahome_bundle.js"
    bundle_payload = (
        "window.__AHOME_GEOJSON__ = "
        + json.dumps(geojson_obj, ensure_ascii=False, separators=(",", ":"))
        + ";\nwindow.__AHOME_RESUMEN__ = "
        + json.dumps(resumen, ensure_ascii=False, separators=(",", ":"))
        + ";\n"
    )
    bundle_js_path.write_text(bundle_payload, encoding="utf-8")

    kb_geo = geojson_path.stat().st_size / 1024
    print(f"[02_build_dataset] GeoJSON generado: {geojson_path} ({kb_geo:,.1f} KB, {len(features)} secciones)")
    print(f"[02_build_dataset] Resumen generado: {resumen_path}")
    print(f"[02_build_dataset] Bundle offline/sin-servidor generado: {bundle_js_path}")


if __name__ == "__main__":
    build_all()
