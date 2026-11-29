/* 2026 election results + coalition-formation watch.
   Loads data/election-results-2026.json and renders the seat chart,
   stat tiles, and coalition-talks cards into index.html. */

(function () {
  "use strict";

  const partyById = Object.fromEntries(PARTIES.map((p) => [p.id, p]));

  function fmtPct(n) {
    return `${n.toFixed(1)}%`;
  }

  function partyLabel(id) {
    return (partyById[id] && partyById[id].short) || id.toUpperCase();
  }

  function renderStats(data) {
    const el = document.getElementById("resultsStats");
    if (!el) return;
    const tiles = [
      { num: data.parliamentSize, label: "seats in Parliament" },
      { num: data.majorityThreshold, label: "needed to govern" },
      { num: `+${data.overhangSeats}`, label: "overhang seats" },
      { num: fmtPct(data.turnoutPct), label: "voter turnout" },
    ];
    el.innerHTML = tiles
      .map((t) => `<div class="stat-tile"><span class="stat-num">${t.num}</span><span class="stat-label">${t.label}</span></div>`)
      .join("");
  }

  function renderSeatChart(data) {
    const chartEl = document.getElementById("seatChart");
    const legendEl = document.getElementById("seatLegend");
    if (!chartEl) return;

    // Fixed left-to-right order (not re-sorted by seat count/rank)
    const order = ["green", "labour", "maori", "top", "national", "nzfirst", "act"];
    const parties = order
      .map((id) => data.parties.find((p) => p.id === id))
      .filter(Boolean);

    chartEl.innerHTML = parties
      .map((p) => {
        const party = partyById[p.id];
        const widthPct = (p.seats / data.parliamentSize) * 100;
        const showLabel = widthPct > 5;
        return `<div class="seat-segment" style="width:${widthPct}%;background:${party.color};" title="${party.name}: ${p.seats} seats">
          ${showLabel ? `<span class="seat-label">${partyLabel(p.id)} ${p.seats}</span>` : ""}
        </div>`;
      })
      .join("");

    const majorityPct = (data.majorityThreshold / data.parliamentSize) * 100;
    chartEl.insertAdjacentHTML(
      "beforeend",
      `<div class="majority-line" style="left:${majorityPct}%;"><span class="majority-tag">${data.majorityThreshold} to govern</span></div>`
    );

    if (legendEl) {
      legendEl.innerHTML = parties
        .map((p) => {
          const party = partyById[p.id];
          return `<span class="seat-legend-item"><span class="seat-legend-swatch" style="background:${party.color};"></span>${party.name} — ${p.seats} <span class="muted">(${fmtPct(p.votePct)}${p.votePctConfidence === "estimated" ? "~" : ""})</span></span>`;
        })
        .join("");
    }
  }

  function renderBlocMath(data) {
    const el = document.getElementById("blocMath");
    if (!el) return;
    const cards = data.blocs
      .map((b) => {
        const short = b.seats < data.majorityThreshold;
        return `
          <div class="bloc-card ${short ? "is-short" : ""}">
            <h4>${b.label}</h4>
            <div class="bloc-seats">${b.seats} seats</div>
            <p class="bloc-note">${short ? `${data.majorityThreshold - b.seats} short of a majority` : "Has a majority on its own"}</p>
          </div>`;
      })
      .join("");
    el.innerHTML = cards;
  }

  function renderKingmaker(data) {
    const el = document.getElementById("kingmakerCard");
    if (!el || !data.kingmaker) return;
    const party = partyById[data.kingmaker.partyId];
    el.innerHTML = `
      <img class="kingmaker-logo" src="${party.logo}" alt="${party.name} logo">
      <div>
        <div class="kingmaker-title">The kingmaker</div>
        <div class="kingmaker-name">${party.name} (${data.kingmaker.seats} seats) — led by ${data.kingmaker.leaderName}</div>
        <p class="kingmaker-note">${data.kingmaker.mathNote}</p>
      </div>
    `;
  }

  function renderConflicts(data) {
    const el = document.getElementById("conflictList");
    if (!el || !data.coalition) return;
    el.innerHTML = data.coalition.conflicts
      .map((c) => `<div class="conflict-item"><h4>${c.title}</h4><p>${c.description}</p></div>`)
      .join("");
  }

  function renderPortfolios(data) {
    const el = document.getElementById("portfolioGrid");
    if (!el || !data.coalition) return;
    el.innerHTML = data.coalition.portfolios
      .map(
        (p) => `
        <div class="portfolio-card">
          <div class="portfolio-name">${p.portfolio}</div>
          <span class="portfolio-status">${p.status}</span>
          <p class="portfolio-note">${p.note}</p>
        </div>`
      )
      .join("");
  }

  function renderTimeline(data) {
    const el = document.getElementById("coalitionTimeline");
    if (!el || !data.coalition) return;
    el.innerHTML = data.coalition.timeline
      .map((t) => `<li><span class="tl-date">${formatDate(t.date)}</span>${t.text}</li>`)
      .join("");
  }

  function formatDate(iso) {
    try {
      return new Date(iso).toLocaleDateString("en-NZ", { day: "numeric", month: "short" });
    } catch {
      return iso;
    }
  }

  function renderFlips(data) {
    const el = document.getElementById("flipList");
    if (!el || !data.nightToFinalChanges) return;
    el.innerHTML = data.nightToFinalChanges
      .map((f) => {
        const from = partyById[f.from];
        const to = partyById[f.to];
        return `<div class="flip-item"><span>${f.electorate}:</span> <span style="color:${from.color};font-weight:700;">${from.short}</span> <span class="flip-arrow">→</span> <span style="color:${to.color};font-weight:700;">${to.short}</span> <span class="muted" style="color:var(--ink-soft);">(by ${f.margin} votes on specials)</span></div>`;
      })
      .join("");
  }

  function renderStatusBadge(data) {
    const el = document.getElementById("coalitionStatusBadge");
    if (!el || !data.coalition) return;
    el.textContent = data.coalition.statusLabel;
  }

  function renderSummary(data) {
    const el = document.getElementById("coalitionSummary");
    if (el && data.coalition) el.textContent = data.coalition.summary;
    const headlineEl = document.getElementById("resultsHeadline");
    if (headlineEl) headlineEl.textContent = data.headline;
  }

  function renderSources(data) {
    const el = document.getElementById("coalitionSources");
    if (!el || !data.coalition) return;
    el.innerHTML = data.coalition.sources
      .map((s) => `<a href="${s.url}" target="_blank" rel="noopener">${s.label} →</a>`)
      .join("");
  }

  async function init() {
    try {
      const res = await fetch("data/election-results-2026.json", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      renderSummary(data);
      renderStats(data);
      renderSeatChart(data);
      renderBlocMath(data);
      renderKingmaker(data);
      renderStatusBadge(data);
      renderConflicts(data);
      renderPortfolios(data);
      renderTimeline(data);
      renderFlips(data);
      renderSources(data);
    } catch (err) {
      const el = document.getElementById("resultsStats");
      if (el) el.innerHTML = `<p class="lookup-empty">Couldn't load results data right now.</p>`;
      console.error(err);
    }
  }

  init();
})();
