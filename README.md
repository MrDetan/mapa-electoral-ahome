# Atlas Electoral Ahome 2024 — Inteligencia Territorial por Sección

Aplicación web estática lista para **GitHub Pages** y pipeline automatizado en Python para analizar los resultados oficiales de la elección de **Ayuntamiento (Presidencia Municipal) 2024 en Ahome, Sinaloa**, desglosados en sus **477 secciones electorales**.

## Capas de análisis incluidas

1. **Ganador y Ventaja:** Escala divergente por margen porcentual entre Morena y la coalición *Fuerza y Corazón por Sinaloa* (PAN-PRI-PRD-PAS).
2. **Secciones Bisagra (Competitividad):** Identifica las **83 secciones** con margen menor a 5 puntos porcentuales donde se define la elección.
3. **Prioridad Estratégica (0–100):** Índice compuesto que pondera estrechez del margen (45%), volumen de abstencionismo movilizable (35%) y tamaño de Lista Nominal (20%).
4. **Abstencionismo:** Porcentaje y bolsa bruta de electores en Lista Nominal que no votaron en 2024 (**157,482 ciudadanos** en todo Ahome).
5. **Participación Ciudadana (%):** Comparativa frente al promedio municipal (**55.38%**).
6. **Fuerza por Partido / Candidatura:** Mapas individuales para Morena, Coalición Opositora, voto individual en boleta de **PAN**, **PRI**, **PAS**, **PRD**, así como **MC**, **PVEM**, **PT** y **PES**.
7. **Peso Lista Nominal:** Volumen electoral de cada sección.

Además incluye:
- **Conmutador Cómputo Oficial vs. Post-TESIN:** Alterna entre el Cómputo Municipal Oficial (**196,057 votos**) y el resultado tras deducir las **11 casillas anuladas por el TESIN** (**193,871 votos**).
- **Buscador por sección, colonia o sindicatura:** Datos extraídos del Encarte Oficial 2024 (Los Mochis, Topolobampo, Higuera de Zaragoza, Villa de Ahome, San Miguel Zapotitlán, El Carrizo, etc.).
- **Exportación a CSV:** Descarga en un clic la tabla filtrada lista para Excel.

---

## Cómo regenerar los datos (Pipeline automatizado)

Los archivos procesados (`data/ahome_secciones_2024.geojson` y `data/ahome_resumen_2024.json`) ya están generados y listos para publicar. Si deseas volver a descargar los insumos oficiales y reconstruir todo desde cero:

```powershell
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt
.\.venv\Scripts\python run_pipeline.py
```

Para probar localmente en tu navegador:

```powershell
python -m http.server 8080
```
Y abre `http://localhost:8080`.

---

## Cómo publicar gratis en GitHub Pages

1. Crea un repositorio nuevo en GitHub (puede ser público, o privado si tienes GitHub Pro) y sube esta carpeta:
   ```powershell
   git init
   git add .
   git commit -m "Atlas Electoral Ahome 2024"
   git branch -M main
   git remote add origin https://github.com/TU_USUARIO/mapa-electoral-ahome.git
   git push -u origin main
   ```
2. En tu repositorio de GitHub ve a **Settings → Pages**.
3. En **Build and deployment → Source**, elige **GitHub Actions** (ya incluye `.github/workflows/pages.yml`) o **Deploy from a branch (`main` / `/ (root)`)**.
4. En menos de 1 minuto tendrás el enlace público listo para abrir en laptop, tablet o celular.
