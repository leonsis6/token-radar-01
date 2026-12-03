/* Token Radar v4. Renders window.RADAR from data.js: the 198-row pre-token
   board, a detail page per protocol with its net-per-hour farm verdict, named
   farm lanes with median net-per-hour, the live-token table, and a model panel
   rendered from the data itself. Static, no network. */
(function () {
  'use strict';

  var app = document.getElementById('app');
  var D = window.RADAR || window.TOKEN_RADAR;

  /* ---------- small formatting helpers ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function num(v) { return v != null && isFinite(v) ? v : null; }
  function short(v) {
    return v >= 100 ? String(Math.round(v)) : v >= 10 ? v.toFixed(1) : v.toFixed(2);
  }
  function money(v) {
    v = num(v); if (v == null) return 'n/a';
    var a = Math.abs(v);
    if (a >= 1e9) return '$' + short(v / 1e9) + 'B';
    if (a >= 1e6) return '$' + short(v / 1e6) + 'M';
    if (a >= 1e3) return '$' + short(v / 1e3) + 'K';
    return '$' + Math.round(v).toLocaleString('en-US');
  }
  function moneyFull(v) {
    v = num(v); return v == null ? 'n/a' : '$' + Math.round(v).toLocaleString('en-US');
  }
  function money2(v) {
    v = num(v); return v == null ? 'n/a' : '$' + v.toFixed(2);
  }
  function pct(v, d) {
    v = num(v); if (v == null) return 'n/a';
    return (v > 0 ? '+' : '') + v.toFixed(d == null ? 1 : d) + '%';
  }
  function oddsPct(o) {
    o = num(o); if (o == null) return 'n/a';
    return (o <= 1 ? o * 100 : o).toFixed(1) + '%';
  }
  function ageLabel(d) {
    d = num(d); if (d == null) return 'unknown';
    if (d >= 365) return (d / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(d)) + 'd';
  }
  function dirCls(v) { v = num(v); return v == null ? '' : v > 0 ? 'rise' : v < 0 ? 'fall' : ''; }
  function chainList(r) { return (r.chains || []).join(', ') || '—'; }
  function laneClass(l) {
    if (!l) return 'tag-lane';
    if (l === 'Lending') return 'tag-lane-lending';
    if (l === 'DEX & Trading') return 'tag-lane-dex';
    if (l === 'Yield & Restaking') return 'tag-lane-yield';
    if (l === 'Infra & Other') return 'tag-lane-infra';
    return 'tag-lane';
  }
  function laneTag(l) {
    return l ? '<span class="tag ' + laneClass(l) + '">' + esc(l) + '</span>' : '';
  }
  function setText(id, v) { var e = document.getElementById(id); if (e) e.textContent = v; }
  function markNav(name) {
    var links = document.querySelectorAll('.nav a');
    for (var i = 0; i < links.length; i++) {
      links[i].classList.toggle('on', links[i].getAttribute('data-nav') === name);
    }
  }
  function farmOf(r) { return (r && r.farm) || {}; }
  function netHr(r) { return num(farmOf(r).net_per_hour_usd); }

  if (!D || !Array.isArray(D.rows)) {
    app.innerHTML = '<div class="panel warn"><b>Snapshot missing.</b> The dashboard data ' +
      'was not loaded — place data.js next to this dashboard folder and reload.</div>';
    return;
  }

  var M = D.model || {};
  var HO = M.held_out || {};
  var WF = M.walk_forward || {};
  var FIT = M.fit || {};
  var REJ = M.rejected || {};
  var NPH = M.net_per_hour || {};
  var HA = HO.a_to_b || {}, HB = HO.b_to_a || {};
  var watchSet = {};
  (D.watchlist || []).forEach(function (s) { watchSet[s] = true; });

  /* ---------- header ---------- */
  var farmable = num(D.farmable_universe);
  var stats = [
    ['Snapshot', D.as_of || '—'],
    ['Watchlist', D.watchlist_size != null ? String(D.watchlist_size) : '—'],
    ['Board', D.board_size != null ? String(D.board_size) : String(D.rows.length)],
    ['Farmable', farmable != null ? String(farmable) : '—'],
    ['Live tokens', D.live_size != null ? String(D.live_size) : String((D.live || []).length)]
  ];
  document.getElementById('head-stats').innerHTML = stats.map(function (s) {
    return '<div><dt>' + s[0] + '</dt><dd>' + esc(s[1]) + '</dd></div>';
  }).join('');
  setText('hs-model', 'Pre-token radar · model ' + (M.version || D.model_version || '—'));
  setText('hs-source', 'Source: ' + (D.source || 'DefiLlama protocols snapshot') + ', fetched ' +
    (D.as_of || '—') + (D.floor_usd ? ' · watchlist floor ' + money(D.floor_usd) : '') +
    (D.model_version ? ' · model ' + D.model_version : ''));

  /* ---------- state + filtering ---------- */
  var state = { q: '', cat: 'all', lane: 'all', watch: false, sort: 'rank' };
  var cats = [], lanes = [];
  D.rows.forEach(function (r) {
    if (r.category && cats.indexOf(r.category) < 0) cats.push(r.category);
    if (r.lane && lanes.indexOf(r.lane) < 0) lanes.push(r.lane);
  });
  cats.sort(); lanes.sort();

  function filtered() {
    var q = state.q.trim().toLowerCase();
    var list = D.rows.filter(function (r) {
      if (state.watch && !watchSet[r.slug]) return false;
      if (state.cat !== 'all' && r.category !== state.cat) return false;
      if (state.lane !== 'all' && r.lane !== state.lane) return false;
      if (q && (r.name || '').toLowerCase().indexOf(q) < 0 &&
          (r.slug || '').toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var k = state.sort;
    list.sort(function (x, y) {
      var a, b;
      if (k === 'tvl') { a = num(x.tvl_usd) || 0; b = num(y.tvl_usd) || 0; }
      else if (k === 'odds') { a = num(x.odds); b = num(y.odds); a = a == null ? -1 : a; b = b == null ? -1 : b; }
      else if (k === 'net') { a = netHr(x); b = netHr(y); a = a == null ? -1e18 : a; b = b == null ? -1e18 : b; }
      else if (k === 'age') { a = num(x.age_days); b = num(y.age_days); a = a == null ? -1 : a; b = b == null ? -1 : b; }
      else if (k === 'implied') { a = num(x.implied_value_usd) || 0; b = num(y.implied_value_usd) || 0; }
      else { a = num(x.rank); b = num(y.rank); a = a == null ? 1e9 : a; b = b == null ? 1e9 : b; return a - b; }
      return b - a;
    });
    return list;
  }

  /* ---------- model / methodology panel (rendered from data.js) ---------- */
  function methodPanel() {
    var kept = (HO.terms_kept || []).map(esc).join(', ') || 'none listed';
    var dropped = (HO.terms_dropped || []).map(esc).join(', ') || 'none listed';
    var intercept = M.base_multiple != null ? Math.log(M.base_multiple) : null;
    var formula = intercept != null && M.tvl_elasticity != null
      ? 'model log-ratio = ' + intercept.toFixed(4) + ' + ' + M.tvl_elasticity +
        ' × ln(TVL / $100M) &nbsp;·&nbsp; implied = TVL × exp(' +
        (M.peer_weight != null ? (1 - M.peer_weight).toFixed(2) : '0.90') +
        ' × model log-ratio + ' +
        (M.peer_weight != null ? M.peer_weight.toFixed(2) : '0.10') +
        ' × peer log-ratio)'
      : 'implied value = TVL × fitted multiple, blended with the peer median (see weights below)';
    function stat(v, label) {
      return '<div class="metric"><b>' + v + '</b><span>' + label + '</span></div>';
    }
    var wf = WF.mae_log != null
      ? stat(WF.mae_log.toFixed(4), 'walk-forward MAE-log (train to ' + esc(WF.train_cutoff || '—') +
          ', n=' + (WF.n_train != null ? WF.n_train : '—') + ' train / ' +
          (WF.n_test != null ? WF.n_test : '—') + ' test, median error ' +
          (WF.median_abs_pct != null ? WF.median_abs_pct.toFixed(1) + '%' : 'n/a') + ')')
      : '';
    var ceiling = 'residual SD is ' + (FIT.residual_sd != null ? Number(FIT.residual_sd).toFixed(2) : 'n/a') +
      ' log points and the median held-out error is ' +
      (HA.median_abs_pct != null ? HA.median_abs_pct.toFixed(0) + '%' : 'n/a') + ' / ' +
      (HB.median_abs_pct != null ? HB.median_abs_pct.toFixed(0) + '%' : 'n/a') +
      ' — most of the dispersion in mcap/TVL is irreducible from the snapshot\u2019s ten fields, ' +
      'so the value model has a hard ceiling no extra term has beaten.';
    var rejectedNote = (REJ.per_category_in_sample_mae_log != null && REJ.per_category_best_held_out_a_to_b != null)
      ? '<p class="term-line"><b>Per-category medians — fitted and rejected in v4:</b> in-sample ' +
        'MAE-log ' + REJ.per_category_in_sample_mae_log.toFixed(4) + ' (blind miss ×' +
        REJ.per_category_in_sample_blind + ') looks strong, but the best shrunk variant scores ' +
        'held-out ' + REJ.per_category_best_held_out_a_to_b.toFixed(4) + ' / ' +
        REJ.per_category_best_held_out_b_to_a.toFixed(4) + ' against the shipped ' +
        (HA.mae_log != null ? HA.mae_log.toFixed(4) : '—') + ' / ' +
        (HB.mae_log != null ? HB.mae_log.toFixed(4) : '—') +
        ' — and even blending it with the peer anchor (' +
        REJ.per_category_blend_best_held_out_a_to_b.toFixed(4) + ' / ' +
        REJ.per_category_blend_best_held_out_b_to_a.toFixed(4) +
        ') does not rescue it. The in-sample figure is memorisation: the category median ' +
        'contains the protocol itself, and ' + REJ.categories_without_priced + ' of ' +
        REJ.categories_total + ' categories have no priced protocol at all.</p>'
      : '';
    var evNote = (REJ.ev_spearman_value_only_a_to_b != null)
      ? '<p class="term-line"><b>EV-ranking — tested and rejected:</b> ranking by implied value × ' +
        'odds loses Spearman in both directions (' +
        REJ.ev_spearman_value_only_a_to_b.toFixed(3) + ' / ' +
        REJ.ev_spearman_value_only_b_to_a.toFixed(3) + ' value-only vs ' +
        REJ.ev_spearman_value_x_odds_a_to_b.toFixed(3) + ' / ' +
        REJ.ev_spearman_value_x_odds_b_to_a.toFixed(3) +
        ' value × odds), so the board ranks by implied value alone and odds stays display-only.</p>'
      : '';
    var oddsNote = M.odds_method
      ? '<p class="term-line"><b>Token odds:</b> ' + esc(M.odds_method) +
        (M.odds_bands ? ' Bands: ' + esc(M.odds_bands) + '.' : '') +
        ' Odds are a frequency from the peers\u2019 actual record, not a prediction that any one protocol will launch.</p>'
      : '';
    var nphNote = NPH.honesty
      ? '<p class="honesty"><b>Net-per-hour verdict — read this first:</b> ' + esc(NPH.honesty) +
        (NPH.assumption ? ' ' + esc(NPH.assumption) : '') + '</p>'
      : '';
    return '<section class="panel method"><h2>How the value is fitted</h2>' +
      '<p class="intro">One fitted formula scores every pre-token protocol — no hand-picked ' +
      'names, no hardcoded list. The log of mcap/TVL is regressed on the log of TVL over the ' +
      'priced protocols, then blended in log space with the median mcap/TVL of the nearest ' +
      'priced peers. Growth and age are shown on every row as context, but they do not enter ' +
      'the formula unless they lower the held-out error in both directions.</p>' +
      '<p class="formula">' + formula + '</p>' +
      '<div class="metric-grid">' +
      stat(M.base_multiple != null ? M.base_multiple + '×' : 'n/a', 'base multiple at TVL $100M') +
      stat(M.tvl_elasticity != null ? String(M.tvl_elasticity) : 'n/a', 'TVL elasticity (log-log slope)') +
      stat(M.growth_weight != null ? (M.growth_weight * 100).toFixed(0) + '%' : 'n/a', 'growth weight in the formula') +
      stat(M.peer_weight != null ? (M.peer_weight * 100).toFixed(0) + '%' : 'n/a', 'peer-median weight, ' + (M.peer_k != null ? M.peer_k : '—') + ' nearest peers') +
      stat(HA.mae_log != null ? HA.mae_log.toFixed(4) : 'n/a', 'held-out MAE-log, half A→B (n=' + (HA.n != null ? HA.n : '—') + ', median error ' + (HA.median_abs_pct != null ? HA.median_abs_pct.toFixed(1) + '%' : 'n/a') + ')') +
      stat(HB.mae_log != null ? HB.mae_log.toFixed(4) : 'n/a', 'held-out MAE-log, half B→A (n=' + (HB.n != null ? HB.n : '—') + ', median error ' + (HB.median_abs_pct != null ? HB.median_abs_pct.toFixed(1) + '%' : 'n/a') + ')') +
      wf +
      stat(FIT.n_priced != null ? String(FIT.n_priced) : 'n/a', 'priced protocols fitted') +
      stat(FIT.r2_log != null ? FIT.r2_log.toFixed(4) : 'n/a', 'R² on log value') +
      stat(FIT.median_mcap_tvl != null ? FIT.median_mcap_tvl.toFixed(4) + '×' : 'n/a', 'median mcap / TVL, priced set') +
      '</div>' +
      '<p class="term-line"><b>Terms kept:</b> ' + kept + '.</p>' +
      '<p class="term-line"><b>Terms dropped:</b> ' + dropped + '. A term is kept only if it ' +
      'lowers the held-out error in both directions (A→B and B→A); anything that fails that ' +
      'rule stays out, however good it looks on the training set.</p>' +
      rejectedNote + evNote + oddsNote +
      '<p class="ceiling"><b>Honest ceiling:</b> ' + ceiling + ' An implied value is a model ' +
      'estimate built from TVL plus a small peer anchor. It is never a forecast of a launch ' +
      'price, and it says nothing about whether or when a token is issued.</p>' +
      nphNote +
      '</section>';
  }

  /* ---------- board ---------- */
  function oddsCell(r) {
    var rec = r.odds_record || {};
    var base = rec.rate != null ? oddsPct(rec.rate) : null;
    var counts = rec.launched != null && rec.total != null ? rec.launched + '/' + rec.total : null;
    var sub = base ? 'base rate ' + base + (counts ? ' (' + counts + ')' : '') : '';
    return '<b>' + oddsPct(r.odds) + '</b>' + (sub ? '<span class="base-rate">' + sub + '</span>' : '');
  }
  function boardRow(r) {
    var ok = r.integrity && r.integrity.passed;
    var net = netHr(r);
    return '<tr data-slug="' + esc(r.slug) + '" tabindex="0">' +
      '<td class="num">' + (r.rank != null ? r.rank : '—') + '</td>' +
      '<td><b>' + esc(r.name) + '</b><br><span class="slug-chip">' + esc(r.slug) + '</span></td>' +
      '<td><span class="tag tag-cat">' + esc(r.category || '—') + '</span><br>' + laneTag(r.lane) + '</td>' +
      '<td class="num">' + money(r.tvl_usd) + '</td>' +
      '<td class="num ' + dirCls(r.change_7d) + '">' + pct(r.change_7d) + '</td>' +
      '<td class="num">' + ageLabel(r.age_days) + '</td>' +
      '<td class="num"><b>' + money(r.implied_value_usd) + '</b></td>' +
      '<td class="num">' + (net != null ? money(net) + '/hr' : 'n/a') + '</td>' +
      '<td class="num">' + oddsCell(r) + '</td>' +
      '<td><span class="badge ' + (ok ? 'badge-ok' : 'badge-no') + '">' + (ok ? '✓ pass' : '✗ fail') + '</span></td></tr>';
  }
  function boardBody(list) {
    if (!list.length) {
      return '<tr><td colspan="10"><div class="empty-cell">No protocol matches that filter.' +
        '<br><button type="button" data-act="clear">Clear filters</button></div></td></tr>';
    }
    return list.map(boardRow).join('');
  }
  function boardHtml() {
    var list = filtered();
    var catOpts = '<option value="all">All categories</option>' + cats.map(function (c) {
      return '<option value="' + esc(c) + '"' + (state.cat === c ? ' selected' : '') + '>' + esc(c) + '</option>';
    }).join('');
    var laneOpts = '<option value="all">All lanes</option>' + lanes.map(function (l) {
      return '<option value="' + esc(l) + '"' + (state.lane === l ? ' selected' : '') + '>' + esc(l) + '</option>';
    }).join('');
    var sorts = [['rank', 'Rank'], ['implied', 'Implied value'], ['net', 'Net per hour'],
      ['tvl', 'TVL'], ['odds', 'Odds'], ['age', 'Age']];
    var sortOpts = sorts.map(function (s) {
      return '<option value="' + s[0] + '"' + (state.sort === s[0] ? ' selected' : '') + '>' + s[1] + '</option>';
    }).join('');
    return methodPanel() +
      '<div class="view-head"><h2>Pre-token board</h2>' +
      '<p>Every row is a protocol that records no token, ranked by implied value. ' +
      'Click a row for its model breakdown, peers, odds chart, farm plan and net-per-hour verdict.</p></div>' +
      '<div class="toolbar">' +
      '<div class="ctl"><label for="q">Search name or slug</label>' +
      '<input id="q" type="search" value="' + esc(state.q) + '" placeholder="e.g. gauntlet"></div>' +
      '<div class="ctl"><label for="cat">Category</label><select id="cat">' + catOpts + '</select></div>' +
      '<div class="ctl"><label for="lane">Farm lane</label><select id="lane">' + laneOpts + '</select></div>' +
      '<div class="ctl"><label for="sort">Sort by</label><select id="sort">' + sortOpts + '</select></div>' +
      '<label class="toggle"><input id="watch" type="checkbox"' + (state.watch ? ' checked' : '') + '> Watchlist only</label>' +
      '<span class="result-count" id="count">' + list.length + ' of ' + D.rows.length + ' pre-token rows</span></div>' +
      '<section class="panel table-card"><table><caption>Pre-token board — ' + D.rows.length + ' rows</caption>' +
      '<thead><tr><th class="num">#</th><th>Protocol</th><th>Category · lane</th>' +
      '<th class="num">TVL</th><th class="num">7d</th><th class="num">Age</th>' +
      '<th class="num">Implied value</th><th class="num">Net / hr</th><th class="num">Odds · base rate</th><th>Integrity</th></tr></thead>' +
      '<tbody id="board-body">' + boardBody(list) + '</tbody></table></section>' +
      '<p class="panel footnote"><b>Pre-token vs live, kept apart.</b> This board ranks only ' +
      'protocols that record no token. Protocols whose token already trades are on the ' +
      '<a href="#/live">live-token view</a>, at the market\u2019s own mcap — the two lists never mix. ' +
      '<b>Net / hr</b> is a hypothetical-EV-per-hour ranking signal, not expected farmer earnings — ' +
      'see the note in the model panel above.</p>';
  }
  function refreshRows() {
    var list = filtered();
    var body = document.getElementById('board-body');
    if (body) body.innerHTML = boardBody(list);
    var c = document.getElementById('count');
    if (c) c.textContent = list.length + ' of ' + D.rows.length + ' pre-token rows';
  }

  /* ---------- lanes ---------- */
  function lanesHtml() {
    var laneData = D.lanes || [];
    var cards = laneData.map(function (l) {
      return '<article class="panel lane-card" data-lane="' + esc(l.name) + '" tabindex="0">' +
        laneTag(l.name) +
        '<h3>' + esc(l.name) + '</h3>' +
        '<div class="lane-stats">' +
        '<div><b>' + (l.board_rows != null ? l.board_rows : '—') + '</b><span>board rows</span></div>' +
        '<div><b>' + (l.farmable != null ? l.farmable : '—') + '</b><span>farmable</span></div>' +
        '<div><b>' + money(l.median_cost_usd) + '</b><span>median farm cost</span></div>' +
        '<div><b>' + (l.median_days != null ? l.median_days + ' days' : 'n/a') + '</b><span>median farm time</span></div>' +
        '<div><b>' + (l.median_net_per_hour_usd != null ? money(l.median_net_per_hour_usd) + '/hr' : 'n/a') + '</b><span>median net / hr</span></div>' +
        '<div><b>' + (l.median_net_per_hour_usd != null ? 'ranking signal' : 'n/a') + '</b><span>not expected earnings</span></div>' +
        '</div><p class="go">Show this lane\u2019s rows →</p></article>';
    }).join('');
    if (!cards) {
      cards = '<p class="muted">No lane summaries in this snapshot.</p>';
    }
    return '<div class="view-head"><h2>Farm lanes</h2>' +
      '<p>Farm plans are grouped by strategy. Each lane lists how many board rows it holds, ' +
      'how many are farmable, the median cost and time to farm, and the median net-per-hour ' +
      'verdict. Pick a lane to see its rows.</p></div>' +
      '<div class="lane-grid">' + cards + '</div>' +
      '<p class="panel footnote"><b>Farmable universe:</b> ' +
      (farmable != null ? farmable + ' protocols' : 'not listed') +
      ' across ' + laneData.length + ' lanes. Costs and times are medians over the lane\u2019s ' +
      'farmable rows; each protocol\u2019s own farm plan is on its detail page. ' +
      '<b>Median net / hr is a ranking signal, not expected earnings</b> — ' +
      (NPH.honesty ? esc(NPH.honesty) : 'the snapshot carries no airdrop-allocation share, so no payout is derivable.') + '</p>';
  }

  /* ---------- live tokens ---------- */
  function liveHtml() {
    var liveRows = (D.live || []).map(function (r) {
      return '<tr><td><b>' + esc(r.name) + '</b><br><span class="slug-chip">' + esc(r.slug) + '</span></td>' +
        '<td><span class="tag tag-cat">' + esc(r.category || '—') + '</span></td><td>' + chainList(r) + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num ' + dirCls(r.change_7d) + '">' + pct(r.change_7d) + '</td>' +
        '<td class="num"><b>' + money(r.mcap_usd) + '</b></td></tr>';
    }).join('') || '<tr><td colspan="6">No live-token rows in this snapshot.</td></tr>';
    return '<div class="view-head"><h2>Already trading — live tokens</h2>' +
      '<p>These ' + (D.live || []).length + ' protocols already have a token trading. The market cap ' +
      'below is the market\u2019s own number, not a model estimate — shown for comparison only, ' +
      'never ranked on the pre-token board.</p></div>' +
      '<section class="panel table-card"><table><caption>Live-token table — ' + (D.live || []).length + ' rows</caption>' +
      '<thead><tr><th>Protocol</th><th>Category</th><th>Chains</th>' +
      '<th class="num">TVL</th><th class="num">7d</th><th class="num">Market cap</th></tr></thead>' +
      '<tbody>' + liveRows + '</tbody></table></section>' +
      '<p class="panel footnote"><b>Kept apart.</b> A protocol moves from the pre-token board to ' +
      'this table the day its token starts trading — the two lists never mix.</p>';
  }

  /* ---------- detail ---------- */
  function verdictHtml(r) {
    var f = farmOf(r);
    if (f.net_per_hour_usd == null) return '<p class="muted">No net-per-hour verdict for this row.</p>';
    var oppRate = NPH.opportunity_rate_per_year != null ? (NPH.opportunity_rate_per_year * 100).toFixed(0) + '%/yr' : 'n/a';
    return '<div class="kv-row grand"><span>Net per hour</span><b>' + money2(f.net_per_hour_usd) + '</b></div>' +
      '<div class="kv-row"><span>Expected value (implied × odds)</span><b>' + moneyFull(f.expected_value_usd) + '</b></div>' +
      '<div class="kv-row"><span>Gross per hour</span><b>' + money2(f.gross_per_hour_usd) + '</b></div>' +
      '<div class="kv-row"><span>Costs per hour</span><b>' + money2(f.costs_per_hour_usd) + '</b></div>' +
      '<div class="kv-row"><span>Gross of capital cost, per hour</span><b>' + money2(f.gross_of_capital_cost_per_hour_usd) + '</b></div>' +
      '<div class="kv-row"><span>Capital in the position</span><b>' + moneyFull(f.capital_usd) + '</b></div>' +
      '<div class="kv-row"><span>Hold</span><b>' + (f.hold_days != null ? f.hold_days + ' days' : 'n/a') + '</b></div>' +
      '<div class="kv-row"><span>Total cost (deposit gas + weekly gas + opportunity)</span><b>' + money2(f.total_cost_usd) + '</b></div>' +
      '<div class="kv-row"><span>Deposit gas</span><b>' + money2(f.deposit_gas_usd) + '</b></div>' +
      '<div class="kv-row"><span>Weekly gas</span><b>' + money2(f.weekly_gas_usd) + '</b></div>' +
      '<div class="kv-row"><span>Opportunity cost (' + oppRate + ', assumption)</span><b>' + money2(f.opp_cost_usd) + '</b></div>' +
      '<p class="honesty" style="margin-top:12px"><b>Ranking signal, not earnings:</b> ' +
      (NPH.honesty ? esc(NPH.honesty) : 'no payout is derivable from this snapshot.') +
      (NPH.assumption ? ' ' + esc(NPH.assumption) : '') + '</p>';
  }
  function detailHtml(r) {
    var ok = r.integrity || {};
    var rm = r.model || {};
    var modelImp = num(rm.model_implied);
    var peerImp = num(rm.peer_implied);
    var peerMult = num(rm.peer_median_multiple);
    var ownMult = num(r.implied_value_usd) != null && num(r.tvl_usd)
      ? num(r.implied_value_usd) / num(r.tvl_usd) : null;
    var checks = [
      ['records_no_token', 'Records no token'],
      ['not_wrapped', 'Not a wrapped / staked / bridged product'],
      ['category_ok', 'Category passes the watchlist rule'],
      ['name_ok', 'Name passes the watchlist rule']
    ];
    var strip = checks.map(function (pair) {
      var good = !!ok[pair[0]];
      return '<li><span class="tick ' + (good ? 'yes' : 'no') + '">' + (good ? '✓' : '✗') +
        '</span><span>' + pair[1] + ' — <b>' + (good ? 'pass' : 'fail') + '</b></span></li>';
    }).join('');
    var peers = (r.peers || []).map(function (p) {
      return '<div class="kv-row"><span>' + esc(p.name) + ' <span class="slug-chip">' + esc(p.slug) + '</span>' +
        (p.same_category ? ' · same category' : '') + '</span><b>' +
        (p.mcap_tvl != null ? p.mcap_tvl.toFixed(2) + '×' : 'n/a') + ' · ' + money(p.tvl_usd) + '</b></div>';
    }).join('') || '<p class="muted">No priced peers listed.</p>';
    /* odds-vs-peers strip: this row's implied multiple against peers' mcap/TVL */
    var bars = [];
    var maxMult = ownMult || 0;
    (r.peers || []).forEach(function (p) { if (num(p.mcap_tvl) > maxMult) maxMult = num(p.mcap_tvl); });
    if (ownMult != null) {
      bars.push({ name: r.name + ' (this row)', v: ownMult, mine: true });
    }
    (r.peers || []).forEach(function (p) {
      if (num(p.mcap_tvl) != null) bars.push({ name: p.name, v: num(p.mcap_tvl), mine: false });
    });
    var barHtml = bars.length && maxMult > 0 ? bars.map(function (b) {
      var w = Math.max(2, Math.round(b.v / maxMult * 100));
      return '<div class="bar-row"><span class="bar-name">' + esc(b.name) + '</span>' +
        '<span class="bar-track"><span class="bar-fill' + (b.mine ? ' this' : '') +
        '" style="display:block;width:' + w + '%"></span></span>' +
        '<span class="bar-val">' + b.v.toFixed(2) + '×</span></div>';
    }).join('') : '<p class="muted">No peer multiples to chart.</p>';
    var rec = r.odds_record || {};
    var steps = (r.farm_steps || []).map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');
    var growthPct = num(rm.growth_pct) != null ? rm.growth_pct : r.change_7d;
    return '<a class="back-link" href="#/">← Back to the board</a>' +
      '<div class="detail"><h2>' + esc(r.name) + '</h2>' +
      '<p class="sub">Rank #' + (r.rank != null ? r.rank : '—') + ' · ' +
      '<span class="tag tag-cat">' + esc(r.category || '—') + '</span> ' + laneTag(r.lane) +
      ' · ' + esc(chainList(r)) + ' · listed ' + esc(r.listed_at || 'unknown') +
      ' · age ' + ageLabel(r.age_days) + ' · integrity ' + (ok.passed ? 'pass' : 'fail') + '</p>' +
      '<div class="detail-grid"><section class="panel"><h3>Value breakdown</h3>' +
      '<div class="kv-row"><span>TVL</span><b>' + moneyFull(r.tvl_usd) + '</b></div>' +
      '<div class="kv-row"><span>Model-implied (TVL × fitted multiple)</span><b>' + moneyFull(modelImp) + '</b></div>' +
      '<div class="kv-row"><span>Peer-implied (median peer ' + (peerMult != null ? peerMult.toFixed(4) + '×' : 'n/a') + ')</span><b>' + moneyFull(peerImp) + '</b></div>' +
      '<div class="kv-row"><span>Blend</span><b>' +
        (M.peer_weight != null ? ((1 - M.peer_weight) * 100).toFixed(0) + '% model · ' + (M.peer_weight * 100).toFixed(0) + '% peer, in log space' : 'model + peer, in log space') + '</b></div>' +
      '<div class="kv-row grand"><span>Final implied value</span><b>' + moneyFull(r.implied_value_usd) + '</b></div>' +
      '<div class="kv-row"><span>Implied vs peer-implied</span><b>' +
        (modelImp != null && peerImp != null && peerImp > 0
          ? 'model ' + (modelImp / peerImp).toFixed(2) + '× peer' : 'n/a') + '</b></div>' +
      '<div class="kv-row"><span>Growth, 7d ' + pct(growthPct) + ' (context only)</span><b>×' +
        (rm.growth_multiplier != null ? Number(rm.growth_multiplier).toFixed(3) : '1.000') + '</b></div>' +
      '<div class="kv-row"><span>Age, ' + ageLabel(rm.age_days != null ? rm.age_days : r.age_days) + ' (context only)</span><b>×' +
        (rm.maturity_multiplier != null ? Number(rm.maturity_multiplier).toFixed(3) : '1.000') + '</b></div>' +
      '<div class="kv-row"><span>Base multiple in the model</span><b>' +
        (rm.base_multiple != null ? rm.base_multiple + '×' : 'n/a') + '</b></div>' +
      '<p class="term-line">Growth and age are shown as context: unless a term lowers the ' +
      'held-out error in both directions it stays out of the formula, so their multipliers ' +
      'here are the fitted (usually ×1.000) values, not an adjustment.</p>' +
      '</section><section class="panel"><h3>Token odds</h3>' +
      '<div class="kv-row"><span>Odds this protocol launches a token</span><b>' + oddsPct(r.odds) + '</b></div>' +
      '<div class="kv-row"><span>Base rate — peers\u2019 actual record</span><b>' +
        (rec.rate != null ? oddsPct(rec.rate) + ' (' + (rec.launched != null ? rec.launched : '—') +
          ' launched of ' + (rec.total != null ? rec.total : '—') + ' similar priced protocols)' : 'n/a') + '</b></div>' +
      (M.odds_method ? '<p class="term-line"><b>Method:</b> ' + esc(M.odds_method) +
        (M.odds_bands ? ' Bands: ' + esc(M.odds_bands) + '.' : '') + '</p>' : '') +
      '<h3 style="margin-top:16px">Implied multiple vs peers</h3>' +
      '<div class="bars">' + barHtml + '</div>' +
      '<p class="term-line">Bars are mcap/TVL multiples: this row\u2019s implied multiple in ' +
      'green, each priced peer\u2019s actual multiple in blue. A row far above its peers is ' +
      'priced on TVL scale alone; a row far below them is the peer anchor pulling it up.</p>' +
      '</section></div>' +
      '<div class="detail-grid"><section class="panel"><h3>Net-per-hour farm verdict</h3>' + verdictHtml(r) +
      '</section><section class="panel"><h3>Integrity strip</h3><ul class="check-list">' + strip + '</ul>' +
      '<p class="term-line" style="margin-top:12px">Overall: <b>' + (ok.passed ? 'passed' : 'failed') + '</b>. ' +
      '“Records no token” means the snapshot carries no token for this protocol — it is not ' +
      'proof none exists. Every row on the board passes all four checks.</p>' +
      '</section></div>' +
      '<div class="detail-grid"><section class="panel"><h3>Nearest priced peers</h3>' + peers +
      '<p class="term-line">Peer median multiple ' + (peerMult != null ? peerMult.toFixed(4) + '×' : 'n/a') +
      ' across ' + (r.peers || []).length + ' peers — same category first, then closest log-TVL. ' +
      'The peer anchor is ' + (M.peer_weight != null ? (M.peer_weight * 100).toFixed(0) + '%' : 'a small share') +
      ' of the blend; the model is the rest.</p></section>' +
      '<section class="panel"><h3>Farm plan — ' + (r.farm_steps || []).length + ' steps · ' + esc(r.lane || 'no lane') + '</h3>' +
      (steps ? '<ol class="farm-list">' + steps + '</ol>' : '<p class="muted">No farm steps in this snapshot.</p>') +
      '<p class="term-line">Each step lists what to do, what it costs and how long it takes. ' +
      'Costs are the protocol\u2019s own figures from the snapshot, not a generic template.</p></section></div>' +
      '<p class="panel footnote"><b>Model estimate, not a forecast.</b> The implied value above is ' +
      'fitted from TVL plus a small peer anchor' +
      (FIT.residual_sd != null ? ', with a residual SD of ' + Number(FIT.residual_sd).toFixed(2) + ' log points' : '') +
      '. It is not a prediction of any launch price, and it says nothing about whether or when ' +
      'a token is issued.</p></div>';
  }

  /* ---------- routing + wiring ---------- */
  function render() {
    var h = window.location.hash.replace(/^#\/?/, '');
    var parts = h.split('/');
    if (parts[0] === 'detail' && parts[1]) {
      var slug = decodeURIComponent(parts[1]);
      var row = null;
      D.rows.forEach(function (r) { if (r.slug === slug) row = r; });
      markNav('board');
      app.innerHTML = row ? detailHtml(row) :
        '<div class="panel warn">No board row for slug “' + esc(slug) + '”.</div>' +
        '<p><a class="back-link" href="#/">← Back to the board</a></p>';
      window.scrollTo(0, 0);
      return;
    }
    if (parts[0] === 'lanes') {
      markNav('lanes');
      app.innerHTML = lanesHtml();
      window.scrollTo(0, 0);
      return;
    }
    if (parts[0] === 'live') {
      markNav('live');
      app.innerHTML = liveHtml();
      window.scrollTo(0, 0);
      return;
    }
    if (parts[0] === 'method') {
      markNav('method');
      app.innerHTML = methodPanel() +
        '<p><a class="back-link" href="#/">← Back to the board</a></p>';
      window.scrollTo(0, 0);
      return;
    }
    if (parts[0] === 'filter' && parts[1] != null) {
      state.q = decodeURIComponent(parts.slice(1).join('/'));
    }
    markNav('board');
    app.innerHTML = boardHtml();
    var q = document.getElementById('q');
    if (q) q.addEventListener('input', function () { state.q = q.value; refreshRows(); });
    var cat = document.getElementById('cat');
    if (cat) cat.addEventListener('change', function () { state.cat = cat.value; refreshRows(); });
    var lane = document.getElementById('lane');
    if (lane) lane.addEventListener('change', function () { state.lane = lane.value; refreshRows(); });
    var sort = document.getElementById('sort');
    if (sort) sort.addEventListener('change', function () { state.sort = sort.value; refreshRows(); });
    var watch = document.getElementById('watch');
    if (watch) watch.addEventListener('change', function () { state.watch = watch.checked; refreshRows(); });
  }

  app.addEventListener('click', function (e) {
    var t = e.target;
    if (t && t.getAttribute && t.getAttribute('data-act') === 'clear') {
      state.q = ''; state.cat = 'all'; state.lane = 'all'; state.watch = false; state.sort = 'rank';
      render();
      return;
    }
    var card = t && t.closest ? t.closest('.lane-card[data-lane]') : null;
    if (card) {
      state.lane = card.getAttribute('data-lane');
      state.cat = 'all'; state.watch = false; state.q = '';
      window.location.hash = '#/';
      render();
      return;
    }
    var tr = t && t.closest ? t.closest('tr[data-slug]') : null;
    if (tr) window.location.hash = '#/detail/' + encodeURIComponent(tr.getAttribute('data-slug'));
  });
  app.addEventListener('keydown', function (e) {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches) {
      if (e.target.matches('tr[data-slug]')) {
        e.preventDefault();
        window.location.hash = '#/detail/' + encodeURIComponent(e.target.getAttribute('data-slug'));
      } else if (e.target.matches('.lane-card[data-lane]')) {
        e.preventDefault();
        state.lane = e.target.getAttribute('data-lane');
        state.cat = 'all'; state.watch = false; state.q = '';
        window.location.hash = '#/';
        render();
      }
    }
  });
  window.addEventListener('hashchange', render);
  render();
})();
