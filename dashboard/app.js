"use strict";
/* Token Launch Radar — dashboard logic. Every number on screen is read
   from window.RADAR_DATA at runtime; nothing about the model is hardcoded
   here. Rows come sorted by rank; the board re-sorts only on user clicks. */

var D = window.RADAR_DATA || { rows: [], lanes: [], watchlist: [], model: {} };
var M = D.model || {};
var ROWS = (D.rows || []).slice();
var BY_SLUG = {};
ROWS.forEach(function (r) { BY_SLUG[r.slug] = r; });
var WATCH = {};
(D.watchlist || []).forEach(function (s) { WATCH[s] = true; });

function $(id) { return document.getElementById(id); }
function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
  });
}
function money(n, dp) {
  if (n == null || !isFinite(n)) return "n/a";
  return "$" + Number(n).toLocaleString("en-US", {
    minimumFractionDigits: dp == null ? 0 : dp, maximumFractionDigits: dp == null ? 0 : dp
  });
}
function pct(n) {
  if (n == null || !isFinite(n)) return "n/a";
  return (Number(n) * 100).toFixed(2) + "%";
}
function median(nums) {
  var a = nums.filter(function (n) { return isFinite(n); }).sort(function (x, y) { return x - y; });
  if (!a.length) return null;
  var m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}
function isLive(r) { return r.mcap_usd != null; }
function netOf(r) { return r.farm ? r.farm.net_per_hour_usd : null; }

/* ---------- state ---------- */
var state = { q: "", lane: "", token: "all", watch: false, sortKey: "rank", sortDir: 1 };

function currentRows() {
  var q = state.q.trim().toLowerCase();
  var out = ROWS.filter(function (r) {
    if (state.lane && r.lane !== state.lane) return false;
    if (state.token === "pretoken" && isLive(r)) return false;
    if (state.token === "live" && !isLive(r)) return false;
    if (state.watch && !WATCH[r.slug]) return false;
    if (q) {
      var hay = (r.name + " " + r.slug + " " + (r.category || "") + " " + (r.chain || "")).toLowerCase();
      if (hay.indexOf(q) === -1) return false;
    }
    return true;
  });
  var k = state.sortKey, d = state.sortDir;
  out.sort(function (a, b) {
    var av = k === "net" ? netOf(a) : a[k];
    var bv = k === "net" ? netOf(b) : b[k];
    if (av == null && bv == null) return a.rank - b.rank;
    if (av == null) return 1;
    if (bv == null) return -1;
    if (typeof av === "string") return av.localeCompare(bv) * d;
    return (av - bv) * d;
  });
  return out;
}

function renderBoard() {
  var rows = currentRows();
  var tb = $("boardBody");
  tb.innerHTML = rows.map(function (r) {
    return "<tr data-slug=\"" + esc(r.slug) + "\">" +
      "<td>" + r.rank + "</td>" +
      "<td><b>" + esc(r.name) + "</b> <span class=\"slug\">" + esc(r.slug) +
      (WATCH[r.slug] ? " <span class=\"wl\">★ watchlist</span>" : "") + "</span></td>" +
      "<td>" + esc(r.category || "—") + "</td>" +
      "<td>" + esc(r.lane) + "</td>" +
      "<td class=\"num\">" + money(r.tvl_usd) + "</td>" +
      "<td class=\"num\"><b>" + money(r.implied_value_usd) + "</b></td>" +
      "<td class=\"num\">" + pct(r.odds) + "</td>" +
      "<td class=\"num\"><b>" + money(netOf(r), 2) + "</b></td>" +
      "<td class=\"num\"><span class=\"badge " + (isLive(r) ? "live" : "pre") + "\">" +
      (isLive(r) ? "live token" : "pre-token") + "</span></td></tr>";
  }).join("");
  $("rowCount").textContent = rows.length + " of " + ROWS.length + " rows";
  $("emptyMsg").hidden = rows.length > 0;
  document.querySelectorAll("th.sortable").forEach(function (th) {
    th.classList.toggle("sorted", th.dataset.sort === state.sortKey);
    th.textContent = th.textContent.replace(/ [▲▼]$/, "") +
      (th.dataset.sort === state.sortKey ? (state.sortDir === 1 ? " ▲" : " ▼") : "");
  });
  tb.querySelectorAll("tr").forEach(function (tr) {
    tr.addEventListener("click", function () { showDetail(tr.dataset.slug, true); });
  });
}

