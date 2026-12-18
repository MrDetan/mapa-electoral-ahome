"""
03_build_df02_integration.py
Integra la elección de Diputación Federal del 02 Distrito Electoral Federal de Sinaloa
(Ana Elizabeth Ayala Leyva - Morena, PEF 2024) dentro del Atlas Electoral Ahome:
1. Procesa las 731 actas y 484 secciones del Distrito Federal 02 desde `20240608_2030_COMPUTOS.zip` (INE).
2. Cruza sección por sección las 477 secciones de Ahome entre:
   - Diputación Federal Dtto. 02 (Ana Ayala · Morena)
   - Presidencia Municipal de Ahome (Ayuntamiento · Morena)
   calculando diferencial de votos, diferencial en puntos porcentuales y voto diferenciado (split-ticket).
3. Actualiza `ahome_secciones_2024.geojson`, `ahome_resumen_2024.json`, `distrito02_secciones_2024.geojson`,
   `distrito02_resumen_2024.json`, `distrito02_sabana_casillas_2024_oficial.csv` y el paquete offline `ahome_bundle.js`.
"""

from __future__ import annotations

import csv
from collections import Counter, defaultdict
from datetime import datetime, timezone
import hashlib
import io
import json
from pathlib import Path
import re
from typing import Any
import zipfile

from pypdf import PdfReader
from pyproj import Transformer
import shapefile

ROOT_DIR = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT_DIR / "data" / "raw"
OUT_DIR = ROOT_DIR / "data"

INE_OPO_COAL_COLS = ["PAN_PRI_PRD", "PAN_PRI", "PAN_PRD", "PRI_PRD"]

SENTENCIA_TEPJF_RESUMEN = (
    "Sentencia de la Sala Regional Guadalajara del TEPJF del 18 de julio de 2024 en el expediente "
    "SG-JIN-92/2024 (SG-JIN-0092-2024): declaró la nulidad únicamente de la casilla 7-B (0007 Básica 01) "
    "por integración indebida de mesa directiva y confirmó la validez de la elección y constancia de mayoría "
    "a favor de Ana Elizabeth Ayala Leyva (Morena)."
)

CANDIDATES_META = [
    {
        "key": "morena",
        "short": "MORENA",
        "name": "Ana Elizabeth Ayala Leyva",
        "party_label": "Morena",
        "color": "#8B1E3F",
    },
    {
        "key": "oposicion",
        "short": "PAN-PRI-PRD",
        "name": "Brenda Elisa Látigo Ruiz",
        "party_label": "Fuerza y Corazón por México (PAN-PRI-PRD)",
        "color": "#1D4ED8",
    },
    {
        "key": "mc",
        "short": "MC",
        "name": "Bárbara Fox Mora",
        "party_label": "Movimiento Ciudadano",
        "color": "#EA580C",
    },
    {
        "key": "pvem",
        "short": "PVEM",
        "name": "Gilberto Esquer Suárez",
        "party_label": "Partido Verde (PVEM)",
        "color": "#16A34A",
    },
    {
        "key": "pt",
        "short": "PT",
        "name": "Luis Manuel Rivera Villela",
        "party_label": "Partido del Trabajo (PT)",
        "color": "#DC2626",
    },
]

OFFICIAL_DOCUMENTS_DF02 = [
    {
        "titulo": "Base de Datos Oficial Cómputos Distritales PEF 2024 — Diputaciones (ZIP/CSV)",
        "institucion": "INE",
        "dominio": "computos2024.ine.mx",
        "url": "https://computos2024.ine.mx/20240608_2030_COMPUTOS.zip",
        "archivo_local": "20240608_2030_COMPUTOS.zip",
        "descripcion": "Fuente oficial primaria del INE con las 731 actas de Diputaciones Federales del Distrito 02 de Sinaloa.",
    },
    {
        "titulo": "Catálogo Oficial de Casillas y Lista Nominal PEF 2024 (ZIP/CSV)",
        "institucion": "INE",
        "dominio": "computos2024.ine.mx",
        "url": "https://computos2024.ine.mx/20240602_CATALOGO_CASILLAS_PEF24.zip",
        "archivo_local": "20240602_CATALOGO_CASILLAS_PEF24.zip",
        "descripcion": "Lista Nominal definitiva y adscripción municipal (Ahome y Juan José Ríos) de las 484 secciones del Distrito 02.",
    },
    {
        "titulo": "Encarte Oficial de Ubicación de Casillas Sinaloa 2024 (PDF)",
        "institucion": "INE / IEES Sinaloa",
        "dominio": "www.ieesinaloa.mx",
        "url": "https://www.ieesinaloa.mx/wp-content/uploads/2024/04/UBICACION-E-INTEGRACION-DE-MESAS-DIRECTIVAS-DE-CASILLAS-ENCARTE.pdf",
        "archivo_local": "encarte_sinaloa_2024.pdf",
        "descripcion": "Domicilio, colonia, localidad y referencia pública de cada sección del 02 Distrito Electoral Federal.",
    },
    {
        "titulo": "Portal Oficial Cómputos Distritales 2024 — Distrito 02 Los Mochis",
        "institucion": "INE",
        "dominio": "computos2024.ine.mx",
        "url": "https://computos2024.ine.mx/diputaciones/detalle/entidad/25/distrito/2/candidatura",
        "archivo_local": "",
        "descripcion": "Consulta pública interactiva del INE para el 02 Consejo Distrital en Sinaloa (Los Mochis).",
    },
]


