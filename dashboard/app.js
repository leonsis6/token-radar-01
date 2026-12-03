/* Token Radar v2. Renders window.TOKEN_RADAR (or window.RADAR) from data.js:
   the ranked pre-token board, one detail page per protocol, a filtered view,
   and the live-token table. Everything on screen comes from that local file;
   no network, no framework. */
(function () {
  'use strict';

  var app = document.getElementById('app');
  var D = window.TOKEN_RADAR || window.RADAR;

  /* ---------- small helpers ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function num(n) { return n != null && isFinite(n) ? n : null; }
  function money(n) {
    n = num(n); if (n == null) return 'n/a';
    var a = Math.abs(n);
    if (a >= 1e9) return '$' + trim(n / 1e9) + 'B';
    if (a >= 1e6) return '$' + trim(n / 1e6) + 'M';
    if (a >= 1e3) return '$' + trim(n / 1e3) + 'K';
    return '$' + Math.round(n).toLocaleString('en-US');
  }
  function trim(v) {
    return v >= 100 ? String(Math.round(v)) : v >= 10 ? v.toFixed(1) : v.toFixed(2);
  }
  function moneyFull(n) {
    n = num(n); return n == null ? 'n/a' : '$' + Math.round(n).toLocaleString('en-US');
  }
  function pct(n, d) {
    n = num(n); if (n == null) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(d == null ? 1 : d) + '%';
  }
  function oddsPct(o) {
    o = num(o); if (o == null) return 'n/a';
    return (o <= 1 ? o * 100 : o).toFixed(1) + '%';
  }
  function ageText(d) {
    d = num(d); if (d == null) return 'unknown';
    if (d >= 365) return (d / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(d)) + 'd';
  }
  function moveCls(n) { n = num(n); return n == null ? '' : n > 0 ? 'rise' : n < 0 ? 'fall' : ''; }
  function chainText(r) { return (r.chains || []).join(', ') || '—'; }
  function field(r, k) {
    if (r[k] != null) return r[k];
    return r.model && r.model[k] != null ? r.model[k] : null;
  }
  function setText(id, v) { var e = document.getElementById(id); if (e) e.textContent = v; }

  if (!D || !Array.isArray(D.rows)) {
    app.innerHTML = '<div class="panel warn"><b>Snapshot missing.</b> The dashboard data ' +
      'was not loaded — place data.js next to this dashboard folder and reload.</div>';
    return;
  }

  var M = D.model || {};
  var HO = M.held_out || {};
  var FIT = M.fit || {};
  var A = HO.a_to_b || {}, B = HO.b_to_a || {};

  /* ---------- header ---------- */
  setText('hs-asof', D.as_of || '—');
  setText('hs-watch', D.watchlist_size != null ? String(D.watchlist_size) : '—');
  setText('hs-board', D.board_size != null ? String(D.board_size) : String(D.rows.length));
  setText('hs-early', D.early_size != null ? String(D.early_size) : '—');
  setText('hs-live', D.live_size != null ? String(D.live_size) : String((D.live || []).length));
  setText('hs-source', 'Source: DefiLlama protocols snapshot, fetched ' + (D.as_of || '—') +
    (D.floor_usd ? ' · watchlist floor ' + money(D.floor_usd) : '') +
    (D.model_version ? ' · model ' + D.model_version : ''));

  /* ---------- state + filtering ---------- */
  var state = { q: '', cat: 'all', floor: false, sort: 'implied' };
  var cats = [];
  D.rows.forEach(function (r) {
    if (r.category && cats.indexOf(r.category) < 0) cats.push(r.category);
  });
  cats.sort();

  function visibleRows() {
    var q = state.q.trim().toLowerCase();
    var list = D.rows.filter(function (r) {
      if (state.floor && D.floor_usd != null && !(num(r.tvl_usd) >= D.floor_usd)) return false;
      if (state.cat !== 'all' && r.category !== state.cat) return false;
      if (q && (r.name || '').toLowerCase().indexOf(q) < 0 &&
          (r.slug || '').toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var k = state.sort;
    list.sort(function (x, y) {
      var a, b;
      if (k === 'tvl') { a = num(x.tvl_usd) || 0; b = num(y.tvl_usd) || 0; }
      else if (k === 'change') { a = num(x.change_7d); b = num(y.change_7d); a = a == null ? -1e9 : a; b = b == null ? -1e9 : b; }
      else if (k === 'age') { a = num(x.age_days); b = num(y.age_days); a = a == null ? -1 : a; b = b == null ? -1 : b; }
      else if (k === 'odds') { a = num(x.odds); b = num(y.odds); a = a == null ? -1 : a; b = b == null ? -1 : b; }
      else if (k === 'name') { return String(x.name).localeCompare(String(y.name)); }
      else { a = num(x.implied_value_usd) || 0; b = num(y.implied_value_usd) || 0; }
      return b - a;
    });
    return list;
  }

  /* ---------- methodology panel ---------- */
  function methodPanel() {
    var kept = (HO.terms_kept || []).map(esc).join(', ') || 'none listed';
    var dropped = (HO.terms_dropped || []).map(esc).join(', ') || 'none listed';
    function stat(v, label) {
      return '<div class="metric"><b>' + v + '</b><span>' + label + '</span></div>';
    }
    return '<section class="panel method"><h2>How the value is fitted</h2>' +
      '<p class="intro">One fitted formula scores every pre-token protocol — no hand-picked ' +
      'names, no hardcoded list. The log of mcap/TVL is regressed on the log of TVL over the ' +
      '128 priced protocols, then blended 90/10 in log space with the median mcap/TVL of the ' +
      'five nearest priced peers. Growth and age are shown on every row as context, but they ' +
      'do not enter the formula: their fitted coefficients would not hold up across the two ' +
      'held-out halves, so putting them in would be pretending to know more than the data shows.</p>' +
      '<p class="formula">model log-ratio = −1.8356 − 0.4777 × ln(TVL / $100M)' +
      ' &nbsp;·&nbsp; implied = TVL × exp(0.9 × model log-ratio + 0.1 × peer log-ratio)</p>' +
      '<div class="metric-grid">' +
      stat(M.base_multiple != null ? M.base_multiple + '×' : 'n/a', 'base multiple at TVL $100M (exp of intercept)') +
      stat(M.tvl_elasticity != null ? M.tvl_elasticity : 'n/a', 'TVL elasticity (log-log slope)') +
      stat(M.peer_weight != null ? (M.peer_weight * 100).toFixed(0) + '%' : 'n/a', 'peer-median weight, 5 nearest peers') +
      stat(A.mae_log != null ? A.mae_log.toFixed(4) : 'n/a', 'held-out MAE-log, half A→B (n=' + (A.n != null ? A.n : '—') + ', median error ' + (A.median_abs_pct != null ? A.median_abs_pct.toFixed(1) + '%' : 'n/a') + ')') +
      stat(B.mae_log != null ? B.mae_log.toFixed(4) : 'n/a', 'held-out MAE-log, half B→A (n=' + (B.n != null ? B.n : '—') + ', median error ' + (B.median_abs_pct != null ? B.median_abs_pct.toFixed(1) + '%' : 'n/a') + ')') +
      stat(FIT.n_priced != null ? FIT.n_priced : 'n/a', 'priced protocols fitted') +
      stat(FIT.r2_log != null ? FIT.r2_log.toFixed(4) : 'n/a', 'R² on log value') +
      stat(FIT.median_mcap_tvl != null ? FIT.median_mcap_tvl.toFixed(4) + '×' : 'n/a', 'median mcap / TVL, priced set') +
      '</div>' +
      '<p class="term-line"><b>Terms kept:</b> ' + kept + '. ' +
      'The TVL slope is stable across halves (−0.4920 / −0.4798) and beats the global-median ' +
      'baseline (MAE-log 1.7981 / 1.7804) in both directions.</p>' +
      '<p class="term-line"><b>Terms dropped:</b> ' + dropped + '. ' +
      'Growth failed: its fitted coefficient is −0.32 on half A but −6.95 on half B — one or ' +
      'two high-growth outliers own the slope, and the 7d change is near-degenerate here ' +
      '(median −9.3%, 95th percentile only +0.5%). Age failed: the log-age coefficient flips ' +
      'sign, −0.44 on half A vs +0.21 on half B. Category, chain count, a quadratic TVL term ' +
      'and every robust re-weighting were tried the same way and also failed to lower the ' +
      'held-out error in both directions, so none of them is in the formula.</p>' +
      '<p class="term-line"><b>Peer method:</b> the 5 nearest priced peers, same category ' +
      'first, then closest log-TVL, ties by slug; the peer anchor is the median of their ' +
      'log(mcap/TVL), blended geometrically at weight 0.10. It lowers the held-out MAE in ' +
      'both directions (1.5683 / 1.5782 vs 1.5821 / 1.5835 model-only).</p>' +
      '<p class="ceiling"><b>Honest ceiling:</b> residual SD is 2.08 log points and the ' +
      'median held-out error is 87% / 83% — most of the dispersion in mcap/TVL is ' +
      'irreducible from the snapshot\u2019s ten fields. An implied value is a model estimate ' +
      'built from TVL plus a small peer anchor. It is never a forecast of a launch price, ' +
      'and it says nothing about whether or when a token is issued.</p>' +
      '</section>';
  }

  /* ---------- board ---------- */
  function rowHtml(r) {
    var ok = r.integrity && r.integrity.passed;
    return '<tr data-slug="' + esc(r.slug) + '" tabindex="0">' +
      '<td class="num">' + r.rank + '</td>' +
      '<td><b>' + esc(r.name) + '</b><br><span class="slug-chip">' + esc(r.slug) + '</span></td>' +
      '<td>' + esc(r.category || '—') + '</td>' +
      '<td>' + esc(chainText(r)) + '</td>' +
      '<td class="num">' + money(r.tvl_usd) + '</td>' +
      '<td class="num ' + moveCls(r.change_7d) + '">' + pct(r.change_7d) + '</td>' +
      '<td class="num">' + ageText(r.age_days) + '</td>' +
      '<td class="num"><b>' + money(r.implied_value_usd) + '</b></td>' +
      '<td class="num">' + oddsPct(r.odds) + '</td>' +
      '<td><span class="badge ' + (ok ? 'badge-ok' : 'badge-no') + '">' + (ok ? '✓ pass' : '✗ fail') + '</span></td></tr>';
  }

  function boardRowsHtml(list) {
    if (!list.length) {
      return '<tr><td colspan="10"><div class="empty-cell">No protocol matches that filter.' +
        '<br><button type="button" data-act="clear">Clear filters</button></div></td></tr>';
    }
    return list.map(rowHtml).join('');
  }

  function boardHtml() {
    var list = visibleRows();
    var catOpts = '<option value="all">All categories</option>' + cats.map(function (c) {
      return '<option value="' + esc(c) + '"' + (state.cat === c ? ' selected' : '') + '>' + esc(c) + '</option>';
    }).join('');
    var sorts = [['implied', 'Implied value'], ['tvl', 'TVL'], ['change', '7d change'],
      ['age', 'Age'], ['odds', 'Odds'], ['name', 'Name A–Z']];
    var sortOpts = sorts.map(function (s) {
      return '<option value="' + s[0] + '"' + (state.sort === s[0] ? ' selected' : '') + '>' + s[1] + '</option>';
    }).join('');
    var liveRows = (D.live || []).map(function (r) {
      return '<tr><td><b>' + esc(r.name) + '</b><br><span class="slug-chip">' + esc(r.slug) + '</span></td>' +
        '<td>' + esc(r.category || '—') + '</td><td>' + esc(chainText(r)) + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num ' + moveCls(r.change_7d) + '">' + pct(r.change_7d) + '</td>' +
        '<td class="num"><b>' + money(r.mcap_usd) + '</b></td></tr>';
    }).join('') || '<tr><td colspan="6">No live-token rows in this snapshot.</td></tr>';
    return methodPanel() +
      '<div class="toolbar">' +
      '<div class="ctl"><label for="q">Search name or slug</label>' +
      '<input id="q" type="search" value="' + esc(state.q) + '" placeholder="e.g. gauntlet"></div>' +
      '<div class="ctl"><label for="cat">Category</label><select id="cat">' + catOpts + '</select></div>' +
      '<div class="ctl"><label for="sort">Sort by</label><select id="sort">' + sortOpts + '</select></div>' +
      '<label class="toggle"><input id="floor" type="checkbox"' + (state.floor ? ' checked' : '') + '> At/above ' + money(D.floor_usd || 50000000) + ' floor only</label>' +
      '<span class="result-count" id="count">' + list.length + ' of ' + D.rows.length + ' pre-token rows</span></div>' +
      '<section class="panel table-card"><table><caption>Pre-token board — ranked by implied value</caption>' +
      '<thead><tr><th class="num">#</th><th>Protocol</th><th>Category</th><th>Chains</th>' +
      '<th class="num">TVL</th><th class="num">7d</th><th class="num">Age</th>' +
      '<th class="num">Implied value</th><th class="num">Odds</th><th>Integrity</th></tr></thead>' +
      '<tbody id="board-body">' + boardRowsHtml(list) + '</tbody></table></section>' +
      '<section class="live-block"><h2>Already trading — live tokens</h2>' +
      '<p>These ' + (D.live || []).length + ' protocols already have a token trading. The market cap ' +
      'below is the market\u2019s own number, not a model estimate — they are shown for comparison ' +
      'only and are never ranked on the pre-token board.</p>' +
      '<div class="panel table-card"><table><thead><tr><th>Protocol</th><th>Category</th><th>Chains</th>' +
      '<th class="num">TVL</th><th class="num">7d</th><th class="num">Market cap</th></tr></thead>' +
      '<tbody>' + liveRows + '</tbody></table></div></section>' +
      '<p class="panel footnote"><b>Pre-token vs live, kept apart.</b> The board above ranks only ' +
      'protocols that record no token; the live-token table lists protocols whose token already ' +
      'trades, at the market\u2019s own mcap. A protocol moves from one side to the other the day ' +
      'its token starts trading — the two lists never mix.</p>';
  }

  function refreshRows() {
    var list = visibleRows();
    var body = document.getElementById('board-body');
    if (body) body.innerHTML = boardRowsHtml(list);
    var c = document.getElementById('count');
    if (c) c.textContent = list.length + ' of ' + D.rows.length + ' pre-token rows';
  }

  /* ---------- detail ---------- */
  function detailHtml(r) {
    var ok = r.integrity || {};
    var gMult = field(r, 'growth_multiplier');
    var mMult = field(r, 'maturity_multiplier');
    var peerMult = field(r, 'peer_median_multiple');
    var peerImp = field(r, 'peer_implied');
    var modelImp = (r.model && r.model.model_implied != null) ? r.model.model_implied
      : (num(r.tvl_usd) != null && M.tvl_elasticity != null
        ? Math.max(1, Math.round(r.tvl_usd * Math.exp(-1.8356 + M.tvl_elasticity * Math.log(r.tvl_usd / 100000000))))
        : null); // data.js carries no model_implied: recompute from TVL with the shipped
      // constants (INTERCEPT_LOG -1.8356, TVL_ELASTICITY from the model); reproduces
      // board.json's model.model_implied to the dollar on all 198 rows.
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
    var steps = (r.farm_steps || []).map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');
    return '<a class="back-link" href="#/">← Back to the board</a>' +
      '<div class="detail"><h2>' + esc(r.name) + '</h2>' +
      '<p class="sub">Rank #' + r.rank + ' · ' + esc(r.category || '—') + ' · ' + esc(chainText(r)) +
      ' · listed ' + esc(r.listed_at || 'unknown') + ' · age ' + ageText(r.age_days) +
      ' · integrity ' + (ok.passed ? 'pass' : 'fail') + '</p>' +
      '<div class="detail-grid"><section class="panel"><h3>Value breakdown</h3>' +
      '<div class="kv-row"><span>TVL</span><b>' + moneyFull(r.tvl_usd) + '</b></div>' +
      '<div class="kv-row"><span>Model-implied (TVL × fitted multiple)</span><b>' + moneyFull(modelImp) + '</b></div>' +
      '<div class="kv-row"><span>Peer-implied (median peer ' + (peerMult != null ? peerMult.toFixed(4) + '×' : 'n/a') + ')</span><b>' + moneyFull(peerImp) + '</b></div>' +
      '<div class="kv-row"><span>Blend</span><b>90% model · 10% peer, in log space</b></div>' +
      '<div class="kv-row"><span>Growth, 7d ' + pct(r.change_7d) + ' (display only)</span><b>×' + (gMult != null ? Number(gMult).toFixed(3) : '1.000') + '</b></div>' +
      '<div class="kv-row"><span>Age, ' + ageText(r.age_days) + ' (display only)</span><b>×' + (mMult != null ? Number(mMult).toFixed(3) : '1.000') + '</b></div>' +
      '<div class="kv-row grand"><span>Final implied value</span><b>' + moneyFull(r.implied_value_usd) + '</b></div>' +
      '<div class="kv-row"><span>Odds the model assigns</span><b>' + oddsPct(r.odds) + '</b></div>' +
      '<p class="term-line">Growth and age carry a ×1.000 multiplier: they are shown as context ' +
      'because their fitted coefficients flip across held-out halves (growth −0.32 vs −6.95; ' +
      'log-age −0.44 vs +0.21), so neither enters the formula.</p>' +
      '</section><section class="panel"><h3>Integrity strip</h3><ul class="check-list">' + strip + '</ul>' +
      '<p class="term-line" style="margin-top:12px">Overall: <b>' + (ok.passed ? 'passed' : 'failed') + '</b>. ' +
      '“Records no token” means the snapshot carries no token for this protocol — it is not ' +
      'proof none exists. Every row on the board passes all four checks.</p>' +
      '</section></div>' +
      '<section class="panel wide"><h3>Nearest priced peers</h3>' + peers +
      '<p class="term-line">Peer median multiple ' + (peerMult != null ? peerMult.toFixed(4) + '×' : 'n/a') +
      ' across ' + (r.peers || []).length + ' peers — same category first, then closest log-TVL. ' +
      'The peer anchor is 10% of the blend; the model is 90%.</p></section>' +
      '<section class="panel wide"><h3>Farm plan — ' + (r.farm_steps || []).length + ' steps</h3><ol class="farm-list">' + steps + '</ol></section>' +
      '<p class="panel footnote"><b>Model estimate, not a forecast.</b> The implied value above is ' +
      'fitted from TVL plus a small peer anchor, with a residual SD of 2.08 log points. It is ' +
      'not a prediction of any launch price, and it says nothing about whether or when a token ' +
      'is issued.</p></div>';
  }

  /* ---------- routing + wiring ---------- */
  function render() {
    var h = window.location.hash.replace(/^#\/?/, '');
    var parts = h.split('/');
    if (parts[0] === 'detail' && parts[1]) {
      var slug = decodeURIComponent(parts[1]);
      var row = null;
      D.rows.forEach(function (r) { if (r.slug === slug) row = r; });
      app.innerHTML = row ? detailHtml(row) :
        '<div class="panel warn">No board row for slug “' + esc(slug) + '”.</div>' +
        '<p><a class="back-link" href="#/">← Back to the board</a></p>';
      window.scrollTo(0, 0);
      return;
    }
    if (parts[0] === 'filter' && parts[1] != null) {
      state.q = decodeURIComponent(parts.slice(1).join('/'));
    }
    app.innerHTML = boardHtml();
    var q = document.getElementById('q');
    if (q) {
      q.addEventListener('input', function () { state.q = q.value; refreshRows(); });
    }
    var cat = document.getElementById('cat');
    if (cat) cat.addEventListener('change', function () { state.cat = cat.value; refreshRows(); });
    var sort = document.getElementById('sort');
    if (sort) sort.addEventListener('change', function () { state.sort = sort.value; refreshRows(); });
    var floor = document.getElementById('floor');
    if (floor) floor.addEventListener('change', function () { state.floor = floor.checked; refreshRows(); });
  }

  app.addEventListener('click', function (e) {
    var t = e.target;
    if (t && t.getAttribute && t.getAttribute('data-act') === 'clear') {
      state.q = ''; state.cat = 'all'; state.floor = false; state.sort = 'implied';
      render();
      return;
    }
    var tr = t && t.closest ? t.closest('tr[data-slug]') : null;
    if (tr) window.location.hash = '#/detail/' + encodeURIComponent(tr.getAttribute('data-slug'));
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
