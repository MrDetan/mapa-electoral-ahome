"""
02_build_dataset.py
Pipeline ETL geoelectoral auditable para Ahome 2024 (Ayuntamiento):
- Lee directamente el archivo oficial `Tablas-de-Resultados-PEL-2023-2024-Sinaloa.zip`
  descargado del servidor gubernamental del IEES Sinaloa (`www.ieesinaloa.mx`).
- Exporta intacta la sábana oficial de las 716 casillas de Ahome (`ahome_sabana_casillas_2024_oficial.csv`)
  para verificación independiente en Excel.
- Integra desglose casilla por casilla (`B`, `C1`, `C2`, `E1`, `S1`, etc.) dentro de cada sección,
  cruzado con la Lista Nominal por casilla del Catálogo Oficial del INE (`computos2024.ine.mx`).
- Documenta las 11 casillas anuladas con sus expedientes judiciales exactos:
  `TESIN-INC-16/2024`, `TESIN-JDP-42/2024`, `TESIN-INC-17/2024` y confirmación federal
  Sala Regional Guadalajara `SG-JRC-466/2024` (18 de octubre de 2024).
- Calcula huellas criptográficas `SHA-256` de cada archivo fuente oficial y tabla de conciliación 1 a 1.
"""

from __future__ import annotations

import csv
from datetime import datetime, timezone
import hashlib
import io
import json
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

IEES_COAL_COLS = [
    "C_PAN_PRI_PRD_PAS",
    "C_PAN_PRI_PRD",
    "C_PAN_PRI_PAS",
    "C_PAN_PRD_PAS",
    "C_PRI_PRD_PAS",
    "C_PAN_PRI",
    "C_PAN_PRD",
    "C_PAN_PAS",
    "C_PRI_PRD",
    "C_PRI_PAS",
    "C_PRD_PAS",
]

SENTENCIA_JUDICIAL_RESUMEN = (
    "Sentencia TESIN (expedientes TESIN-INC-16/2024, TESIN-JDP-42/2024 y TESIN-INC-17/2024 Acumulados), "
    "confirmada por la Sala Regional Guadalajara del TEPJF el 18/oct/2024 (SG-JRC-466/2024 y Acumulados)."
)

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