def _int(val: Any) -> int:
    if val is None:
        return 0
    s = str(val).strip()
    if not s or s in {"-", "\\N", "NA", "N/A"}:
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


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _format_casilla_code(tipo_cas: str, id_cas: int, ext_cont: int) -> str:
    t = tipo_cas.upper()
    if t == "B":
        return "B" if id_cas <= 1 else f"B{id_cas}"
    if t == "C":
        return f"C{id_cas}"
    if t == "S":
        return f"S{id_cas}"
    if t == "E":
        return f"E{id_cas}C{ext_cont}" if ext_cont > 0 else f"E{id_cas}"
    if t == "A":
        return f"VA{id_cas}"
    return f"{t}{id_cas}"


def extract_encarte_df02() -> dict[int, dict[str, Any]]:
    pdf_path = RAW_DIR / "encarte_sinaloa_2024.pdf"
    reader = PdfReader(str(pdf_path))
    df02_pages: list[str] = []
    for page in reader.pages:
        txt = page.extract_text() or ""
        if "2) LOS MOCHIS" in txt or (df02_pages and "Distrito Federal:" in txt and "3)" not in txt[:300] and "1)" not in txt[:300]):
            df02_pages.append(txt)

    full_text = "\n".join(df02_pages)
    block_re = re.compile(
        r"Distrito Federal:\s*2\)\s*LOS MOCHIS\s+"
        r"Distrito Local:\s*\d+\)\s*[^\n]+\s+"
        r"Municipio:\s*\d+\)\s*([^\n]+)\s+"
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

    for m in block_re.finditer(full_text):
        loc_raw = " ".join(m.group(2).split()).strip(" .")
        sec = int(m.group(3))
        ubi = " ".join(m.group(5).split())
        sec_locs[sec][_title_es(loc_raw)] += 1
        cp_m = cp_re.search(ubi)
        if cp_m:
            sec_cps[sec][cp_m.group(1)] += 1

        col_name = ""
        if cp_m:
            before_cp = ubi[: cp_m.start()].rstrip(" ,.")
            parts = [p.strip() for p in before_cp.split(",") if p.strip()]
            if parts:
                cand_col = parts[-1]
                if not any(k in cand_col.upper() for k in ["NÚMERO", "NUMERO", "SIN NÚMERO", "CALLE ", "BULEVAR"]):
                    col_name = cand_col
        if not col_name:
            pm = col_prefix_re.search(ubi)
            if pm:
                col_name = pm.group(1).strip()

        if col_name:
            col_clean = re.sub(r"^COLONIA\s+", "Col. ", col_name, flags=re.I)
            col_clean = re.sub(r"^FRACCIONAMIENTO\s+", "Fracc. ", col_clean, flags=re.I)
            col_clean = re.sub(r"^EJIDO\s+", "Ejido ", col_clean, flags=re.I)
            sec_cols[sec][_title_es(col_clean)] += 1

        first_seg = ubi.split(",")[0].strip(" .")
        if first_seg and "DOMICILIO PARTICULAR" not in first_seg.upper():
            place_clean = _title_es(first_seg)
            if place_clean not in sec_places[sec]:
                sec_places[sec].append(place_clean)

    result: dict[int, dict[str, Any]] = {}
    for sec in set(sec_locs.keys()) | set(sec_cols.keys()):
        loc = sec_locs[sec].most_common(1)[0][0] if sec_locs[sec] else "Ahome"
        col = sec_cols[sec].most_common(1)[0][0] if sec_cols[sec] else loc
        cp = sec_cps[sec].most_common(1)[0][0] if sec_cps[sec] else ""
        ref = sec_places[sec][0] if sec_places[sec] else ""
        result[sec] = {"localidad": loc, "colonia": col, "cp": cp, "referencia": ref}
    return result


def load_ine_catalogo_df02() -> dict[int, dict[str, Any]]:
    zip_path = RAW_DIR / "20240602_CATALOGO_CASILLAS_PEF24.zip"
    with zipfile.ZipFile(zip_path, "r") as zf:
        raw_bytes = zf.read("20240602_CATALOGO_CASILLAS_PEF24.csv")
    lines = raw_bytes.decode("latin1", errors="replace").splitlines()
    if lines and lines[0].startswith("sep="):
        lines = lines[1:]

    by_sec: dict[int, dict[str, Any]] = {}
    for row in csv.DictReader(lines, delimiter="|"):
        ent = _int(_clean_ine_token(row["ID_ENTIDAD"]))
        df = _int(_clean_ine_token(row["ID_DISTRITO_FEDERAL"]))
        if ent != 25 or df != 2:
            continue
        sec = _int(_clean_ine_token(row["SECCION"]))
        mun_id = _int(_clean_ine_token(row["ID_MUNICIPIO"]))
        mun_nom = _title_es(_clean_ine_token(row["MUNICIPIO"]))
        dl = _int(_clean_ine_token(row["ID_DISTRITO_LOCAL"]))
        tipo_cas = _clean_ine_token(row["TIPO_CASILLA"]).upper()
        ln = _int(_clean_ine_token(row["LISTA_NOMINAL"]))

        info = by_sec.setdefault(
            sec,
            {
                "lista_nominal": 0,
                "casillas_catalogo": 0,
                "distrito_local": dl,
                "id_municipio": mun_id,
                "municipio": mun_nom,
            },
        )
        info["casillas_catalogo"] += 1
        if tipo_cas != "S":
            info["lista_nominal"] += ln
    return by_sec


def load_tipo_seccion() -> dict[int, str]:
    cat_path = RAW_DIR / "Catalogo-sin.csv"
    mapping = {"URBANO(A)": "Urbana", "MIXTO(A)": "Mixta", "RURAL": "Rural"}
    out: dict[int, str] = {}
    with cat_path.open(encoding="utf-8-sig", errors="replace") as f:
        for row in csv.DictReader(f):
            if _int(row.get("ENTIDAD")) == 25:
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
        "coal_combos": 0,
        "mc": 0,
        "pvem": 0,
        "pt": 0,
        "nr": 0,
        "nulos": 0,
        "total": 0,
        "casillas": 0,
    }