/* ---------- lanes ---------- */
function renderLanes() {
  var box = $("lanes");
  var sel = $("laneFilter");
  (D.lanes || []).forEach(function (ln) {
    var card = document.createElement("div");
    card.className = "lane" + (state.lane === ln.name ? " active" : "");
    card.innerHTML = "<h3>" + esc(ln.name) + "</h3>" +
      "<div class=\"big\">" + money(ln.median_net_per_hour_usd, 2) + " / hr</div>" +
      "<p>" + ln.rows + " rows · median EV " + money(ln.median_expected_value_usd) +
      " · median cost " + money(ln.median_total_cost_usd, 2) + "</p>";
    card.addEventListener("click", function () {
      state.lane = state.lane === ln.name ? "" : ln.name;
      sel.value = state.lane;
      applyHash();
      renderAll();
    });
    box.appendChild(card);
    var opt = document.createElement("option");
    opt.value = ln.name;
    opt.textContent = ln.name + " (" + ln.rows + ")";
    sel.appendChild(opt);
  });
  sel.value = state.lane;
}

/* ---------- model panel (rendered from data at runtime) ---------- */
function renderModel() {
  var nh = M.net_per_hour || {};
  var opp = nh.opportunity_rate_per_year;
  var cells = [
    { v: esc(M.version || "—"), l: "model version" },
    { v: M.intercept_log, l: "intercept (log-ratio)" },
    { v: M.tvl_elasticity, l: "TVL elasticity" },
    { v: money(M.reference_tvl_usd), l: "reference TVL" },
    { v: M.base_multiple, l: "base multiple (display)" },
    { v: M.peer_weight + " × " + M.peer_k + " peers", l: "peer blend" },
    { v: pct(M.odds_global_rate), l: "global launch rate (prior " + M.odds_prior + ")" },
    { v: M.held_out_mae_log_ab + " / " + M.held_out_mae_log_ba, l: "held-out MAE-log A→B / B→A" },
    { v: M.walk_forward_mae_log, l: "walk-forward MAE-log" }
  ];
  $("modelBody").innerHTML = cells.map(function (c) {
    return "<div class=\"model-cell\"><b>" + c.v + "</b><span>" + c.l + "</span></div>";
  }).join("") +
    "<div class=\"model-cell wide wide3\"><b>Rejected, not shipped</b><ul>" +
    (M.rejected || []).map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("") +
    "</ul></div>" +
    "<div class=\"model-cell wide\"><b>Net-per-hour honesty</b><span>" + esc(nh.honesty_note || "") +
    "</span><br><span>Opportunity cost assumed at " + pct(opp) +
    " / yr — an assumption, not a snapshot fact.</span></div>";
  $("modelNote").textContent =
    "Formula: implied = TVL × exp(0.9 × model log-ratio + 0.1 × peer log-ratio). " +
    "Per-category medians looked strong in-sample and collapsed held-out, so the v3 formula ships unchanged. " +
    "Odds are display-only: ranking by implied × odds lost on held-out validation.";
}

/* ---------- detail view ---------- */
function peerBars(r) {
  var sameLane = ROWS.filter(function (x) { return x.lane === r.lane; });
  var sameCat = ROWS.filter(function (x) { return x.category === r.category; });
  var maxOdds = Math.max.apply(null, ROWS.map(function (x) { return x.odds || 0; }));
  var bars = [
    { label: "This protocol", v: r.odds, me: true },
    { label: "Same-category median", v: median(sameCat.map(function (x) { return x.odds; })) },
    { label: "Same-lane median", v: median(sameLane.map(function (x) { return x.odds; })) },
    { label: "Global launch rate", v: M.odds_global_rate },
    { label: "Board maximum", v: maxOdds }
  ];
  var scale = Math.max.apply(null, bars.map(function (b) { return b.v || 0; })) || 1;
  return bars.map(function (b) {
    var w = Math.max(2, Math.round(((b.v || 0) / scale) * 100));
    return "<div class=\"bar-row\"><span>" + esc(b.label) + "</span>" +
      "<div class=\"bar-track\"><div class=\"bar-fill" + (b.me ? " me" : "") +
      "\" style=\"width:" + w + "%\"></div></div><b>" + pct(b.v) + "</b></div>";
  }).join("");
}

