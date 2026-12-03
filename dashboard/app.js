/* Token Launch Radar v5 — board logic.
   Reads window.RADAR_DATA (written by main.ts as data.js). No network. */
(function () {
  "use strict";
  var D = window.RADAR_DATA || null;
  var rows = (D && D.rows) || [];
  var PAGE = 50;
  var state = { q: "", cat: "", lane: "", token: "pre", sort: "rank", dir: 1, page: 1, sel: null };

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function money(n) {
    if (n == null || isNaN(n)) return "—";
    if (n >= 1e9) return "$" + (n / 1e9).toFixed(2) + "B";
    if (n >= 1e6) return "$" + (n / 1e6).toFixed(1) + "M";
    if (n >= 1e3) return "$" + (n / 1e3).toFixed(1) + "K";
    return "$" + Math.round(n);
  }
  function full(n) { return n == null ? "—" : "$" + Math.round(n).toLocaleString("en-US"); }
  function pct(n) { return n == null ? "—" : (n > 0 ? "+" : "") + n.toFixed(1) + "%"; }
  function age(n) { return n == null ? "unknown" : n + "d"; }

  /* Lane from category: Lending / DEX & Trading / Yield & Restaking / Infra & Other */
  function laneOf(r) {
    var c = String(r.category || "").toLowerCase();
    if (c.indexOf("lend") >= 0) return "Lending";
    if (/dex|trad|deriv|perp|option|predict|spot|aggregat/.test(c)) return "DEX & Trading";
    if (/yield|restak|farm|liquid/.test(c)) return "Yield & Restaking";
    return "Infra & Other";
  }
  rows.forEach(function (r) { r._lane = laneOf(r); });

  function median(xs) {
    if (!xs.length) return null;
    xs = xs.slice().sort(function (a, b) { return a - b; });
    var m = Math.floor(xs.length / 2);
    return xs.length % 2 ? xs[m] : (xs[m - 1] + xs[m]) / 2;
  }

  function filtered() {
    var q = state.q.trim().toLowerCase();
    var out = rows.filter(function (r) {
      if (state.token === "pre" && r.has_token) return false;
      if (state.token === "trading" && !r.has_token) return false;
      if (state.cat && String(r.category || "") !== state.cat) return false;
      if (state.lane && r._lane !== state.lane) return false;
      if (q && (String(r.name) + " " + r.slug + " " + String(r.category || "")).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var key = state.sort, d = state.dir;
    var val = { rank: function (r) { return r.rank; }, name: function (r) { return String(r.name).toLowerCase(); },
      category: function (r) { return String(r.category || ""); }, lane: function (r) { return r._lane; },
      tvl: function (r) { return r.tvl_usd || 0; }, change: function (r) { return r.change_7d == null ? -1e9 : r.change_7d; },
      age: function (r) { return r.age_days == null ? -1 : r.age_days; }, token: function (r) { return r.has_token ? 1 : 0; },
      value: function (r) { return r.implied_value_usd || 0; }, odds: function (r) { return r.odds || 0; } };
    var f = val[key] || val.rank;
    out.sort(function (a, b) {
      var x = f(a), y = f(b);
      return (x < y ? -1 : x > y ? 1 : a.rank - b.rank) * d;
    });
    return out;
  }

  function render() {
    var list = filtered();
    var pages = Math.max(1, Math.ceil(list.length / PAGE));
    if (state.page > pages) state.page = pages;
    var start = (state.page - 1) * PAGE;
    var slice = list.slice(start, start + PAGE);
    var html = slice.map(function (r) {
      var ch = r.change_7d == null ? "" : (r.change_7d >= 0 ? "up" : "down");
      return "<tr data-slug=\"" + esc(r.slug) + "\"" + (state.sel === r.slug ? " class=\"sel\"" : "") + ">" +
        "<td class=\"num\">" + r.rank + "</td>" +
        "<td><strong>" + esc(r.name) + "</strong><br><span class=\"muted\">" + esc(r.slug) + "</span></td>" +
        "<td>" + esc(r.category || "—") + "</td><td>" + esc(r._lane) + "</td>" +
        "<td class=\"num\">" + money(r.tvl_usd) + "</td>" +
        "<td class=\"num " + ch + "\">" + pct(r.change_7d) + "</td>" +
        "<td class=\"num\">" + age(r.age_days) + "</td>" +
        "<td><span class=\"tag " + (r.has_token ? "trading" : "pre") + "\">" + (r.has_token ? "Trading" : "Pre-token") + "</span></td>" +
        "<td class=\"num\"><strong>" + money(r.implied_value_usd) + "</strong></td>" +
        "<td class=\"num\">" + (r.odds == null ? "—" : r.odds.toFixed(4)) + "</td>" +
        "<td class=\"num\">" + (r.farm_cost_usd == null ? "—" : "$" + r.farm_cost_usd) + "</td></tr>";
    }).join("");
    $("rows").innerHTML = html || "<tr><td colspan=\"11\" class=\"muted\">No protocols match these filters.</td></tr>";
    $("pageInfo").textContent = "Page " + state.page + " of " + pages + " — " + list.length + " matching";
    $("resultLine").textContent = list.length + " of " + rows.length + " protocols shown (" +
      (state.token === "pre" ? "pre-token only" : state.token === "trading" ? "token trading only" : "all") +
      (state.sort !== "rank" ? "; sorted by " + state.sort : "; ranked by implied value") + ").";
    $("prev").disabled = state.page <= 1;
    $("next").disabled = state.page >= pages;
    document.querySelectorAll("#board th[data-sort]").forEach(function (th) {
      th.textContent = th.textContent.replace(/ [▲▼]$/, "") + (th.dataset.sort === state.sort ? (state.dir > 0 ? " ▲" : " ▼") : "");
    });
  }

  function bySlug(slug) { for (var i = 0; i < rows.length; i++) if (rows[i].slug === slug) return rows[i]; return null; }

  function renderDetail(r) {
    if (!r) return;
    state.sel = r.slug;
    var peers = rows.filter(function (x) { return String(x.category || "") === String(r.category || "") && x.odds != null; });
    var peerOdds = median(peers.map(function (x) { return x.odds; }));
    var g = (D && D.odds && D.odds.global_rate) || 0.2723;
    var steps = (r.farm_steps || []).map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("");
    $("detailBody").innerHTML =
      "<h3>" + esc(r.name) + " <span class=\"muted\">#" + r.rank + " &middot; " + esc(r.slug) + "</span></h3>" +
      "<dl>" +
      "<div><dt>Implied value</dt><dd>" + full(r.implied_value_usd) + "<small>" + money(r.implied_value_usd) + " — rank #" + r.rank + " of " + rows.length + "</small></dd></div>" +
      "<div><dt>Launch odds*</dt><dd>" + (r.odds == null ? "—" : r.odds.toFixed(4)) +
      "<small>category peer median " + (peerOdds == null ? "—" : peerOdds.toFixed(4)) + " &middot; global " + g.toFixed(4) + " — display only</small></dd></div>" +
      "<div><dt>TVL</dt><dd>" + full(r.tvl_usd) + "<small>" + money(r.tvl_usd) + "</small></dd></div>" +
      "<div><dt>7-day change</dt><dd>" + pct(r.change_7d) + "</dd></div>" +
      "<div><dt>Age</dt><dd>" + age(r.age_days) + "<small>" + (r.age_days == null ? "first tracked date not recorded" : "days since first tracked") + "</small></dd></div>" +
      "<div><dt>Token</dt><dd>" + (r.has_token ? "Trading" : "Pre-token") +
      "<small>" + (r.has_token ? "market cap " + full(r.mcap_usd) : "no token recorded") + "</small></dd></div>" +
      "</dl>" +
      "<p class=\"plan-line\">Farm plan — total cost $" + (r.farm_cost_usd == null ? "—" : r.farm_cost_usd) +
      " &middot; hold " + (r.farm_hold_days == null ? "—" : r.farm_hold_days + " days") +
      " &middot; " + (r.has_token ? "post-token plan" : "pre-token airdrop-farm plan") + "</p>" +
      "<ol>" + steps + "</ol>";
    render();
  }

  function init() {
    if (!D) {
      $("resultLine").textContent = "No data loaded — data.js was not found beside this page.";
      return;
    }
    $("asOf").textContent = D.as_of || "—";
    $("rowCount").textContent = rows.length.toLocaleString("en-US");
    $("preCount").textContent = rows.filter(function (r) { return !r.has_token; }).length.toLocaleString("en-US");
    var m = D.model || {};
    if (m.held_out_mae_log_ab && m.held_out_mae_log_ba)
      $("heldOut").textContent = m.held_out_mae_log_ab.toFixed(4) + " / " + m.held_out_mae_log_ba.toFixed(4);
    if (m.walk_forward_mae_log) $("walkFwd").textContent = m.walk_forward_mae_log.toFixed(4);
    var cats = [];
    rows.forEach(function (r) { if (r.category && cats.indexOf(r.category) < 0) cats.push(r.category); });
    cats.sort().forEach(function (c) {
      var o = document.createElement("option"); o.value = c; o.textContent = c; $("cat").appendChild(o);
    });
    var lanes = (D.lanes && D.lanes.length ? D.lanes : ["Lending", "DEX & Trading", "Yield & Restaking", "Infra & Other"].map(function (n) {
      var rs = rows.filter(function (r) { return r._lane === n; });
      return { name: n, rows: rs.length, median_cost_usd: median(rs.map(function (r) { return r.farm_cost_usd || 0; })),
        median_hold_days: median(rs.map(function (r) { return r.farm_hold_days || 0; })) };
    }));
    $("lanes").querySelector("tbody").innerHTML = lanes.map(function (l) {
      return "<tr><td>" + esc(l.name) + "</td><td>" + l.rows + "</td><td>$" +
        (l.median_cost_usd == null ? "—" : Math.round(l.median_cost_usd)) + "</td><td>" +
        (l.median_hold_days == null ? "—" : Math.round(l.median_hold_days) + " days") + "</td></tr>";
    }).join("");
    $("q").addEventListener("input", function (e) { state.q = e.target.value; state.page = 1; render(); });
    $("cat").addEventListener("change", function (e) { state.cat = e.target.value; state.page = 1; render(); });
    $("lane").addEventListener("change", function (e) { state.lane = e.target.value; state.page = 1; render(); });
    $("tokenSeg").addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return;
      state.token = b.dataset.token; state.page = 1;
      document.querySelectorAll("#tokenSeg button").forEach(function (x) {
        var on = x === b; x.classList.toggle("on", on); x.setAttribute("aria-pressed", on ? "true" : "false");
      });
      render();
    });
    document.querySelectorAll("#board th[data-sort]").forEach(function (th) {
      th.addEventListener("click", function () {
        var k = th.dataset.sort;
        if (state.sort === k) state.dir = -state.dir; else { state.sort = k; state.dir = (k === "rank" || k === "name") ? 1 : -1; }
        state.page = 1; render();
      });
    });
    $("rows").addEventListener("click", function (e) {
      var tr = e.target.closest("tr[data-slug]"); if (tr) renderDetail(bySlug(tr.dataset.slug));
    });
    $("prev").addEventListener("click", function () { if (state.page > 1) { state.page--; render(); } });
    $("next").addEventListener("click", function () { state.page++; render(); });
    render();
    var top = rows.filter(function (r) { return !r.has_token; })[0];
    if (top) renderDetail(top);
  }
  init();
})();