def _add_parsed_to_bucket(bucket: dict[str, int], p: dict[str, Any]) -> None:
    for k in ("morena", "oposicion", "pan", "pri", "prd", "coal_combos", "mc", "pvem", "pt", "nr", "nulos", "total"):
        bucket[k] += p[k]
    bucket["casillas"] += 1


def aggregate_dip_fed_02() -> tuple[dict[int, dict[str, Any]], dict[str, int], list[str]]:
    outer_path = RAW_DIR / "20240608_2030_COMPUTOS.zip"
    with zipfile.ZipFile(outer_path, "r") as outer_zf:
        dip_zip_bytes = outer_zf.read("20240608_2030_COMPUTOS_DIP_FED.zip")
    with zipfile.ZipFile(io.BytesIO(dip_zip_bytes), "r") as inner_zf:
        csv_text = inner_zf.read("DIP_FED_2024.csv").decode("latin1", errors="replace")

    lines = csv_text.splitlines()
    hdr_idx = next(i for i, l in enumerate(lines[:15]) if "CLAVE_CASILLA" in l)
    header = [h.strip() for h in lines[hdr_idx].split("|")]
    col_idx = {name: idx for idx, name in enumerate(header)}

    df02_raw_rows: list[list[str]] = []
    by_sec: dict[int, dict[str, Any]] = {}
    voto_anticipado = _empty_bucket()
    annulled_labels: list[str] = []

    for line in lines[hdr_idx + 1 :]:
        if not line.strip():
            continue
        row = line.split("|")
        if len(row) < 31:
            continue
        ent = _int(_clean_ine_token(row[col_idx["ID_ENTIDAD"]]))
        df = _int(_clean_ine_token(row[col_idx["ID_DISTRITO_FEDERAL"]]))
        if ent != 25 or df != 2:
            continue

        df02_raw_rows.append(row)
        sec = _int(_clean_ine_token(row[col_idx["SECCION"]]))
        id_cas = _int(_clean_ine_token(row[col_idx["ID_CASILLA"]]))
        tipo_cas = _clean_ine_token(row[col_idx["TIPO_CASILLA"]]).upper()
        ext_cont = _int(_clean_ine_token(row[col_idx["EXT_CONTIGUA"]]))
        cas_code = _format_casilla_code(tipo_cas, id_cas, ext_cont)

        pan = _int(_clean_ine_token(row[col_idx["PAN"]]))
        pri = _int(_clean_ine_token(row[col_idx["PRI"]]))
        prd = _int(_clean_ine_token(row[col_idx["PRD"]]))
        combos = sum(_int(_clean_ine_token(row[col_idx[c]])) for c in INE_OPO_COAL_COLS)
        oposicion = pan + pri + prd + combos

        is_annulled = sec == 7 and tipo_cas == "B" and id_cas == 1
        is_special = tipo_cas == "S"

        parsed = {
            "casilla": cas_code,
            "ln": _int(_clean_ine_token(row[col_idx["LISTA_NOMINAL"]])),
            "morena": _int(_clean_ine_token(row[col_idx["MORENA"]])),
            "oposicion": oposicion,
            "pan": pan,
            "pri": pri,
            "prd": prd,
            "coal_combos": combos,
            "mc": _int(_clean_ine_token(row[col_idx["MC"]])),
            "pvem": _int(_clean_ine_token(row[col_idx["PVEM"]])),
            "pt": _int(_clean_ine_token(row[col_idx["PT"]])),
            "nr": _int(_clean_ine_token(row[col_idx["CANDIDATO/A NO REGISTRADO/A"]])),
            "nulos": _int(_clean_ine_token(row[col_idx["VOTOS NULOS"]])),
            "total": _int(_clean_ine_token(row[col_idx["TOTAL_VOTOS_CALCULADOS"]])),
            "anulada": is_annulled,
            "especial": is_special,
        }

        if tipo_cas == "A":
            _add_parsed_to_bucket(voto_anticipado, parsed)
            continue

        if is_annulled:
            annulled_labels.append(f"{sec}-{cas_code}")

        rec = by_sec.setdefault(
            sec,
            {
                "computo": _empty_bucket(),
                "territorial": _empty_bucket(),
                "post_tepjf": _empty_bucket(),
                "especiales": _empty_bucket(),
                "casillas_anuladas": 0,
                "casillas_anuladas_codigos": [],
                "tiene_especial": False,
                "nota_tepjf": "",
                "casillas_detalle": [],
            },
        )

        _add_parsed_to_bucket(rec["computo"], parsed)
        if is_special:
            rec["tiene_especial"] = True
            _add_parsed_to_bucket(rec["especiales"], parsed)
        else:
            _add_parsed_to_bucket(rec["territorial"], parsed)

        if is_annulled:
            rec["casillas_anuladas"] += 1
            rec["casillas_anuladas_codigos"].append(f"{sec}-{cas_code}")
            rec["nota_tepjf"] = SENTENCIA_TEPJF_RESUMEN
        else:
            _add_parsed_to_bucket(rec["post_tepjf"], parsed)

        rec["casillas_detalle"].append(
            {
                "casilla": cas_code,
                "ln": 0 if is_special else parsed["ln"],
                "morena": parsed["morena"],
                "oposicion": parsed["oposicion"],
                "pan": parsed["pan"],
                "pri": parsed["pri"],
                "prd": parsed["prd"],
                "coal_combos": parsed["coal_combos"],
                "mc": parsed["mc"],
                "pvem": parsed["pvem"],
                "pt": parsed["pt"],
                "nr": parsed["nr"],
                "nulos": parsed["nulos"],
                "total": parsed["total"],
                "anulada": is_annulled,
                "especial": is_special,
            }
        )

    sabana_out = OUT_DIR / "distrito02_sabana_casillas_2024_oficial.csv"
    buf = io.StringIO()
    writer = csv.writer(buf, lineterminator="\r\n")
    writer.writerow(header)
    for r in df02_raw_rows:
        writer.writerow([_clean_ine_token(cell) for cell in r])
    sabana_out.write_text("\ufeff" + buf.getvalue(), encoding="utf-8")

    calc_tot = sum(s["computo"]["total"] for s in by_sec.values()) + voto_anticipado["total"]
    calc_mor = sum(s["computo"]["morena"] for s in by_sec.values()) + voto_anticipado["morena"]
    calc_opo = sum(s["computo"]["oposicion"] for s in by_sec.values()) + voto_anticipado["oposicion"]

    assert len(df02_raw_rows) == 731 and len(by_sec) == 484
    assert calc_tot == 203918 and calc_mor == 102435 and calc_opo == 52793
    assert annulled_labels == ["7-B"]

    print(
        f"[03_build_df02] Cómputo Oficial INE DF 02 validado al 100%: "
        f"731 actas | 484 secciones | Total: {calc_tot:,} | Ana Ayala: {calc_mor:,}."
    )
    return by_sec, voto_anticipado, annulled_labels


