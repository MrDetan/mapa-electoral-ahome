"""
01_fetch_data.py
Descarga automatizada de insumos primarios oficiales (.mx) para el Mapa Electoral de Ahome 2024:
1. Base de datos oficial por casilla PEL 2023-2024 (IEES Sinaloa - ieesinaloa.mx).
2. Acta resumen oficial definitiva post-TEPJF con descuento de casillas anuladas (IEES Sinaloa - ieesinaloa.mx).
3. Catálogo oficial de casillas y Lista Nominal Definitiva PEF 2024 (INE - computos2024.ine.mx).
4. Encarte oficial 2024 de ubicación de casillas en Sinaloa (IEES / INE - ieesinaloa.mx).
5. Marco Geográfico Electoral Seccional de Sinaloa (INE).
"""

from __future__ import annotations

import argparse
from pathlib import Path
import sys
import urllib3
import requests

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

ROOT_DIR = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT_DIR / "data" / "raw"

SOURCES = [
    {
        "id": "iees_tablas_casilla_2024",
        "institution": "IEES Sinaloa (Servidor Oficial .mx)",
        "name": "Tablas Oficiales de Resultados por Casilla PEL 2023-2024 (ZIP/CSV)",
        "url": "https://www.ieesinaloa.mx/wp-content/uploads/Transparencia/SecretariaEjecutiva/RESULTADOS2024/Tablas-de-Resultados-PEL-2023-2024-Sinaloa.zip",
        "dest": "Tablas-de-Resultados-PEL-2023-2024-Sinaloa.zip",
        "verify_ssl": False,
        "official_domain": True,
    },
    {
        "id": "iees_resumen_final_pdf_2024",
        "institution": "IEES Sinaloa (Servidor Oficial .mx)",
        "name": "Resultados Finales Oficiales Ayuntamientos 2023-2024 Post-TEPJF (PDF)",
        "url": "https://www.ieesinaloa.mx/wp-content/uploads/Transparencia/SecretariaEjecutiva/RESULTADOS2024/RESULTADOS_ELECTORALES_PROCESO_ELECTORAL_LOCAL_2023-2024_SINALOA-finales_desc_casillas_anuladas.pdf",
        "dest": "RESULTADOS_FINALES_IEES_2024_POST_TEPJF.pdf",
        "verify_ssl": False,
        "official_domain": True,
    },
    {
        "id": "ine_catalogo_casillas_ln_2024",
        "institution": "INE Cómputos Distritales 2024 (Servidor Oficial .mx)",
        "name": "Catálogo Oficial de Casillas y Lista Nominal PEF 2024 (ZIP/CSV)",
        "url": "https://computos2024.ine.mx/20240602_CATALOGO_CASILLAS_PEF24.zip",
        "dest": "20240602_CATALOGO_CASILLAS_PEF24.zip",
        "verify_ssl": False,
        "official_domain": True,
    },
    {
        "id": "ine_computos_federales_2024",
        "institution": "INE Cómputos Distritales 2024 (Servidor Oficial .mx)",
        "name": "Base de Datos Oficial Cómputos Distritales PEF 2024 — Diputaciones Federales (ZIP/CSV)",
        "url": "https://computos2024.ine.mx/20240608_2030_COMPUTOS.zip",
        "dest": "20240608_2030_COMPUTOS.zip",
        "verify_ssl": False,
        "official_domain": True,
    },
    {
        "id": "iees_encarte_ubicacion_2024",
        "institution": "IEES Sinaloa / INE (Servidor Oficial .mx)",
        "name": "Encarte Oficial de Ubicación de Mesas Directivas de Casilla 2024 (PDF)",
        "url": "https://www.ieesinaloa.mx/wp-content/uploads/2024/04/UBICACION-E-INTEGRACION-DE-MESAS-DIRECTIVAS-DE-CASILLAS-ENCARTE.pdf",
        "dest": "encarte_sinaloa_2024.pdf",
        "verify_ssl": False,
        "official_domain": True,
    },
    {
        "id": "ine_catalogo_urbano_rural",
        "institution": "INE Marco Geográfico Electoral (Espejo Académico)",
        "name": "Catálogo Seccional Urbano/Mixto/Rural Sinaloa",
        "url": "https://raw.githubusercontent.com/emagar/mxDistritos/master/equivSecc/reseccionamiento2025/catalogos2025/Catalogo-sin.csv",
        "dest": "Catalogo-sin.csv",
        "verify_ssl": True,
        "official_domain": False,
    },
    {
        "id": "ine_shp_seccion",
        "institution": "INE Marco Geográfico Electoral",
        "name": "Shapefile Secciones Electorales Sinaloa (.shp)",
        "url": "https://raw.githubusercontent.com/emagar/mxDistritos/master/mapasComparados/sec/shp/sec2021/sin/SECCION.shp",
        "dest": "SECCION.shp",
        "verify_ssl": True,
        "official_domain": False,
    },
    {
        "id": "ine_shx_seccion",
        "institution": "INE Marco Geográfico Electoral",
        "name": "Shapefile Secciones Electorales Sinaloa (.shx)",
        "url": "https://raw.githubusercontent.com/emagar/mxDistritos/master/mapasComparados/sec/shp/sec2021/sin/SECCION.shx",
        "dest": "SECCION.shx",
        "verify_ssl": True,
        "official_domain": False,
    },
    {
        "id": "ine_dbf_seccion",
        "institution": "INE Marco Geográfico Electoral",
        "name": "Shapefile Secciones Electorales Sinaloa (.dbf)",
        "url": "https://raw.githubusercontent.com/emagar/mxDistritos/master/mapasComparados/sec/shp/sec2021/sin/SECCION.dbf",
        "dest": "SECCION.dbf",
        "verify_ssl": True,
        "official_domain": False,
    },
    {
        "id": "ine_prj_seccion",
        "institution": "INE Marco Geográfico Electoral",
        "name": "Shapefile Secciones Electorales Sinaloa (.prj)",
        "url": "https://raw.githubusercontent.com/emagar/mxDistritos/master/mapasComparados/sec/shp/sec2021/sin/SECCION.prj",
        "dest": "SECCION.prj",
        "verify_ssl": True,
        "official_domain": False,
    },
]


