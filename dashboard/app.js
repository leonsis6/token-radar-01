/* Token Radar dashboard. Reads window.RADAR from data.js (same folder's parent),
   renders the board, the live-token table and per-protocol detail pages.
   No network: every value on screen comes from that one local snapshot. */
(function () {
  'use strict';
  var app = document.getElementById('app');
  var D = window.RADAR;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(n) {
    if (n == null || !isFinite(n)) return 'n/a';
    var a = Math.abs(n), v, u;
    if (a >= 1e9) { v = n / 1e9; u = 'B'; }
    else if (a >= 1e6) { v = n / 1e6; u = 'M'; }
    else if (a >= 1e3) { v = n / 1e3; u = 'K'; }
    else return '$' + Math.round(n).toLocaleString('en-US');
    return '$' + v.toFixed(v >= 100 ? 0 : v >= 10 ? 1 : 2) + u;
  }
  function moneyFull(n) {
    if (n == null || !isFinite(n)) return 'n/a';
    return '$' + Math.round(n).toLocaleString('en-US');
  }
  function pct(n, d) {
    if (n == null || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(d == null ? 1 : d) + '%';
  }
  function oddsFmt(o) {
    if (o == null || !isFinite(o)) return 'n/a';
    return (o <= 1 ? o * 100 : o).toFixed(1) + '%';
  }
  function ageFmt(d) {
    if (d == null || !isFinite(d)) return 'unknown';
    if (d >= 365) return (d / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(d)) + 'd';
  }
  function cls(n) { return n == null ? '' : n > 0 ? 'up' : n < 0 ? 'down' : ''; }
  function chains(r) { return (r.chains || []).join(', ') || '—'; }

  if (!D || !Array.isArray(D.rows)) {
    app.innerHTML = '<div class="err"><b>Snapshot missing.</b> window.RADAR was not loaded — ' +
      'place data.js next to this dashboard folder and reload. Nothing else can be shown.</div>';
    return;
  }
  var M = D.model || {};
  var HO = (M.held_out || {});
  var FIT = (M.fit || {});

  /* Header counts + source line. */
  function setText(id, v) { var e = document.getElementById(id); if (e) e.textContent = v; }
  setText('stat-asof', D.as_of || '—');
  setText('stat-watch', D.watchlist_size != null ? String(D.watchlist_size) : '—');
  setText('stat-board', D.board_size != null ? String(D.board_size) : String(D.rows.length));
  setText('stat-early', D.early_size != null ? String(D.early_size) : '—');
  setText('stat-live', D.live_size != null ? String(D.live_size) : String((D.live || []).length));
  setText('stat-source', 'Source: ' + (D.source || 'snapshot') +
    (D.floor_usd ? ' · watchlist floor ' + money(D.floor_usd) : '') +
    (D.model_version ? ' · model ' + D.model_version : ''));

  var state = { q: '', cat: 'all', watch: false, sort: 'implied' };
  var cats = [];
  D.rows.forEach(function (r) { if (r.category && cats.indexOf(r.category) < 0) cats.push(r.category); });
  cats.sort();

  function filtered() {
    var q = state.q.trim().toLowerCase();
    var list = D.rows.filter(function (r) {
      if (state.watch && D.floor_usd != null && !(r.tvl_usd >= D.floor_usd)) return false;
      if (state.cat !== 'all' && r.category !== state.cat) return false;
      if (q && (r.name || '').toLowerCase().indexOf(q) < 0 &&
          (r.slug || '').toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var key = state.sort;
    list.sort(function (a, b) {
      var x, y;
      if (key === 'tvl') { x = a.tvl_usd; y = b.tvl_usd; }
      else if (key === 'change') { x = a.change_7d == null ? -1e9 : a.change_7d; y = b.change_7d == null ? -1e9 : b.change_7d; }
      else if (key === 'age') { x = a.age_days == null ? -1 : a.age_days; y = b.age_days == null ? -1 : b.age_days; }
      else if (key === 'odds') { x = a.odds == null ? -1 : a.odds; y = b.odds == null ? -1 : b.odds; }
      else { x = a.implied_value_usd; y = b.implied_value_usd; }
      return (y || 0) - (x || 0);
    });
    return list;
  }

  function rowHtml(r) {
    var ok = r.integrity && r.integrity.passed;
    return '<tr data-slug="' + esc(r.slug) + '" tabindex="0">' +
      '<td class="num">' + r.rank + '</td>' +
      '<td><b>' + esc(r.name) + '</b><br><span class="tag">' + esc(r.slug) + '</span></td>' +
      '<td>' + esc(r.category || '—') + '</td>' +
      '<td>' + esc(chains(r)) + '</td>' +
      '<td class="num">' + money(r.tvl_usd) + '</td>' +
      '<td class="num ' + cls(r.change_7d) + '">' + pct(r.change_7d) + '</td>' +
      '<td class="num">' + ageFmt(r.age_days) + '</td>' +
      '<td class="num"><b>' + money(r.implied_value_usd) + '</b></td>' +
      '<td class="num">' + oddsFmt(r.odds) + '</td>' +
      '<td><span class="pill ' + (ok ? 'pass' : 'fail') + '">' + (ok ? '✓ pass' : '✗ fail') + '</span></td></tr>';
  }

  function modelHtml() {
    var a = HO.a_to_b || {}, b = HO.b_to_a || {};
    function terms(list) {
      return (list && list.length) ? list.map(esc).join(', ') : 'none';
    }
    return '<section class="card model"><h2>How the value is fitted</h2>' +
      '<p class="plain">Every pre-token protocol is scored by one fitted formula, not by hand. ' +
      'Implied value starts from TVL times a fitted base multiple, then a growth adjustment from ' +
      'the 7-day TVL change and a maturity adjustment from the protocol\u2019s age. A peer check ' +
      'compares the result with the median mcap/TVL of the five nearest priced protocols in the ' +
      'same category. The model was fitted on priced protocols, then validated twice on data it ' +
      'never saw while fitting — once in each direction.</p>' +
      '<div class="formula">implied = TVL × ' + (M.base_multiple != null ? M.base_multiple : '?') +
      ' × growth(7d change, weight ' + (M.growth_weight != null ? M.growth_weight : '?') +
      ', clamped ' + (M.growth_floor != null ? M.growth_floor : '?') + ' to ' +
      (M.growth_cap != null ? M.growth_cap : '?') + '%) × maturity(age, floor ' +
      (M.maturity_floor != null ? M.maturity_floor : '?') + ', range ' +
      (M.maturity_range != null ? M.maturity_range : '?') + ' over ' +
      (M.maturity_days != null ? M.maturity_days : '?') + ' days)</div>' +
      '<div class="stats">' +
      '<div class="stat"><b>' + (M.base_multiple != null ? M.base_multiple + '×' : 'n/a') + '</b><span>base multiple (TVL elasticity ' + (M.tvl_elasticity != null ? M.tvl_elasticity : 'n/a') + ')</span></div>' +
      '<div class="stat"><b>' + (M.peer_weight != null ? (M.peer_weight * 100).toFixed(0) + '%' : 'n/a') + '</b><span>peer-median weight</span></div>' +
      '<div class="stat"><b>' + (a.mae_log != null ? a.mae_log.toFixed(3) : 'n/a') + ' log</b><span>held-out error A→B (n=' + (a.n != null ? a.n : '—') + ', median |err| ' + (a.median_abs_pct != null ? a.median_abs_pct.toFixed(1) + '%' : 'n/a') + ')</span></div>' +
      '<div class="stat"><b>' + (b.mae_log != null ? b.mae_log.toFixed(3) : 'n/a') + ' log</b><span>held-out error B→A (n=' + (b.n != null ? b.n : '—') + ', median |err| ' + (b.median_abs_pct != null ? b.median_abs_pct.toFixed(1) + '%' : 'n/a') + ')</span></div>' +
      '<div class="stat"><b>' + (FIT.n_priced != null ? FIT.n_priced : 'n/a') + '</b><span>priced protocols fitted</span></div>' +
      '<div class="stat"><b>' + (FIT.r2_log != null ? FIT.r2_log.toFixed(3) : 'n/a') + '</b><span>R² on log value</span></div>' +
      '<div class="stat"><b>' + (FIT.median_mcap_tvl != null ? FIT.median_mcap_tvl.toFixed(2) + '×' : 'n/a') + '</b><span>median mcap / TVL, priced set</span></div>' +
      '<div class="stat"><b>' + esc(M.version || D.model_version || 'n/a') + '</b><span>model version</span></div>' +
      '</div>' +
      '<p class="terms"><b>Terms kept:</b> ' + terms(HO.terms_kept) +
      '<br><b>Terms dropped:</b> ' + terms(HO.terms_dropped) + '</p></section>';
  }

  function boardHtml() {
    var list = filtered();
    var opts = '<option value="all">All categories</option>' + cats.map(function (c) {
      return '<option value="' + esc(c) + '"' + (state.cat === c ? ' selected' : '') + '>' + esc(c) + '</option>';
    }).join('');
    var sorts = [['implied', 'Implied value'], ['tvl', 'TVL'], ['change', '7d change'], ['age', 'Age'], ['odds', 'Odds']];
    var body = list.length ? list.map(rowHtml).join('') : '';
    var live = (D.live || []).map(function (r) {
      return '<tr><td><b>' + esc(r.name) + '</b><br><span class="tag">' + esc(r.slug) + '</span></td>' +
        '<td>' + esc(r.category || '—') + '</td><td>' + esc(chains(r)) + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num ' + cls(r.change_7d) + '">' + pct(r.change_7d) + '</td>' +
        '<td class="num"><b>' + money(r.mcap_usd) + '</b></td></tr>';
    }).join('');
    return modelHtml() +
      '<div class="bar">' +
      '<div class="field"><label for="q">Search name or slug</label>' +
      '<input id="q" type="search" value="' + esc(state.q) + '" placeholder="e.g. etherfi"></div>' +
      '<div class="field"><label for="cat">Category</label><select id="cat">' + opts + '</select></div>' +
      '<div class="field"><label for="sort">Sort by</label><select id="sort">' +
      sorts.map(function (s) { return '<option value="' + s[0] + '"' + (state.sort === s[0] ? ' selected' : '') + '>' + s[1] + '</option>'; }).join('') + '</select></div>' +
      '<label class="check"><input id="watch" type="checkbox"' + (state.watch ? ' checked' : '') + '> Watchlist only (TVL ≥ floor)</label>' +
      '<span class="count">' + list.length + ' of ' + D.rows.length + ' pre-token rows</span></div>' +
      '<section class="card tblwrap"><table><caption>Pre-token board — ranked by implied value</caption>' +
      '<thead><tr><th class="num">#</th><th>Protocol</th><th>Category</th><th>Chains</th>' +
      '<th class="num">TVL</th><th class="num">7d</th><th class="num">Age</th>' +
      '<th class="num">Implied value</th><th class="num">Odds</th><th>Integrity</th></tr></thead>' +
      '<tbody>' + (body || '<tr><td colspan="10"><div class="empty">No protocol matches that filter.<br><button type="button" id="clear">Clear filters</button></div></td></tr>') + '</tbody></table></section>' +
      '<section class="live-sec"><h2>Already trading — live tokens</h2>' +
      '<p>These ' + (D.live || []).length + ' protocols already have a token trading. The market cap below is the market\u2019s own number, not a model estimate — they are shown for comparison only and are never ranked on the pre-token board.</p>' +
      '<div class="card tblwrap"><table><thead><tr><th>Protocol</th><th>Category</th><th>Chains</th>' +
      '<th class="num">TVL</th><th class="num">7d</th><th class="num">Market cap</th></tr></thead>' +
      '<tbody>' + (live || '<tr><td colspan="6">No live-token rows in this snapshot.</td></tr>') + '</tbody></table></div></section>' +
      '<p class="card note"><b>Pre-token vs live, kept apart.</b> The board above ranks only protocols that record no token; the live-token table below it lists protocols whose token already trades, with the market\u2019s own mcap. A protocol moves from one side to the other the day its token starts trading — the two lists never mix.</p>';
  }

  function detailHtml(r) {
    var base = r.tvl_usd * (M.base_multiple || 0);
    var g = r.growth_multiplier, m = r.maturity_multiplier;
    var checks = r.integrity || {};
    var labels = [['records_no_token', 'Records no token'], ['not_wrapped', 'Not a wrapped / staked / bridged product'],
      ['category_ok', 'Category passes the watchlist rule'], ['name_ok', 'Name passes the watchlist rule']];
    var strip = labels.map(function (pair) {
      var ok = checks[pair[0]];
      return '<li><span class="mark ' + (ok ? 'ok' : 'no') + '">' + (ok ? '✓' : '✗') + '</span><span>' + pair[1] + ' — <b>' + (ok ? 'pass' : 'fail') + '</b></span></li>';
    }).join('');
    var peers = (r.peers || []).map(function (p) {
      return '<div class="kv"><span>' + esc(p.name) + ' <span class="tag">' + esc(p.slug) + '</span></span><b>' +
        (p.mcap_tvl != null ? p.mcap_tvl.toFixed(2) + '×' : 'n/a') + ' · ' + money(p.tvl_usd) + '</b></div>';
    }).join('') || '<p class="plain">No priced peers in the same category.</p>';
    var steps = (r.farm_steps || []).map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');
    return '<a class="back" href="#">← Back to the board</a>' +
      '<div class="detail"><h2>' + esc(r.name) + '</h2>' +
      '<p class="meta">Rank #' + r.rank + ' · ' + esc(r.category || '—') + ' · ' + esc(chains(r)) +
      ' · listed ' + esc(r.listed_at || 'unknown') + ' · age ' + ageFmt(r.age_days) +
      ' · ' + (checks.passed ? 'integrity pass' : 'integrity fail') + '</p>' +
      '<div class="grid2"><section class="card"><h3>Value breakdown</h3>' +
      '<div class="kv"><span>TVL</span><b>' + moneyFull(r.tvl_usd) + '</b></div>' +
      '<div class="kv"><span>TVL × base multiple (' + (M.base_multiple != null ? M.base_multiple : '?') + '×)</span><b>' + moneyFull(base) + '</b></div>' +
      '<div class="kv"><span>Growth multiplier (7d ' + pct(r.change_7d) + ')</span><b>' + (g != null ? '×' + g.toFixed(3) : 'n/a') + '</b></div>' +
      '<div class="kv"><span>Maturity multiplier (age ' + ageFmt(r.age_days) + ')</span><b>' + (m != null ? '×' + m.toFixed(3) : 'n/a') + '</b></div>' +
      '<div class="kv"><span>Peer-implied value (median peer ' + (r.peer_median_multiple != null ? r.peer_median_multiple.toFixed(2) + '×' : 'n/a') + ')</span><b>' + moneyFull(r.peer_implied) + '</b></div>' +
      '<div class="kv total"><span>Final implied value</span><b>' + moneyFull(r.implied_value_usd) + '</b></div>' +
      '<div class="kv"><span>Odds the model assigns</span><b>' + oddsFmt(r.odds) + '</b></div>' +
      '</section><section class="card"><h3>Integrity strip</h3><ul class="checks">' + strip + '</ul>' +
      '<p class="terms" style="margin-top:12px">Overall: <b>' + (checks.passed ? 'passed' : 'failed') + '</b>. ' +
      '“Records no token” means the snapshot carries no token for this protocol — it is not proof none exists.</p>' +
      '</section></div>' +
      '<section class="card full"><h3>Nearest priced peers</h3>' + peers +
      '<p class="terms">Peer median multiple ' + (r.peer_median_multiple != null ? r.peer_median_multiple.toFixed(2) + '×' : 'n/a') +
      ' across ' + (r.peers || []).length + ' peers in the same category.</p></section>' +
      '<section class="card full"><h3>Farm plan — 6 steps</h3><ol class="steps">' + steps + '</ol></section>' +
      '<p class="card note"><b>Pre-token vs live.</b> This protocol records no token, so it sits on the pre-token board. ' +
      'Live-token protocols are listed separately with the market\u2019s own mcap and are never ranked here.</p></div>';
  }

  function render() {
    var h = window.location.hash.replace(/^#\/?/, '');
    var parts = h.split('/');
    if (parts[0] === 'detail' && parts[1]) {
      var slug = decodeURIComponent(parts[1]);
      var row = null;
      D.rows.forEach(function (r) { if (r.slug === slug) row = r; });
      app.innerHTML = row ? detailHtml(row) :
        '<div class="err">No board row for slug “' + esc(slug) + '”.</div><p><a class="back" href="#">← Back to the board</a></p>';
      window.scrollTo(0, 0);
      return;
    }
    if (parts[0] === 'filter' && parts[1] != null) {
      state.q = decodeURIComponent(parts.slice(1).join('/'));
    }
    app.innerHTML = boardHtml();
    var q = document.getElementById('q');
    if (q) {
      q.addEventListener('input', function () {
        state.q = q.value;
        app.innerHTML = boardHtml();
        var q2 = document.getElementById('q');
        q2.focus(); q2.setSelectionRange(q2.value.length, q2.value.length);
      });
    }
    var cat = document.getElementById('cat');
    if (cat) cat.addEventListener('change', function () { state.cat = cat.value; render(); });
    var sort = document.getElementById('sort');
    if (sort) sort.addEventListener('change', function () { state.sort = sort.value; render(); });
    var watch = document.getElementById('watch');
    if (watch) watch.addEventListener('change', function () { state.watch = watch.checked; render(); });
    var clear = document.getElementById('clear');
    if (clear) clear.addEventListener('click', function () { state.q = ''; state.cat = 'all'; state.watch = false; render(); });
  }

  app.addEventListener('click', function (e) {
    var tr = e.target.closest ? e.target.closest('tr[data-slug]') : null;
    if (tr) { window.location.hash = '#/detail/' + encodeURIComponent(tr.getAttribute('data-slug')); }
  });
  app.addEventListener('keydown', function (e) {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('tr[data-slug]')) {
      e.preventDefault();
      window.location.hash = '#/detail/' + encodeURIComponent(e.target.getAttribute('data-slug'));
    }
  });
  window.addEventListener('hashchange', render);
  render();
})();