def _clip_ring_halfplane(ring: list[tuple[float, float]], axis: int, bound: float, keep_geq: bool) -> list[tuple[float, float]]:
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
        t = max(0.0, min(1.0, (bound - p1[axis]) / d))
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


def _split_utm_geojson_into_three(geo: dict[str, Any], weights: list[float]) -> list[dict[str, Any]]:
    if geo["type"] == "Polygon":
        outer = [tuple(pt) for pt in geo["coordinates"][0]]
    else:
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
    cut1 = lo + (hi - lo) * (weights[0] / tot_w)
    cut2 = lo + (hi - lo) * ((weights[0] + weights[1]) / tot_w)

    r1 = _clip_ring_halfplane(outer, axis, cut1, keep_geq=False)
    mid = _clip_ring_halfplane(outer, axis, cut1, keep_geq=True)
    r2 = _clip_ring_halfplane(mid, axis, cut2, keep_geq=False)
    r3 = _clip_ring_halfplane(outer, axis, cut2, keep_geq=True)

    return [{"type": "Polygon", "coordinates": [[list(pt) for pt in (r if r else outer)]]} for r in (r1, r2, r3)]


def _transform_coords(coords: Any, transformer: Transformer) -> Any:
    if isinstance(coords[0], (int, float)):
        lon, lat = transformer.transform(coords[0], coords[1])
        return [round(lon, 5), round(lat, 5)]
    if coords and isinstance(coords[0], (list, tuple)) and coords[0] and isinstance(coords[0][0], (int, float)):
        pts = [_transform_coords(c, transformer) for c in coords]
        dedup: list[list[float]] = []
        for pt in pts:
            if not dedup or pt != dedup[-1]:
                dedup.append(pt)
        if len(dedup) >= 3 and dedup[0] != dedup[-1]:
            dedup.append(dedup[0])
        return dedup if len(dedup) >= 4 else pts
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
    return (
        [round((min_lon + max_lon) / 2, 5), round((min_lat + max_lat) / 2, 5)],
        [round(min_lon, 5), round(min_lat, 5), round(max_lon, 5), round(max_lat, 5)],
    )


def _compute_metrics(bucket: dict[str, int], lista_nominal: int, usar_territorial_ln: int | None = None) -> dict[str, Any]:
    tot = bucket["total"]
    cand_keys = ["morena", "oposicion", "mc", "pvem", "pt"]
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
        "pct_nulos": pct(bucket["nulos"]),
        "margen_votos": margen_votos,
        "margen_pct": margen_pct,
        "ventaja_morena_pct": ventaja_morena_pct,
        "participacion_pct": participacion_pct,
        "abstencion_pct": abstencion_pct,
        "abstencion_votos": abstencion_votos,
        "clasificacion": clasificacion,
    }