OFFICIAL_DOCUMENTS = [
    {
        "titulo": "Base de Datos Oficial por Casilla PEL 2023-2024 (ZIP/CSV)",
        "institucion": "IEES Sinaloa",
        "dominio": "www.ieesinaloa.mx",
        "url": "https://www.ieesinaloa.mx/wp-content/uploads/Transparencia/SecretariaEjecutiva/RESULTADOS2024/Tablas-de-Resultados-PEL-2023-2024-Sinaloa.zip",
        "archivo_local": "Tablas-de-Resultados-PEL-2023-2024-Sinaloa.zip",
        "descripcion": "Fuente primaria de los votos de las 716 actas de casilla del Ayuntamiento de Ahome.",
    },
    {
        "titulo": "Resultados Finales Oficiales Ayuntamientos Post-TEPJF (PDF)",
        "institucion": "IEES Sinaloa",
        "dominio": "www.ieesinaloa.mx",
        "url": "https://www.ieesinaloa.mx/wp-content/uploads/Transparencia/SecretariaEjecutiva/RESULTADOS2024/RESULTADOS_ELECTORALES_PROCESO_ELECTORAL_LOCAL_2023-2024_SINALOA-finales_desc_casillas_anuladas.pdf",
        "archivo_local": "RESULTADOS_FINALES_IEES_2024_POST_TEPJF.pdf",
        "descripcion": "Cuadro oficial definitivo de Ayuntamientos con nota de las 11 casillas anuladas (SG-JRC-466/2024).",
    },
    {
        "titulo": "Catálogo Oficial de Casillas y Lista Nominal PEF 2024 (ZIP/CSV)",
        "institucion": "INE",
        "dominio": "computos2024.ine.mx",
        "url": "https://computos2024.ine.mx/20240602_CATALOGO_CASILLAS_PEF24.zip",
        "archivo_local": "20240602_CATALOGO_CASILLAS_PEF24.zip",
        "descripcion": "Lista Nominal definitiva aprobada para cada casilla y sección el 2 de junio de 2024.",
    },
    {
        "titulo": "Encarte Oficial de Ubicación de Casillas Sinaloa 2024 (PDF)",
        "institucion": "IEES Sinaloa / INE",
        "dominio": "www.ieesinaloa.mx",
        "url": "https://www.ieesinaloa.mx/wp-content/uploads/2024/04/UBICACION-E-INTEGRACION-DE-MESAS-DIRECTIVAS-DE-CASILLAS-ENCARTE.pdf",
        "archivo_local": "encarte_sinaloa_2024.pdf",
        "descripcion": "Domicilio, colonia, localidad, código postal y escuela/parque de cada sección de Ahome.",
    },
    {
        "titulo": "Planos Cartográficos Municipales Oficiales 2024 — 1. Ahome (ZIP/PDF)",
        "institucion": "IEES Sinaloa",
        "dominio": "www.ieesinaloa.mx",
        "url": "https://www.ieesinaloa.mx/wp-content/uploads/Transparencia/Organizacion/GeoMpal/2024/1-Ahome.zip",
        "archivo_local": "",
        "descripcion": "Cartas geográficas oficiales del municipio de Ahome publicadas por el IEES Sinaloa.",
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


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _normalize_iees_casilla_code(tipo_cas: str, id_cas: int, ext_cont: int) -> str:
    """Convierte códigos INE (TIPO_CASILLA, ID_CASILLA, EXT_CONTIGUA) al formato IEES ('B', 'C1', 'E1', 'E1C1', 'S1')."""
    t = tipo_cas.upper()
    if t == "B":
        return "B"
    if t == "C":
        return f"C{id_cas}"
    if t == "S":
        return f"S{id_cas}"
    if t == "E":
        if ext_cont > 0:
            return f"E{id_cas}C{ext_cont}"
        return f"E{id_cas}"
    return f"{t}{id_cas}"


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


def load_ine_catalogo() -> tuple[dict[int, dict[str, Any]], dict[tuple[int, str], int]]:
    """Carga Lista Nominal oficial 2024 por sección y por casilla individual desde el catálogo del INE."""
    zip_path = RAW_DIR / "20240602_CATALOGO_CASILLAS_PEF24.zip"
    with zipfile.ZipFile(zip_path, "r") as zf:
        raw_bytes = zf.read("20240602_CATALOGO_CASILLAS_PEF24.csv")
    text = raw_bytes.decode("latin1", errors="replace")
    lines = text.splitlines()
    if lines and lines[0].startswith("sep="):
        lines = lines[1:]

    by_sec: dict[int, dict[str, Any]] = {}
    ln_by_casilla: dict[tuple[int, str], int] = {}

    reader = csv.DictReader(lines, delimiter="|")
    for row in reader:
        ent = _int(_clean_ine_token(row["ID_ENTIDAD"]))
        mun = _int(_clean_ine_token(row["ID_MUNICIPIO"]))
        if ent != 25 or mun != 1:
            continue
        sec = _int(_clean_ine_token(row["SECCION"]))
        tipo_cas = _clean_ine_token(row["TIPO_CASILLA"]).upper()
        id_cas = _int(_clean_ine_token(row["ID_CASILLA"]))
        ext_cont = _int(_clean_ine_token(row["EXT_CONTIGUA"]))
        ln = _int(_clean_ine_token(row["LISTA_NOMINAL"]))
        dl = _int(_clean_ine_token(row["ID_DISTRITO_LOCAL"]))

        iees_code = _normalize_iees_casilla_code(tipo_cas, id_cas, ext_cont)
        ln_by_casilla[(sec, iees_code)] = ln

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
    return by_sec, ln_by_casilla


def load_tipo_seccion() -> dict[int, str]:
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


def _parse_iees_row(row: list[str], col_idx: dict[str, int]) -> dict[str, Any]:
    g = lambda name: row[col_idx[name]].strip() if col_idx[name] < len(row) else ""
    pan = _int(g("PAN"))
    pri = _int(g("PRI"))
    prd = _int(g("PRD"))
    pas = _int(g("PAS"))
    combos = sum(_int(g(c)) for c in IEES_COAL_COLS)
    oposicion = pan + pri + prd + pas + combos

    obs = row[35].strip() if len(row) > 35 else ""
    is_annulled = "ANULADA" in obs.upper()

    return {
        "distrito_local": _int(g("ID_DISTRITO_LOCAL")),
        "seccion_raw": g("SECCION"),
        "casilla": g("TIPO_CASILLA").upper(),
        "morena": _int(g("MORENA")),
        "oposicion": oposicion,
        "pan": pan,
        "pri": pri,
        "prd": prd,
        "pas": pas,
        "coal_combos": combos,
        "mc": _int(g("MC")),
        "pvem": _int(g("PVEM")),
        "pt": _int(g("PT")),
        "pes": _int(g("PES")),
        "nr": _int(g("VCN")),
        "nulos": _int(g("VN")),
        "total": _int(g("TOTAL_VOTOS")),
        "anulada": is_annulled,
        "observacion_oficial": obs,
    }


def _add_parsed_to_bucket(bucket: dict[str, int], parsed: dict[str, Any]) -> None:
    for k in ("morena", "oposicion", "pan", "pri", "prd", "pas", "coal_combos", "mc", "pvem", "pt", "pes", "nr", "nulos", "total"):
        bucket[k] += parsed[k]
    bucket["casillas"] += 1


def aggregate_official_iees_data(
    ln_by_casilla: dict[tuple[int, str], int],
) -> tuple[dict[int, dict[str, Any]], dict[str, int], list[str]]:
    """
    Lee directamente `Tablas-de-Resultados-PEL-2023-2024-Sinaloa.zip` del IEES Sinaloa,
    exporta la sábana oficial cruda de Ahome (716 actas) y agrupa por sección conservando cada casilla.
    """
    iees_zip_path = RAW_DIR / "Tablas-de-Resultados-PEL-2023-2024-Sinaloa.zip"
    with zipfile.ZipFile(iees_zip_path, "r") as zf:
        csv_bytes = zf.read("Tablas-de-Resultados-PEL-2023-2024-Sinaloa/SIN_AYUNTAMIENTO_2024.csv")

    csv_text = csv_bytes.decode("utf-8-sig", errors="replace")
    all_rows = list(csv.reader(io.StringIO(csv_text)))
    header = list(all_rows[0])
    if len(header) >= 36 and not header[35].strip():
        header[35] = "OBSERVACIONES_TRIBUNAL_TESIN_TEPJF"

    col_idx = {name.strip(): idx for idx, name in enumerate(header) if name.strip()}

    ahome_raw_rows: list[list[str]] = []
    by_sec: dict[int, dict[str, Any]] = {}
    voto_anticipado = _empty_bucket()
    annulled_labels: list[str] = []

    for row in all_rows[1:]:
        if len(row) < 10:
            continue
        if _int(row[col_idx["ID_MUNICIPIO_LOCAL"]]) != 1:
            continue

        ahome_raw_rows.append(row)
        parsed = _parse_iees_row(row, col_idx)
        sec_raw = parsed["seccion_raw"]
        cas_code = parsed["casilla"]
        is_special = cas_code.startswith("S")

        if not sec_raw.isdigit():
            _add_parsed_to_bucket(voto_anticipado, parsed)
            continue

        sec = int(sec_raw)
        if parsed["anulada"]:
            annulled_labels.append(f"{sec}-{cas_code}")

        rec = by_sec.setdefault(
            sec,
            {
                "computo": _empty_bucket(),
                "territorial": _empty_bucket(),
                "post_tesin": _empty_bucket(),
                "especiales": _empty_bucket(),
                "casillas_anuladas": 0,
                "casillas_anuladas_codigos": [],
                "tiene_especial": False,
                "nota_tesin": "",
                "casillas_detalle": [],
            },
        )

        _add_parsed_to_bucket(rec["computo"], parsed)
        if is_special:
            rec["tiene_especial"] = True
            _add_parsed_to_bucket(rec["especiales"], parsed)
        else:
            _add_parsed_to_bucket(rec["territorial"], parsed)

        if parsed["anulada"]:
            rec["casillas_anuladas"] += 1
            rec["casillas_anuladas_codigos"].append(f"{sec}-{cas_code}")
            rec["nota_tesin"] = parsed["observacion_oficial"] or SENTENCIA_JUDICIAL_RESUMEN
        else:
            _add_parsed_to_bucket(rec["post_tesin"], parsed)

        cas_ln = 0 if is_special else ln_by_casilla.get((sec, cas_code), 0)
        rec["casillas_detalle"].append(
            {
                "casilla": cas_code,
                "ln": cas_ln,
                "morena": parsed["morena"],
                "oposicion": parsed["oposicion"],
                "pan": parsed["pan"],
                "pri": parsed["pri"],
                "prd": parsed["prd"],
                "pas": parsed["pas"],
                "coal_combos": parsed["coal_combos"],
                "mc": parsed["mc"],
                "pvem": parsed["pvem"],
                "pt": parsed["pt"],
                "pes": parsed["pes"],
                "nr": parsed["nr"],
                "nulos": parsed["nulos"],
                "total": parsed["total"],
                "anulada": parsed["anulada"],
                "especial": is_special,
            }
        )

    # Exportar sábana oficial intacta de las 716 actas de Ahome para auditoría abierta en Excel
    sabana_out = OUT_DIR / "ahome_sabana_casillas_2024_oficial.csv"
    buf = io.StringIO()
    writer = csv.writer(buf, lineterminator="\r\n")
    writer.writerow(header[:36])
    for r in ahome_raw_rows:
        padded = (r + [""] * 36)[:36]
        writer.writerow(padded)
    sabana_out.write_text("\ufeff" + buf.getvalue(), encoding="utf-8")

    # Verificación matemática exacta contra cifras oficiales del IEES Sinaloa
    calc_tot = sum(s["computo"]["total"] for s in by_sec.values()) + voto_anticipado["total"]
    calc_mor = sum(s["computo"]["morena"] for s in by_sec.values()) + voto_anticipado["morena"]
    calc_opo = sum(s["computo"]["oposicion"] for s in by_sec.values()) + voto_anticipado["oposicion"]
    calc_mor_tesin = sum(s["post_tesin"]["morena"] for s in by_sec.values()) + voto_anticipado["morena"]
    calc_opo_tesin = sum(s["post_tesin"]["oposicion"] for s in by_sec.values()) + voto_anticipado["oposicion"]

    assert len(ahome_raw_rows) == 716, f"Se esperaban 716 actas en Ahome, se leyeron {len(ahome_raw_rows)}"
    assert calc_tot == 196057 and calc_mor == 83213 and calc_opo == 79034
    assert len(annulled_labels) == 11 and calc_mor_tesin == 82115 and calc_opo_tesin == 78354

    print(
        f"[02_build_dataset] Fuente directa IEES Sinaloa validada al 100%: "
        f"716 actas | Cómputo: {calc_tot:,} | Post-TESIN/TEPJF: Morena {calc_mor_tesin:,} vs Coalición {calc_opo_tesin:,}."
    )
    return by_sec, voto_anticipado, annulled_labels


def _clip_ring_halfplane(
    ring: list[tuple[float, float]],
    axis: int,
    bound: float,
    keep_geq: bool,
) -> list[tuple[float, float]]:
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


def build_audit_manifest(
    tot_computo: dict[str, int],
    tot_post_tesin: dict[str, int],
    annulled_labels: list[str],
) -> dict[str, Any]:
    """Construye el manifiesto criptográfico SHA-256 y la tabla de conciliación 1 a 1 contra el IEES."""
    docs_with_hashes: list[dict[str, Any]] = []
    for doc in OFFICIAL_DOCUMENTS:
        entry = dict(doc)
        if doc["archivo_local"]:
            fpath = RAW_DIR / doc["archivo_local"]
            if fpath.exists():
                entry["bytes"] = fpath.stat().st_size
                entry["sha256"] = _sha256_file(fpath)
        docs_with_hashes.append(entry)

    # Tabla de conciliación matemática 1 a 1 (Base Oficial IEES Sinaloa)
    conciliacion_rows = [
        {
            "concepto": "Morena (Gerardo Vargas Landeros)",
            "computo_mapa": tot_computo["morena"],
            "computo_iees": 83213,
            "post_tesin_mapa": tot_post_tesin["morena"],
            "post_tesin_iees": 82115,
        },
        {
            "concepto": "Fuerza y Corazón por Sinaloa (PAN+PRI+PRD+PAS)",
            "computo_mapa": tot_computo["oposicion"],
            "computo_iees": 79034,
            "post_tesin_mapa": tot_post_tesin["oposicion"],
            "post_tesin_iees": 78354,
        },
        {
            "concepto": "Movimiento Ciudadano (Héctor Álvarez Ortiz)",
            "computo_mapa": tot_computo["mc"],
            "computo_iees": 10959,
            "post_tesin_mapa": tot_post_tesin["mc"],
            "post_tesin_iees": 10837,
        },
        {
            "concepto": "Partido Verde - PVEM (Rosa M. Velázquez)",
            "computo_mapa": tot_computo["pvem"],
            "computo_iees": 6517,
            "post_tesin_mapa": tot_post_tesin["pvem"],
            "post_tesin_iees": 6424,
        },
        {
            "concepto": "Partido del Trabajo - PT (Dolores M. Paino)",
            "computo_mapa": tot_computo["pt"],
            "computo_iees": 5257,
            "post_tesin_mapa": tot_post_tesin["pt"],
            "post_tesin_iees": 5200,
        },
        {
            "concepto": "Encuentro Solidario - PES (Maribel Flores)",
            "computo_mapa": tot_computo["pes"],
            "computo_iees": 1303,
            "post_tesin_mapa": tot_post_tesin["pes"],
            "post_tesin_iees": 1297,
        },
        {
            "concepto": "Candidaturas No Registradas",
            "computo_mapa": tot_computo["nr"],
            "computo_iees": 102,
            "post_tesin_mapa": tot_post_tesin["nr"],
            "post_tesin_iees": 101,
        },
        {
            "concepto": "Votos Nulos",
            "computo_mapa": tot_computo["nulos"],
            "computo_iees": 9672,
            "post_tesin_mapa": tot_post_tesin["nulos"],
            "post_tesin_iees": 9543,
        },
        {
            "concepto": "TOTAL MUNICIPAL AHOME (716 actas)",
            "computo_mapa": tot_computo["total"],
            "computo_iees": 196057,
            "post_tesin_mapa": tot_post_tesin["total"],
            "post_tesin_iees": 193871,
            "es_total": True,
        },
    ]

    for r in conciliacion_rows:
        r["dif_computo"] = r["computo_mapa"] - r["computo_iees"]
        r["dif_post_tesin"] = r["post_tesin_mapa"] - r["post_tesin_iees"]
        assert r["dif_computo"] == 0 and r["dif_post_tesin"] == 0, f"Descuadre en auditoría: {r}"

    sabana_path = OUT_DIR / "ahome_sabana_casillas_2024_oficial.csv"
    return {
        "generado_utc": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC"),
        "estado_verificacion": "CUADRE EXACTO 100.00% (0 VOTOS DE DIFERENCIA)",
        "actas_totales_ahome": 716,
        "secciones_territoriales": 477,
        "mesa_voto_anticipado": "MESA 1 (VA - 16 votos)",
        "sentencia_tribunales": {
            "expedientes_tesin": ["TESIN-INC-16/2024", "TESIN-JDP-42/2024", "TESIN-INC-17/2024"],
            "expediente_tepjf": "SG-JRC-466/2024 y Acumulados (Sala Regional Guadalajara, 18 de octubre de 2024)",
            "casillas_anuladas_11": annulled_labels,
            "nota_cuadro_resumen_pdf": (
                "En la base oficial por casilla del IEES (SIN_AYUNTAMIENTO_2024.csv) la suma exacta sin las 11 casillas "
                "anuladas es 193,871 votos (Morena 82,115; Coalición 78,354; MC 10,837; Nulos 9,543). En el cuadro PDF "
                "estatal resumido del IEES, los votos cruzados de coalición se distribuyen entre PAN, PRI, PRD y PAS "
                "(sumando los mismos 78,354) y MC refleja un ajuste jurisdiccional de 9 votos (10,828) y 2 nulos (9,545) "
                "para un total de 193,864."
            ),
        },
        "sabana_cruda_descargable": {
            "archivo": "./data/ahome_sabana_casillas_2024_oficial.csv",
            "bytes": sabana_path.stat().st_size,
            "sha256": _sha256_file(sabana_path),
        },
        "repositorio_codigo_abierto": "https://github.com/MrDetan/mapa-electoral-ahome",
        "conciliacion_oficial": conciliacion_rows,
        "documentos_oficiales": docs_with_hashes,
    }


def build_all() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    encarte_meta = extract_encarte_metadata()
    ine_cat, ln_by_casilla = load_ine_catalogo()
    tipo_sec_map = load_tipo_seccion()
    elec_by_sec, voto_anticipado, annulled_labels = aggregate_official_iees_data(ln_by_casilla)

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
            "casillas_anuladas_codigos": edata["casillas_anuladas_codigos"],
            "tiene_especial": edata["tiene_especial"],
            "votos_especiales": edata["especiales"]["total"],
            "nota_tesin": edata["nota_tesin"],
            "reseccionada_de": 347 if sec in resecc_set else None,
            "centroid": centroid,
            "bbox": bbox,
            "casillas_detalle": edata["casillas_detalle"],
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
            **m_comp,
            "indice_prioridad": prioridad_score,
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

    auditoria_manifest = build_audit_manifest(tot_computo, tot_post_tesin, annulled_labels)
    auditoria_path = OUT_DIR / "auditoria_fuentes_2024.json"
    auditoria_path.write_text(json.dumps(auditoria_manifest, ensure_ascii=False, indent=2), encoding="utf-8")

    resumen = {
        "municipio": "Ahome",
        "estado": "Sinaloa",
        "eleccion": "Ayuntamiento 2024 (Presidencia Municipal)",
        "fecha_jornada": "2024-06-02",
        "secciones_total": len(features),
        "casillas_territoriales": sum(s["computo"]["casillas"] for s in elec_by_sec.values()),
        "mesa_voto_anticipado": voto_anticipado,
        "casillas_anuladas_tesin": len(annulled_labels),
        "casillas_anuladas_codigos": annulled_labels,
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
        "auditoria": auditoria_manifest,
        "fuentes": [
            "Instituto Electoral del Estado de Sinaloa (IEES) - Base de Datos Oficial PEL 2023-2024 (www.ieesinaloa.mx)",
            "Tribunal Electoral del Estado de Sinaloa (TESIN) y Sala Regional Guadalajara TEPJF (SG-JRC-466/2024)",
            "Instituto Nacional Electoral (INE) - Catálogo de Casillas y Lista Nominal PEF 2024 (computos2024.ine.mx)",
        ],
    }

    resumen_path = OUT_DIR / "ahome_resumen_2024.json"
    resumen_path.write_text(json.dumps(resumen, ensure_ascii=False, indent=2), encoding="utf-8")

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
    print(f"[02_build_dataset] GeoJSON con actas por casilla: {geojson_path} ({kb_geo:,.1f} KB)")
    print(f"[02_build_dataset] Sábana oficial cruda (716 actas): {OUT_DIR / 'ahome_sabana_casillas_2024_oficial.csv'}")
    print(f"[02_build_dataset] Manifiesto SHA-256 de auditoría: {auditoria_path}")


if __name__ == "__main__":
    build_all()
