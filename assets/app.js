/* global L */
(() => {
  "use strict";

  const PARTY_INFO = {
    morena: { short: "MORENA", name: "Gerardo Vargas Landeros", label: "Morena", color: "#8B1E3F" },
    oposicion: { short: "PAN-PRI-PRD-PAS", name: "José Domingo Vázquez Márquez", label: "Fuerza y Corazón por Sinaloa", color: "#1D4ED8" },
    pan: { short: "PAN (solo)", name: "Boleta individual PAN", label: "Partido Acción Nacional", color: "#1E40AF" },
    pri: { short: "PRI (solo)", name: "Boleta individual PRI", label: "Partido Revolucionario Institucional", color: "#0F766E" },
    pas: { short: "PAS (solo)", name: "Boleta individual PAS", label: "Partido Sinaloense", color: "#0284C7" },
    prd: { short: "PRD (solo)", name: "Boleta individual PRD", label: "Partido de la Revolución Democrática", color: "#CA8A04" },
    mc: { short: "MC", name: "Héctor Álvarez Ortiz", label: "Movimiento Ciudadano", color: "#EA580C" },
    pvem: { short: "PVEM", name: "Rosa Margarita Velázquez Valdez", label: "Partido Verde (PVEM)", color: "#15803D" },
    pt: { short: "PT", name: "Dolores Margarita Paino Villegas", label: "Partido del Trabajo (PT)", color: "#DC2626" },
    pes: { short: "PES", name: "Maribel Flores Islas", label: "Encuentro Solidario (PES)", color: "#6D28D9" },
    EMPATE: { short: "EMPATE", name: "Empate técnico", label: "Empate en 1.º lugar", color: "#D97706" },
    SIN_VOTOS: { short: "ANULADA", name: "Casilla anulada", label: "Sin votación válida", color: "#94A3B8" },
  };

  const PARTY_RAMPS = {
    morena: ["#FCE8EE", "#F4B8C8", "#D96B8A", "#B03058", "#6E132F"],
    oposicion: ["#DBEAFE", "#93C5FD", "#3B82F6", "#1D4ED8", "#1E3A8A"],
    pan: ["#DBEAFE", "#93C5FD", "#3B82F6", "#1D4ED8", "#1E3A8A"],
    pri: ["#CCFBF1", "#5EEAD4", "#14B8A6", "#0F766E", "#134E4A"],
    pas: ["#E0F2FE", "#7DD3FC", "#0EA5E9", "#0369A1", "#0C4A6E"],
    prd: ["#FEF9C3", "#FDE047", "#EAB308", "#CA8A04", "#854D0E"],
    mc: ["#FFEDD5", "#FDBA74", "#FB923C", "#EA580C", "#9A3412"],
    pvem: ["#DCFCE7", "#86EFAC", "#22C55E", "#15803D", "#14532D"],
    pt: ["#FEE2E2", "#FCA5A5", "#EF4444", "#B91C1C", "#7F1D1D"],
    pes: ["#EDE9FE", "#C4B5FD", "#8B5CF6", "#6D28D9", "#4C1D95"],
  };

  const fmtInt = new Intl.NumberFormat("es-MX");
  const fmtPct = (n) => `${Number(n || 0).toFixed(1)}%`;

  const state = {
    geojson: null,
    resumen: null,
    mode: "computo", // "computo" | "post_tesin"
    layer: "ganador", // "ganador" | "competitividad" | "prioridad" | "abstencion" | "participacion" | "fuerza" | "padron"
    party: "morena",
    dl: "ALL",
    tipo: "ALL",
    focus: "ALL",
    opacity: 0.74,
    selectedSeccion: null,
    rankingSort: "prioridad",
    prioQuery: "",
    actasQuery: "",
    actasFilter: "ALL",
    onlyMochis: false,
    activeView: "mapa",
    map: null,
    geoLayer: null,
    layerBySeccion: new Map(),
    propsBySeccion: new Map(),
    basemaps: {},
    labelsOverlay: null,
    fullBounds: null,
  };

  function getActiveMetrics(props) {
    if (state.mode === "post_tesin" && props.post_tesin) {
      return {
        votos: props.post_tesin.votos,
        ganador: props.post_tesin.ganador,
        segundo: props.post_tesin.segundo,
        pct_morena: props.post_tesin.pct_morena,
        pct_oposicion: props.post_tesin.pct_oposicion,
        pct_mc: props.post_tesin.pct_mc,
        pct_pvem: props.post_tesin.pct_pvem,
        pct_pt: props.post_tesin.pct_pt,
        pct_pes: props.post_tesin.pct_pes,
        pct_nulos: props.post_tesin.pct_nulos,
        margen_votos: props.post_tesin.margen_votos,
        margen_pct: props.post_tesin.margen_pct,
        ventaja_morena_pct: props.post_tesin.ventaja_morena_pct,
        participacion_pct: props.post_tesin.participacion_pct,
        abstencion_pct: props.post_tesin.abstencion_pct,
        abstencion_votos: props.post_tesin.abstencion_votos,
        clasificacion: props.post_tesin.clasificacion,
      };
    }
    return {
      votos: props.votos,
      ganador: props.ganador,
      segundo: props.segundo,
      pct_morena: props.pct_morena,
      pct_oposicion: props.pct_oposicion,
      pct_mc: props.pct_mc,
      pct_pvem: props.pct_pvem,
      pct_pt: props.pct_pt,
      pct_pes: props.pct_pes,
      pct_nulos: props.pct_nulos,
      margen_votos: props.margen_votos,
      margen_pct: props.margen_pct,
      ventaja_morena_pct: props.ventaja_morena_pct,
      participacion_pct: props.participacion_pct,
      abstencion_pct: props.abstencion_pct,
      abstencion_votos: props.abstencion_votos,
      clasificacion: props.clasificacion,
    };
  }

  function getPartyShare(votos, partyKey) {
    if (!votos || !votos.total) return 0;
    return ((votos[partyKey] || 0) / votos.total) * 100;
  }

  function getPartyBreaks(partyKey) {
    if (partyKey === "morena" || partyKey === "oposicion") {
      return [25, 35, 45, 55];
    }
    if (partyKey === "pan" || partyKey === "pri") {
      return [8, 15, 22, 30];
    }
    if (partyKey === "pas" || partyKey === "mc") {
      return [3, 6, 10, 15];
    }
    return [1.5, 3, 5, 8];
  }

  function pickRampColor(val, breaks, ramp) {
    if (val < breaks[0]) return ramp[0];
    if (val < breaks[1]) return ramp[1];
    if (val < breaks[2]) return ramp[2];
    if (val < breaks[3]) return ramp[3];
    return ramp[4];
  }

  function getFeatureColor(props, m) {
    if (m.votos.total === 0 && state.layer !== "padron") {
      return "#CBD5E1";
    }

    switch (state.layer) {
      case "ganador": {
        if (m.ganador === "EMPATE") return "#D97706";
        if (m.ganador === "morena") {
          if (m.margen_pct >= 20) return "#6E132F";
          if (m.margen_pct >= 10) return "#9E2248";
          if (m.margen_pct >= 5) return "#CF5C7E";
          return "#ECA4B8";
        }
        if (m.ganador === "oposicion") {
          if (m.margen_pct >= 20) return "#1E3A8A";
          if (m.margen_pct >= 10) return "#1D4ED8";
          if (m.margen_pct >= 5) return "#60A5FA";
          return "#93C5FD";
        }
        return (PARTY_INFO[m.ganador] && PARTY_INFO[m.ganador].color) || "#64748B";
      }
      case "competitividad": {
        const mg = m.margen_pct;
        if (mg < 2.5) return "#991B1B";
        if (mg < 5.0) return "#EA580C";
        if (mg < 10.0) return "#F59E0B";
        if (mg < 18.0) return "#FDE68A";
        return "#E2E8F0";
      }
      case "prioridad": {
        const p = props.indice_prioridad;
        return pickRampColor(p, [38, 50, 62, 72], ["#DCFCE7", "#86EFAC", "#10B981", "#047857", "#064E3B"]);
      }
      case "abstencion": {
        return pickRampColor(m.abstencion_pct, [36, 43, 50, 57], ["#FFEDD5", "#FED7AA", "#FB923C", "#C2410C", "#7C2D12"]);
      }
      case "participacion": {
        return pickRampColor(m.participacion_pct, [45, 52, 58, 65], ["#F1F5F9", "#CCFBF1", "#5EEAD4", "#0D9488", "#115E59"]);
      }
      case "fuerza": {
        const pct = getPartyShare(m.votos, state.party);
        const breaks = getPartyBreaks(state.party);
        const ramp = PARTY_RAMPS[state.party] || PARTY_RAMPS.morena;
        return pickRampColor(pct, breaks, ramp);
      }
      case "padron": {
        return pickRampColor(props.lista_nominal, [400, 700, 1000, 1400], ["#F1F5F9", "#CBD5E1", "#94A3B8", "#475569", "#0F172A"]);
      }
      default:
        return "#64748B";
    }
  }

  function matchesFilters(props, m) {
    if (state.onlyMochis && props.localidad !== "Los Mochis") return false;
    if (state.dl !== "ALL" && String(props.distrito_local) !== state.dl) return false;
    if (state.tipo !== "ALL" && props.tipo_seccion !== state.tipo) return false;

    if (state.focus === "BISAGRA" && !(m.votos.total > 0 && m.margen_pct < 5.0)) return false;
    if (state.focus === "COMPETIDA" && !(m.votos.total > 0 && m.margen_pct < 10.0)) return false;
    if (state.focus === "ALTA_ABST" && !(m.abstencion_pct > 48.0)) return false;
    if (state.focus === "ANULADAS" && !(props.casillas_anuladas > 0)) return false;

    return true;
  }

  function isUnfilteredFullMunicipality() {
    return !state.onlyMochis && state.dl === "ALL" && state.tipo === "ALL" && state.focus === "ALL";
  }

  function styleFeature(feature) {
    const props = feature.properties;
    const m = getActiveMetrics(props);
    const active = matchesFilters(props, m);
    const isSelected = state.selectedSeccion === props.seccion;

    if (!active) {
      return {
        fillColor: "#1e293b",
        fillOpacity: 0.14,
        color: "#334155",
        weight: 0.45,
        opacity: 0.25,
      };
    }

    return {
      fillColor: getFeatureColor(props, m),
      fillOpacity: isSelected ? Math.min(0.95, state.opacity + 0.14) : state.opacity,
      color: isSelected ? "#ECEEF0" : "#0B0C0D",
      weight: isSelected ? 2.6 : 0.85,
      opacity: isSelected ? 1 : 0.75,
    };
  }

  function buildTooltipHTML(props) {
    const m = getActiveMetrics(props);
    const winInfo = PARTY_INFO[m.ganador] || PARTY_INFO.SIN_VOTOS;
    let metricLabel = "Ganador";
    let metricVal = `${winInfo.short} (${m.ganador === "morena" ? fmtPct(m.pct_morena) : m.ganador === "oposicion" ? fmtPct(m.pct_oposicion) : fmtPct(m.margen_pct)})`;

    if (state.layer === "competitividad") {
      metricLabel = "Margen 1.º vs 2.º";
      metricVal = `${fmtPct(m.margen_pct)} (${fmtInt.format(m.margen_votos)} v.)`;
    } else if (state.layer === "prioridad") {
      metricLabel = "Prioridad campaña";
      metricVal = `${props.indice_prioridad} / 100`;
    } else if (state.layer === "abstencion") {
      metricLabel = "Abstención";
      metricVal = `${fmtPct(m.abstencion_pct)} (${fmtInt.format(m.abstencion_votos)} elect.)`;
    } else if (state.layer === "participacion") {
      metricLabel = "Participación";
      metricVal = `${fmtPct(m.participacion_pct)}`;
    } else if (state.layer === "fuerza") {
      const pInfo = PARTY_INFO[state.party];
      const pct = getPartyShare(m.votos, state.party);
      metricLabel = pInfo.short;
      metricVal = `${fmtPct(pct)} (${fmtInt.format(m.votos[state.party] || 0)} v.)`;
    } else if (state.layer === "padron") {
      metricLabel = "Lista Nominal";
      metricVal = `${fmtInt.format(props.lista_nominal)} elect.`;
    }

    return `
      <div class="tt-head">
        <span>Sección ${props.seccion}</span>
        <span style="color:#93C5FD">${props.tipo_seccion}</span>
      </div>
      <div class="tt-col">${props.colonia} · ${props.localidad}</div>
      <div class="tt-metric">
        <span>${metricLabel}:</span>
        <strong>${metricVal}</strong>
      </div>
    `;
  }

  function renderLegend() {
    const el = document.getElementById("map-legend");
    let title = "";
    let sub = "";
    let rows = [];

    if (state.layer === "ganador") {
      title = "Ganador 2024";
      sub = "Ventaja sobre 2.º lugar";
      rows = [
        ["#6E132F", "Morena sólido (≥ 10 pts)"],
        ["#CF5C7E", "Morena cerrado (< 10 pts)"],
        ["#60A5FA", "Coalición cerrado (< 10 pts)"],
        ["#1E3A8A", "Coalición sólido (≥ 10 pts)"],
        ["#D97706", "Empate"],
      ];
    } else if (state.layer === "competitividad") {
      title = "Secciones Bisagra";
      sub = "Margen 1.º vs 2.º lugar";
      rows = [
        ["#991B1B", "Muy cerrada (< 2.5%)"],
        ["#EA580C", "Bisagra (2.5% – 5%)"],
        ["#F59E0B", "Competida (5% – 10%)"],
        ["#E2E8F0", "Definida (≥ 10%)"],
      ];
    } else if (state.layer === "prioridad") {
      title = "Índice de Prioridad Estratégica";
      sub = "Combina margen estrecho + bolsa de abstención + padrón";
      rows = [
        ["#064E3B", "Prioridad máxima (≥ 72 / 100)"],
        ["#047857", "Alta (62 – 72)"],
        ["#10B981", "Media-alta (50 – 62)"],
        ["#86EFAC", "Moderada (38 – 50)"],
        ["#DCFCE7", "Baja (< 38)"],
      ];
    } else if (state.layer === "abstencion") {
      title = "Abstencionismo Electoral 2024";
      sub = "% de la Lista Nominal que no acudió a votar";
      rows = [
        ["#7C2D12", "Muy alto (≥ 57%)"],
        ["#C2410C", "Alto (50% – 57%)"],
        ["#FB923C", "Medio (43% – 50%)"],
        ["#FED7AA", "Bajo (36% – 43%)"],
        ["#FFEDD5", "Muy bajo (< 36%)"],
      ];
    } else if (state.layer === "participacion") {
      title = "Participación Ciudadana (%)";
      sub = "Promedio municipal 2024: 55.4%";
      rows = [
        ["#115E59", "Muy alta (≥ 65%)"],
        ["#0D9488", "Alta (58% – 65%)"],
        ["#5EEAD4", "Media (52% – 58%)"],
        ["#CCFBF1", "Baja (45% – 52%)"],
        ["#F1F5F9", "Muy baja (< 45%)"],
      ];
    } else if (state.layer === "fuerza") {
      const pInfo = PARTY_INFO[state.party];
      const breaks = getPartyBreaks(state.party);
      const ramp = PARTY_RAMPS[state.party] || PARTY_RAMPS.morena;
      title = `Fuerza Electoral: ${pInfo.short}`;
      sub = `% sobre votación total emitida en la sección`;
      rows = [
        [ramp[4], `≥ ${breaks[3]}%`],
        [ramp[3], `${breaks[2]}% – ${breaks[3]}%`],
        [ramp[2], `${breaks[1]}% – ${breaks[2]}%`],
        [ramp[1], `${breaks[0]}% – ${breaks[1]}%`],
        [ramp[0], `< ${breaks[0]}%`],
      ];
    } else if (state.layer === "padron") {
      title = "Densidad Electoral (Lista Nominal)";
      sub = "Ciudadanos con credencial vigente por sección";
      rows = [
        ["#0F172A", "≥ 1,400 electores"],
        ["#475569", "1,000 – 1,399 electores"],
        ["#94A3B8", "700 – 999 electores"],
        ["#CBD5E1", "400 – 699 electores"],
        ["#F1F5F9", "< 400 electores"],
      ];
    }

    el.innerHTML = `
      <h4 class="legend-title">${title}</h4>
      <p class="legend-sub">${sub}</p>
      <div class="legend-items">
        ${rows
          .map(
            ([col, lbl]) => `
          <div class="legend-row">
            <span class="legend-swatch" style="background:${col}"></span>
            <span>${lbl}</span>
          </div>`
          )
          .join("")}
      </div>
    `;
  }

  function renderSummaryPane() {
    const features = state.geojson.features;
    const activeFeatures = [];
    for (const f of features) {
      const m = getActiveMetrics(f.properties);
      if (matchesFilters(f.properties, m)) {
        activeFeatures.push({ props: f.properties, m });
      }
    }

    const agg = {
      morena: 0,
      oposicion: 0,
      pan: 0,
      pri: 0,
      prd: 0,
      pas: 0,
      coal_combos: 0,
      mc: 0,
      pvem: 0,
      pt: 0,
      pes: 0,
      nr: 0,
      nulos: 0,
      total: 0,
      ln: 0,
      casillas: 0,
      especiales: 0,
      bisagras: 0,
    };
    const wonCounts = { morena: 0, oposicion: 0, otros: 0 };

    for (const { props, m } of activeFeatures) {
      const v = m.votos;
      agg.morena += v.morena;
      agg.oposicion += v.oposicion;
      agg.pan += v.pan;
      agg.pri += v.pri;
      agg.prd += v.prd;
      agg.pas += v.pas;
      agg.coal_combos += v.coal_combos;
      agg.mc += v.mc;
      agg.pvem += v.pvem;
      agg.pt += v.pt;
      agg.pes += v.pes;
      agg.nr += v.nr;
      agg.nulos += v.nulos;
      agg.total += v.total;
      agg.ln += props.lista_nominal;
      agg.casillas += props.casillas_total - (state.mode === "post_tesin" ? props.casillas_anuladas : 0);
      agg.especiales += props.votos_especiales || 0;
      if (v.total > 0 && m.margen_pct < 5.0) agg.bisagras += 1;

      if (m.ganador === "morena") wonCounts.morena += 1;
      else if (m.ganador === "oposicion") wonCounts.oposicion += 1;
      else wonCounts.otros += 1;
    }

    // Si no hay filtros territoriales activos, sumar Mesa de Voto Anticipado (16 votos) para cuadrar 100% con acta municipal
    const fullMuni = isUnfilteredFullMunicipality();
    if (fullMuni && state.resumen && state.resumen.mesa_voto_anticipado) {
      const va = state.resumen.mesa_voto_anticipado;
      agg.morena += va.morena;
      agg.oposicion += va.oposicion;
      agg.pan += va.pan;
      agg.pri += va.pri;
      agg.prd += va.prd;
      agg.pas += va.pas;
      agg.coal_combos += va.coal_combos;
      agg.mc += va.mc;
      agg.pvem += va.pvem;
      agg.pt += va.pt;
      agg.pes += va.pes;
      agg.nr += va.nr;
      agg.nulos += va.nulos;
      agg.total += va.total;
      agg.casillas += va.casillas;
    }

    const scopeParts = [];
    if (state.dl !== "ALL") scopeParts.push(`Distrito Local 0${state.dl}`);
    if (state.tipo !== "ALL") scopeParts.push(`Secciones ${state.tipo}s`);
    if (state.focus !== "ALL") {
      const fNames = {
        BISAGRA: "Solo Bisagra (<5%)",
        COMPETIDA: "Margen <10%",
        ALTA_ABST: "Alta Abstención",
        ANULADAS: "Con Casilla Anulada",
      };
      scopeParts.push(fNames[state.focus] || "");
    }

    document.getElementById("summary-scope-title").textContent =
      scopeParts.length > 0 ? scopeParts.join(" · ") : "Total Municipal · Ahome";
    document.getElementById("summary-scope-sub").textContent = `${fmtInt.format(activeFeatures.length)} secciones · ${
      state.mode === "post_tesin" ? "Post-Sentencia TESIN (-11 casillas)" : "Cómputo Municipal Oficial"
    }`;

    const votosTerr = Math.max(0, agg.total - (fullMuni ? state.resumen.mesa_voto_anticipado.total : 0) - agg.especiales);
    const partPct = agg.ln > 0 ? Math.min(100, (votosTerr / agg.ln) * 100) : 0;
    const abstVotos = Math.max(0, agg.ln - votosTerr);

    const candOrder = ["morena", "oposicion", "mc", "pvem", "pt", "pes"]
      .map((k) => ({ key: k, votes: agg[k], pct: agg.total > 0 ? (agg[k] / agg.total) * 100 : 0 }))
      .sort((a, b) => b.votes - a.votes);

    const diffVotes = candOrder[0].votes - candOrder[1].votes;
    const diffPct = candOrder[0].pct - candOrder[1].pct;

    document.getElementById("kpi-votos").textContent = fmtInt.format(agg.total);
    document.getElementById("kpi-casillas").textContent = `${fmtInt.format(agg.casillas)} casillas computadas`;
    document.getElementById("kpi-ln").textContent = fmtInt.format(agg.ln);
    document.getElementById("kpi-secciones").textContent = `${fmtInt.format(activeFeatures.length)} de 477 secciones`;
    document.getElementById("kpi-part").textContent = fmtPct(partPct);
    document.getElementById("kpi-abst").textContent = `${fmtInt.format(abstVotos)} sin votar`;
    document.getElementById("kpi-margen").textContent = `+${fmtInt.format(diffVotes)} (${diffPct.toFixed(2)}%)`;
    document.getElementById("kpi-bisagras").textContent = `${fmtInt.format(agg.bisagras)} secc. bisagra (<5%)`;

    const winMeta = PARTY_INFO[candOrder[0].key];
    document.getElementById("summary-winner-pill").textContent =
      agg.total > 0 ? `Ventaja: ${winMeta.short}` : "Sin datos";

    const maxCandVotes = Math.max(1, candOrder[0].votes);
    const barsEl = document.getElementById("candidates-bars");
    barsEl.innerHTML =
      candOrder
        .map((item) => {
          const info = PARTY_INFO[item.key];
          const w = ((item.votes / maxCandVotes) * 100).toFixed(1);
          return `
          <div class="cand-row">
            <div class="cand-meta">
              <div class="cand-name-wrap">
                <span class="cand-dot" style="background:${info.color}"></span>
                <span class="cand-party">${info.short}</span>
                <span class="cand-person">${info.name}</span>
              </div>
              <span class="cand-nums">${fmtInt.format(item.votes)} · ${item.pct.toFixed(2)}%</span>
            </div>
            <div class="bar-track">
              <div class="bar-fill" style="width:${w}%;background:${info.color}"></div>
            </div>
          </div>`;
        })
        .join("") +
      `
      <div class="cand-row">
        <div class="cand-meta">
          <div class="cand-name-wrap">
            <span class="cand-dot" style="background:#94A3B8"></span>
            <span class="cand-party">Votos Nulos / NR</span>
          </div>
          <span class="cand-nums">${fmtInt.format(agg.nulos + agg.nr)} · ${
        agg.total > 0 ? (((agg.nulos + agg.nr) / agg.total) * 100).toFixed(2) : "0.00"
      }%</span>
        </div>
      </div>`;

    // Desglose interno coalición opositora
    const opoTot = Math.max(1, agg.oposicion);
    const coalParts = [
      ["PAN solo", agg.pan],
      ["PRI solo", agg.pri],
      ["PAS solo", agg.pas],
      ["PRD solo", agg.prd],
      ["Cruzados", agg.coal_combos],
      ["Total Coal.", agg.oposicion],
    ];
    document.getElementById("coalition-breakdown").innerHTML = coalParts
      .map(
        ([lbl, val]) => `
        <div class="mini-cell">
          <span class="mini-cell-label">${lbl}</span>
          <span class="mini-cell-val">${fmtInt.format(val)}</span>
          <span class="mini-cell-pct">${agg.oposicion > 0 ? ((val / opoTot) * 100).toFixed(1) : "0.0"}% coal.</span>
        </div>`
      )
      .join("");

    // Secciones ganadas
    const totSec = Math.max(1, activeFeatures.length);
    const wMor = ((wonCounts.morena / totSec) * 100).toFixed(1);
    const wOpo = ((wonCounts.oposicion / totSec) * 100).toFixed(1);
    const wOtr = ((wonCounts.otros / totSec) * 100).toFixed(1);
    document.getElementById("sections-won-strip").innerHTML = `
      <div class="won-bar-visual">
        <div style="width:${wMor}%;background:#8B1E3F" title="Morena: ${wonCounts.morena}"></div>
        <div style="width:${wOpo}%;background:#1D4ED8" title="Fuerza y Corazón: ${wonCounts.oposicion}"></div>
        <div style="width:${wOtr}%;background:#D97706" title="Empates/Anuladas: ${wonCounts.otros}"></div>
      </div>
      <div class="won-legend">
        <span class="won-item"><span class="cand-dot" style="background:#8B1E3F"></span> Morena: <strong class="mono">${wonCounts.morena}</strong></span>
        <span class="won-item"><span class="cand-dot" style="background:#1D4ED8"></span> Coalición: <strong class="mono">${wonCounts.oposicion}</strong></span>
        ${
          wonCounts.otros > 0
            ? `<span class="won-item"><span class="cand-dot" style="background:#D97706"></span> Empate/Anul.: <strong class="mono">${wonCounts.otros}</strong></span>`
            : ""
        }
      </div>
    `;

    renderTableroSegments();
  }

  function renderTableroSegments() {
    const tbody = document.getElementById("tablero-segments-tbody");
    if (!tbody || !state.geojson) return;

    const segments = [
      { label: "Distrito Local 03", fn: (p) => p.distrito_local === 3 },
      { label: "Distrito Local 04", fn: (p) => p.distrito_local === 4 },
      { label: "Distrito Local 05", fn: (p) => p.distrito_local === 5 },
      { label: "Entorno Urbano", fn: (p) => p.tipo_seccion === "Urbana" },
      { label: "Entorno Mixto", fn: (p) => p.tipo_seccion === "Mixta" },
      { label: "Entorno Rural", fn: (p) => p.tipo_seccion === "Rural" },
    ];

    tbody.innerHTML = segments
      .map((seg) => {
        let secs = 0;
        let ln = 0;
        let tot = 0;
        let mor = 0;
        let opo = 0;
        let terr = 0;

        for (const f of state.geojson.features) {
          const p = f.properties;
          if (!seg.fn(p)) continue;
          const m = getActiveMetrics(p);
          secs += 1;
          ln += p.lista_nominal;
          tot += m.votos.total;
          mor += m.votos.morena;
          opo += m.votos.oposicion;
          terr += Math.max(0, m.votos.total - (p.votos_especiales || 0));
        }

        const part = ln > 0 ? Math.min(100, (terr / ln) * 100) : 0;
        const diff = mor - opo;
        const diffPct = tot > 0 ? (diff / tot) * 100 : 0;
        const diffColor = diff >= 0 ? "#FDA4AF" : "#93C5FD";
        const diffSign = diff >= 0 ? "+" : "";

        return `
          <tr>
            <td><strong>${seg.label}</strong></td>
            <td class="num">${secs}</td>
            <td class="num">${fmtInt.format(ln)}</td>
            <td class="num">${fmtInt.format(tot)}</td>
            <td class="num">${part.toFixed(1)}%</td>
            <td class="num">${fmtInt.format(mor)}</td>
            <td class="num">${fmtInt.format(opo)}</td>
            <td class="num" style="color:${diffColor}"><strong>${diffSign}${fmtInt.format(diff)} (${diffSign}${diffPct.toFixed(1)}%)</strong></td>
          </tr>`;
      })
      .join("");
  }

  function renderSectionDetail(secId) {
    const props = state.propsBySeccion.get(secId);
    const emptyEl = document.getElementById("sec-empty-state");
    const detailEl = document.getElementById("sec-detail-content");

    if (!props) {
      emptyEl.classList.remove("hidden");
      detailEl.classList.add("hidden");
      return;
    }

    emptyEl.classList.add("hidden");
    detailEl.classList.remove("hidden");

    const m = getActiveMetrics(props);
    const v = m.votos;

    document.getElementById("sec-dl-tipo").textContent = `Distrito Local 0${props.distrito_local} · Sección ${props.tipo_seccion}`;
    document.getElementById("sec-id").textContent = String(props.seccion);
    document.getElementById("sec-colonia").textContent = props.colonia || props.localidad;
    document.getElementById("sec-localidad").textContent = `${props.localidad}${props.cp ? ` · C.P. ${props.cp}` : ""} · ${props.casillas_total} casilla(s)`;

    const refEl = document.getElementById("sec-ref");
    if (props.referencia) {
      refEl.textContent = `Referencia: ${props.referencia}`;
      refEl.classList.remove("hidden");
    } else {
      refEl.classList.add("hidden");
    }

    // Alertas especiales de la sección (con expediente judicial exacto)
    const alerts = [];
    if (props.casillas_anuladas > 0) {
      const cods = (props.casillas_anuladas_codigos || []).join(", ");
      alerts.push(
        `<div class="sec-alert warn"><strong>Sentencia TESIN / TEPJF:</strong> Casilla(s) <code>${cods || props.casillas_anuladas}</code> anulada(s) en expedientes <code>TESIN-INC-16/2024</code>, <code>TESIN-JDP-42/2024</code> y <code>TESIN-INC-17/2024</code>, confirmada por Sala Regional Guadalajara (<code>SG-JRC-466/2024</code>).</div>`
      );
    }
    if (props.tiene_especial) {
      alerts.push(
        `<div class="sec-alert info"><strong>Casilla Especial instalada:</strong> Incluye ${fmtInt.format(
          props.votos_especiales
        )} votos de electores en tránsito. La tasa de participación se calcula solo con casillas ordinarias.</div>`
      );
    }
    if (props.reseccionada_de) {
      alerts.push(
        `<div class="sec-alert info"><strong>Reseccionamiento 2023:</strong> Sección creada a partir de la subdivisión de la ex-sección ${props.reseccionada_de}.</div>`
      );
    }
    document.getElementById("sec-alerts").innerHTML = alerts.join("");

    const winInfo = PARTY_INFO[m.ganador] || PARTY_INFO.SIN_VOTOS;
    const winnerEl = document.getElementById("sec-kpi-winner");
    winnerEl.textContent = winInfo.short;
    winnerEl.style.color = winInfo.color;

    document.getElementById("sec-kpi-margin").textContent =
      v.total > 0 ? `+${fmtInt.format(m.margen_votos)} v. (${m.margen_pct.toFixed(2)}%)` : "Sin cómputo";
    document.getElementById("sec-kpi-prio").textContent = `${props.indice_prioridad} / 100`;
    document.getElementById("sec-kpi-clasif").textContent = m.clasificacion;
    document.getElementById("sec-kpi-part").textContent = fmtPct(m.participacion_pct);
    document.getElementById("sec-kpi-votos").textContent = `${fmtInt.format(v.total)} v. / ${fmtInt.format(props.lista_nominal)} LN`;
    document.getElementById("sec-kpi-abst").textContent = `${fmtInt.format(m.abstencion_votos)} elect.`;
    document.getElementById("sec-kpi-peso").textContent = `${props.peso_padron_pct.toFixed(2)}% del padrón`;

    const cands = ["morena", "oposicion", "mc", "pvem", "pt", "pes"]
      .map((k) => ({ key: k, votes: v[k] || 0, pct: v.total > 0 ? ((v[k] || 0) / v.total) * 100 : 0 }))
      .sort((a, b) => b.votes - a.votes);
    const maxV = Math.max(1, cands[0].votes);

    document.getElementById("sec-bars").innerHTML =
      cands
        .map((c) => {
          const info = PARTY_INFO[c.key];
          const w = ((c.votes / maxV) * 100).toFixed(1);
          return `
          <div class="cand-row">
            <div class="cand-meta">
              <div class="cand-name-wrap">
                <span class="cand-dot" style="background:${info.color}"></span>
                <span class="cand-party">${info.short}</span>
              </div>
              <span class="cand-nums">${fmtInt.format(c.votes)} · ${c.pct.toFixed(1)}%</span>
            </div>
            <div class="bar-track">
              <div class="bar-fill" style="width:${w}%;background:${info.color}"></div>
            </div>
          </div>`;
        })
        .join("") +
      `
      <div class="cand-row">
        <div class="cand-meta">
          <div class="cand-name-wrap">
            <span class="cand-dot" style="background:#94A3B8"></span>
            <span class="cand-party">Nulos / No reg.</span>
          </div>
          <span class="cand-nums">${fmtInt.format(v.nulos + v.nr)} · ${
        v.total > 0 ? (((v.nulos + v.nr) / v.total) * 100).toFixed(1) : "0.0"
      }%</span>
        </div>
      </div>`;

    // Tabla de actas por casilla individual ("Prueba de la Casilla Propia")
    const casList = props.casillas_detalle || [];
    const casTbody = document.getElementById("sec-casillas-tbody");
    casTbody.innerHTML = casList
      .map((c) => {
        const rowCls = [
          c.anulada ? "cas-anulada" : "",
          c.anulada && state.mode === "post_tesin" ? "excluded-mode" : "",
        ]
          .filter(Boolean)
          .join(" ");
        const badges = [
          c.anulada ? `<span class="cas-badge anul" title="Anulada por TESIN (SG-JRC-466/2024)">ANULADA</span>` : "",
          c.especial ? `<span class="cas-badge esp" title="Casilla Especial (electores en tránsito)">ESP</span>` : "",
        ].join("");
        const coalTitle = `PAN: ${c.pan} | PRI: ${c.pri} | PAS: ${c.pas} | PRD: ${c.prd} | Cruzados: ${c.coal_combos}`;
        return `
          <tr class="${rowCls}">
            <td><strong>${c.casilla}</strong>${badges}</td>
            <td class="num">${c.especial ? "—" : fmtInt.format(c.ln)}</td>
            <td class="num">${fmtInt.format(c.morena)}</td>
            <td class="num" title="${coalTitle}" style="text-decoration:underline dotted;cursor:help">${fmtInt.format(c.oposicion)}</td>
            <td class="num">${fmtInt.format(c.mc)}</td>
            <td class="num"><strong>${fmtInt.format(c.total)}</strong></td>
          </tr>`;
      })
      .join("");
  }

  function renderAuditModal() {
    if (!state.resumen || !state.resumen.auditoria) return;
    const aud = state.resumen.auditoria;

    // 1. Tabla de conciliación matemática 1 a 1
    const recTbody = document.getElementById("audit-reconcile-tbody");
    recTbody.innerHTML = (aud.conciliacion_oficial || [])
      .map(
        (r) => `
        <tr class="${r.es_total ? "audit-total-row" : ""}">
          <td>${r.concepto}</td>
          <td class="num">${fmtInt.format(r.computo_mapa)}</td>
          <td class="num">${fmtInt.format(r.computo_iees)}</td>
          <td class="num zero-diff">${r.dif_computo === 0 ? "0 ✓" : fmtInt.format(r.dif_computo)}</td>
          <td class="num">${fmtInt.format(r.post_tesin_mapa)}</td>
          <td class="num">${fmtInt.format(r.post_tesin_iees)}</td>
          <td class="num zero-diff">${r.dif_post_tesin === 0 ? "0 ✓" : fmtInt.format(r.dif_post_tesin)}</td>
        </tr>`
      )
      .join("");

    // 2. Trazabilidad jurisdiccional TESIN / TEPJF
    const sent = aud.sentencia_tribunales || {};
    document.getElementById("audit-judicial-summary").innerHTML =
      `El Tribunal Electoral del Estado de Sinaloa (expedientes <code>${(sent.expedientes_tesin || []).join(
        "</code>, <code>"
      )}</code> Acumulados), confirmado en definitiva por la <strong>${sent.expediente_tepjf || ""}</strong>, declaró la nulidad de votación en exactamente <strong>11 casillas</strong> del municipio de Ahome:`;

    const chipsEl = document.getElementById("audit-annulled-chips");
    chipsEl.innerHTML = (sent.casillas_anuladas_11 || [])
      .map((code) => {
        const secNum = code.split("-")[0];
        return `<button type="button" class="casilla-chip" data-jump-sec="${secNum}" title="Ir a Sección ${secNum} en el mapa">${code}</button>`;
      })
      .join("");

    document.getElementById("audit-pdf-note").textContent = sent.nota_cuadro_resumen_pdf || "";

    // 3. Documentos oficiales .mx y hashes SHA-256 (resumidos)
    const docsEl = document.getElementById("audit-docs-list");
    docsEl.innerHTML = (aud.documentos_oficiales || [])
      .map((d) => {
        const kb = d.bytes ? `${(d.bytes / 1024).toFixed(0)} KB` : "Descarga";
        const shortHash = d.sha256 ? `${d.sha256.slice(0, 12)}…${d.sha256.slice(-8)}` : "";
        const hashBlock = d.sha256
          ? `<div class="doc-hash" title="SHA-256 completo: ${d.sha256}">SHA-256: ${shortHash}</div>`
          : "";
        return `
          <article class="doc-card">
            <div>
              <span class="doc-inst">${d.institucion} · ${kb}</span>
              <h4 class="doc-title">${d.titulo}</h4>
            </div>
            ${hashBlock}
            <a href="${d.url}" target="_blank" rel="noopener noreferrer" class="doc-link">
              <i class="ph-bold ph-arrow-square-out"></i> ${d.dominio}
            </a>
          </article>`;
      })
      .join("");
  }

  function renderRankingTable() {
    if (!state.geojson) return;
    const norm = (s) =>
      String(s || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
    const q = norm(state.prioQuery.trim());

    const rows = [];
    for (const f of state.geojson.features) {
      const props = f.properties;
      const m = getActiveMetrics(props);
      if (!matchesFilters(props, m)) continue;
      if (q) {
        const hay = `${props.seccion} ${norm(props.colonia)} ${norm(props.localidad)}`;
        if (!hay.includes(q)) continue;
      }
      rows.push({ props, m });
    }

    const sortKey = state.rankingSort;
    rows.sort((a, b) => {
      if (sortKey === "prioridad") return b.props.indice_prioridad - a.props.indice_prioridad;
      if (sortKey === "bisagra") {
        const ma = a.m.votos.total > 0 ? a.m.margen_pct : 999;
        const mb = b.m.votos.total > 0 ? b.m.margen_pct : 999;
        return ma - mb;
      }
      if (sortKey === "abstencion") return b.m.abstencion_votos - a.m.abstencion_votos;
      if (sortKey === "ln") return b.props.lista_nominal - a.props.lista_nominal;
      if (sortKey === "morena_votos") return b.m.votos.morena - a.m.votos.morena;
      if (sortKey === "oposicion_votos") return b.m.votos.oposicion - a.m.votos.oposicion;
      return 0;
    });

    const subEl = document.getElementById("prio-count-sub");
    if (subEl) {
      subEl.textContent = `${fmtInt.format(rows.length)} de 477 secciones.`;
    }

    const tbody = document.getElementById("ranking-tbody");
    tbody.innerHTML = rows
      .map(({ props, m }) => {
        const isMor = m.ganador === "morena";
        const isOpo = m.ganador === "oposicion";
        const pillBg = isMor ? "rgba(139, 30, 63, 0.28)" : isOpo ? "rgba(29, 78, 216, 0.28)" : "rgba(217, 119, 6, 0.25)";
        const pillCol = isMor ? "#FDA4AF" : isOpo ? "#93C5FD" : "#FCD34D";
        const pillTxt = isMor ? "MOR" : isOpo ? "COAL" : m.ganador === "EMPATE" ? "EMP" : "ANUL";

        const selClass = state.selectedSeccion === props.seccion ? "selected-row" : "";
        return `
          <tr class="${selClass}" data-sec="${props.seccion}">
            <td class="rk-sec">${props.seccion}</td>
            <td>
              <span class="rk-col" title="${props.colonia}">${props.colonia}</span>
              <span class="rk-loc">${props.localidad} · DL 0${props.distrito_local}</span>
            </td>
            <td class="num">${fmtInt.format(props.lista_nominal)}</td>
            <td class="num">${m.participacion_pct.toFixed(1)}%</td>
            <td class="num">${m.margen_pct.toFixed(1)}%</td>
            <td class="num"><strong>${props.indice_prioridad}</strong></td>
            <td class="num"><span class="win-pill" style="background:${pillBg};color:${pillCol}">${pillTxt}</span></td>
            <td class="num"><button type="button" class="btn-mini-jump" data-jump-sec="${props.seccion}">Mapa</button></td>
          </tr>`;
      })
      .join("");
  }

  function renderActasTable() {
    const tbody = document.getElementById("actas-tbody");
    if (!tbody || !state.geojson) return;

    const norm = (s) =>
      String(s || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
    const q = norm(state.actasQuery.trim());
    const filt = state.actasFilter;

    const flat = [];
    for (const f of state.geojson.features) {
      const p = f.properties;
      for (const c of p.casillas_detalle || []) {
        if (filt === "ANULADAS" && !c.anulada) continue;
        if (filt === "ESPECIALES" && !c.especial) continue;
        if (q) {
          const hay = `${p.seccion} ${p.seccion}-${norm(c.casilla)} ${norm(c.casilla)} ${norm(p.colonia)} ${norm(p.localidad)}`;
          if (!hay.includes(q)) continue;
        }
        flat.push({ p, c });
      }
    }

    const subEl = document.getElementById("actas-count-sub");
    if (subEl) {
      subEl.textContent = `${fmtInt.format(flat.length)} actas (${state.mode === "post_tesin" ? "Post-TESIN" : "Oficial"}).`;
    }

    const slice = flat.slice(0, 250);
    tbody.innerHTML = slice
      .map(({ p, c }) => {
        const rowCls = c.anulada ? "cas-anulada" : "";
        const badges = [
          c.anulada ? `<span class="cas-badge anul">ANULADA</span>` : "",
          c.especial ? `<span class="cas-badge esp">ESP</span>` : "",
        ].join("");
        return `
          <tr class="${rowCls}">
            <td class="rk-sec">${p.seccion}</td>
            <td class="mono"><strong>${c.casilla}</strong>${badges}</td>
            <td>
              <span class="rk-col" title="${p.colonia}">${p.colonia}</span>
              <span class="rk-loc">${p.localidad}</span>
            </td>
            <td class="num">${c.especial ? "—" : fmtInt.format(c.ln)}</td>
            <td class="num">${fmtInt.format(c.morena)}</td>
            <td class="num">${fmtInt.format(c.oposicion)}</td>
            <td class="num">${fmtInt.format(c.mc)}</td>
            <td class="num"><strong>${fmtInt.format(c.total)}</strong></td>
            <td class="num"><button type="button" class="btn-mini-jump" data-jump-sec="${p.seccion}">Mapa</button></td>
          </tr>`;
      })
      .join("");
  }

  function switchView(viewName) {
    state.activeView = viewName;
    document.querySelectorAll(".nav-tab").forEach((btn) => {
      const active = btn.dataset.view === viewName;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", String(active));
    });
    document.querySelectorAll(".view-section").forEach((sec) => {
      sec.classList.toggle("hidden", sec.id !== `view-${viewName}`);
    });

    if (viewName === "mapa" && state.map) {
      setTimeout(() => state.map.invalidateSize(), 60);
    } else if (viewName === "tablero") {
      renderSummaryPane();
    } else if (viewName === "prioridades") {
      renderRankingTable();
    } else if (viewName === "actas") {
      renderActasTable();
    } else if (viewName === "auditoria") {
      renderAuditModal();
    }
  }

  function selectSection(secId, fly = false) {
    const targetProps = state.propsBySeccion.get(secId);
    if (state.onlyMochis && targetProps && targetProps.localidad !== "Los Mochis") {
      state.onlyMochis = false;
      document.getElementById("btn-zoom-mochis").classList.remove("active");
      document.getElementById("btn-zoom-ahome").classList.add("active");
      syncMapPolygonVisibility();
    }
    state.selectedSeccion = secId;
    if (state.geoLayer) {
      state.geoLayer.setStyle(styleFeature);
      const lyr = state.layerBySeccion.get(secId);
      if (lyr) {
        if (!L.Browser.ie && !L.Browser.opera && !L.Browser.edge) {
          lyr.bringToFront();
        }
        if (fly) {
          state.map.flyToBounds(lyr.getBounds(), { padding: [50, 50], maxZoom: 15, duration: 0.65 });
        }
      }
    }
    renderSectionDetail(secId);
    if (window.innerWidth <= 1024) {
      const panelEl = document.getElementById("intel-panel");
      panelEl.classList.add("open");
      document.getElementById("btn-mobile-panel").setAttribute("aria-expanded", "true");
    }
  }

  function syncMapPolygonVisibility() {
    if (!state.geoLayer) return;
    for (const [sec, lyr] of state.layerBySeccion.entries()) {
      const props = state.propsBySeccion.get(sec);
      const show = !state.onlyMochis || (props && props.localidad === "Los Mochis");
      const has = state.geoLayer.hasLayer(lyr);
      if (show && !has) {
        state.geoLayer.addLayer(lyr);
      } else if (!show && has) {
        state.geoLayer.removeLayer(lyr);
      }
    }
  }

  function refreshAll() {
    syncMapPolygonVisibility();
    if (state.geoLayer) {
      state.geoLayer.setStyle(styleFeature);
      state.geoLayer.eachLayer((lyr) => {
        if (lyr.getTooltip()) {
          lyr.setTooltipContent(buildTooltipHTML(lyr.feature.properties));
        }
      });
    }
    renderLegend();
    renderSummaryPane();
    if (state.selectedSeccion) {
      renderSectionDetail(state.selectedSeccion);
    }
    renderRankingTable();
    renderActasTable();
  }

  function exportFilteredCSV() {
    if (!state.geojson) return;
    const headers = [
      "SECCION",
      "DISTRITO_LOCAL",
      "TIPO_SECCION",
      "LOCALIDAD",
      "COLONIA",
      "CP",
      "LISTA_NOMINAL",
      "VOTOS_TOTALES",
      "PARTICIPACION_PCT",
      "ABSTENCION_VOTOS",
      "GANADOR",
      "MARGEN_VOTOS",
      "MARGEN_PCT",
      "CLASIFICACION",
      "PRIORIDAD_ESTRATEGICA",
      "MORENA",
      "COALICION_OPOSITORA",
      "PAN_SOLO",
      "PRI_SOLO",
      "PAS_SOLO",
      "PRD_SOLO",
      "COAL_CRUZADOS",
      "MC",
      "PVEM",
      "PT",
      "PES",
      "NULOS",
      "CASILLAS_ANULADAS_TESIN",
    ];

    const lines = [headers.join(",")];
    const esc = (val) => `"${String(val ?? "").replace(/"/g, '""')}"`;

    for (const f of state.geojson.features) {
      const p = f.properties;
      const m = getActiveMetrics(p);
      if (!matchesFilters(p, m)) continue;
      const v = m.votos;
      lines.push(
        [
          p.seccion,
          p.distrito_local,
          esc(p.tipo_seccion),
          esc(p.localidad),
          esc(p.colonia),
          esc(p.cp),
          p.lista_nominal,
          v.total,
          m.participacion_pct,
          m.abstencion_votos,
          esc((PARTY_INFO[m.ganador] || {}).short || m.ganador),
          m.margen_votos,
          m.margen_pct,
          esc(m.clasificacion),
          p.indice_prioridad,
          v.morena,
          v.oposicion,
          v.pan,
          v.pri,
          v.pas,
          v.prd,
          v.coal_combos,
          v.mc,
          v.pvem,
          v.pt,
          v.pes,
          v.nulos,
          p.casillas_anuladas,
        ].join(",")
      );
    }

    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ahome_electoral_2024_${state.mode}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function setupSearch() {
    const input = document.getElementById("section-search");
    const dropdown = document.getElementById("search-results");

    const normalize = (s) =>
      String(s || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");

    input.addEventListener("input", () => {
      const q = normalize(input.value.trim());
      if (!q || !state.geojson) {
        dropdown.classList.add("hidden");
        return;
      }

      const matches = [];
      for (const f of state.geojson.features) {
        const p = f.properties;
        const secStr = String(p.seccion);
        const colNorm = normalize(p.colonia);
        const locNorm = normalize(p.localidad);
        const refNorm = normalize(p.referencia);

        let score = 0;
        if (secStr === q) score = 100;
        else if (secStr.startsWith(q)) score = 80;
        else if (colNorm.includes(q)) score = 60;
        else if (locNorm.includes(q)) score = 45;
        else if (refNorm.includes(q)) score = 30;

        if (score > 0) {
          matches.push({ p, score });
        }
      }

      matches.sort((a, b) => b.score - a.score || a.p.seccion - b.p.seccion);
      const top = matches.slice(0, 12);

      if (top.length === 0) {
        dropdown.innerHTML = `<div class="search-item"><span class="search-item-sub">Sin coincidencias para "${input.value}"</span></div>`;
        dropdown.classList.remove("hidden");
        return;
      }

      dropdown.innerHTML = top
        .map(({ p }) => {
          const m = getActiveMetrics(p);
          const isMor = m.ganador === "morena";
          const bg = isMor ? "rgba(139, 30, 63, 0.28)" : "rgba(29, 78, 216, 0.28)";
          const col = isMor ? "#FDA4AF" : "#93C5FD";
          const lbl = (PARTY_INFO[m.ganador] || {}).short || m.ganador;
          return `
            <button type="button" class="search-item" data-sec="${p.seccion}">
              <div class="search-item-main">
                <span class="search-item-sec mono">Sección ${p.seccion}</span>
                <span class="search-item-sub">${p.colonia} · ${p.localidad} (DL 0${p.distrito_local})</span>
              </div>
              <span class="search-item-tag" style="background:${bg};color:${col}">${lbl}</span>
            </button>`;
        })
        .join("");
      dropdown.classList.remove("hidden");
    });

    dropdown.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-sec]");
      if (!btn) return;
      const secId = Number(btn.dataset.sec);
      dropdown.classList.add("hidden");
      input.value = `Sección ${secId}`;
      selectSection(secId, true);
      document.getElementById("intel-panel").classList.add("open");
    });

    document.addEventListener("click", (e) => {
      if (!e.target.closest(".search-wrap")) {
        dropdown.classList.add("hidden");
      }
    });
  }

  function initMap() {
    const map = L.map("map", {
      center: [25.79, -109.02],
      zoom: 11,
      preferCanvas: true,
      zoomControl: false,
    });
    L.control.zoom({ position: "topleft" }).addTo(map);

    map.createPane("labels");
    map.getPane("labels").style.zIndex = 450;
    map.getPane("labels").style.pointerEvents = "none";

    state.basemaps.dark = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors (Sin API)',
      maxZoom: 19,
    });

    state.basemaps.osm = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors (Sin API)',
      maxZoom: 19,
    });

    state.basemaps.satellite = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      {
        attribution: "Tiles &copy; Esri",
        maxZoom: 18,
      }
    );

    state.basemaps.dark.addTo(map);
    document.getElementById("map").classList.add("map-dark-tiles");
    state.map = map;
  }

  function bindUIEvents() {
    // Clic en el icono/marca vuelve a la página principal (Mapa)
    document.getElementById("btn-home").addEventListener("click", () => {
      const wasOnMap = state.activeView === "mapa";
      switchView("mapa");
      document.getElementById("intel-panel").classList.remove("open");
      document.getElementById("btn-mobile-panel").setAttribute("aria-expanded", "false");
      if (wasOnMap && state.map) {
        state.onlyMochis = false;
        document.getElementById("btn-zoom-mochis").classList.remove("active");
        document.getElementById("btn-zoom-ahome").classList.add("active");
        refreshAll();
        state.map.setView([25.81, -108.99], 12);
      }
    });

    // Navegación principal entre las 5 pestañas
    document.querySelectorAll(".nav-tab").forEach((btn) => {
      btn.addEventListener("click", () => switchView(btn.dataset.view));
    });

    document.querySelectorAll("[data-jump-view]").forEach((btn) => {
      btn.addEventListener("click", () => switchView(btn.dataset.jumpView));
    });

    // Selector de modo (Cómputo Oficial vs Post-TESIN)
    document.querySelectorAll(".mode-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".mode-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.mode = btn.dataset.mode;
        refreshAll();
      });
    });

    // Selector de capas (Mapas de calor)
    document.querySelectorAll("#layer-pills .layer-pill").forEach((pill) => {
      pill.addEventListener("click", () => {
        document.querySelectorAll("#layer-pills .layer-pill").forEach((p) => p.classList.remove("active"));
        pill.classList.add("active");
        state.layer = pill.dataset.layer;
        document.getElementById("party-select-wrap").classList.toggle("hidden", state.layer !== "fuerza");
        if (state.map) setTimeout(() => state.map.invalidateSize(), 40);
        refreshAll();
      });
    });

    // Selector de partido (fila de botones inferior)
    document.querySelectorAll(".party-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".party-pill").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.party = btn.dataset.party;
        refreshAll();
      });
    });

    // Filtros sincronizados entre Tablero Municipal y Prioridades
    const syncDl = (val) => {
      state.dl = val;
      document.getElementById("filter-dl").value = val;
      document.getElementById("tab-filter-dl").value = val;
      refreshAll();
    };
    const syncTipo = (val) => {
      state.tipo = val;
      document.getElementById("filter-tipo").value = val;
      document.getElementById("tab-filter-tipo").value = val;
      refreshAll();
    };

    document.getElementById("filter-dl").addEventListener("change", (e) => syncDl(e.target.value));
    document.getElementById("tab-filter-dl").addEventListener("change", (e) => syncDl(e.target.value));
    document.getElementById("filter-tipo").addEventListener("change", (e) => syncTipo(e.target.value));
    document.getElementById("tab-filter-tipo").addEventListener("change", (e) => syncTipo(e.target.value));

    document.getElementById("filter-focus").addEventListener("change", (e) => {
      state.focus = e.target.value;
      refreshAll();
    });

    // Zoom rápido a Los Mochis (oculta secciones fuera de Los Mochis) vs Todo Ahome
    document.getElementById("btn-zoom-mochis").addEventListener("click", () => {
      state.onlyMochis = true;
      document.getElementById("btn-zoom-mochis").classList.add("active");
      document.getElementById("btn-zoom-ahome").classList.remove("active");
      refreshAll();
      state.map.flyTo([25.792, -108.995], 13, { duration: 0.6 });
    });

    document.getElementById("btn-zoom-ahome").addEventListener("click", () => {
      state.onlyMochis = false;
      document.getElementById("btn-zoom-mochis").classList.remove("active");
      document.getElementById("btn-zoom-ahome").classList.add("active");
      refreshAll();
      if (state.fullBounds) {
        state.map.flyToBounds(state.fullBounds, { padding: [20, 20], duration: 0.6 });
      }
    });

    // Basemap switcher
    document.querySelectorAll(".basemap-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".basemap-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        const target = btn.dataset.basemap;
        Object.values(state.basemaps).forEach((layer) => state.map.removeLayer(layer));
        const mapEl = document.getElementById("map");
        mapEl.classList.toggle("map-dark-tiles", target === "dark");
        if (target !== "none" && state.basemaps[target]) {
          state.basemaps[target].addTo(state.map);
        }
      });
    });

    // Opacidad
    document.getElementById("poly-opacity").addEventListener("input", (e) => {
      state.opacity = Number(e.target.value) / 100;
      if (state.geoLayer) state.geoLayer.setStyle(styleFeature);
    });

    // Centrar sección actual
    document.getElementById("btn-focus-sec").addEventListener("click", () => {
      if (state.selectedSeccion) {
        selectSection(state.selectedSeccion, true);
      }
    });

    // Prioridades: orden, búsqueda y salto al mapa
    document.getElementById("ranking-sort").addEventListener("change", (e) => {
      state.rankingSort = e.target.value;
      renderRankingTable();
    });

    document.getElementById("prio-search").addEventListener("input", (e) => {
      state.prioQuery = e.target.value;
      renderRankingTable();
    });

    document.getElementById("ranking-tbody").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-jump-sec]");
      const tr = e.target.closest("tr[data-sec]");
      const secId = btn ? Number(btn.dataset.jumpSec) : tr ? Number(tr.dataset.sec) : null;
      if (secId) {
        switchView("mapa");
        setTimeout(() => selectSection(secId, true), 90);
      }
    });

    // Actas y casillas: búsqueda, filtro y salto al mapa
    document.getElementById("actas-search").addEventListener("input", (e) => {
      state.actasQuery = e.target.value;
      renderActasTable();
    });

    document.getElementById("actas-filter").addEventListener("change", (e) => {
      state.actasFilter = e.target.value;
      renderActasTable();
    });

    document.getElementById("actas-tbody").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-jump-sec]");
      if (!btn) return;
      const secId = Number(btn.dataset.jumpSec);
      switchView("mapa");
      setTimeout(() => selectSection(secId, true), 90);
    });

    // Auditoría: chips de casillas anuladas saltan al mapa
    document.getElementById("audit-annulled-chips").addEventListener("click", (e) => {
      const chip = e.target.closest("[data-jump-sec]");
      if (!chip) return;
      const secId = Number(chip.dataset.jumpSec);
      switchView("mapa");
      setTimeout(() => selectSection(secId, true), 90);
    });

    // Exportar CSV
    document.getElementById("btn-export-csv").addEventListener("click", exportFilteredCSV);

    // Panel móvil y tablet
    const mobileBtn = document.getElementById("btn-mobile-panel");
    const closePanelBtn = document.getElementById("btn-close-panel");
    const panelEl = document.getElementById("intel-panel");
    const setPanelOpen = (open) => {
      panelEl.classList.toggle("open", open);
      mobileBtn.setAttribute("aria-expanded", String(open));
    };
    mobileBtn.addEventListener("click", () => {
      setPanelOpen(!panelEl.classList.contains("open"));
    });
    if (closePanelBtn) {
      closePanelBtn.addEventListener("click", () => setPanelOpen(false));
    }

    // Leyenda colapsable en teléfonos
    const legendBtn = document.getElementById("btn-toggle-legend");
    const legendEl = document.getElementById("map-legend");
    if (legendBtn && legendEl) {
      legendBtn.addEventListener("click", () => {
        const shown = legendEl.classList.toggle("mobile-visible");
        legendBtn.setAttribute("aria-expanded", String(shown));
      });
    }

    // Pop-up informativo solo en teléfonos (<= 767px)
    const mobileNotice = document.getElementById("mobile-pc-notice");
    const dismissMobileNoticeBtn = document.getElementById("btn-dismiss-mobile-notice");
    if (mobileNotice && dismissMobileNoticeBtn) {
      const dismissNotice = () => {
        mobileNotice.classList.add("hidden");
        try {
          sessionStorage.setItem("ahome_mobile_pc_notice_dismissed", "1");
        } catch (_) {}
      };
      let alreadyDismissed = false;
      try {
        alreadyDismissed = sessionStorage.getItem("ahome_mobile_pc_notice_dismissed") === "1";
      } catch (_) {}
      if (window.innerWidth <= 767 && !alreadyDismissed) {
        mobileNotice.classList.remove("hidden");
      }
      dismissMobileNoticeBtn.addEventListener("click", dismissNotice);
      mobileNotice.addEventListener("click", (e) => {
        if (e.target === mobileNotice) dismissNotice();
      });
    }

    window.addEventListener("resize", () => {
      if (state.map) state.map.invalidateSize();
    });
  }

  async function bootstrap() {
    initMap();
    bindUIEvents();
    setupSearch();

    try {
      if (window.__AHOME_GEOJSON__ && window.__AHOME_RESUMEN__) {
        state.geojson = window.__AHOME_GEOJSON__;
        state.resumen = window.__AHOME_RESUMEN__;
      } else {
        const [geoResp, resResp] = await Promise.all([
          fetch("./data/ahome_secciones_2024.geojson"),
          fetch("./data/ahome_resumen_2024.json"),
        ]);
        if (!geoResp.ok || !resResp.ok) {
          throw new Error("No se pudieron cargar los archivos de datos procesados.");
        }
        state.geojson = await geoResp.json();
        state.resumen = await resResp.json();
      }

      for (const f of state.geojson.features) {
        state.propsBySeccion.set(f.properties.seccion, f.properties);
      }

      state.geoLayer = L.geoJSON(state.geojson, {
        style: styleFeature,
        onEachFeature: (feature, layer) => {
          const props = feature.properties;
          state.layerBySeccion.set(props.seccion, layer);

          layer.bindTooltip(buildTooltipHTML(props), {
            sticky: true,
            direction: "top",
            className: "sec-tooltip",
          });

          layer.on({
            mouseover: (e) => {
              const l = e.target;
              if (state.selectedSeccion !== props.seccion) {
                l.setStyle({ weight: 2.2, color: "#EF4444", opacity: 1 });
              }
            },
            mouseout: (e) => {
              if (state.selectedSeccion !== props.seccion) {
                state.geoLayer.resetStyle(e.target);
              }
            },
            click: () => {
              selectSection(props.seccion, false);
            },
          });
        },
      }).addTo(state.map);

      state.fullBounds = state.geoLayer.getBounds();
      // Iniciar con vista enfocada hacia Los Mochis y valle cercano para lectura inmediata
      state.map.setView([25.81, -108.99], 12);

      refreshAll();
      renderAuditModal();
      document.getElementById("map-loader").classList.add("hidden");
    } catch (err) {
      console.error(err);
      const loader = document.getElementById("map-loader");
      loader.innerHTML = `
        <div class="loader-card">
          <p class="loader-title" style="color:#991B1B">Error al cargar los datos</p>
          <p class="loader-sub">Ejecuta <code>python run_pipeline.py</code> y abre el sitio mediante un servidor local o GitHub Pages.</p>
        </div>`;
    }
  }

  document.addEventListener("DOMContentLoaded", bootstrap);
})();