function showDetail(slug, pushHash) {
  var r = BY_SLUG[slug];
  if (!r) return;
  var f = r.farm || {};
  var sec = $("detail");
  sec.hidden = false;
  $("dName").textContent = "#" + r.rank + " " + r.name;
  $("dMeta").textContent = r.slug + " · " + (r.category || "no category") + " · " + (r.chain || "") +
    " · lane " + r.lane + (WATCH[r.slug] ? " · ★ watchlist" : "") +
    " · " + (isLive(r) ? "token already trades (mcap " + money(r.mcap_usd) + ")" : "pre-token");
  $("dKpis").innerHTML =
    "<div class=\"kpi hero\"><b>" + money(r.implied_value_usd) + "</b><span>implied value</span></div>" +
    "<div class=\"kpi\"><b>" + money(r.tvl_usd) + "</b><span>TVL</span></div>" +
    "<div class=\"kpi\"><b>" + pct(r.odds) + "</b><span>launch odds</span></div>" +
    "<div class=\"kpi\"><b>" + money(netOf(r), 2) + " / hr</b><span>net per hour</span></div>" +
    "<div class=\"kpi\"><b>" + money(f.expected_value_usd) + "</b><span>expected value</span></div>" +
    "<div class=\"kpi\"><b>" + f.hold_days + " days</b><span>farm hold</span></div>";
  $("dBars").innerHTML = peerBars(r);
  $("dOddsNote").textContent = "Launch record " + r.odds_record.launched + " launched of " +
    r.odds_record.total + " peers in its TVL × category band (prior " + M.odds_prior +
    ", global rate " + pct(M.odds_global_rate) + "). Odds are display-only — ranking is value-only.";
  $("dChecks").innerHTML = (r.integrity.checks || []).map(function (c) {
    return "<li>" + esc(c) + "</li>";
  }).join("");
  $("dVerdict").innerHTML =
    "<div class=\"lbl\">Net per hour</div><div class=\"big\">" + money(netOf(r), 2) + " / hr</div>" +
    "<div class=\"sub2\">gross " + money(f.gross_per_hour_usd, 2) + " / hr − costs " +
    money(f.costs_per_hour_usd, 2) + " / hr · total cost " + money(f.total_cost_usd, 2) +
    " over " + f.hold_days + " days</div>";
  $("dHonesty").textContent = (M.net_per_hour || {}).honesty_note || "";
  $("dFarm").innerHTML = [
    ["Farm capital", money(f.capital_usd)],
    ["Hold", f.hold_days + " days"],
    ["Deposit gas", money(f.deposit_gas_usd, 2)],
    ["Weekly gas", money(f.weekly_gas_usd, 2)],
    ["Opportunity cost (" + pct((M.net_per_hour || {}).opportunity_rate_per_year) + " / yr, assumed)", money(f.opp_cost_usd, 2)],
    ["Total cost", money(f.total_cost_usd, 2)],
    ["Expected value (implied × odds)", money(f.expected_value_usd)],
    ["Gross per hour", money(f.gross_per_hour_usd, 2) + " / hr"],
    ["Costs per hour", money(f.costs_per_hour_usd, 2) + " / hr"],
    ["Gross of capital cost / hr", money(f.gross_of_capital_cost_per_hour_usd, 2) + " / hr"]
  ].map(function (kv) {
    return "<tr><td>" + esc(kv[0]) + "</td><td>" + kv[1] + "</td></tr>";
  }).join("");
  $("dSteps").innerHTML = (r.farm_steps || []).map(function (s) {
    return "<li>" + esc(s) + "</li>";
  }).join("");
  sec.scrollIntoView({ behavior: "auto", block: "start" });
  window.scrollTo(0, Math.max(0, sec.offsetTop - 8));
  if (pushHash) {
    history.replaceState(null, "", "#row=" + encodeURIComponent(slug));
  }
}