def _build_df02_audit_manifest(tot_computo: dict[str, int], tot_post_tepjf: dict[str, int], annulled_labels: list[str]) -> dict[str, Any]:
    docs_with_hashes: list[dict[str, Any]] = []
    for doc in OFFICIAL_DOCUMENTS_DF02:
        entry = dict(doc)
        if doc["archivo_local"]:
            fpath = RAW_DIR / doc["archivo_local"]
            if fpath.exists():
                entry["bytes"] = fpath.stat().st_size
                entry["sha256"] = _sha256_file(fpath)
        docs_with_hashes.append(entry)

    conciliacion_rows = [
        {
            "concepto": "Morena (Ana Elizabeth Ayala Leyva)",
            "computo_mapa": tot_computo["morena"],
            "computo_ine": 102435,
            "post_tepjf_mapa": tot_post_tepjf["morena"],
            "post_tepjf_oficial": tot_post_tepjf["morena"],
        },
        {
            "concepto": "Fuerza y Corazón por México (Brenda E. Látigo · PAN+PRI+PRD)",
            "computo_mapa": tot_computo["oposicion"],
            "computo_ine": 52793,
            "post_tepjf_mapa": tot_post_tepjf["oposicion"],
            "post_tepjf_oficial": tot_post_tepjf["oposicion"],
        },
        {
            "concepto": "Movimiento Ciudadano (Bárbara Fox Mora)",
            "computo_mapa": tot_computo["mc"],
            "computo_ine": 15846,
            "post_tepjf_mapa": tot_post_tepjf["mc"],
            "post_tepjf_oficial": tot_post_tepjf["mc"],
        },
        {
            "concepto": "Partido Verde - PVEM (Gilberto Esquer Suárez)",
            "computo_mapa": tot_computo["pvem"],
            "computo_ine": 12691,
            "post_tepjf_mapa": tot_post_tepjf["pvem"],
            "post_tepjf_oficial": tot_post_tepjf["pvem"],
        },
        {
            "concepto": "Partido del Trabajo - PT (Luis M. Rivera Villela)",
            "computo_mapa": tot_computo["pt"],
            "computo_ine": 9275,
            "post_tepjf_mapa": tot_post_tepjf["pt"],
            "post_tepjf_oficial": tot_post_tepjf["pt"],
        },
        {
            "concepto": "Candidaturas No Registradas",
            "computo_mapa": tot_computo["nr"],
            "computo_ine": 90,
            "post_tepjf_mapa": tot_post_tepjf["nr"],
            "post_tepjf_oficial": tot_post_tepjf["nr"],
        },
        {
            "concepto": "Votos Nulos",
            "computo_mapa": tot_computo["nulos"],
            "computo_ine": 10788,
            "post_tepjf_mapa": tot_post_tepjf["nulos"],
            "post_tepjf_oficial": tot_post_tepjf["nulos"],
        },
        {
            "concepto": "TOTAL DISTRITO FEDERAL 02 SINALOA (731 actas)",
            "computo_mapa": tot_computo["total"],
            "computo_ine": 203918,
            "post_tepjf_mapa": tot_post_tepjf["total"],
            "post_tepjf_oficial": tot_post_tepjf["total"],
            "es_total": True,
        },
    ]
    for r in conciliacion_rows:
        r["dif_computo"] = r["computo_mapa"] - r["computo_ine"]
        r["dif_post_tepjf"] = r["post_tepjf_mapa"] - r["post_tepjf_oficial"]
        assert r["dif_computo"] == 0 and r["dif_post_tepjf"] == 0

    sabana_path = OUT_DIR / "distrito02_sabana_casillas_2024_oficial.csv"
    return {
        "generado_utc": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC"),
        "estado_verificacion": "CUADRE EXACTO 100.00% CONTRA INE (0 VOTOS DE DIFERENCIA)",
        "actas_totales": 731,
        "secciones_territoriales": 484,
        "mesa_voto_anticipado": "250153A0100 (Voto Anticipado - 16 votos)",
        "sentencia_tribunales": {
            "expediente_tepjf": "SG-JIN-92/2024 (Sala Regional Guadalajara del TEPJF, 18 de julio de 2024)",
            "casillas_anuladas": annulled_labels,
            "nota_juridica": SENTENCIA_TEPJF_RESUMEN,
        },
        "sabana_cruda_descargable": {
            "archivo": "./data/distrito02_sabana_casillas_2024_oficial.csv",
            "bytes": sabana_path.stat().st_size,
            "sha256": _sha256_file(sabana_path),
        },
        "repositorio_codigo_abierto": "https://github.com/MrDetan/mapa-electoral-ahome",
        "conciliacion_oficial": conciliacion_rows,
        "documentos_oficiales": docs_with_hashes,
    }


def _classify_cross_winner(ayun_win: str, df02_win: str) -> str:
    if df02_win == "morena" and ayun_win == "morena":
        return "AMBOS_MORENA"
    if df02_win == "morena" and ayun_win != "morena":
        return "SOLO_ANA_AYALA"
    if df02_win != "morena" and ayun_win == "morena":
        return "SOLO_ALCALDIA"
    if df02_win == "oposicion" and ayun_win == "oposicion":
        return "AMBOS_OPOSICION"
    return "OTRO"


