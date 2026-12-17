"""
01_fetch_data.py
Descarga automatizada de insumos oficiales para el Mapa Electoral de Ahome 2024:
1. Resultados por casilla y cómputo municipal Ayuntamiento 2024 (IEES Sinaloa / post-TESIN).
2. Catálogo oficial de casillas y Lista Nominal PEF 2024 (INE Cómputos 2024).
3. Cartografía seccional de Sinaloa (INE Marco Geográfico Electoral) y catálogo urbano/rural.
4. Encarte oficial 2024 de ubicación de casillas en Sinaloa (IEES / INE) para colonias y localidades.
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
        "name": "Resultados Ayuntamiento 2024 por casilla (IEES Sinaloa / post-tribunal)",
        "url": "https://raw.githubusercontent.com/emagar/elecRetrns/master/datosBrutos/sin2024aycasilla-post-trife.csv",
        "dest": "sin2024aycasilla-post-trife.csv",
        "verify_ssl": True,
    },
    {
        "name": "Cómputo Municipal Oficial 2024 Sinaloa (control de validación)",
        "url": "https://raw.githubusercontent.com/emagar/elecRetrns/master/datosBrutos/sin2024aymu-post-trife.csv",
        "dest": "sin2024aymu-post-trife.csv",
        "verify_ssl": True,
    },
    {
        "name": "Catálogo Oficial de Casillas y Lista Nominal 2024 (INE)",
        "url": "https://computos2024.ine.mx/20240602_CATALOGO_CASILLAS_PEF24.zip",
        "dest": "20240602_CATALOGO_CASILLAS_PEF24.zip",
        "verify_ssl": False,
    },
    {
        "name": "Catálogo Seccional Urbano/Rural Sinaloa (INE)",
        "url": "https://raw.githubusercontent.com/emagar/mxDistritos/master/equivSecc/reseccionamiento2025/catalogos2025/Catalogo-sin.csv",
        "dest": "Catalogo-sin.csv",
        "verify_ssl": True,
    },
    {
        "name": "Shapefile Secciones Sinaloa (.shp)",
        "url": "https://raw.githubusercontent.com/emagar/mxDistritos/master/mapasComparados/sec/shp/sec2021/sin/SECCION.shp",
        "dest": "SECCION.shp",
        "verify_ssl": True,
    },
    {
        "name": "Shapefile Secciones Sinaloa (.shx)",
        "url": "https://raw.githubusercontent.com/emagar/mxDistritos/master/mapasComparados/sec/shp/sec2021/sin/SECCION.shx",
        "dest": "SECCION.shx",
        "verify_ssl": True,
    },
    {
        "name": "Shapefile Secciones Sinaloa (.dbf)",
        "url": "https://raw.githubusercontent.com/emagar/mxDistritos/master/mapasComparados/sec/shp/sec2021/sin/SECCION.dbf",
        "dest": "SECCION.dbf",
        "verify_ssl": True,
    },
    {
        "name": "Shapefile Secciones Sinaloa (.prj)",
        "url": "https://raw.githubusercontent.com/emagar/mxDistritos/master/mapasComparados/sec/shp/sec2021/sin/SECCION.prj",
        "dest": "SECCION.prj",
        "verify_ssl": True,
    },
    {
        "name": "Encarte Oficial Ubicación de Casillas Sinaloa 2024 (IEES)",
        "url": "https://www.ieesinaloa.mx/wp-content/uploads/2024/04/UBICACION-E-INTEGRACION-DE-MESAS-DIRECTIVAS-DE-CASILLAS-ENCARTE.pdf",
        "dest": "encarte_sinaloa_2024.pdf",
        "verify_ssl": False,
    },
]


def fetch_all(force: bool = False) -> None:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    headers = {"User-Agent": "Mozilla/5.0 (MapaElectoralAhome/1.0)"}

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
    parser = argparse.ArgumentParser(description="Descarga insumos electorales y cartográficos de Ahome 2024.")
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
