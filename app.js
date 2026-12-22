/**
 * Stock Portfolio Performance Tracker — Browser Web Application
 * Datheon Python Programming Internship (Task 2)
 *
 * - Loads all 503 companies directly from ./sp500_companies.csv
 * - Validates tickers & searches by symbol/company/sector/exchange
 * - Stores user portfolio, settings, and snapshot history in localStorage
 * - Never fabricates market prices or substitutes purchase price as current price
 * - Exports/imports CSV using the exact portfolio_summary.csv column schema
 */

(() => {
  "use strict";

  const STORAGE_KEYS = {
    portfolio: "sppt_portfolio_v1",
    settings: "sppt_settings_v1",
    history: "sppt_history_v1",
  };

  const CSV_HEADERS = [
    "Date",
    "Ticker",
    "Purchase Price",
    "Quantity",
    "Invested Amount",
    "Current Price",
    "Current Market Value",
    "Profit/Loss",
    "Percentage Return",
  ];

  const SECTOR_COLORS = [
    "#3b82f6",
    "#10b981",
    "#8b5cf6",
    "#f59e0b",
    "#ec4899",
    "#06b6d4",
    "#f97316",
    "#84cc16",
    "#6366f1",
    "#14b8a6",
    "#e11d48",
  ];

  const MISSING_SENTINELS = new Set(["", "none", "null", "n/a", "na", "nan", "-"]);
  const TICKER_REGEX = /^[A-Z0-9][A-Z0-9.\-]{0,14}$/;

  const state = {
    companies: [],
    companyMap: new Map(),
    portfolio: [],
    history: [],
    settings: { currency: "₹", theme: "dark" },
    editingId: null,
    chartMode: "pl",
    explorerLimit: 100,
  };

  // ---------- Helpers ----------

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function cleanField(value, fallback = "N/A") {
    const text = String(value ?? "").trim();
    return MISSING_SENTINELS.has(text.toLowerCase()) ? fallback : text;
  }

  function formatTimestamp(date = new Date()) {
    const pad = (n) => String(n).padStart(2, "0");
    return (
      `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
      `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
    );
  }

  function round2(n) {
    return Math.round((n + Number.EPSILON) * 100) / 100;
  }

  function formatCurrency(val) {
    if (val === null || val === undefined || !Number.isFinite(val)) return "N/A";
    const sign = val < 0 ? "-" : "";
    const abs = Math.abs(val).toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    const sym = state.settings.currency;
    return `${sign}${sym}${abs}`;
  }

  function formatCurrencyShort(val) {
    if (val === null || val === undefined || !Number.isFinite(val)) return "N/A";
    const abs = Math.abs(val);
    const sign = val < 0 ? "-" : "";
    const sym = state.settings.currency;
    if (abs >= 1e7) return `${sign}${sym}${(abs / 1e7).toFixed(2)}Cr`;
    if (abs >= 1e5) return `${sign}${sym}${(abs / 1e5).toFixed(2)}L`;
    return formatCurrency(val);
  }

  function formatPercent(val) {
    if (val === null || val === undefined || !Number.isFinite(val)) return "N/A";
    const sign = val > 0 ? "+" : "";
    return `${sign}${val.toFixed(2)}%`;
  }

  function formatQty(val) {
    if (!Number.isFinite(val)) return "0";
    if (Math.abs(val - Math.round(val)) < 1e-9) {
      return Math.round(val).toLocaleString("en-US");
    }
    return val.toFixed(4).replace(/\.?0+$/, "");
  }

  function showToast(message, type = "info") {
    const container = document.getElementById("toast-container");
    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = "0";
      toast.style.transition = "opacity 0.2s";
      setTimeout(() => toast.remove(), 220);
    }, 3200);
  }

  function confirmAction(title, message) {
    return new Promise((resolve) => {
      const modal = document.getElementById("confirm-modal");
      document.getElementById("modal-title").textContent = title;
      document.getElementById("modal-message").textContent = message;
      modal.hidden = false;

      const btnOk = document.getElementById("modal-confirm");
      const btnCancel = document.getElementById("modal-cancel");

      const cleanup = (result) => {
        modal.hidden = true;
        btnOk.removeEventListener("click", onOk);
        btnCancel.removeEventListener("click", onCancel);
        modal.removeEventListener("click", onBackdrop);
        resolve(result);
      };

      const onOk = () => cleanup(true);
      const onCancel = () => cleanup(false);
      const onBackdrop = (e) => {
        if (e.target === modal) cleanup(false);
      };

      btnOk.addEventListener("click", onOk);
      btnCancel.addEventListener("click", onCancel);
      modal.addEventListener("click", onBackdrop);
    });
  }

  // ---------- RFC 4180 CSV Parser & Serializer ----------

  function parseCsv(text) {
    const cleaned = text.replace(/^\uFEFF/, "");
    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;

    for (let i = 0; i < cleaned.length; i++) {
      const ch = cleaned[i];
      const next = cleaned[i + 1];

      if (inQuotes) {
        if (ch === '"' && next === '"') {
          field += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          field += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === ",") {
          row.push(field);
          field = "";
        } else if (ch === "\r" && next === "\n") {
          row.push(field);
          rows.push(row);
          row = [];
          field = "";
          i++;
        } else if (ch === "\n" || ch === "\r") {
          row.push(field);
          rows.push(row);
          row = [];
          field = "";
        } else {
          field += ch;
        }
      }
    }

    if (field.length > 0 || row.length > 0) {
      row.push(field);
      rows.push(row);
    }

    return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
  }

  function csvEscape(value) {
    const str = String(value ?? "");
    if (str.includes(",") || str.includes('"') || str.includes("\n")) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  // ---------- Storage ----------

  function loadLocalState() {
    try {
      const rawSettings = localStorage.getItem(STORAGE_KEYS.settings);
      if (rawSettings) {
        const parsed = JSON.parse(rawSettings);
        if (parsed.currency) state.settings.currency = String(parsed.currency);
        if (parsed.theme === "light" || parsed.theme === "dark") {
          state.settings.theme = parsed.theme;
        }
      }

      const rawPortfolio = localStorage.getItem(STORAGE_KEYS.portfolio);
      if (rawPortfolio) {
        const parsed = JSON.parse(rawPortfolio);
        if (Array.isArray(parsed)) state.portfolio = parsed;
      }

      const rawHistory = localStorage.getItem(STORAGE_KEYS.history);
      if (rawHistory) {
        const parsed = JSON.parse(rawHistory);
        if (Array.isArray(parsed)) state.history = parsed;
      }
    } catch {
      showToast("Could not read saved browser storage.", "error");
    }
  }

  function savePortfolio() {
    try {
      localStorage.setItem(STORAGE_KEYS.portfolio, JSON.stringify(state.portfolio));
    } catch {
      showToast("Browser storage is full or blocked.", "error");
    }
  }

  function saveSettings() {
    try {
      localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(state.settings));
    } catch {
      // Ignore storage errors for preferences
    }
  }

  function saveHistory() {
    try {
      localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(state.history.slice(0, 50)));
    } catch {
      // Ignore
    }
  }

  // ---------- Dataset Loading ----------

  async function loadSP500Dataset() {
    const badge = document.getElementById("dataset-badge");
    try {
      const res = await fetch("./sp500_companies.csv");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      const rows = parseCsv(text);
      if (rows.length < 2) throw new Error("Empty dataset");

      const header = rows[0].map((h) => h.trim().toLowerCase());
      const col = (name) => header.indexOf(name.toLowerCase());

      const iSym = col("Symbol");
      const iSec = col("Security");
      const iSector = col("GICS Sector");
      const iSub = col("GICS Sub-Industry");
      const iHq = col("Headquarters Location");
      const iAdded = col("Date added");
      const iCik = col("CIK");
      const iFounded = col("Founded");
      const iExch = col("Exchange");

      if (iSym === -1) throw new Error("Missing Symbol column");

      const companies = [];
      const map = new Map();

      for (let i = 1; i < rows.length; i++) {
        const r = rows[i];
        const symbol = (r[iSym] || "").trim().toUpperCase();
        if (!symbol || !TICKER_REGEX.test(symbol)) continue;

        const company = {
          symbol,
          name: cleanField(r[iSec], symbol),
          sector: cleanField(r[iSector]),
          subIndustry: cleanField(r[iSub]),
          headquarters: cleanField(r[iHq]),
          dateAdded: cleanField(r[iAdded]),
          cik: cleanField(r[iCik]),
          founded: cleanField(r[iFounded]),
          exchange: cleanField(r[iExch]),
        };
        companies.push(company);
        map.set(symbol, company);
      }

      state.companies = companies;
      state.companyMap = map;
      badge.textContent = `${companies.length} S&P 500 companies loaded`;
      document.getElementById("explorer-count").textContent = companies.length;
      document.getElementById("explorer-total").textContent = companies.length;

      populateExplorerFilters();
      renderExplorer();
    } catch (err) {
      badge.textContent = "Dataset offline (manual ticker mode)";
      console.warn("Could not load sp500_companies.csv:", err);
      showToast("sp500_companies.csv could not be loaded; you can still add custom tickers.", "error");
    }
  }

  function populateExplorerFilters() {
    const sectorSelect = document.getElementById("explorer-sector");
    const exchSelect = document.getElementById("explorer-exchange");
    const sectors = [...new Set(state.companies.map((c) => c.sector).filter((s) => s !== "N/A"))].sort();
    const exchanges = [...new Set(state.companies.map((c) => c.exchange).filter((e) => e !== "N/A"))].sort();

    sectors.forEach((s) => {
      const opt = document.createElement("option");
      opt.value = s;
      opt.textContent = s;
      sectorSelect.appendChild(opt);
    });
    exchanges.forEach((e) => {
      const opt = document.createElement("option");
      opt.value = e;
      opt.textContent = e;
      exchSelect.appendChild(opt);
    });
  }

  // ---------- Calculations (matching Python portfolio.py formulas) ----------

  function calculateHolding(h) {
    const buyPrice = Number(h.purchasePrice);
    const qty = Number(h.quantity);
    const invested = round2(buyPrice * qty);
    const hasCurrent = h.currentPrice !== null && h.currentPrice !== undefined && Number.isFinite(Number(h.currentPrice)) && Number(h.currentPrice) > 0;

    if (!hasCurrent) {
      return {
        ...h,
        invested,
        currentPrice: null,
        currentValue: null,
        profitLoss: null,
        percentReturn: null,
        priceSource: "Unavailable",
        status: "UNAVAILABLE",
      };
    }

    const currPrice = Number(h.currentPrice);
    const currentValue = round2(currPrice * qty);
    const profitLoss = round2(currentValue - invested);
    const percentReturn = invested > 0 ? round2((profitLoss / invested) * 100) : 0;

    let status = "BREAK-EVEN";
    if (profitLoss > 0) status = "PROFIT";
    else if (profitLoss < 0) status = "LOSS";

    return {
      ...h,
      invested,
      currentPrice: currPrice,
      currentValue,
      profitLoss,
      percentReturn,
      priceSource: h.priceSource || "Manual Entry",
      status,
    };
  }

  function calculateSummary(holdings) {
    const calculated = holdings.map(calculateHolding);
    const valued = calculated.filter((h) => h.currentValue !== null);
    const totalInvestedAll = round2(calculated.reduce((s, h) => s + h.invested, 0));
    const totalInvested = round2(valued.reduce((s, h) => s + h.invested, 0));
    const totalCurrentValue = round2(valued.reduce((s, h) => s + h.currentValue, 0));
    const totalProfitLoss = round2(totalCurrentValue - totalInvested);
    const overallReturn = totalInvested > 0 ? round2((totalProfitLoss / totalInvested) * 100) : 0;

    let best = null;
    let worst = null;
    if (valued.length > 0) {
      best = valued.reduce((a, b) => (b.percentReturn > a.percentReturn ? b : a));
      worst = valued.reduce((a, b) => (b.percentReturn < a.percentReturn ? b : a));
    }

    return {
      holdings: calculated,
      totalCount: calculated.length,
      valuedCount: valued.length,
      unvaluedCount: calculated.length - valued.length,
      totalInvestedAll,
      totalInvested,
      totalCurrentValue,
      totalProfitLoss,
      overallReturn,
      best,
      worst,
    };
  }

  // ---------- Rendering ----------

  function applyThemeAndCurrency() {
    document.documentElement.setAttribute("data-theme", state.settings.theme);
    const isDark = state.settings.theme === "dark";
    document.getElementById("theme-icon-sun").hidden = !isDark;
    document.getElementById("theme-icon-moon").hidden = isDark;

    document.getElementById("currency-select").value = state.settings.currency;
    document.querySelectorAll(".curr-label").forEach((el) => {
      el.textContent = state.settings.currency;
    });
  }

  function renderAll() {
    const summary = calculateSummary(state.portfolio);
    renderKPIs(summary);
    renderCharts(summary);
    renderHoldingsTable(summary);
    renderHistory();
  }

  function renderKPIs(summary) {
    const elInv = document.getElementById("kpi-invested");
    const elCurr = document.getElementById("kpi-current");
    const elPL = document.getElementById("kpi-pl");
    const elRet = document.getElementById("kpi-return");
    const elHoldMeta = document.getElementById("kpi-holdings-meta");
    const elUnvalMeta = document.getElementById("kpi-unvalued-meta");
    const elBadge = document.getElementById("kpi-status-badge");
    const elBW = document.getElementById("kpi-best-worst");

    elInv.textContent = formatCurrency(summary.totalInvested);
    elCurr.textContent = formatCurrency(summary.totalCurrentValue);
    elPL.textContent = formatCurrency(summary.totalProfitLoss);
    elRet.textContent = formatPercent(summary.overallReturn);

    elPL.className = "kpi-value";
    elRet.className = "kpi-value";
    if (summary.valuedCount > 0 && summary.totalProfitLoss > 0) {
      elPL.classList.add("profit-text");
      elRet.classList.add("profit-text");
      elBadge.className = "status-badge profit";
      elBadge.textContent = "PROFIT";
    } else if (summary.valuedCount > 0 && summary.totalProfitLoss < 0) {
      elPL.classList.add("loss-text");
      elRet.classList.add("loss-text");
      elBadge.className = "status-badge loss";
      elBadge.textContent = "LOSS";
    } else if (summary.valuedCount > 0) {
      elBadge.className = "status-badge neutral";
      elBadge.textContent = "BREAK-EVEN";
    } else {
      elBadge.className = "status-badge neutral";
      elBadge.textContent = summary.totalCount > 0 ? "NO PRICES" : "EMPTY";
    }

    elHoldMeta.textContent = `${summary.totalCount} holding${summary.totalCount === 1 ? "" : "s"} (${summary.valuedCount} priced)`;
    if (summary.unvaluedCount > 0) {
      elUnvalMeta.textContent = `${summary.unvaluedCount} unpriced excluded (all invested: ${formatCurrencyShort(summary.totalInvestedAll)})`;
    } else {
      elUnvalMeta.textContent = summary.valuedCount > 0 ? "All holdings priced" : "Enter current prices to value";
    }

    if (summary.best && summary.worst && summary.valuedCount >= 2) {
      elBW.textContent = `Best: ${summary.best.ticker} (${formatPercent(summary.best.percentReturn)}) · Worst: ${summary.worst.ticker} (${formatPercent(summary.worst.percentReturn)})`;
    } else if (summary.best) {
      elBW.textContent = `Top: ${summary.best.ticker} (${formatPercent(summary.best.percentReturn)})`;
    } else {
      elBW.textContent = "Add priced holdings to see performers";
    }
  }

  function renderCharts(summary) {
    const container = document.getElementById("chart-container");
    const valued = summary.holdings.filter((h) => h.currentValue !== null);

    if (valued.length === 0) {
      container.innerHTML = `<div class="empty-state-sm"><p>Add holdings with current prices to visualize profit/loss bars and sector allocation.</p></div>`;
      return;
    }

    if (state.chartMode === "pl") {
      const sorted = [...valued].sort((a, b) => b.profitLoss - a.profitLoss).slice(0, 10);
      const maxAbs = Math.max(...sorted.map((h) => Math.abs(h.profitLoss)), 1);

      const rowsHtml = sorted
        .map((h) => {
          const pct = Math.max(2, (Math.abs(h.profitLoss) / maxAbs) * 100);
          const cls = h.profitLoss > 0 ? "profit" : h.profitLoss < 0 ? "loss" : "flat";
          const txtCls = h.profitLoss > 0 ? "profit-text" : h.profitLoss < 0 ? "loss-text" : "muted-text";
          return `
            <div class="bar-row" title="${escapeHtml(h.companyName)} (${escapeHtml(formatPercent(h.percentReturn))})">
              <div class="bar-label">${escapeHtml(h.ticker)}</div>
              <div class="bar-track"><div class="bar-fill ${cls}" style="width:${pct.toFixed(1)}%"></div></div>
              <div class="bar-value ${txtCls}">${escapeHtml(formatCurrencyShort(h.profitLoss))}</div>
            </div>
          `;
        })
        .join("");

      container.innerHTML = `<div class="bar-chart">${rowsHtml}</div>`;
      return;
    }

    // Sector Allocation Donut SVG
    const sectorTotals = new Map();
    valued.forEach((h) => {
      const key = h.sector && h.sector !== "N/A" ? h.sector : "Other / Custom";
      sectorTotals.set(key, (sectorTotals.get(key) || 0) + h.currentValue);
    });

    const entries = [...sectorTotals.entries()].sort((a, b) => b[1] - a[1]);
    const grandTotal = entries.reduce((s, [, v]) => s + v, 0) || 1;
    const radius = 64;
    const circumference = 2 * Math.PI * radius;
    let offset = 0;

    const slicesSvg = entries
      .map(([sector, value], idx) => {
        const frac = value / grandTotal;
        const dash = frac * circumference;
        const color = SECTOR_COLORS[idx % SECTOR_COLORS.length];
        const seg = `<circle cx="85" cy="85" r="${radius}" fill="none" stroke="${color}" stroke-width="24" stroke-dasharray="${dash.toFixed(2)} ${circumference.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}"><title>${escapeHtml(sector)}: ${escapeHtml(formatCurrency(value))} (${(frac * 100).toFixed(1)}%)</title></circle>`;
        offset += dash;
        return seg;
      })
      .join("");

    const legendHtml = entries
      .map(([sector, value], idx) => {
        const color = SECTOR_COLORS[idx % SECTOR_COLORS.length];
        const pct = ((value / grandTotal) * 100).toFixed(1);
        return `
          <div class="legend-item">
            <div class="legend-left">
              <span class="legend-dot" style="background:${color}"></span>
              <span class="legend-name" title="${escapeHtml(sector)}">${escapeHtml(sector)}</span>
            </div>
            <span class="legend-pct">${pct}%</span>
          </div>
        `;
      })
      .join("");

    container.innerHTML = `
      <div class="donut-layout">
        <svg width="170" height="170" viewBox="0 0 170 170" aria-label="Sector allocation donut chart">
          <g transform="rotate(-90 85 85)">${slicesSvg}</g>
          <text x="85" y="81" text-anchor="middle" fill="var(--text-muted)" font-size="11" font-weight="600">${entries.length} SECTOR${entries.length === 1 ? "" : "S"}</text>
          <text x="85" y="99" text-anchor="middle" fill="var(--text)" font-size="13" font-weight="700">${escapeHtml(formatCurrencyShort(grandTotal))}</text>
        </svg>
        <div class="donut-legend">${legendHtml}</div>
      </div>
    `;
  }

  function renderHoldingsTable(summary) {
    const tbody = document.getElementById("holdings-tbody");
    const emptyEl = document.getElementById("holdings-empty");
    const tableEl = document.getElementById("holdings-table");

    if (summary.totalCount === 0) {
      tableEl.hidden = true;
      emptyEl.hidden = false;
      tbody.innerHTML = "";
      return;
    }

    tableEl.hidden = false;
    emptyEl.hidden = true;

    const filterText = document.getElementById("holdings-filter").value.trim().toLowerCase();
    const sortBy = document.getElementById("holdings-sort").value;

    let rows = summary.holdings.filter((h) => {
      if (!filterText) return true;
      return (
        h.ticker.toLowerCase().includes(filterText) ||
        (h.companyName || "").toLowerCase().includes(filterText) ||
        (h.sector || "").toLowerCase().includes(filterText) ||
        (h.exchange || "").toLowerCase().includes(filterText)
      );
    });

    const comparators = {
      newest: (a, b) => (b.createdAt || 0) - (a.createdAt || 0),
      return_desc: (a, b) => (b.percentReturn ?? -Infinity) - (a.percentReturn ?? -Infinity),
      return_asc: (a, b) => (a.percentReturn ?? Infinity) - (b.percentReturn ?? Infinity),
      pl_desc: (a, b) => (b.profitLoss ?? -Infinity) - (a.profitLoss ?? -Infinity),
      invested_desc: (a, b) => b.invested - a.invested,
      value_desc: (a, b) => (b.currentValue ?? -Infinity) - (a.currentValue ?? -Infinity),
      ticker_asc: (a, b) => a.ticker.localeCompare(b.ticker),
    };
    rows.sort(comparators[sortBy] || comparators.newest);

    if (rows.length === 0) {
      tbody.innerHTML = `<tr><td colspan="11" class="muted-text" style="text-align:center;padding:1.5rem">No holdings match "${escapeHtml(filterText)}".</td></tr>`;
      return;
    }

    tbody.innerHTML = rows
      .map((h) => {
        const plClass = h.profitLoss > 0 ? "profit-text" : h.profitLoss < 0 ? "loss-text" : "muted-text";
        const srcBadge =
          h.currentPrice !== null
            ? `<span class="source-badge manual">Manual</span>`
            : `<span class="source-badge unavailable">Unavailable</span>`;
        const exchHtml =
          h.exchange && h.exchange !== "N/A"
            ? `<span class="exch-badge">${escapeHtml(h.exchange)}</span>`
            : "";

        return `
          <tr data-id="${escapeHtml(h.id)}">
            <td>
              <div class="cell-ticker">${escapeHtml(h.ticker)}</div>
              <div class="cell-company" title="${escapeHtml(h.companyName)}">${escapeHtml(h.companyName)} ${exchHtml}</div>
            </td>
            <td>${escapeHtml(h.sector || "N/A")}</td>
            <td class="num">${escapeHtml(formatQty(h.quantity))}</td>
            <td class="num">${escapeHtml(formatCurrency(h.purchasePrice))}</td>
            <td class="num">${escapeHtml(formatCurrency(h.invested))}</td>
            <td class="num">
              <button class="inline-price-btn" data-action="inline-price" data-id="${escapeHtml(h.id)}" title="Click to update current price">
                ${escapeHtml(h.currentPrice !== null ? formatCurrency(h.currentPrice) : "Set price")}
              </button>
            </td>
            <td class="num">${escapeHtml(h.currentValue !== null ? formatCurrency(h.currentValue) : "N/A")}</td>
            <td class="num ${plClass}"><strong>${escapeHtml(h.profitLoss !== null ? formatCurrency(h.profitLoss) : "N/A")}</strong></td>
            <td class="num ${plClass}"><strong>${escapeHtml(h.percentReturn !== null ? formatPercent(h.percentReturn) : "N/A")}</strong></td>
            <td>${srcBadge}</td>
            <td class="actions-col">
              <button class="icon-action" data-action="edit" data-id="${escapeHtml(h.id)}" title="Edit holding">Edit</button>
              <button class="icon-action delete" data-action="delete" data-id="${escapeHtml(h.id)}" title="Remove holding">Delete</button>
            </td>
          </tr>
        `;
      })
      .join("");
  }

  function renderExplorer() {
    const q = document.getElementById("explorer-search").value.trim().toLowerCase();
    const sector = document.getElementById("explorer-sector").value;
    const exch = document.getElementById("explorer-exchange").value;
    const tbody = document.getElementById("explorer-tbody");
    const footer = document.getElementById("explorer-footer");

    const matches = state.companies.filter((c) => {
      if (sector && c.sector !== sector) return false;
      if (exch && c.exchange !== exch) return false;
      if (!q) return true;
      return (
        c.symbol.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.subIndustry.toLowerCase().includes(q) ||
        c.headquarters.toLowerCase().includes(q)
      );
    });

    const shown = matches.slice(0, state.explorerLimit);

    tbody.innerHTML = shown
      .map(
        (c) => `
        <tr>
          <td class="cell-ticker">${escapeHtml(c.symbol)}</td>
          <td>${escapeHtml(c.name)}</td>
          <td>${escapeHtml(c.sector)}</td>
          <td>${escapeHtml(c.subIndustry)}</td>
          <td><span class="exch-badge">${escapeHtml(c.exchange)}</span></td>
          <td>${escapeHtml(c.headquarters)}</td>
          <td>${escapeHtml(c.founded)}</td>
          <td>
            <button class="btn btn-secondary btn-sm" data-track-symbol="${escapeHtml(c.symbol)}">+ Track</button>
          </td>
        </tr>
      `
      )
      .join("");

    if (matches.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" class="muted-text" style="text-align:center;padding:1.5rem">No S&amp;P 500 companies match your filters.</td></tr>`;
    }

    footer.innerHTML = `<span>Showing ${shown.length} of ${matches.length} matching companies.</span>`;
    if (matches.length > shown.length) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-secondary btn-sm";
      btn.textContent = `Show More (+100)`;
      btn.addEventListener("click", () => {
        state.explorerLimit += 100;
        renderExplorer();
      });
      footer.appendChild(btn);
    }
  }

  function renderHistory() {
    const tbody = document.getElementById("history-tbody");
    const emptyEl = document.getElementById("history-empty");
    document.getElementById("history-count").textContent = state.history.length;

    if (state.history.length === 0) {
      tbody.innerHTML = "";
      emptyEl.hidden = false;
      return;
    }

    emptyEl.hidden = true;
    tbody.innerHTML = state.history
      .map((s) => {
        const cls = s.profitLoss > 0 ? "profit-text" : s.profitLoss < 0 ? "loss-text" : "muted-text";
        return `
          <tr>
            <td>${escapeHtml(s.date)}</td>
            <td class="num">${escapeHtml(s.totalCount)} (${escapeHtml(s.valuedCount)} priced)</td>
            <td class="num">${escapeHtml(formatCurrency(s.totalInvested))}</td>
            <td class="num">${escapeHtml(formatCurrency(s.totalCurrentValue))}</td>
            <td class="num ${cls}">${escapeHtml(formatCurrency(s.totalProfitLoss))}</td>
            <td class="num ${cls}">${escapeHtml(formatPercent(s.overallReturn))}</td>
          </tr>
        `;
      })
      .join("");
  }

  // ---------- Form & Autocomplete ----------

  function searchMatches(query, limit = 8) {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const exact = [];
    const prefix = [];
    const sub = [];

    for (const c of state.companies) {
      const sym = c.symbol.toLowerCase();
      const name = c.name.toLowerCase();
      if (sym === q) exact.push(c);
      else if (sym.startsWith(q) || name.startsWith(q)) prefix.push(c);
      else if (sym.includes(q) || name.includes(q)) sub.push(c);
    }
    return [...exact, ...prefix, ...sub].slice(0, limit);
  }

  function updateCompanyPreview(symbolRaw) {
    const preview = document.getElementById("selected-company-card");
    const feedback = document.getElementById("ticker-feedback");
    const customWrap = document.getElementById("allow-custom-wrap");
    const symbol = symbolRaw.trim().toUpperCase();

    if (!symbol) {
      preview.hidden = true;
      feedback.textContent = "";
      customWrap.hidden = true;
      return;
    }

    const match = state.companyMap.get(symbol);
    if (match) {
      preview.hidden = false;
      preview.innerHTML = `
        <div class="company-preview-top">
          <span>${escapeHtml(match.name)} (${escapeHtml(match.symbol)})</span>
          <span class="exch-badge">${escapeHtml(match.exchange)}</span>
        </div>
        <div class="company-preview-sub">${escapeHtml(match.sector)} &middot; ${escapeHtml(match.subIndustry)} &middot; HQ: ${escapeHtml(match.headquarters)}</div>
      `;
      feedback.textContent = "";
      customWrap.hidden = true;
      return;
    }

    preview.hidden = true;
    if (state.companies.length > 0) {
      const hints = searchMatches(symbol, 3).map((c) => c.symbol).join(", ");
      feedback.textContent = hints
        ? `Not found in S&P 500 dataset. Did you mean: ${hints}?`
        : "Not found in S&P 500 dataset.";
      customWrap.hidden = false;
    } else {
      feedback.textContent = "";
      customWrap.hidden = true;
    }
  }

  function showAutocomplete(query) {
    const list = document.getElementById("ticker-dropdown");
    const matches = searchMatches(query, 8);
    if (!query.trim() || matches.length === 0) {
      list.hidden = true;
      return;
    }

    list.innerHTML = matches
      .map(
        (c) => `
        <button type="button" class="ac-item" data-symbol="${escapeHtml(c.symbol)}">
          <div class="ac-left">
            <span class="ac-sym">${escapeHtml(c.symbol)}</span>
            <span class="ac-name">${escapeHtml(c.name)}</span>
          </div>
          <span class="ac-meta">${escapeHtml(c.exchange)}</span>
        </button>
      `
      )
      .join("");
    list.hidden = false;
  }

  function resetForm() {
    state.editingId = null;
    document.getElementById("holding-form").reset();
    document.getElementById("form-title").textContent = "Add Stock Holding";
    document.getElementById("btn-submit-holding").textContent = "Add to Portfolio";
    document.getElementById("btn-cancel-edit").hidden = true;
    document.getElementById("selected-company-card").hidden = true;
    document.getElementById("ticker-feedback").textContent = "";
    document.getElementById("allow-custom-wrap").hidden = true;
    document.getElementById("ticker-dropdown").hidden = true;
    document.getElementById("form-error").hidden = true;
  }

  function setFormError(msg) {
    const el = document.getElementById("form-error");
    if (!msg) {
      el.hidden = true;
      el.textContent = "";
    } else {
      el.textContent = msg;
      el.hidden = false;
    }
  }

  function handleFormSubmit(e) {
    e.preventDefault();
    setFormError("");

    const ticker = document.getElementById("input-ticker").value.trim().toUpperCase();
    const buyPrice = parseFloat(document.getElementById("input-buy-price").value);
    const quantity = parseFloat(document.getElementById("input-quantity").value);
    const rawCurrent = document.getElementById("input-current-price").value.trim();
    const allowCustom = document.getElementById("allow-custom-ticker").checked;

    if (!ticker || !TICKER_REGEX.test(ticker)) {
      setFormError("Please enter a valid ticker symbol (1-15 letters/digits, e.g., AAPL or BRK.B).");
      return;
    }

    const company = state.companyMap.get(ticker);
    if (state.companies.length > 0 && !company && !allowCustom) {
      setFormError(`"${ticker}" is not in sp500_companies.csv. Pick a suggestion or check "Allow adding this non-S&P 500 ticker anyway".`);
      return;
    }

    if (!Number.isFinite(buyPrice) || buyPrice <= 0) {
      setFormError("Purchase price must be a positive number.");
      return;
    }

    if (!Number.isFinite(quantity) || quantity <= 0) {
      setFormError("Quantity must be a positive number.");
      return;
    }

    let currentPrice = null;
    if (rawCurrent !== "") {
      const parsed = parseFloat(rawCurrent);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        setFormError("Current market price must be a positive number, or left blank.");
        return;
      }
      currentPrice = parsed;
    }

    const record = {
      id: state.editingId || `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      ticker,
      companyName: company ? company.name : ticker,
      sector: company ? company.sector : "Custom / Other",
      exchange: company ? company.exchange : "N/A",
      purchasePrice: buyPrice,
      quantity,
      currentPrice,
      priceSource: currentPrice !== null ? "Manual Entry" : "Unavailable",
      timestamp: formatTimestamp(),
      createdAt: state.editingId
        ? (state.portfolio.find((p) => p.id === state.editingId)?.createdAt || Date.now())
        : Date.now(),
    };

    if (state.editingId) {
      const idx = state.portfolio.findIndex((p) => p.id === state.editingId);
      if (idx !== -1) state.portfolio[idx] = record;
      showToast(`Updated ${ticker} in your portfolio.`, "success");
    } else {
      state.portfolio.unshift(record);
      showToast(`Added ${ticker} (${record.companyName}) to your portfolio.`, "success");
    }

    savePortfolio();
    resetForm();
    renderAll();
  }

  function startInlinePriceEdit(btn, id) {
    const item = state.portfolio.find((p) => p.id === id);
    if (!item) return;

    const input = document.createElement("input");
    input.type = "number";
    input.step = "any";
    input.min = "0.0001";
    input.className = "inline-price-input";
    input.value = item.currentPrice !== null ? item.currentPrice : "";
    input.placeholder = "blank=clear";

    btn.replaceWith(input);
    input.focus();
    input.select();

    const commit = () => {
      const raw = input.value.trim();
      if (raw === "") {
        item.currentPrice = null;
        item.priceSource = "Unavailable";
      } else {
        const val = parseFloat(raw);
        if (!Number.isFinite(val) || val <= 0) {
          showToast("Current price must be positive (or blank).", "error");
          renderAll();
          return;
        }
        item.currentPrice = val;
        item.priceSource = "Manual Entry";
      }
      item.timestamp = formatTimestamp();
      savePortfolio();
      renderAll();
      showToast(`Updated current price for ${item.ticker}.`, "success");
    };

    input.addEventListener("blur", commit);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        input.blur();
      } else if (e.key === "Escape") {
        renderAll();
      }
    });
  }

  // ---------- Snapshots, Export & Import ----------

  function recordSnapshot() {
    const summary = calculateSummary(state.portfolio);
    if (summary.totalCount === 0) {
      showToast("Add at least one stock before saving a snapshot.", "error");
      return;
    }

    state.history.unshift({
      date: formatTimestamp(),
      totalCount: summary.totalCount,
      valuedCount: summary.valuedCount,
      totalInvested: summary.totalInvested,
      totalCurrentValue: summary.totalCurrentValue,
      totalProfitLoss: summary.totalProfitLoss,
      overallReturn: summary.overallReturn,
    });
    saveHistory();
    renderHistory();
    showToast("Portfolio snapshot saved to browser history.", "success");
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function exportCSV() {
    const summary = calculateSummary(state.portfolio);
    if (summary.totalCount === 0) {
      showToast("Portfolio is empty. Add a stock before exporting.", "error");
      return;
    }

    const lines = [CSV_HEADERS.join(",")];
    summary.holdings.forEach((h) => {
      const row = [
        h.timestamp || formatTimestamp(),
        h.ticker,
        h.purchasePrice.toFixed(2),
        h.quantity.toFixed(2),
        h.invested.toFixed(2),
        h.currentPrice !== null ? h.currentPrice.toFixed(2) : "N/A",
        h.currentValue !== null ? h.currentValue.toFixed(2) : "N/A",
        h.profitLoss !== null ? h.profitLoss.toFixed(2) : "N/A",
        h.percentReturn !== null ? h.percentReturn.toFixed(2) : "N/A",
      ];
      lines.push(row.map(csvEscape).join(","));
    });

    downloadFile("portfolio_summary.csv", lines.join("\r\n") + "\r\n", "text/csv;charset=utf-8;");
    recordSnapshot();
    showToast(`Exported ${summary.totalCount} row(s) to portfolio_summary.csv.`, "success");
  }

  function exportJSON() {
    const payload = {
      exportedAt: formatTimestamp(),
      settings: state.settings,
      portfolio: state.portfolio,
      history: state.history,
    };
    downloadFile("portfolio_backup.json", JSON.stringify(payload, null, 2), "application/json");
    showToast("Downloaded JSON backup.", "success");
  }

  async function handleImportFile(file) {
    if (!file) return;
    try {
      const text = await file.text();
      if (file.name.toLowerCase().endsWith(".json")) {
        const data = JSON.parse(text);
        if (!Array.isArray(data.portfolio)) throw new Error("Invalid JSON backup format");
        state.portfolio = data.portfolio;
        if (Array.isArray(data.history)) state.history = data.history;
        if (data.settings?.currency) state.settings.currency = String(data.settings.currency);
        savePortfolio();
        saveHistory();
        saveSettings();
        applyThemeAndCurrency();
        renderAll();
        showToast(`Restored ${data.portfolio.length} holding(s) from JSON backup.`, "success");
        return;
      }

      // Import CSV (portfolio_summary.csv format)
      const rows = parseCsv(text);
      if (rows.length < 2) throw new Error("CSV has no data rows");
      const header = rows[0].map((h) => h.trim().toLowerCase());
      const col = (name) => header.indexOf(name.toLowerCase());

      const iDate = col("Date");
      const iTicker = col("Ticker");
      const iBuy = col("Purchase Price");
      const iQty = col("Quantity");
      const iCurr = col("Current Price");

      if (iTicker === -1 || iBuy === -1 || iQty === -1) {
        throw new Error("CSV must include Ticker, Purchase Price, and Quantity columns.");
      }

      let imported = 0;
      for (let i = 1; i < rows.length; i++) {
        const r = rows[i];
        const ticker = (r[iTicker] || "").trim().toUpperCase();
        const buyPrice = parseFloat(r[iBuy]);
        const qty = parseFloat(r[iQty]);
        if (!ticker || !Number.isFinite(buyPrice) || buyPrice <= 0 || !Number.isFinite(qty) || qty <= 0) {
          continue;
        }
        const rawCurr = iCurr !== -1 ? (r[iCurr] || "").trim() : "";
        const currVal = rawCurr && rawCurr.toUpperCase() !== "N/A" ? parseFloat(rawCurr) : null;
        const currentPrice = Number.isFinite(currVal) && currVal > 0 ? currVal : null;
        const company = state.companyMap.get(ticker);

        state.portfolio.push({
          id: `${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
          ticker,
          companyName: company ? company.name : ticker,
          sector: company ? company.sector : "Custom / Other",
          exchange: company ? company.exchange : "N/A",
          purchasePrice: buyPrice,
          quantity: qty,
          currentPrice,
          priceSource: currentPrice !== null ? "Manual Entry" : "Unavailable",
          timestamp: iDate !== -1 && r[iDate] ? r[iDate].trim() : formatTimestamp(),
          createdAt: Date.now() - i,
        });
        imported++;
      }

      if (imported === 0) throw new Error("No valid rows found in CSV");
      savePortfolio();
      renderAll();
      showToast(`Imported ${imported} holding(s) from CSV.`, "success");
    } catch (err) {
      showToast(`Import failed: ${err.message}`, "error");
    }
  }

  // ---------- Tab Navigation ----------

  function switchTab(tabName) {
    document.querySelectorAll(".tab").forEach((btn) => {
      const active = btn.dataset.tab === tabName;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", String(active));
    });
    document.querySelectorAll(".tab-panel").forEach((panel) => {
      const active = panel.id === `panel-${tabName}`;
      panel.classList.toggle("active", active);
      panel.hidden = !active;
    });
  }

  // ---------- Event Wiring ----------

  function bindEvents() {
    document.querySelectorAll(".tab").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    document.getElementById("currency-select").addEventListener("change", (e) => {
      state.settings.currency = e.target.value;
      saveSettings();
      applyThemeAndCurrency();
      renderAll();
    });

    document.getElementById("theme-toggle").addEventListener("click", () => {
      state.settings.theme = state.settings.theme === "dark" ? "light" : "dark";
      saveSettings();
      applyThemeAndCurrency();
    });

    document.getElementById("btn-export-csv").addEventListener("click", exportCSV);
    document.getElementById("btn-export-csv-2").addEventListener("click", exportCSV);
    document.getElementById("btn-export-json").addEventListener("click", exportJSON);
    document.getElementById("btn-save-snapshot").addEventListener("click", recordSnapshot);

    document.getElementById("input-import-file").addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      handleImportFile(file);
      e.target.value = "";
    });

    document.getElementById("btn-clear-all").addEventListener("click", async () => {
      if (state.portfolio.length === 0) return;
      const ok = await confirmAction(
        "Clear Entire Portfolio?",
        "This removes all holdings currently stored in this browser. Export a CSV backup first if you want to keep them."
      );
      if (!ok) return;
      state.portfolio = [];
      savePortfolio();
      renderAll();
      showToast("Portfolio cleared.", "info");
    });

    document.getElementById("btn-clear-history").addEventListener("click", async () => {
      if (state.history.length === 0) return;
      const ok = await confirmAction("Clear Snapshot History?", "All saved portfolio snapshots in this browser will be deleted.");
      if (!ok) return;
      state.history = [];
      saveHistory();
      renderHistory();
      showToast("Snapshot history cleared.", "info");
    });

    // Autocomplete
    const tickerInput = document.getElementById("input-ticker");
    const dropdown = document.getElementById("ticker-dropdown");

    tickerInput.addEventListener("input", () => {
      showAutocomplete(tickerInput.value);
      updateCompanyPreview(tickerInput.value);
    });

    tickerInput.addEventListener("focus", () => {
      if (tickerInput.value.trim()) showAutocomplete(tickerInput.value);
    });

    dropdown.addEventListener("click", (e) => {
      const item = e.target.closest(".ac-item");
      if (!item) return;
      const sym = item.dataset.symbol;
      tickerInput.value = sym;
      dropdown.hidden = true;
      updateCompanyPreview(sym);
      document.getElementById("input-buy-price").focus();
    });

    document.addEventListener("click", (e) => {
      if (!e.target.closest(".autocomplete-wrap")) {
        dropdown.hidden = true;
      }
    });

    document.getElementById("holding-form").addEventListener("submit", handleFormSubmit);
    document.getElementById("btn-cancel-edit").addEventListener("click", resetForm);

    // Chart mode toggle
    document.querySelectorAll(".seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".seg-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.chartMode = btn.dataset.chart;
        renderCharts(calculateSummary(state.portfolio));
      });
    });

    // Holdings filter/sort/actions
    document.getElementById("holdings-filter").addEventListener("input", () => renderHoldingsTable(calculateSummary(state.portfolio)));
    document.getElementById("holdings-sort").addEventListener("change", () => renderHoldingsTable(calculateSummary(state.portfolio)));

    document.getElementById("holdings-tbody").addEventListener("click", async (e) => {
      const btn = e.target.closest("button[data-action]");
      if (!btn) return;
      const action = btn.dataset.action;
      const id = btn.dataset.id;

      if (action === "inline-price") {
        startInlinePriceEdit(btn, id);
      } else if (action === "edit") {
        const item = state.portfolio.find((p) => p.id === id);
        if (!item) return;
        state.editingId = id;
        document.getElementById("form-title").textContent = `Edit ${item.ticker}`;
        document.getElementById("btn-submit-holding").textContent = "Save Changes";
        document.getElementById("btn-cancel-edit").hidden = false;
        document.getElementById("input-ticker").value = item.ticker;
        document.getElementById("input-buy-price").value = item.purchasePrice;
        document.getElementById("input-quantity").value = item.quantity;
        document.getElementById("input-current-price").value = item.currentPrice !== null ? item.currentPrice : "";
        if (!state.companyMap.has(item.ticker)) {
          document.getElementById("allow-custom-ticker").checked = true;
        }
        updateCompanyPreview(item.ticker);
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else if (action === "delete") {
        const item = state.portfolio.find((p) => p.id === id);
        if (!item) return;
        const ok = await confirmAction(`Remove ${item.ticker}?`, `Delete ${item.companyName} from your portfolio?`);
        if (!ok) return;
        state.portfolio = state.portfolio.filter((p) => p.id !== id);
        if (state.editingId === id) resetForm();
        savePortfolio();
        renderAll();
        showToast(`Removed ${item.ticker}.`, "info");
      }
    });

    // Explorer filters & Track button
    ["explorer-search", "explorer-sector", "explorer-exchange"].forEach((id) => {
      document.getElementById(id).addEventListener("input", () => {
        state.explorerLimit = 100;
        renderExplorer();
      });
    });

    document.getElementById("explorer-tbody").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-track-symbol]");
      if (!btn) return;
      const sym = btn.dataset.trackSymbol;
      resetForm();
      switchTab("portfolio");
      document.getElementById("input-ticker").value = sym;
      updateCompanyPreview(sym);
      document.getElementById("input-buy-price").focus();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  // ---------- Init ----------

  async function init() {
    loadLocalState();
    applyThemeAndCurrency();
    bindEvents();
    renderAll();
    await loadSP500Dataset();
  }

  init();
})();