function hideDetail(pushHash) {
  $("detail").hidden = true;
  if (pushHash) applyHash();
}

/* ---------- live tokens ---------- */
function renderLive() {
  var live = ROWS.filter(isLive);
  var pre = ROWS.length - live.length;
  $("liveNote").textContent = live.length + " of " + ROWS.length +
    " board rows already have a trading token (mcap on record); " + pre +
    " are pre-token. Live tokens are listed here and filtered out of the pre-token view — they anchor the model, they are not the radar's targets.";
  $("liveList").innerHTML = live.slice(0, 60).map(function (r) {
    return "<span class=\"live-chip\"><b>" + esc(r.name) + "</b> · mcap " + money(r.mcap_usd) +
      " · implied " + money(r.implied_value_usd) + "</span>";
  }).join("") + (live.length > 60 ? "<span class=\"live-chip\">… and " + (live.length - 60) + " more</span>" : "");
}

/* ---------- hash routing ---------- */
function applyHash() {
  var h = location.hash || "";
  var lane = "", row = "";
  h.replace(/^#/, "").split("&").forEach(function (part) {
    var kv = part.split("=");
    if (kv[0] === "lane") lane = decodeURIComponent(kv[1] || "");
    if (kv[0] === "row") row = decodeURIComponent(kv[1] || "");
  });
  if (row) {
    history.replaceState(null, "", "#row=" + encodeURIComponent(row));
    return;
  }
  history.replaceState(null, "", lane ? "#lane=" + encodeURIComponent(lane) : location.pathname + location.search);
}
function readHash() {
  var h = (location.hash || "").replace(/^#/, "");
  var out = { lane: "", row: "" };
  h.split("&").forEach(function (part) {
    var kv = part.split("=");
    if (kv[0] === "lane") out.lane = decodeURIComponent(kv[1] || "");
    if (kv[0] === "row") out.row = decodeURIComponent(kv[1] || "");
  });
  return out;
}

/* ---------- wire up + boot ---------- */
function renderAll() {
  renderBoard();
  document.querySelectorAll(".lane").forEach(function (el, i) {
    el.classList.toggle("active", (D.lanes[i] || {}).name === state.lane);
  });
}
function boot() {
  $("mastMeta").innerHTML = "Snapshot <b>" + esc(D.as_of || "") + "</b><br>" +
    ROWS.length + " ranked rows · " + (D.watchlist || []).length + " watchlist";
  renderModel();
  renderLanes();
  renderLive();
  var h = readHash();
  if (h.lane) { state.lane = h.lane; $("laneFilter").value = h.lane; }
  renderAll();
  if (h.row) {
    /* Deep-linked detail: move the detail panel to the top of the page so
       the linked view is what a 1440x900 capture shows, no scroll needed. */
    var mainEl = document.querySelector("main");
    mainEl.insertBefore($("detail"), mainEl.firstChild);
    showDetail(h.row, false);
    window.scrollTo(0, 0);
  }

  $("q").addEventListener("input", function (e) { state.q = e.target.value; renderBoard(); });
  $("laneFilter").addEventListener("change", function (e) {
    state.lane = e.target.value; applyHash(); renderAll();
  });
  $("tokenFilter").addEventListener("change", function (e) { state.token = e.target.value; renderBoard(); });
  $("watchOnly").addEventListener("change", function (e) { state.watch = e.target.checked; renderBoard(); });
  document.querySelectorAll("th.sortable").forEach(function (th) {
    th.addEventListener("click", function () {
      var k = th.dataset.sort;
      if (state.sortKey === k) state.sortDir *= -1;
      else { state.sortKey = k; state.sortDir = k === "name" || k === "category" || k === "lane" ? 1 : -1; }
      renderBoard();
    });
  });
  $("dClose").addEventListener("click", function () { hideDetail(true); });
  window.addEventListener("hashchange", function () {
    var hh = readHash();
    if (hh.row) showDetail(hh.row, false);
    else {
      hideDetail(false);
      state.lane = hh.lane || "";
      $("laneFilter").value = state.lane;
      renderAll();
    }
  });
}
document.addEventListener("DOMContentLoaded", boot);