def fetch_all(force: bool = False) -> None:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    headers = {"User-Agent": "Mozilla/5.0 (MapaElectoralAhome/1.1)"}

    print(f"[01_fetch_data] Carpeta destino: {RAW_DIR}")
    for item in SOURCES:
        dest_path = RAW_DIR / item["dest"]
        if dest_path.exists() and dest_path.stat().st_size > 100 and not force:
            kb = dest_path.stat().st_size / 1024
            print(f"  [CACHE] {item['dest']} ({kb:,.1f} KB) - {item['name']}")
            continue

        print(f"  [GET]   Descargando {item['name']}...")
        resp = requests.get(
            item["url"],
            headers=headers,
            verify=item["verify_ssl"],
            timeout=60,
        )
        resp.raise_for_status()
        if len(resp.content) < 100:
            raise RuntimeError(f"Archivo demasiado pequeño o inválido: {item['url']}")
        dest_path.write_bytes(resp.content)
        kb = len(resp.content) / 1024
        print(f"          Guardado: {item['dest']} ({kb:,.1f} KB)")

    print("[01_fetch_data] Todos los insumos oficiales están listos.")


def main() -> int:
    parser = argparse.ArgumentParser(description="Descarga insumos electorales y cartográficos oficiales de Ahome 2024.")
    parser.add_argument("--force", action="store_true", help="Fuerza la redescarga aunque existan en caché.")
    args = parser.parse_args()
    try:
        fetch_all(force=args.force)
        return 0
    except Exception as exc:
        print(f"[ERROR] Falló la descarga de datos: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
