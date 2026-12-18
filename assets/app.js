/* global L */
(() => {
  "use strict";

  const PARTY_INFO_BY_ELEC = {
    ayun: {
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
    },
    df02: {
      morena: { short: "MORENA", name: "Ana Elizabeth Ayala Leyva", label: "Morena", color: "#8B1E3F" },
      oposicion: { short: "PAN-PRI-PRD", name: "Brenda Elisa Látigo Ruiz", label: "Fuerza y Corazón por México", color: "#1D4ED8" },
      pan: { short: "PAN (solo)", name: "Boleta individual PAN", label: "Partido Acción Nacional", color: "#1E40AF" },
      pri: { short: "PRI (solo)", name: "Boleta individual PRI", label: "Partido Revolucionario Institucional", color: "#0F766E" },
      prd: { short: "PRD (solo)", name: "Boleta individual PRD", label: "Partido de la Revolución Democrática", color: "#CA8A04" },
      mc: { short: "MC", name: "Bárbara Fox Mora", label: "Movimiento Ciudadano", color: "#EA580C" },
      pvem: { short: "PVEM", name: "Gilberto Esquer Suárez", label: "Partido Verde (PVEM)", color: "#15803D" },
      pt: { short: "PT", name: "Luis Manuel Rivera Villela", label: "Partido del Trabajo (PT)", color: "#DC2626" },
      EMPATE: { short: "EMPATE", name: "Empate técnico", label: "Empate en 1.º lugar", color: "#D97706" },
      SIN_VOTOS: { short: "ANULADA", name: "Casilla anulada", label: "Sin votación válida", color: "#94A3B8" },
    },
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
    datasets: {
      ayun: { geojson: null, resumen: null },
      df02: { geojson: null, resumen: null },
    },
    election: "ayun", // "ayun" | "df02"
    geojson: null,
    resumen: null,
    mode: "computo", // "computo" | "post"
    layer: "ganador", // "ganador" | "competitividad" | "prioridad" | "abstencion" | "participacion" | "fuerza" | "padron" | "comparativa"
    party: "morena",
    dl: "ALL",
    tipo: "ALL",
    focus: "ALL",
    mapGeoScope: "AHOME", // "MOCHIS" | "AHOME" | "ALL"
    opacity: 0.74,
    selectedSeccion: null,
    rankingSort: "prioridad",
    prioQuery: "",
    actasQuery: "",
    actasFilter: "ALL",
    actasLimit: 200,
    activeView: "mapa",
    map: null,
    geoLayer: null,
    layerBySeccion: new Map(),
    propsBySeccion: new Map(),
    basemaps: {},
    fullBounds: null,
  };

  // Comparativa Ana vs Alcaldía según base activa (Oficial o Post-Tribunal)
  function getComp(props) {
    const c = props && props.comparativa_df02_ayun;
    if (!c) return null;
    return state.mode === "post" && c.post ? c.post : c;
  }

  function getCompSummary() {
    const s = state.resumen && state.resumen.comparativa_ahome_477;
    if (!s) return null;
    return state.mode === "post" && s.post ? s.post : s;
  }

  const escHtml = (s) =>
    String(s ?? "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);

  function getPartyInfoMap() {
    return PARTY_INFO_BY_ELEC[state.election] || PARTY_INFO_BY_ELEC.ayun;
  }

  function getCandidateKeys() {
    return state.election === "df02"
      ? ["morena", "oposicion", "mc", "pvem", "pt"]
      : ["morena", "oposicion", "mc", "pvem", "pt", "pes"];
  }

  function getActiveMetrics(props) {
    const postBlock = state.election === "df02" ? props.post_tepjf : props.post_tesin;
    if (state.mode === "post" && postBlock) {
      return {
        votos: postBlock.votos,
        ganador: postBlock.ganador,
        segundo: postBlock.segundo,
        pct_morena: postBlock.pct_morena,
        pct_oposicion: postBlock.pct_oposicion,
        pct_mc: postBlock.pct_mc,
        pct_pvem: postBlock.pct_pvem,
        pct_pt: postBlock.pct_pt,
        pct_pes: postBlock.pct_pes || 0,
        pct_nulos: postBlock.pct_nulos,
        margen_votos: postBlock.margen_votos,
        margen_pct: postBlock.margen_pct,
        ventaja_morena_pct: postBlock.ventaja_morena_pct,
        participacion_pct: postBlock.participacion_pct,
        abstencion_pct: postBlock.abstencion_pct,
        abstencion_votos: postBlock.abstencion_votos,
        clasificacion: postBlock.clasificacion,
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
      pct_pes: props.pct_pes || 0,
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
    if (state.election === "df02") {
      if (partyKey === "morena") return [35, 45, 55, 65];
      if (partyKey === "oposicion") return [15, 25, 35, 45];
      if (partyKey === "pan" || partyKey === "pri") return [6, 12, 18, 26];
      if (partyKey === "mc" || partyKey === "pvem" || partyKey === "pt") return [3, 6, 10, 15];
      return [1, 2.5, 4, 7];
    }
    if (partyKey === "morena" || partyKey === "oposicion") return [25, 35, 45, 55];
    if (partyKey === "pan" || partyKey === "pri") return [8, 15, 22, 30];
    if (partyKey === "pas" || partyKey === "mc") return [3, 6, 10, 15];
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
    const PARTY_INFO = getPartyInfoMap();
    if (m.votos.total === 0 && state.layer !== "padron" && state.layer !== "comparativa") {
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
      case "prioridad":
        return pickRampColor(props.indice_prioridad, [38, 50, 62, 72], ["#DCFCE7", "#86EFAC", "#10B981", "#047857", "#064E3B"]);
      case "abstencion":
        return pickRampColor(m.abstencion_pct, [36, 43, 50, 57], ["#FFEDD5", "#FED7AA", "#FB923C", "#C2410C", "#7C2D12"]);
      case "participacion":
        return pickRampColor(m.participacion_pct, [45, 52, 58, 65], ["#F1F5F9", "#CCFBF1", "#5EEAD4", "#0D9488", "#115E59"]);
      case "fuerza": {
        const pct = getPartyShare(m.votos, state.party);
        const breaks = getPartyBreaks(state.party);
        const ramp = PARTY_RAMPS[state.party] || PARTY_RAMPS.morena;
        return pickRampColor(pct, breaks, ramp);
      }
      case "padron":
        return pickRampColor(props.lista_nominal, [400, 700, 1000, 1400], ["#F1F5F9", "#CBD5E1", "#94A3B8", "#475569", "#0F172A"]);
      case "comparativa": {
        const c = getComp(props);
        if (!c) return "#334155";
        if (c.cruce_ganador === "SOLO_ANA_AYALA") return "#10B981";
        if (c.cruce_ganador === "AMBOS_MORENA") {
          return c.dif_pts_ana_vs_ayun >= 8.0 ? "#6E132F" : "#B03058";
        }
        if (c.cruce_ganador === "AMBOS_OPOSICION") return "#1D4ED8";
        return "#F59E0B";
      }
      default:
        return "#64748B";
    }
  }

  function passesMapGeoScope(props) {
    if (state.mapGeoScope === "MOCHIS") return props.localidad === "Los Mochis";
    if (state.mapGeoScope === "AHOME") return (props.municipio || "Ahome") === "Ahome";
    return true;
  }

  function matchesFilters(props, m) {
    if (!passesMapGeoScope(props)) return false;
    if (state.dl !== "ALL" && String(props.distrito_local) !== state.dl) return false;
    if (state.tipo !== "ALL" && props.tipo_seccion !== state.tipo) return false;

    if (state.focus === "BISAGRA" && !(m.votos.total > 0 && m.margen_pct < 5.0)) return false;
    if (state.focus === "COMPETIDA" && !(m.votos.total > 0 && m.margen_pct < 10.0)) return false;
    if (state.focus === "ALTA_ABST" && !(m.abstencion_pct > 48.0)) return false;
    if (state.focus === "SOLO_ANA") {
      const c = getComp(props);
      if (!c || c.cruce_ganador !== "SOLO_ANA_AYALA") return false;
    }
    if (state.focus === "ANULADAS" && !(props.casillas_anuladas > 0)) return false;

    return true;
  }

  function isUnfilteredFullScope() {
    const expectedScope = state.election === "df02" ? "ALL" : "AHOME";
    return (
      state.mapGeoScope === expectedScope &&
      state.dl === "ALL" &&
      state.tipo === "ALL" &&
      state.focus === "ALL"
    );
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
    const PARTY_INFO = getPartyInfoMap();
    const m = getActiveMetrics(props);
    const winInfo = PARTY_INFO[m.ganador] || PARTY_INFO.SIN_VOTOS;
    let metricLabel = state.election === "df02" ? "Ganador Dtto. 02" : "Ganador Alcaldía";
    let metricVal = `${winInfo.short} (${m.ganador === "morena" ? fmtPct(m.pct_morena) : m.ganador === "oposicion" ? fmtPct(m.pct_oposicion) : fmtPct(m.margen_pct)})`;

    if (state.layer === "competitividad") {
      metricLabel = "Margen 1.º vs 2.º";
      metricVal = `${fmtPct(m.margen_pct)} (${fmtInt.format(m.margen_votos)} v.)`;
    } else if (state.layer === "prioridad") {
      metricLabel = "Prioridad";
      metricVal = `${props.indice_prioridad} / 100`;
    } else if (state.layer === "abstencion") {
      metricLabel = "Abstención";
      metricVal = `${fmtPct(m.abstencion_pct)} (${fmtInt.format(m.abstencion_votos)} elect.)`;
    } else if (state.layer === "participacion") {
      metricLabel = "Participación";
      metricVal = `${fmtPct(m.participacion_pct)}`;
    } else if (state.layer === "fuerza") {
      const pInfo = PARTY_INFO[state.party] || PARTY_INFO.morena;
      const pct = getPartyShare(m.votos, state.party);
      metricLabel = pInfo.short;
      metricVal = `${fmtPct(pct)} (${fmtInt.format(m.votos[state.party] || 0)} v.)`;
    } else if (state.layer === "padron") {
      metricLabel = "Lista Nominal";
      metricVal = `${fmtInt.format(props.lista_nominal)} elect.`;
    } else if (state.layer === "comparativa") {
      const c = getComp(props);
      metricLabel = "Ana Ayala vs Alcaldía";
      if (!c) {
        metricVal = "Juan José Ríos (solo DF 02)";
      } else {
        const sign = c.dif_votos_ana_vs_ayun >= 0 ? "+" : "";
        metricVal = `${sign}${fmtInt.format(c.dif_votos_ana_vs_ayun)} v. (${sign}${c.dif_pts_ana_vs_ayun.toFixed(1)} pts)`;
      }
    }

    const rightTag = state.election === "df02" && props.municipio !== "Ahome" ? props.municipio : props.tipo_seccion;
    return `
      <div class="tt-head">
        <span>Sección ${props.seccion}</span>
        <span style="color:#93C5FD">${rightTag}</span>
      </div>
      <div class="tt-col">${props.colonia} · ${props.localidad}</div>
      <div class="tt-metric">
        <span>${metricLabel}:</span>
        <strong>${metricVal}</strong>
      </div>
    `;
  }

  function renderLegend() {
    const PARTY_INFO = getPartyInfoMap();
    const el = document.getElementById("map-legend");
    let title = "";
    let sub = "";
    let rows = [];

    if (state.layer === "ganador") {
      const morLbl = state.election === "df02" ? "Ana Ayala" : "Morena";
      title = state.election === "df02" ? "Ganador Dip. Fed. 02" : "Ganador Alcaldía 2024";
      sub = "Ventaja sobre 2.º lugar";
      rows = [
        ["#6E132F", `${morLbl} sólido (≥ 10 pts)`],
        ["#CF5C7E", `${morLbl} cerrado (< 10 pts)`],
        ["#60A5FA", "Coalición cerrado (< 10 pts)"],
        ["#1E3A8A", "Coalición sólido (≥ 10 pts)"],
        ["#D97706", "Empate / Otro"],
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
      title = "Prioridad Estratégica";
      sub = "Margen + abstención + padrón";
      rows = [
        ["#064E3B", "Máxima (≥ 72)"],
        ["#047857", "Alta (62 – 72)"],
        ["#10B981", "Media (50 – 62)"],
        ["#86EFAC", "Moderada (< 50)"],
      ];
    } else if (state.layer === "abstencion") {
      title = "Abstencionismo 2024";
      sub = "% de Lista Nominal sin votar";
      rows = [
        ["#7C2D12", "Muy alto (≥ 57%)"],
        ["#C2410C", "Alto (50% – 57%)"],
        ["#FB923C", "Medio (43% – 50%)"],
        ["#FED7AA", "Bajo (< 43%)"],
      ];
    } else if (state.layer === "participacion") {
      title = "Participación (%)";
      sub = state.election === "df02" ? "Promedio Dtto. 02: 55.9%" : "Promedio Ahome: 55.4%";
      rows = [
        ["#115E59", "Muy alta (≥ 65%)"],
        ["#0D9488", "Alta (58% – 65%)"],
        ["#5EEAD4", "Media (52% – 58%)"],
        ["#CCFBF1", "Baja (< 52%)"],
      ];
    } else if (state.layer === "fuerza") {
      const pInfo = PARTY_INFO[state.party] || PARTY_INFO.morena;
      const breaks = getPartyBreaks(state.party);
      const ramp = PARTY_RAMPS[state.party] || PARTY_RAMPS.morena;
      title = `Fuerza: ${pInfo.short}`;
      sub = "% sobre votación de la sección";
      rows = [
        [ramp[4], `≥ ${breaks[3]}%`],
        [ramp[3], `${breaks[2]}% – ${breaks[3]}%`],
        [ramp[2], `${breaks[1]}% – ${breaks[2]}%`],
        [ramp[1], `${breaks[0]}% – ${breaks[1]}%`],
        [ramp[0], `< ${breaks[0]}%`],
      ];
    } else if (state.layer === "padron") {
      title = "Lista Nominal";
      sub = "Electores por sección";
      rows = [
        ["#0F172A", "≥ 1,400"],
        ["#475569", "1,000 – 1,399"],
        ["#94A3B8", "700 – 999"],
        ["#CBD5E1", "< 700"],
      ];
    } else if (state.layer === "comparativa") {
      const cs = getCompSummary();
      const d = (cs && cs.desglose_cruce_ganador) || {};
      const otros = (d.SOLO_ALCALDIA || 0) + (d.OTRO || 0);
      title = "Ana Ayala vs. Alcaldía";
      sub = `Cruce 477 secciones · ${state.mode === "post" ? "Post-Tribunal" : "Oficial"}`;
      rows = [
        ["#10B981", `Ganó Ana / Perdió Alcaldía (${d.SOLO_ANA_AYALA || 0})`],
        ["#6E132F", "Ambos Morena · Ana +8 pts o más"],
        ["#B03058", "Ambos Morena · Parejo (< 8 pts)"],
        ["#1D4ED8", `Ambos Coalición Opositora (${d.AMBOS_OPOSICION || 0})`],
        ["#F59E0B", `Solo Alcaldía / Otro (${otros})`],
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
    if (!state.geojson) return;
    const PARTY_INFO = getPartyInfoMap();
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
      agg.morena += v.morena || 0;
      agg.oposicion += v.oposicion || 0;
      agg.pan += v.pan || 0;
      agg.pri += v.pri || 0;
      agg.prd += v.prd || 0;
      agg.pas += v.pas || 0;
      agg.coal_combos += v.coal_combos || 0;
      agg.mc += v.mc || 0;
      agg.pvem += v.pvem || 0;
      agg.pt += v.pt || 0;
      agg.pes += v.pes || 0;
      agg.nr += v.nr || 0;
      agg.nulos += v.nulos || 0;
      agg.total += v.total || 0;
      agg.ln += props.lista_nominal || 0;
      agg.casillas += props.casillas_total - (state.mode === "post" ? props.casillas_anuladas : 0);
      agg.especiales += props.votos_especiales || 0;
      if (v.total > 0 && m.margen_pct < 5.0) agg.bisagras += 1;

      if (m.ganador === "morena") wonCounts.morena += 1;
      else if (m.ganador === "oposicion") wonCounts.oposicion += 1;
      else wonCounts.otros += 1;
    }

    const fullScope = isUnfilteredFullScope();
    if (fullScope && state.resumen && state.resumen.mesa_voto_anticipado) {
      const va = state.resumen.mesa_voto_anticipado;
      for (const k of ["morena", "oposicion", "pan", "pri", "prd", "pas", "coal_combos", "mc", "pvem", "pt", "pes", "nr", "nulos", "total", "casillas"]) {
        agg[k] += va[k] || 0;
      }
    }

    const scopeParts = [];
    if (state.mapGeoScope === "MOCHIS") scopeParts.push("Los Mochis");
    else if (state.election === "df02" && state.mapGeoScope === "AHOME") scopeParts.push("Solo Ahome (477)");
    if (state.dl !== "ALL") scopeParts.push(`DL 0${state.dl}`);
    if (state.tipo !== "ALL") scopeParts.push(state.tipo);

    const baseTitle =
      state.election === "df02"
        ? "Diputación Federal Dtto. 02 · Ana Ayala"
        : "Resumen Municipal · Alcaldía Ahome";
    const totalSecsPossible = state.election === "df02" ? 484 : 477;
    const modeLabel =
      state.mode === "post"
        ? state.election === "df02"
          ? "Post-TEPJF (SG-JIN-92/2024)"
          : "Post-TESIN (-11 casillas)"
        : state.election === "df02"
        ? "Cómputo Oficial INE"
        : "Cómputo Oficial IEES";

    document.getElementById("summary-scope-title").textContent =
      scopeParts.length > 0 ? `${baseTitle} (${scopeParts.join(" · ")})` : baseTitle;
    document.getElementById("summary-scope-sub").textContent = `${fmtInt.format(activeFeatures.length)} de ${totalSecsPossible} secciones · ${modeLabel}`;

    const vaTotal = fullScope && state.resumen && state.resumen.mesa_voto_anticipado ? state.resumen.mesa_voto_anticipado.total : 0;
    const votosTerr = Math.max(0, agg.total - vaTotal - agg.especiales);
    const partPct = agg.ln > 0 ? Math.min(100, (votosTerr / agg.ln) * 100) : 0;
    const abstVotos = Math.max(0, agg.ln - votosTerr);

    const candOrder = getCandidateKeys()
      .map((k) => ({ key: k, votes: agg[k] || 0, pct: agg.total > 0 ? ((agg[k] || 0) / agg.total) * 100 : 0 }))
      .sort((a, b) => b.votes - a.votes);

    const diffVotes = candOrder[0].votes - candOrder[1].votes;
    const diffPct = candOrder[0].pct - candOrder[1].pct;

    document.getElementById("kpi-votos").textContent = fmtInt.format(agg.total);
    document.getElementById("kpi-casillas").textContent = `${fmtInt.format(agg.casillas)} actas`;
    document.getElementById("kpi-ln").textContent = fmtInt.format(agg.ln);
    document.getElementById("kpi-secciones").textContent = `${fmtInt.format(activeFeatures.length)} de ${totalSecsPossible} secciones`;
    document.getElementById("kpi-part").textContent = fmtPct(partPct);
    document.getElementById("kpi-abst").textContent = `${fmtInt.format(abstVotos)} sin votar`;
    document.getElementById("kpi-margen").textContent = `+${fmtInt.format(diffVotes)} (${diffPct.toFixed(2)}%)`;
    document.getElementById("kpi-bisagras").textContent = `${fmtInt.format(agg.bisagras)} secc. bisagra (<5%)`;

    const winMeta = PARTY_INFO[candOrder[0].key];
    document.getElementById("summary-winner-pill").textContent =
      agg.total > 0 ? `1.º ${winMeta.short}` : "Sin datos";

    const maxCandVotes = Math.max(1, candOrder[0].votes);
    document.getElementById("candidates-bars").innerHTML =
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

    document.getElementById("coalition-parties-note").textContent =
      state.election === "df02" ? "PAN · PRI · PRD" : "PAN · PRI · PAS · PRD";

    const opoTot = Math.max(1, agg.oposicion);
    const coalParts =
      state.election === "df02"
        ? [
            ["PAN solo", agg.pan],
            ["PRI solo", agg.pri],
            ["PRD solo", agg.prd],
            ["Cruzados", agg.coal_combos],
            ["Total Coal.", agg.oposicion],
          ]
        : [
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
          <span class="mini-cell-pct">${agg.oposicion > 0 ? ((val / opoTot) * 100).toFixed(1) : "0.0"}%</span>
        </div>`
      )
      .join("");

    const totSec = Math.max(1, activeFeatures.length);
    const wMor = ((wonCounts.morena / totSec) * 100).toFixed(1);
    const wOpo = ((wonCounts.oposicion / totSec) * 100).toFixed(1);
    const wOtr = ((wonCounts.otros / totSec) * 100).toFixed(1);
    const morTitle = state.election === "df02" ? "Ana Ayala" : "Morena";
    document.getElementById("sections-won-strip").innerHTML = `
      <div class="won-bar-visual">
        <div style="width:${wMor}%;background:#8B1E3F"></div>
        <div style="width:${wOpo}%;background:#1D4ED8"></div>
        <div style="width:${wOtr}%;background:#D97706"></div>
      </div>
      <div class="won-legend">
        <span class="won-item"><span class="cand-dot" style="background:#8B1E3F"></span> ${morTitle}: <strong class="mono">${wonCounts.morena}</strong></span>
        <span class="won-item"><span class="cand-dot" style="background:#1D4ED8"></span> Coalición: <strong class="mono">${wonCounts.oposicion}</strong></span>
        ${
          wonCounts.otros > 0
            ? `<span class="won-item"><span class="cand-dot" style="background:#D97706"></span> Otros: <strong class="mono">${wonCounts.otros}</strong></span>`
            : ""
        }
      </div>
    `;

    renderTableroComparison();
    renderTableroSegments();
  }

  function renderTableroComparison() {
    const compGrid = document.getElementById("tablero-comp-grid");
    const comp = getCompSummary();
    if (!compGrid || !comp) return;

    const soloAna = (comp.desglose_cruce_ganador && comp.desglose_cruce_ganador.SOLO_ANA_AYALA) || 0;
    const ambosMor = (comp.desglose_cruce_ganador && comp.desglose_cruce_ganador.AMBOS_MORENA) || 0;
    const difPts = (comp.pct_ana_ayala_en_ahome - comp.pct_alcaldia_morena_en_ahome).toFixed(2);

    compGrid.innerHTML = `
      <div class="kpi-card">
        <span class="kpi-label">Ana Ayala en Ahome</span>
        <strong class="kpi-value mono">${fmtInt.format(comp.votos_ana_ayala_en_ahome)}</strong>
        <span class="kpi-foot">${comp.pct_ana_ayala_en_ahome.toFixed(2)}% en las 477 secc.</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Alcaldía Morena</span>
        <strong class="kpi-value mono">${fmtInt.format(comp.votos_alcaldia_morena_en_ahome)}</strong>
        <span class="kpi-foot">${comp.pct_alcaldia_morena_en_ahome.toFixed(2)}% territorial</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Bono Ana Ayala</span>
        <strong class="kpi-value mono" style="color:#6EE7B7">+${fmtInt.format(comp.diferencia_votos_ana_vs_alcaldia_en_ahome)}</strong>
        <span class="kpi-foot">+${difPts} pts · Supera en ${comp.secciones_ana_supera_alcaldia}/477</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Voto Cruzado Ganador</span>
        <strong class="kpi-value mono" style="color:#6EE7B7">${soloAna} secc.</strong>
        <span class="kpi-foot">Ganó Ana / Perdió Alcaldía (+${ambosMor} ambos)</span>
      </div>
    `;
  }

  function renderTableroSegments() {
    const tbody = document.getElementById("tablero-segments-tbody");
    if (!tbody || !state.geojson) return;

    const segments = [];
    if (state.election === "df02") {
      segments.push(
        { label: "Municipio Ahome", fn: (p) => p.municipio === "Ahome" },
        { label: "Municipio Juan José Ríos", fn: (p) => p.municipio !== "Ahome" },
        { label: "Distrito Local 02", fn: (p) => p.distrito_local === 2 }
      );
    }
    segments.push(
      { label: "Distrito Local 03", fn: (p) => p.distrito_local === 3 },
      { label: "Distrito Local 04", fn: (p) => p.distrito_local === 4 },
      { label: "Distrito Local 05", fn: (p) => p.distrito_local === 5 },
      { label: "Entorno Urbano", fn: (p) => p.tipo_seccion === "Urbana" },
      { label: "Entorno Mixto", fn: (p) => p.tipo_seccion === "Mixta" },
      { label: "Entorno Rural", fn: (p) => p.tipo_seccion === "Rural" }
    );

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
        if (secs === 0) return "";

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
    const PARTY_INFO = getPartyInfoMap();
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

    const munPrefix = state.election === "df02" ? `${props.municipio || "Ahome"} · ` : "";
    document.getElementById("sec-dl-tipo").textContent = `${munPrefix}DL 0${props.distrito_local} · ${props.tipo_seccion}`;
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

    const alerts = [];
    if (props.casillas_anuladas > 0) {
      const cods = (props.casillas_anuladas_codigos || []).join(", ");
      if (state.election === "df02") {
        alerts.push(
          `<div class="sec-alert warn"><strong>Sentencia TEPJF:</strong> Casilla <code>${cods}</code> anulada en expediente <code>SG-JIN-92/2024</code> (Sala Regional Guadalajara).</div>`
        );
      } else {
        alerts.push(
          `<div class="sec-alert warn"><strong>Sentencia TESIN / TEPJF:</strong> Casilla(s) <code>${cods || props.casillas_anuladas}</code> anulada(s) en expedientes <code>TESIN-INC-16/2024</code> y <code>SG-JRC-466/2024</code>.</div>`
        );
      }
    }
    if (props.tiene_especial) {
      alerts.push(
        `<div class="sec-alert info"><strong>Casilla Especial:</strong> Incluye ${fmtInt.format(props.votos_especiales)} votos en tránsito.</div>`
      );
    }
    if (props.reseccionada_de) {
      alerts.push(
        `<div class="sec-alert info"><strong>Reseccionamiento 2023:</strong> Subdivisión de ex-sección ${props.reseccionada_de}.</div>`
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

    // Comparativa sección por sección (Ana Ayala vs Alcaldía)
    const compBox = document.getElementById("sec-comp-box");
    const c = getComp(props);
    if (c) {
      const sign = c.dif_votos_ana_vs_ayun >= 0 ? "+" : "";
      const diffCol = c.dif_votos_ana_vs_ayun >= 0 ? "#6EE7B7" : "#FCA5A5";
      let badgeTxt = "Ambos Morena";
      let badgeCol = "#FDA4AF";
      if (c.cruce_ganador === "SOLO_ANA_AYALA") {
        badgeTxt = "Ganó Ana / Perdió Alcaldía";
        badgeCol = "#6EE7B7";
      } else if (c.cruce_ganador === "AMBOS_OPOSICION") {
        badgeTxt = "Ambos Coalición";
        badgeCol = "#93C5FD";
      } else if (c.cruce_ganador === "SOLO_ALCALDIA") {
        badgeTxt = "Solo Alcaldía";
        badgeCol = "#FCD34D";
      }

      compBox.innerHTML = `
        <div class="comp-box-head">
          <span>Comparativa Morena 2024</span>
          <span class="comp-badge" style="color:${badgeCol}">${badgeTxt}</span>
        </div>
        <div class="comp-grid-3">
          <div class="comp-cell">
            <span class="comp-cell-lbl">Ana Ayala</span>
            <span class="comp-cell-val">${fmtInt.format(c.df02_morena_votos)}</span>
            <span class="comp-cell-sub">${c.df02_morena_pct.toFixed(1)}%</span>
          </div>
          <div class="comp-cell">
            <span class="comp-cell-lbl">Alcaldía</span>
            <span class="comp-cell-val">${fmtInt.format(c.ayun_morena_votos)}</span>
            <span class="comp-cell-sub">${c.ayun_morena_pct.toFixed(1)}%</span>
          </div>
          <div class="comp-cell">
            <span class="comp-cell-lbl">Dif. Ana</span>
            <span class="comp-cell-val" style="color:${diffCol}">${sign}${fmtInt.format(c.dif_votos_ana_vs_ayun)}</span>
            <span class="comp-cell-sub">${sign}${c.dif_pts_ana_vs_ayun.toFixed(1)} pts</span>
          </div>
        </div>
      `;
      compBox.classList.remove("hidden");
    } else {
      compBox.classList.add("hidden");
    }

    document.getElementById("sec-results-heading").textContent =
      state.election === "df02" ? "Resultados · Dip. Fed. 02" : "Resultados · Alcaldía";

    const cands = getCandidateKeys()
      .map((k) => ({ key: k, votes: v[k] || 0, pct: v.total > 0 ? ((v[k] || 0) / v.total) * 100 : 0 }))
      .sort((a, b) => b.votes - a.votes);
    const maxV = Math.max(1, cands[0].votes);

    document.getElementById("sec-bars").innerHTML =
      cands
        .map((cand) => {
          const info = PARTY_INFO[cand.key];
          const w = ((cand.votes / maxV) * 100).toFixed(1);
          return `
          <div class="cand-row">
            <div class="cand-meta">
              <div class="cand-name-wrap">
                <span class="cand-dot" style="background:${info.color}"></span>
                <span class="cand-party">${info.short}</span>
              </div>
              <span class="cand-nums">${fmtInt.format(cand.votes)} · ${cand.pct.toFixed(1)}%</span>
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

    const casList = props.casillas_detalle || [];
    document.getElementById("sec-casillas-tbody").innerHTML = casList
      .map((cas) => {
        const rowCls = [
          cas.anulada ? "cas-anulada" : "",
          cas.anulada && state.mode === "post" ? "excluded-mode" : "",
        ]
          .filter(Boolean)
          .join(" ");
        const badges = [
          cas.anulada ? `<span class="cas-badge anul">ANULADA</span>` : "",
          cas.especial ? `<span class="cas-badge esp">ESP</span>` : "",
        ].join("");
        const coalTitle =
          state.election === "df02"
            ? `PAN: ${cas.pan} | PRI: ${cas.pri} | PRD: ${cas.prd} | Cruzados: ${cas.coal_combos}`
            : `PAN: ${cas.pan} | PRI: ${cas.pri} | PAS: ${cas.pas} | PRD: ${cas.prd} | Cruzados: ${cas.coal_combos}`;
        return `
          <tr class="${rowCls}">
            <td><strong>${cas.casilla}</strong>${badges}</td>
            <td class="num">${cas.especial ? "—" : fmtInt.format(cas.ln)}</td>
            <td class="num">${fmtInt.format(cas.morena)}</td>
            <td class="num" title="${coalTitle}" style="text-decoration:underline dotted;cursor:help">${fmtInt.format(cas.oposicion)}</td>
            <td class="num">${fmtInt.format(cas.mc)}</td>
            <td class="num"><strong>${fmtInt.format(cas.total)}</strong></td>
          </tr>`;
      })
      .join("");
  }

  function renderAuditModal() {
    if (!state.resumen || !state.resumen.auditoria) return;
    const aud = state.resumen.auditoria;
    const isDf02 = state.election === "df02";

    document.getElementById("audit-verified-pill").innerHTML = isDf02
      ? `<i class="ph-bold ph-seal-check"></i> Cuadre INE Cómputos 2024: 0 Diferencia`
      : `<i class="ph-bold ph-seal-check"></i> Cuadre IEES / INE: 0 Diferencia`;
    document.getElementById("audit-main-title").textContent = isDf02
      ? "Auditoría Oficial · Dip. Fed. Dtto. 02 (Ana Ayala)"
      : "Auditoría Oficial · Ayuntamiento Ahome 2024";
    document.getElementById("audit-sec1-title").textContent = isDf02
      ? "1. Conciliación Exacta (Mapa vs. INE 02 Consejo Distrital)"
      : "1. Conciliación Exacta (Mapa vs. IEES Sinaloa)";
    document.getElementById("audit-th-oficial").textContent = isDf02 ? "INE" : "IEES";
    document.getElementById("audit-th-post-mapa").textContent = isDf02 ? "Post-TEPJF" : "Post-TESIN";
    document.getElementById("audit-th-post-oficial").textContent = isDf02 ? "TEPJF Final" : "IEES Final";

    const sabanaHref = isDf02
      ? "./data/distrito02_sabana_casillas_2024_oficial.csv"
      : "./data/ahome_sabana_casillas_2024_oficial.csv";
    const sabanaName = isDf02
      ? "distrito02_sabana_casillas_2024_oficial.csv"
      : "ahome_sabana_casillas_2024_oficial.csv";

    for (const id of ["btn-download-sabana-actas", "btn-download-sabana-audit"]) {
      const a = document.getElementById(id);
      if (a) {
        a.href = sabanaHref;
        a.setAttribute("download", sabanaName);
      }
    }

    const recTbody = document.getElementById("audit-reconcile-tbody");
    recTbody.innerHTML = (aud.conciliacion_oficial || [])
      .map((r) => {
        const colOfi = isDf02 ? r.computo_ine : r.computo_iees;
        const colPostMapa = isDf02 ? r.post_tepjf_mapa : r.post_tesin_mapa;
        const colPostOfi = isDf02 ? r.post_tepjf_oficial : r.post_tesin_iees;
        const difPost = isDf02 ? r.dif_post_tepjf : r.dif_post_tesin;
        return `
        <tr class="${r.es_total ? "audit-total-row" : ""}">
          <td>${r.concepto}</td>
          <td class="num">${fmtInt.format(r.computo_mapa)}</td>
          <td class="num">${fmtInt.format(colOfi)}</td>
          <td class="num zero-diff">${r.dif_computo === 0 ? "0 ✓" : fmtInt.format(r.dif_computo)}</td>
          <td class="num">${fmtInt.format(colPostMapa)}</td>
          <td class="num">${fmtInt.format(colPostOfi)}</td>
          <td class="num zero-diff">${difPost === 0 ? "0 ✓" : fmtInt.format(difPost)}</td>
        </tr>`;
      })
      .join("");

    const sent = aud.sentencia_tribunales || {};
    if (isDf02) {
      document.getElementById("audit-sec2-title").textContent = "2. Casilla Anulada por TEPJF (SG-JIN-92/2024)";
      document.getElementById("audit-judicial-summary").innerHTML =
        `La Sala Regional Guadalajara del TEPJF resolvió en el expediente <strong>${sent.expediente_tepjf || "SG-JIN-92/2024"}</strong> anular únicamente <strong>1 casilla</strong> y confirmar la constancia de mayoría de <strong>Ana Elizabeth Ayala Leyva</strong>:`;
      const codes = sent.casillas_anuladas || ["7-B"];
      document.getElementById("audit-annulled-chips").innerHTML = codes
        .map((code) => {
          const secNum = code.split("-")[0];
          return `<button type="button" class="casilla-chip" data-jump-sec="${secNum}">${code}</button>`;
        })
        .join("");
      document.getElementById("audit-pdf-note").textContent = sent.nota_juridica || "";
    } else {
      document.getElementById("audit-sec2-title").textContent = "2. Casillas Anuladas (TESIN / TEPJF)";
      document.getElementById("audit-judicial-summary").innerHTML =
        `El Tribunal Electoral del Estado de Sinaloa (expedientes <code>${(sent.expedientes_tesin || []).join(
          "</code>, <code>"
        )}</code> Acumulados), confirmado por <strong>${sent.expediente_tepjf || ""}</strong>, anuló <strong>11 casillas</strong> en Ahome:`;
      document.getElementById("audit-annulled-chips").innerHTML = (sent.casillas_anuladas_11 || [])
        .map((code) => {
          const secNum = code.split("-")[0];
          return `<button type="button" class="casilla-chip" data-jump-sec="${secNum}">${code}</button>`;
        })
        .join("");
      document.getElementById("audit-pdf-note").textContent = sent.nota_cuadro_resumen_pdf || "";
    }

    document.getElementById("audit-docs-list").innerHTML = (aud.documentos_oficiales || [])
      .map((d) => {
        const kb = d.bytes ? `${(d.bytes / 1024).toFixed(0)} KB` : "Portal INE";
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
    const PARTY_INFO = getPartyInfoMap();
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
        const hay = `${props.seccion} ${norm(props.colonia)} ${norm(props.localidad)} ${norm(props.municipio)}`;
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
      if (sortKey === "dif_ana") {
        const ca = getComp(a.props);
        const cb = getComp(b.props);
        const da = ca ? ca.dif_votos_ana_vs_ayun : -99999;
        const db = cb ? cb.dif_votos_ana_vs_ayun : -99999;
        return db - da;
      }
      if (sortKey === "morena_votos") return b.m.votos.morena - a.m.votos.morena;
      if (sortKey === "oposicion_votos") return b.m.votos.oposicion - a.m.votos.oposicion;
      return 0;
    });

    const totalPossible = state.election === "df02" ? 484 : 477;
    const subEl = document.getElementById("prio-count-sub");
    if (subEl) {
      subEl.textContent = `${fmtInt.format(rows.length)} de ${totalPossible} secciones (${state.election === "df02" ? "Dip. Fed. 02" : "Alcaldía"}).`;
    }

    document.getElementById("ranking-tbody").innerHTML = rows
      .map(({ props, m }) => {
        const isMor = m.ganador === "morena";
        const isOpo = m.ganador === "oposicion";
        const pillBg = isMor ? "rgba(139, 30, 63, 0.28)" : isOpo ? "rgba(29, 78, 216, 0.28)" : "rgba(217, 119, 6, 0.25)";
        const pillCol = isMor ? "#FDA4AF" : isOpo ? "#93C5FD" : "#FCD34D";
        const pillTxt = isMor ? "MOR" : isOpo ? "COAL" : (PARTY_INFO[m.ganador] || {}).short || m.ganador;

        const c = getComp(props);
        let compCell = "—";
        if (c) {
          const s = c.dif_votos_ana_vs_ayun >= 0 ? "+" : "";
          const col = c.dif_votos_ana_vs_ayun >= 0 ? "#6EE7B7" : "#FCA5A5";
          compCell = `<span style="color:${col}">${s}${fmtInt.format(c.dif_votos_ana_vs_ayun)}</span>`;
        }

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
            <td class="num">${compCell}</td>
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
      if (!passesMapGeoScope(p)) continue;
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

    // Mesa de Voto Anticipado (cómputo municipal/distrital) para que el total de actas cuadre con la fuente oficial
    const va = state.resumen && state.resumen.mesa_voto_anticipado;
    const showVa = va && va.casillas > 0 && filt === "ALL" && !q && isUnfilteredFullScope();
    if (showVa) {
      flat.push({
        p: { seccion: "—", colonia: "Mesa de Voto Anticipado", localidad: "Cómputo sin sección territorial" },
        c: { casilla: "VA", ln: 0, morena: va.morena, oposicion: va.oposicion, mc: va.mc, total: va.total, anticipado: true },
      });
    }

    const subEl = document.getElementById("actas-count-sub");
    if (subEl) {
      const elLbl = state.election === "df02" ? "Dip. Fed. 02 INE" : "Ayuntamiento IEES";
      subEl.textContent = `${fmtInt.format(flat.length)} actas · ${elLbl}.`;
    }

    const slice = flat.slice(0, state.actasLimit);
    const moreBar = document.getElementById("actas-more");
    if (moreBar) {
      const remaining = flat.length - slice.length;
      moreBar.classList.toggle("hidden", remaining <= 0);
      document.getElementById("actas-more-text").textContent = `Mostrando ${fmtInt.format(slice.length)} de ${fmtInt.format(flat.length)} actas`;
    }
    tbody.innerHTML = slice
      .map(({ p, c }) => {
        const rowCls = c.anulada ? "cas-anulada" : "";
        const badges = [
          c.anulada ? `<span class="cas-badge anul">ANULADA</span>` : "",
          c.especial ? `<span class="cas-badge esp">ESP</span>` : "",
          c.anticipado ? `<span class="cas-badge va">VA</span>` : "",
        ].join("");
        const jumpBtn = c.anticipado
          ? ""
          : `<button type="button" class="btn-mini-jump" data-jump-sec="${p.seccion}">Mapa</button>`;
        return `
          <tr class="${rowCls}">
            <td class="rk-sec">${p.seccion}</td>
            <td class="mono"><strong>${escHtml(c.casilla)}</strong>${badges}</td>
            <td>
              <span class="rk-col" title="${escHtml(p.colonia)}">${escHtml(p.colonia)}</span>
              <span class="rk-loc">${escHtml(p.localidad)}</span>
            </td>
            <td class="num">${c.especial || c.anticipado ? "—" : fmtInt.format(c.ln)}</td>
            <td class="num">${fmtInt.format(c.morena)}</td>
            <td class="num">${fmtInt.format(c.oposicion)}</td>
            <td class="num">${fmtInt.format(c.mc)}</td>
            <td class="num"><strong>${fmtInt.format(c.total)}</strong></td>
            <td class="num">${jumpBtn}</td>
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

  function buildGeoLayerForActiveElection() {
    if (!state.map || !state.geojson) return;
    if (state.geoLayer) {
      state.map.removeLayer(state.geoLayer);
    }
    state.layerBySeccion.clear();
    state.propsBySeccion.clear();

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
            if (state.selectedSeccion !== props.seccion) {
              e.target.setStyle({ weight: 2.2, color: "#EF4444", opacity: 1 });
            }
          },
          mouseout: (e) => {
            if (state.selectedSeccion !== props.seccion) {
              state.geoLayer.resetStyle(e.target);
            }
          },
          click: () => selectSection(props.seccion, false),
        });
      },
    }).addTo(state.map);

    state.fullBounds = state.geoLayer.getBounds();
  }

  function syncElectionChrome() {
    const isDf02 = state.election === "df02";

    document.getElementById("brand-subtitle").textContent = isDf02
      ? "Dip. Fed. Dtto. 02 (Ana Ayala) · 484 Secciones · 731 Actas INE"
      : "Ayuntamiento 2024 · 477 Secciones · 716 Actas IEES / INE";

    const btnPost = document.getElementById("btn-mode-post");
    btnPost.textContent = isDf02 ? "Post-TEPJF" : "Post-TESIN";
    btnPost.title = isDf02
      ? "Descuenta casilla 7-B anulada en SG-JIN-92/2024 (203,565 votos)"
      : "Descuenta 11 casillas anuladas por TESIN (193,871 votos)";

    document.getElementById("pp-morena").textContent = isDf02 ? "Morena (Ana Ayala)" : "Morena";
    document.getElementById("pp-oposicion").textContent = isDf02 ? "PAN-PRI-PRD" : "PAN-PRI-PRD-PAS";
    document.getElementById("pp-pas").classList.toggle("hidden", isDf02);
    document.getElementById("pp-pes").classList.toggle("hidden", isDf02);

    if (isDf02 && (state.party === "pas" || state.party === "pes")) {
      state.party = "morena";
      document.querySelectorAll(".party-pill").forEach((b) => b.classList.toggle("active", b.dataset.party === "morena"));
    }

    document.getElementById("btn-zoom-df02").classList.toggle("hidden", !isDf02);
    document.getElementById("opt-actas-all").textContent = isDf02 ? "Todas (731)" : "Todas (716)";
    document.getElementById("opt-actas-anul").textContent = isDf02 ? "1 Anulada TEPJF (7-B)" : "11 Anuladas TESIN";
    document.getElementById("opt-focus-anuladas").textContent = isDf02 ? "Anulada TEPJF (Secc. 7)" : "Anuladas TESIN (11)";
  }

  function setElection(elec) {
    if (!state.datasets[elec] || !state.datasets[elec].geojson) return;
    state.election = elec;
    state.geojson = state.datasets[elec].geojson;
    state.resumen = state.datasets[elec].resumen;

    document.querySelectorAll(".elec-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.election === elec);
    });

    if (elec === "df02" && state.mapGeoScope === "AHOME") {
      state.mapGeoScope = "ALL";
    } else if (elec === "ayun" && state.mapGeoScope === "ALL") {
      state.mapGeoScope = "AHOME";
    }
    syncScopeButtons();
    syncElectionChrome();
    buildGeoLayerForActiveElection();

    if (state.selectedSeccion && !state.propsBySeccion.has(state.selectedSeccion)) {
      state.selectedSeccion = null;
      document.getElementById("sec-empty-state").classList.remove("hidden");
      document.getElementById("sec-detail-content").classList.add("hidden");
    }

    refreshAll();
    renderAuditModal();
  }

  function syncScopeButtons() {
    document.getElementById("btn-zoom-mochis").classList.toggle("active", state.mapGeoScope === "MOCHIS");
    document.getElementById("btn-zoom-ahome").classList.toggle("active", state.mapGeoScope === "AHOME");
    document.getElementById("btn-zoom-df02").classList.toggle("active", state.mapGeoScope === "ALL");
  }

  function setMapGeoScope(scope) {
    state.mapGeoScope = scope;
    syncScopeButtons();
    syncMapPolygonVisibility();
    refreshAll();
  }

  function selectSection(secId, fly = false) {
    const targetProps = state.propsBySeccion.get(secId);
    if (targetProps && !passesMapGeoScope(targetProps)) {
      state.mapGeoScope = state.election === "df02" ? "ALL" : "AHOME";
      syncScopeButtons();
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
    if (window.innerWidth <= 1024 && state.setPanelOpen) {
      state.setPanelOpen(true);
    }
  }

  function syncMapPolygonVisibility() {
    if (!state.geoLayer) return;
    for (const [sec, lyr] of state.layerBySeccion.entries()) {
      const props = state.propsBySeccion.get(sec);
      const show = props ? passesMapGeoScope(props) : true;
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
    const PARTY_INFO = getPartyInfoMap();
    const isDf02 = state.election === "df02";
    const headers = [
      "SECCION",
      "MUNICIPIO",
      "DISTRITO_LOCAL",
      "TIPO_SECCION",
      "LOCALIDAD",
      "COLONIA",
      "LISTA_NOMINAL",
      "VOTOS_TOTALES",
      "PARTICIPACION_PCT",
      "ABSTENCION_VOTOS",
      "GANADOR",
      "MARGEN_VOTOS",
      "MARGEN_PCT",
      "PRIORIDAD_ESTRATEGICA",
      "MORENA_VOTOS",
      "COALICION_OPOSITORA_VOTOS",
      "MC_VOTOS",
      "PVEM_VOTOS",
      "PT_VOTOS",
      "DIF_VOTOS_ANA_AYALA_VS_ALCALDIA",
      "DIF_PTS_ANA_AYALA_VS_ALCALDIA",
      "CRUCE_GANADOR_2024",
    ];

    const lines = [headers.join(",")];
    const esc = (val) => `"${String(val ?? "").replace(/"/g, '""')}"`;

    for (const f of state.geojson.features) {
      const p = f.properties;
      const m = getActiveMetrics(p);
      if (!matchesFilters(p, m)) continue;
      const v = m.votos;
      const c = getComp(p);
      lines.push(
        [
          p.seccion,
          esc(p.municipio || "Ahome"),
          p.distrito_local,
          esc(p.tipo_seccion),
          esc(p.localidad),
          esc(p.colonia),
          p.lista_nominal,
          v.total,
          m.participacion_pct,
          m.abstencion_votos,
          esc((PARTY_INFO[m.ganador] || {}).short || m.ganador),
          m.margen_votos,
          m.margen_pct,
          p.indice_prioridad,
          v.morena,
          v.oposicion,
          v.mc,
          v.pvem,
          v.pt,
          c ? c.dif_votos_ana_vs_ayun : "",
          c ? c.dif_pts_ana_vs_ayun : "",
          esc(c ? c.cruce_ganador : "SOLO_DF02"),
        ].join(",")
      );
    }

    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${isDf02 ? "distrito02_ana_ayala" : "ahome_alcaldia"}_2024_${state.mode}.csv`;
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

      const PARTY_INFO = getPartyInfoMap();
      const matches = [];
      for (const f of state.geojson.features) {
        const p = f.properties;
        const secStr = String(p.seccion);
        let score = 0;
        if (secStr === q) score = 100;
        else if (secStr.startsWith(q)) score = 80;
        else if (normalize(p.colonia).includes(q)) score = 60;
        else if (normalize(p.localidad).includes(q)) score = 45;
        else if (normalize(p.municipio).includes(q)) score = 35;

        if (score > 0) matches.push({ p, score });
      }

      matches.sort((a, b) => b.score - a.score || a.p.seccion - b.p.seccion);
      const top = matches.slice(0, 12);

      if (!top.length) {
        dropdown.innerHTML = `<div class="search-item"><span class="search-item-sub">Sin coincidencias</span></div>`;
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
                <span class="search-item-sub">${p.colonia} · ${p.localidad}</span>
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
    });

    document.addEventListener("click", (e) => {
      if (!e.target.closest(".search-wrap")) dropdown.classList.add("hidden");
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

    state.basemaps.dark = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> (Sin API)',
      maxZoom: 19,
    });

    state.basemaps.osm = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> (Sin API)',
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
    document.getElementById("btn-home").addEventListener("click", () => {
      const wasOnMap = state.activeView === "mapa";
      switchView("mapa");
      if (state.setPanelOpen) state.setPanelOpen(false);
      if (wasOnMap && state.map) {
        setMapGeoScope(state.election === "df02" ? "ALL" : "AHOME");
        state.map.setView([25.81, -108.99], 12);
      }
    });

    document.querySelectorAll(".nav-tab").forEach((btn) => {
      btn.addEventListener("click", () => switchView(btn.dataset.view));
    });

    document.querySelectorAll(".elec-btn").forEach((btn) => {
      btn.addEventListener("click", () => setElection(btn.dataset.election));
    });

    document.querySelectorAll(".mode-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".mode-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.mode = btn.dataset.mode;
        refreshAll();
        renderAuditModal();
      });
    });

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

    document.querySelectorAll(".party-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".party-pill").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.party = btn.dataset.party;
        refreshAll();
      });
    });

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

    document.getElementById("btn-zoom-mochis").addEventListener("click", () => {
      setMapGeoScope("MOCHIS");
      state.map.flyTo([25.792, -108.995], 13, { duration: 0.6 });
    });

    document.getElementById("btn-zoom-ahome").addEventListener("click", () => {
      setMapGeoScope("AHOME");
      if (state.fullBounds) state.map.flyToBounds(state.fullBounds, { padding: [20, 20], duration: 0.6 });
    });

    document.getElementById("btn-zoom-df02").addEventListener("click", () => {
      setMapGeoScope("ALL");
      if (state.fullBounds) state.map.flyToBounds(state.fullBounds, { padding: [20, 20], duration: 0.6 });
    });

    document.querySelectorAll(".basemap-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".basemap-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        const target = btn.dataset.basemap;
        Object.values(state.basemaps).forEach((layer) => state.map.removeLayer(layer));
        document.getElementById("map").classList.toggle("map-dark-tiles", target === "dark");
        if (target !== "none" && state.basemaps[target]) state.basemaps[target].addTo(state.map);
      });
    });

    document.getElementById("poly-opacity").addEventListener("input", (e) => {
      state.opacity = Number(e.target.value) / 100;
      if (state.geoLayer) state.geoLayer.setStyle(styleFeature);
    });

    document.getElementById("btn-focus-sec").addEventListener("click", () => {
      if (state.selectedSeccion) selectSection(state.selectedSeccion, true);
    });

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

    document.getElementById("actas-search").addEventListener("input", (e) => {
      state.actasQuery = e.target.value;
      state.actasLimit = 200;
      renderActasTable();
    });
    document.getElementById("actas-filter").addEventListener("change", (e) => {
      state.actasFilter = e.target.value;
      state.actasLimit = 200;
      renderActasTable();
    });
    document.getElementById("btn-actas-more").addEventListener("click", () => {
      state.actasLimit += 300;
      renderActasTable();
    });
    document.getElementById("btn-actas-all").addEventListener("click", () => {
      state.actasLimit = 100000;
      renderActasTable();
    });
    document.getElementById("actas-tbody").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-jump-sec]");
      if (!btn) return;
      const secId = Number(btn.dataset.jumpSec);
      switchView("mapa");
      setTimeout(() => selectSection(secId, true), 90);
    });

    document.getElementById("audit-annulled-chips").addEventListener("click", (e) => {
      const chip = e.target.closest("[data-jump-sec]");
      if (!chip) return;
      const secId = Number(chip.dataset.jumpSec);
      switchView("mapa");
      setTimeout(() => selectSection(secId, true), 90);
    });

    document.getElementById("btn-export-csv").addEventListener("click", exportFilteredCSV);

    const mobileBtn = document.getElementById("btn-mobile-panel");
    const closePanelBtn = document.getElementById("btn-close-panel");
    const panelEl = document.getElementById("intel-panel");
    const backdropEl = document.getElementById("panel-backdrop");
    const setPanelOpen = (open) => {
      panelEl.classList.toggle("open", open);
      if (backdropEl) backdropEl.classList.toggle("open", open);
      mobileBtn.setAttribute("aria-expanded", String(open));
    };
    state.setPanelOpen = setPanelOpen;
    mobileBtn.addEventListener("click", () => setPanelOpen(!panelEl.classList.contains("open")));
    if (closePanelBtn) closePanelBtn.addEventListener("click", () => setPanelOpen(false));
    if (backdropEl) backdropEl.addEventListener("click", () => setPanelOpen(false));
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && panelEl.classList.contains("open")) setPanelOpen(false);
    });

    const legendBtn = document.getElementById("btn-toggle-legend");
    const legendEl = document.getElementById("map-legend");
    if (legendBtn && legendEl) {
      legendBtn.addEventListener("click", () => {
        const shown = legendEl.classList.toggle("mobile-visible");
        legendBtn.setAttribute("aria-expanded", String(shown));
      });
    }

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
      if (window.innerWidth <= 767 && !alreadyDismissed) mobileNotice.classList.remove("hidden");
      dismissMobileNoticeBtn.addEventListener("click", dismissNotice);
      mobileNotice.addEventListener("click", (e) => {
        if (e.target === mobileNotice) dismissNotice();
      });
    }

    let resizeTimer = null;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (state.map) state.map.invalidateSize();
        if (window.innerWidth > 1024 && state.setPanelOpen) state.setPanelOpen(false);
      }, 120);
    });
  }

  async function bootstrap() {
    initMap();
    bindUIEvents();
    setupSearch();

    try {
      if (window.__AHOME_GEOJSON__ && window.__AHOME_RESUMEN__ && window.__DF02_GEOJSON__ && window.__DF02_RESUMEN__) {
        state.datasets.ayun = { geojson: window.__AHOME_GEOJSON__, resumen: window.__AHOME_RESUMEN__ };
        state.datasets.df02 = { geojson: window.__DF02_GEOJSON__, resumen: window.__DF02_RESUMEN__ };
      } else {
        const [ayGeo, ayRes, dfGeo, dfRes] = await Promise.all([
          fetch("./data/ahome_secciones_2024.geojson").then((r) => r.json()),
          fetch("./data/ahome_resumen_2024.json").then((r) => r.json()),
          fetch("./data/distrito02_secciones_2024.geojson").then((r) => r.json()),
          fetch("./data/distrito02_resumen_2024.json").then((r) => r.json()),
        ]);
        state.datasets.ayun = { geojson: ayGeo, resumen: ayRes };
        state.datasets.df02 = { geojson: dfGeo, resumen: dfRes };
      }

      setElection("ayun");
      state.map.setView([25.81, -108.99], 12);
      document.getElementById("map-loader").classList.add("hidden");
    } catch (err) {
      console.error(err);
      document.getElementById("map-loader").innerHTML = `
        <div class="loader-card">
          <p class="loader-title" style="color:#991B1B">Error al cargar los datos</p>
          <p class="loader-sub">Ejecuta <code>python run_pipeline.py</code> y abre el sitio mediante un servidor local o GitHub Pages.</p>
        </div>`;
    }
  }

  document.addEventListener("DOMContentLoaded", bootstrap);
})();