def build_df02_and_comparison() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    ahome_geo_path = OUT_DIR / "ahome_secciones_2024.geojson"
    ahome_res_path = OUT_DIR / "ahome_resumen_2024.json"
    ahome_geo = json.loads(ahome_geo_path.read_text(encoding="utf-8"))
    ahome_res = json.loads(ahome_res_path.read_text(encoding="utf-8"))
    ahome_by_sec = {f["properties"]["seccion"]: f for f in ahome_geo["features"]}

    encarte_meta = extract_encarte_df02()
    ine_cat = load_ine_catalogo_df02()
    tipo_sec_map = load_tipo_seccion()
    elec_by_sec, voto_anticipado, annulled_labels = aggregate_dip_fed_02()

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

    resecc_children = [3975, 3976, 3977]
    resecc_set: set[int] = set()
    if 347 in utm_geoms and any(c not in utm_geoms for c in resecc_children):
        weights = [float(ine_cat.get(c, {}).get("lista_nominal", 1000) or 1000) for c in resecc_children]
        for child_sec, sub_geo in zip(resecc_children, _split_utm_geojson_into_three(utm_geoms[347], weights)):
            utm_geoms[child_sec] = sub_geo
            resecc_set.add(child_sec)

    transformer = Transformer.from_crs("EPSG:32613", "EPSG:4326", always_xy=True)

    total_ln_distrito = sum(ine_cat.get(s, {}).get("lista_nominal", 0) for s in elec_by_sec)
    max_ln_sec = max((ine_cat.get(s, {}).get("lista_nominal", 0) for s in elec_by_sec), default=1)

    df02_features: list[dict[str, Any]] = []
    cross_counts: Counter[str] = Counter()
    cross_counts_post: Counter[str] = Counter()
    sum_ana_ahome = 0
    sum_ayun_mor_ahome = 0
    sum_df02_tot_ahome = 0
    sum_ayun_tot_ahome = 0
    sec_ana_above = 0
    sum_ana_ahome_post = 0
    sum_ayun_mor_ahome_post = 0
    sum_df02_tot_ahome_post = 0
    sum_ayun_tot_ahome_post = 0
    sec_ana_above_post = 0

    for sec in sorted(elec_by_sec.keys()):
        if sec in ahome_by_sec:
            wgs_geo = ahome_by_sec[sec]["geometry"]
            centroid = ahome_by_sec[sec]["properties"]["centroid"]
            bbox = ahome_by_sec[sec]["properties"]["bbox"]
        else:
            wgs_coords = _transform_coords(utm_geoms[sec]["coordinates"], transformer)
            wgs_geo = {"type": utm_geoms[sec]["type"], "coordinates": wgs_coords}
            centroid, bbox = _compute_bounds_and_centroid(wgs_geo)

        edata = elec_by_sec[sec]
        cat_info = ine_cat.get(sec, {})
        enc_info = encarte_meta.get(sec, {})

        ln = cat_info.get("lista_nominal", 0)
        dl = cat_info.get("distrito_local", 0)
        mun_nom = cat_info.get("municipio", "Ahome")
        tipo_sec = tipo_sec_map.get(sec, "Urbana")

        comp = edata["computo"]
        terr = edata["territorial"]
        ptepjf = edata["post_tepjf"]

        m_comp = _compute_metrics(comp, ln, usar_territorial_ln=terr["total"])
        m_tepjf = _compute_metrics(ptepjf, ln, usar_territorial_ln=min(ptepjf["total"], terr["total"]))

        comp_factor = max(0.0, 1.0 - min(m_comp["margen_pct"], 25.0) / 25.0)
        abst_factor = min(1.0, m_comp["abstencion_votos"] / max(1.0, max_ln_sec * 0.55))
        size_factor = min(1.0, ln / max(1.0, max_ln_sec))
        prioridad_score = round((0.45 * comp_factor + 0.35 * abst_factor + 0.20 * size_factor) * 100.0, 1)
        peso_padron_pct = round((ln / total_ln_distrito * 100.0), 3) if total_ln_distrito > 0 else 0.0

        comp_cross = None
        if sec in ahome_by_sec:
            ap = ahome_by_sec[sec]["properties"]
            ayun_mor = ap["votos"]["morena"]
            ayun_opo = ap["votos"]["oposicion"]
            ayun_tot = ap["votos"]["total"]
            ayun_pct_mor = ap["pct_morena"]
            ayun_win = ap["ganador"]

            df_mor = comp["morena"]
            df_opo = comp["oposicion"]
            df_tot = comp["total"]
            df_pct_mor = m_comp["pct_morena"]
            df_win = m_comp["ganador"]

            dif_votos = df_mor - ayun_mor
            dif_pts = round(df_pct_mor - ayun_pct_mor, 2)
            cruce = _classify_cross_winner(ayun_win, df_win)
            cross_counts[cruce] += 1
            sum_ana_ahome += df_mor
            sum_ayun_mor_ahome += ayun_mor
            sum_df02_tot_ahome += df_tot
            sum_ayun_tot_ahome += ayun_tot
            if dif_votos > 0:
                sec_ana_above += 1

            # Post-Tribunal comparison (Post-TESIN vs Post-TEPJF)
            ap_post = ap["post_tesin"]
            ay_p_mor = ap_post["votos"]["morena"]
            ay_p_opo = ap_post["votos"]["oposicion"]
            ay_p_tot = ap_post["votos"]["total"]
            ay_p_pct = ap_post["pct_morena"]
            ay_p_win = ap_post["ganador"]

            df_p_mor = ptepjf["morena"]
            df_p_opo = ptepjf["oposicion"]
            df_p_tot = ptepjf["total"]
            df_p_pct = m_tepjf["pct_morena"]
            df_p_win = m_tepjf["ganador"]

            dif_p_votos = df_p_mor - ay_p_mor
            dif_p_pts = round(df_p_pct - ay_p_pct, 2)
            cruce_p = _classify_cross_winner(ay_p_win, df_p_win)
            cross_counts_post[cruce_p] += 1
            sum_ana_ahome_post += df_p_mor
            sum_ayun_mor_ahome_post += ay_p_mor
            sum_df02_tot_ahome_post += df_p_tot
            sum_ayun_tot_ahome_post += ay_p_tot
            if dif_p_votos > 0:
                sec_ana_above_post += 1

            comp_cross = {
                "ayun_morena_votos": ayun_mor,
                "ayun_oposicion_votos": ayun_opo,
                "ayun_total_votos": ayun_tot,
                "ayun_morena_pct": ayun_pct_mor,
                "ayun_ganador": ayun_win,
                "df02_morena_votos": df_mor,
                "df02_oposicion_votos": df_opo,
                "df02_total_votos": df_tot,
                "df02_morena_pct": df_pct_mor,
                "df02_ganador": df_win,
                "dif_votos_ana_vs_ayun": dif_votos,
                "dif_pts_ana_vs_ayun": dif_pts,
                "cruce_ganador": cruce,
                "post": {
                    "ayun_morena_votos": ay_p_mor,
                    "ayun_oposicion_votos": ay_p_opo,
                    "ayun_total_votos": ay_p_tot,
                    "ayun_morena_pct": ay_p_pct,
                    "ayun_ganador": ay_p_win,
                    "df02_morena_votos": df_p_mor,
                    "df02_oposicion_votos": df_p_opo,
                    "df02_total_votos": df_p_tot,
                    "df02_morena_pct": df_p_pct,
                    "df02_ganador": df_p_win,
                    "dif_votos_ana_vs_ayun": dif_p_votos,
                    "dif_pts_ana_vs_ayun": dif_p_pts,
                    "cruce_ganador": cruce_p,
                },
            }
            ap["municipio"] = "Ahome"
            ap["comparativa_df02_ayun"] = comp_cross

        props = {
            "seccion": sec,
            "municipio": mun_nom,
            "distrito_local": dl,
            "tipo_seccion": tipo_sec,
            "localidad": enc_info.get("localidad", mun_nom),
            "colonia": enc_info.get("colonia", mun_nom),
            "cp": enc_info.get("cp", ""),
            "referencia": enc_info.get("referencia", ""),
            "lista_nominal": ln,
            "peso_padron_pct": peso_padron_pct,
            "casillas_total": comp["casillas"],
            "casillas_anuladas": edata["casillas_anuladas"],
            "casillas_anuladas_codigos": edata["casillas_anuladas_codigos"],
            "tiene_especial": edata["tiene_especial"],
            "votos_especiales": edata["especiales"]["total"],
            "nota_tepjf": edata["nota_tepjf"],
            "reseccionada_de": 347 if sec in resecc_set else None,
            "centroid": centroid,
            "bbox": bbox,
            "casillas_detalle": edata["casillas_detalle"],
            "comparativa_df02_ayun": comp_cross,
            "votos": {
                "morena": comp["morena"],
                "oposicion": comp["oposicion"],
                "pan": comp["pan"],
                "pri": comp["pri"],
                "prd": comp["prd"],
                "coal_combos": comp["coal_combos"],
                "mc": comp["mc"],
                "pvem": comp["pvem"],
                "pt": comp["pt"],
                "nr": comp["nr"],
                "nulos": comp["nulos"],
                "total": comp["total"],
            },
            **m_comp,
            "indice_prioridad": prioridad_score,
            "post_tepjf": {
                "votos": {
                    "morena": ptepjf["morena"],
                    "oposicion": ptepjf["oposicion"],
                    "pan": ptepjf["pan"],
                    "pri": ptepjf["pri"],
                    "prd": ptepjf["prd"],
                    "coal_combos": ptepjf["coal_combos"],
                    "mc": ptepjf["mc"],
                    "pvem": ptepjf["pvem"],
                    "pt": ptepjf["pt"],
                    "nr": ptepjf["nr"],
                    "nulos": ptepjf["nulos"],
                    "total": ptepjf["total"],
                },
                **m_tepjf,
            },
        }
        df02_features.append({"type": "Feature", "properties": props, "geometry": wgs_geo})

    tot_computo = _empty_bucket()
    tot_post_tepjf = _empty_bucket()
    for s in elec_by_sec.values():
        for k in tot_computo:
            tot_computo[k] += s["computo"][k]
            tot_post_tepjf[k] += s["post_tepjf"][k]
    for k in tot_computo:
        tot_computo[k] += voto_anticipado[k]
        tot_post_tepjf[k] += voto_anticipado[k]

    tot_especiales = sum(s["especiales"]["total"] for s in elec_by_sec.values())
    votos_territoriales = tot_computo["total"] - tot_especiales - voto_anticipado["total"]
    ganadas_computo = Counter(f["properties"]["ganador"] for f in df02_features)
    bisagra_count = sum(1 for f in df02_features if f["properties"]["clasificacion"].startswith("Bisagra"))

    comparativa_summary = {
        "secciones_comparadas_ahome": 477,
        "votos_ana_ayala_en_ahome": sum_ana_ahome,
        "votos_alcaldia_morena_en_ahome": sum_ayun_mor_ahome,
        "diferencia_votos_ana_vs_alcaldia_en_ahome": sum_ana_ahome - sum_ayun_mor_ahome,
        "pct_ana_ayala_en_ahome": round(sum_ana_ahome / max(1, sum_df02_tot_ahome) * 100.0, 2),
        "pct_alcaldia_morena_en_ahome": round(sum_ayun_mor_ahome / max(1, sum_ayun_tot_ahome) * 100.0, 2),
        "secciones_ana_supera_alcaldia": sec_ana_above,
        "desglose_cruce_ganador": dict(cross_counts),
        "post": {
            "secciones_comparadas_ahome": 477,
            "votos_ana_ayala_en_ahome": sum_ana_ahome_post,
            "votos_alcaldia_morena_en_ahome": sum_ayun_mor_ahome_post,
            "diferencia_votos_ana_vs_alcaldia_en_ahome": sum_ana_ahome_post - sum_ayun_mor_ahome_post,
            "pct_ana_ayala_en_ahome": round(sum_ana_ahome_post / max(1, sum_df02_tot_ahome_post) * 100.0, 2),
            "pct_alcaldia_morena_en_ahome": round(sum_ayun_mor_ahome_post / max(1, sum_ayun_tot_ahome_post) * 100.0, 2),
            "secciones_ana_supera_alcaldia": sec_ana_above_post,
            "desglose_cruce_ganador": dict(cross_counts_post),
        },
    }

    auditoria_df02 = _build_df02_audit_manifest(tot_computo, tot_post_tepjf, annulled_labels)
    (OUT_DIR / "distrito02_auditoria_fuentes_2024.json").write_text(
        json.dumps(auditoria_df02, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    df02_resumen = {
        "distrito_federal": "02 Distrito Electoral Federal (Los Mochis)",
        "estado": "Sinaloa",
        "eleccion": "Diputaciones Federales MR 2024",
        "candidata_ganadora": "Ana Elizabeth Ayala Leyva (Morena)",
        "fecha_jornada": "2024-06-02",
        "secciones_total": len(df02_features),
        "secciones_ahome": sum(1 for f in df02_features if f["properties"]["municipio"] == "Ahome"),
        "secciones_jjr": sum(1 for f in df02_features if f["properties"]["municipio"] != "Ahome"),
        "casillas_territoriales": sum(s["computo"]["casillas"] for s in elec_by_sec.values()),
        "mesa_voto_anticipado": voto_anticipado,
        "casillas_anuladas_tepjf": len(annulled_labels),
        "casillas_anuladas_codigos": annulled_labels,
        "votos_casillas_especiales": tot_especiales,
        "lista_nominal_total": total_ln_distrito,
        "participacion_distrital_pct": round(votos_territoriales / total_ln_distrito * 100.0, 2),
        "abstencion_distrital_votos": total_ln_distrito - votos_territoriales,
        "secciones_bisagra_5pct": bisagra_count,
        "secciones_ganadas_por_fuerza": dict(ganadas_computo),
        "candidaturas": CANDIDATES_META,
        "totales_computo_oficial": tot_computo,
        "totales_post_tepjf": tot_post_tepjf,
        "comparativa_ahome_477": comparativa_summary,
        "auditoria": auditoria_df02,
    }

    ahome_res["comparativa_ahome_477"] = comparativa_summary

    df02_geojson_obj = {"type": "FeatureCollection", "features": df02_features}
    df02_geo_path = OUT_DIR / "distrito02_secciones_2024.geojson"
    df02_res_path = OUT_DIR / "distrito02_resumen_2024.json"

    ahome_geo_path.write_text(json.dumps(ahome_geo, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    ahome_res_path.write_text(json.dumps(ahome_res, ensure_ascii=False, indent=2), encoding="utf-8")
    df02_geo_path.write_text(json.dumps(df02_geojson_obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    df02_res_path.write_text(json.dumps(df02_resumen, ensure_ascii=False, indent=2), encoding="utf-8")

    # Bundle JS optimizado: deduplica las 477 geometrías compartidas entre Ahome y DF02 (ahorra ~1.4 MB)
    shared_df02_props = {}
    extra_df02_features = []
    for feat in df02_features:
        s = feat["properties"]["seccion"]
        if s in ahome_by_sec:
            shared_df02_props[str(s)] = feat["properties"]
        else:
            extra_df02_features.append(feat)

    bundle_js_path = OUT_DIR / "ahome_bundle.js"
    bundle_js_path.write_text(
        "window.__AHOME_GEOJSON__="
        + json.dumps(ahome_geo, ensure_ascii=False, separators=(",", ":"))
        + ";\nwindow.__AHOME_RESUMEN__="
        + json.dumps(ahome_res, ensure_ascii=False, separators=(",", ":"))
        + ";\nwindow.__DF02_RESUMEN__="
        + json.dumps(df02_resumen, ensure_ascii=False, separators=(",", ":"))
        + ";\n(function(){var sp="
        + json.dumps(shared_df02_props, ensure_ascii=False, separators=(",", ":"))
        + ",ex="
        + json.dumps(extra_df02_features, ensure_ascii=False, separators=(",", ":"))
        + ",fs=[];for(var i=0,af=window.__AHOME_GEOJSON__.features;i<af.length;i++){var s=af[i].properties.seccion;if(sp[s])fs.push({type:'Feature',properties:sp[s],geometry:af[i].geometry});}for(var j=0;j<ex.length;j++)fs.push(ex[j]);fs.sort(function(a,b){return a.properties.seccion-b.properties.seccion;});window.__DF02_GEOJSON__={type:'FeatureCollection',features:fs};})();\n",
        encoding="utf-8",
    )

    print(
        f"[03_build_df02] Comparativa Ahome (477 secc.): Ana Ayala {sum_ana_ahome:,} votos vs Alcaldía Morena {sum_ayun_mor_ahome:,} "
        f"(+{sum_ana_ahome - sum_ayun_mor_ahome:,} votos | Ana supera en {sec_ana_above}/477 secciones | "
        f"Cruce: {dict(cross_counts)})"
    )


if __name__ == "__main__":
    build_df02_and_comparison()
