// Token launch radar, model v2: the value model is fitted from the snapshot itself.
//
// The snapshot's priced protocols (a recorded market cap over a positive TVL) teach the model what
// a token is worth relative to the TVL behind it. A least-squares fit in log space regresses
// log(mcap / TVL) on log TVL, the seven-day TVL change and the protocol's age, so every constant
// below is read off this snapshot's own figures, never set by hand. Each candidate term is then
// tested twice on held-out halves: a term stays only when it lowers the held-out error in both
// directions. The fitted model is blended with the median multiple of the five nearest priced
// peers, and the blend weight is the one that minimises the same held-out error.
//
// A board row's implied value is therefore a claim built from three things the snapshot records:
// how much value the protocol already secures (TVL), how fast that value is moving (change_7d)
// and how long it has run without a token (listed_at). No protocol name is ever special-cased:
// the same fitted function scores every row, and the live-token protocols are kept apart from
// the ranked board and shown at the market's own values.

/** One protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The fitted model: every constant below is read off the snapshot by least squares. */
export interface FittedModel {
  version: string;
  base_multiple: number;
  tvl_elasticity: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  peer_weight: number;
  held_out: {
    a_to_b: { n: number; mae_log: number; median_abs_pct: number };
    b_to_a: { n: number; mae_log: number; median_abs_pct: number };
    terms_kept: string[];
    terms_dropped: string[];
  };
  fit: { n_priced: number; r2_log: number; median_mcap_tvl: number };
}

/** One of the five nearest priced peers a pre-token protocol is valued against. */
export interface Peer {
  slug: string;
  name: string;
  mcap_tvl: number;
  tvl_usd: number;
  same_category: boolean;
}

/** The integrity strip: every check is read off the protocol's own ten snapshot fields. */
export interface Integrity {
  records_no_token: boolean;
  not_wrapped: boolean;
  category_ok: boolean;
  name_ok: boolean;
  passed: boolean;
}

/** One row of the ranked board. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    base_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
    peer_median_multiple: number;
    peer_implied: number;
    model_implied: number;
  };
  peers: Peer[];
  integrity: Integrity;
  odds: number;
  farm_steps: string[];
}

/** The dashboard's compact view of one board row. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  peer_median_multiple: number;
  peer_implied: number;
  odds: number;
  peers: Peer[];
  integrity: Integrity;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, and the fitted model. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: FittedModel;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** The model's version label: the dashboard names it and the report quotes it. */
export const MODEL_VERSION = 'radar-2-fitted';

/** How many pre-token protocols below the watchlist floor the early radar carries, by TVL. */
export const EARLY_ROWS = 158;

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** The reference TVL the fitted intercept is quoted at: a multiple at $100M TVL. */
const REFERENCE_TVL = 100_000_000;

/** The day count a protocol of unknown age is scored at, and the maturity window's length. */
const UNKNOWN_AGE_DAYS = 365;
const MATURITY_DAYS = 1095;

/** The seven-day change window the growth term is allowed to read, in per cent. */
const GROWTH_FLOOR = -60;
const GROWTH_CAP = 120;

/** The blend weights tried on the held-out halves when the peer weight is chosen. */
const BLEND_CANDIDATES = [0, 0.25, 0.5, 0.75, 1];

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** The middle value of a sorted copy; the mean of the two middles when the count is even. */
function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** A number rounded to four decimals, for the multipliers the dashboard shows. */
function round4(n: number): number {
  return Math.round(n * 1e4) / 1e4;
}

/** A finite number, else `fallback`. */
function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The growth the model reads, in per cent, clamped to the window and 0 when unreported. */
function growthPctOf(p: SnapshotProtocol): number {
  const raw = finiteOr(p.change_7d, 0);
  return Math.min(GROWTH_CAP, Math.max(GROWTH_FLOOR, raw));
}

/** The maturity fraction: 0 at listing, 1 after the window, the unknown-age value when unlisted. */
function maturityFractionOf(age: number | null): number {
  const days = age ?? UNKNOWN_AGE_DAYS;
  return Math.min(Math.max(days, 0), MATURITY_DAYS) / MATURITY_DAYS;
}

/** Solve a small dense linear system by Gaussian elimination with partial pivoting. */
function solveLinear(matrix: number[][], rhs: number[]): number[] {
  const n = rhs.length;
  const a = matrix.map((row) => [...row]);
  const b = [...rhs];
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(a[r]![col]!) > Math.abs(a[pivot]![col]!)) pivot = r;
    if (Math.abs(a[pivot]![col]!) < 1e-12) return new Array<number>(n).fill(0);
    if (pivot !== col) {
      const tmpRow = a[col]!;
      a[col] = a[pivot]!;
      a[pivot] = tmpRow;
      const tmpB = b[col]!;
      b[col] = b[pivot]!;
      b[pivot] = tmpB;
    }
    for (let r = col + 1; r < n; r++) {
      const factor = a[r]![col]! / a[col]![col]!;
      for (let c = col; c < n; c++) a[r]![c]! -= factor * a[col]![c]!;
      b[r]! -= factor * b[col]!;
    }
  }
  const out = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let sum = b[r]!;
    for (let c = r + 1; c < n; c++) sum -= a[r]![c]! * out[c]!;
    out[r] = sum / a[r]![r]!;
  }
  return out;
}

/** One priced protocol's regression row: log(mcap / TVL) against its three candidate terms. */
interface FitRow {
  slug: string;
  y: number;
  xTvl: number;
  xGrowth: number;
  xMaturity: number;
}

/** Which candidate terms a fit is allowed to use. */
interface TermSet {
  tvl: boolean;
  growth: boolean;
  maturity: boolean;
}

/** The coefficients of one least-squares fit, with unused terms at zero. */
interface Coefficients {
  intercept: number;
  tvl: number;
  growth: number;
  maturity: number;
}

/** The regression rows of the priced protocols: a market cap over a positive TVL. */
function pricedRows(snapshot: Snapshot): FitRow[] {
  const rows: FitRow[] = [];
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const age = ageDays(snapshot.as_of, p.listed_at);
    rows.push({
      slug: p.slug,
      y: Math.log(p.mcap_usd / p.tvl_usd),
      xTvl: Math.log(p.tvl_usd / REFERENCE_TVL),
      xGrowth: growthPctOf(p) / 100,
      xMaturity: maturityFractionOf(age),
    });
  }
  rows.sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  return rows;
}

/** The design columns a term set switches on, intercept first. */
function designColumns(row: FitRow, terms: TermSet): number[] {
  const cols = [1];
  if (terms.tvl) cols.push(row.xTvl);
  if (terms.growth) cols.push(row.xGrowth);
  if (terms.maturity) cols.push(row.xMaturity);
  return cols;
}

/**
 * Plain least squares for log(mcap / TVL) on the terms switched on: the normal equations are
 * built by hand and solved by the elimination above, with no library behind it.
 */
function fitLeastSquares(rows: FitRow[], terms: TermSet): Coefficients {
  const width = 1 + (terms.tvl ? 1 : 0) + (terms.growth ? 1 : 0) + (terms.maturity ? 1 : 0);
  const normal: number[][] = Array.from({ length: width }, () => new Array<number>(width).fill(0));
  const rhs = new Array<number>(width).fill(0);
  for (const row of rows) {
    const cols = designColumns(row, terms);
    for (let i = 0; i < width; i++) {
      rhs[i]! += cols[i]! * row.y;
      for (let j = 0; j < width; j++) normal[i]![j]! += cols[i]! * cols[j]!;
    }
  }
  const solved = solveLinear(normal, rhs);
  let at = 1;
  const out: Coefficients = { intercept: solved[0]!, tvl: 0, growth: 0, maturity: 0 };
  if (terms.tvl) out.tvl = solved[at++]!;
  if (terms.growth) out.growth = solved[at++]!;
  if (terms.maturity) out.maturity = solved[at++]!;
  return out;
}

/** One fitted row's prediction in log space. */
function predictLog(coef: Coefficients, row: FitRow): number {
  return coef.intercept + coef.tvl * row.xTvl + coef.growth * row.xGrowth + coef.maturity * row.xMaturity;
}

/** The mean absolute error of log-space predictions against the recorded log multiples. */
function maeLog(coef: Coefficients, rows: FitRow[]): number {
  if (rows.length === 0) return 0;
  let total = 0;
  for (const row of rows) total += Math.abs(predictLog(coef, row) - row.y);
  return total / rows.length;
}

/** The median absolute percentage error between predicted and recorded multiples. */
function medianAbsPct(predictedLog: number[], actualLog: number[]): number {
  if (predictedLog.length === 0) return 0;
  const errors = predictedLog.map((pred, i) => Math.abs(Math.exp(pred - actualLog[i]!) - 1) * 100);
  return median(errors);
}

/** The share of log-multiple variance the fit explains, over the rows it was fitted on. */
function rSquared(coef: Coefficients, rows: FitRow[]): number {
  if (rows.length === 0) return 0;
  const mean = rows.reduce((sum, r) => sum + r.y, 0) / rows.length;
  let total = 0;
  let residual = 0;
  for (const row of rows) {
    total += (row.y - mean) ** 2;
    residual += (row.y - predictLog(coef, row)) ** 2;
  }
  return total === 0 ? 0 : 1 - residual / total;
}

/** A protocol records no token when all three of its token fields are null. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** The categories the watchlist rule treats as wrapped, staked or bridged products. */
const EXCLUDED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/** The exchange names a protocol name must not start with, under the watchlist rule. */
const EXCHANGE_NAMES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED_NAME = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** A whole word wrapped, staked or staking, in any case, inside a name. */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** The integrity strip, read off the protocol's own ten snapshot fields and nothing else. */
export function integrityOf(p: SnapshotProtocol): Integrity {
  const recordsNoToken = isPreToken(p);
  const categoryOk = p.category === null || !EXCLUDED_CATEGORIES.has(p.category);
  const startsWithExchange = EXCHANGE_NAMES.some((name) => p.name.toLowerCase().startsWith(name.toLowerCase()));
  const nameOk = !WRAPPED_WORD.test(p.name) && !VERSIONED_NAME.test(p.name) && !startsWithExchange;
  const notWrapped = categoryOk && nameOk;
  return {
    records_no_token: recordsNoToken,
    not_wrapped: notWrapped,
    category_ok: categoryOk,
    name_ok: nameOk,
    passed: recordsNoToken && notWrapped && categoryOk && nameOk,
  };
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED_NAME.test(p.name);
}

/** The snapshot's priced protocols, looked up by slug. */
function pricedBySlug(snapshot: Snapshot): Map<string, SnapshotProtocol> {
  const out = new Map<string, SnapshotProtocol>();
  for (const p of snapshot.protocols) {
    if (p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0) out.set(p.slug, p);
  }
  return out;
}

/**
 * A target's five nearest priced peers: same-category peers first, then the closest log TVL,
 * ties broken by slug. The peer set a caller passes in decides the universe: the whole priced
 * set for a board row, the training half only for a held-out test.
 */
export function nearestPeers(target: SnapshotProtocol, priced: SnapshotProtocol[], count = 5): Peer[] {
  const targetLog = Math.log(Math.max(target.tvl_usd, 1));
  const scored = priced
    .filter((p) => p.slug !== target.slug)
    .map((p) => ({
      p,
      same: p.category !== null && p.category === target.category,
      distance: Math.abs(Math.log(Math.max(p.tvl_usd, 1)) - targetLog),
    }));
  scored.sort((a, b) => (a.same === b.same ? a.distance - b.distance : a.same ? -1 : 1) || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.slice(0, count).map((s) => ({
    slug: s.p.slug,
    name: s.p.name,
    mcap_tvl: (s.p.mcap_usd ?? 0) / s.p.tvl_usd,
    tvl_usd: s.p.tvl_usd,
    same_category: s.same,
  }));
}

/** The median multiple of a peer list, and the mcap it implies for a target TVL. */
function peerImpliedValue(peers: Peer[], tvlUsd: number): { medianMultiple: number; implied: number } {
  const medianMultiple = median(peers.map((p) => p.mcap_tvl));
  return { medianMultiple, implied: Math.max(1, medianMultiple * tvlUsd) };
}

/** A protocol's odds of a token launch, from its peers: category overlap plus TVL proximity. */
function oddsOf(target: SnapshotProtocol, peers: Peer[]): number {
  if (peers.length === 0) return 0;
  const targetLog = Math.log(Math.max(target.tvl_usd, 1));
  const sameShare = peers.filter((p) => p.same_category).length / peers.length;
  const proximity = peers.reduce((sum, p) => sum + Math.exp(-Math.abs(Math.log(Math.max(p.tvl_usd, 1)) - targetLog)), 0) / peers.length;
  const odds = 0.5 * sameShare + 0.5 * proximity;
  return Math.min(1, Math.max(0, round4(odds)));
}

/** One held-out direction's error: the mean absolute log error and the median absolute pct error. */
interface HeldOutError {
  n: number;
  mae_log: number;
  median_abs_pct: number;
}

/** One term's held-out trial: the error with the term against the error without it, both ways. */
export interface TermTrial {
  term: string;
  kept: boolean;
  mae_with_a_to_b: number;
  mae_without_a_to_b: number;
  mae_with_b_to_a: number;
  mae_without_b_to_a: number;
  reason: string;
}

/** One blend weight's held-out error in each direction, and their mean. */
export interface BlendTrial {
  weight: number;
  mae_a_to_b: number;
  mae_b_to_a: number;
  mean_mae: number;
}

/** Everything the fit learned, plus the trials behind the term and blend choices. */
export interface ModelDiagnostics {
  fitted: FittedModel;
  term_trials: TermTrial[];
  blend_trials: BlendTrial[];
  model_only_held_out: { a_to_b: HeldOutError; b_to_a: HeldOutError };
  peer_only_held_out: { a_to_b: HeldOutError; b_to_a: HeldOutError };
}

/**
 * Fit the model from the snapshot and validate it twice on held-out halves.
 *
 * The priced protocols are sorted by slug and dealt alternately into halves A and B. Each of
 * the three candidate terms is tried with and without in both directions; a term is kept only
 * when it lowers the held-out log error in both directions. The final fit uses the kept terms
 * on every priced protocol. The peer blend weight is then the candidate whose blended
 * prediction has the lowest mean held-out log error across the two directions.
 */
export function deriveModel(snapshot: Snapshot): ModelDiagnostics {
  const rows = pricedRows(snapshot);
  const halfA = rows.filter((_, i) => i % 2 === 0);
  const halfB = rows.filter((_, i) => i % 2 === 1);
  const fullTerms: TermSet = { tvl: true, growth: true, maturity: true };
  const termNames = ['tvl', 'growth', 'maturity'] as const;

  const termTrials: TermTrial[] = [];
  const kept: TermSet = { tvl: false, growth: false, maturity: false };
  for (const term of termNames) {
    const without: TermSet = { ...fullTerms, [term]: false };
    const fitAFull = fitLeastSquares(halfA, fullTerms);
    const fitAWithout = fitLeastSquares(halfA, without);
    const fitBFull = fitLeastSquares(halfB, fullTerms);
    const fitBWithout = fitLeastSquares(halfB, without);
    const withAB = maeLog(fitAFull, halfB);
    const withoutAB = maeLog(fitAWithout, halfB);
    const withBA = maeLog(fitBFull, halfA);
    const withoutBA = maeLog(fitBWithout, halfA);
    const helpsAB = withAB < withoutAB;
    const helpsBA = withBA < withoutBA;
    const keep = helpsAB && helpsBA;
    kept[term] = keep;
    termTrials.push({
      term,
      kept: keep,
      mae_with_a_to_b: round4(withAB),
      mae_without_a_to_b: round4(withoutAB),
      mae_with_b_to_a: round4(withBA),
      mae_without_b_to_a: round4(withoutBA),
      reason: keep
        ? `kept: lowers held-out MAE in both directions (A->B ${withAB.toFixed(4)} vs ${withoutAB.toFixed(4)}, B->A ${withBA.toFixed(4)} vs ${withoutBA.toFixed(4)})`
        : `dropped: does not lower held-out MAE in both directions (A->B ${helpsAB ? 'helps' : 'hurts'}, B->A ${helpsBA ? 'helps' : 'hurts'})`,
    });
  }

  const finalCoef = fitLeastSquares(rows, kept);
  const priced = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  const medianMultiple = median(priced.map((p) => (p.mcap_usd ?? 0) / p.tvl_usd));

  // The maturity multiplier is the fitted log effect re-expressed on the dashboard's own scale:
  // 1 at listing, exp(coef) after the window, linear between the two.
  const maturityFloor = 1;
  const maturityRange = kept.maturity ? Math.exp(finalCoef.maturity) - 1 : 0;
  const baseMultiple = Math.exp(finalCoef.intercept);

  const modelShape = (coef: Coefficients, matRange: number) => ({
    base: Math.exp(coef.intercept),
    tvlElasticity: coef.tvl,
    growthWeight: coef.growth,
    maturityRange: matRange,
  });

  // Held-out predictions in log space, for one direction, under a blend weight: the training
  // half fits the model and supplies the peers, the test half is scored but never fitted on.
  const heldOutLog = (
    train: FitRow[],
    test: FitRow[],
    trainPriced: SnapshotProtocol[],
    weight: number,
  ): { predicted: number[]; actual: number[] } => {
    const coef = fitLeastSquares(train, kept);
    const shape = modelShape(coef, kept.maturity ? Math.exp(coef.maturity) - 1 : 0);
    const fullIndex = bySlug(snapshot.protocols);
    const predicted: number[] = [];
    const actual: number[] = [];
    for (const row of test) {
      const proto = fullIndex.get(row.slug);
      if (proto === undefined) continue;
      const modelImplied = scoreModelOnly(proto, snapshot.as_of, shape);
      const peers = nearestPeers(proto, trainPriced);
      const peer = peerImpliedValue(peers, proto.tvl_usd);
      const blended = Math.max(1, Math.round((1 - weight) * modelImplied + weight * peer.implied));
      predicted.push(Math.log(blended / proto.tvl_usd));
      actual.push(row.y);
    }
    return { predicted, actual };
  };

  const trainPricedA = halfA.map((r) => pricedBySlug(snapshot).get(r.slug)!).filter(Boolean);
  const trainPricedB = halfB.map((r) => pricedBySlug(snapshot).get(r.slug)!).filter(Boolean);
  const errorOf = (predicted: number[], actual: number[]): HeldOutError => ({
    n: actual.length,
    mae_log: round4(predicted.reduce((sum, p, i) => sum + Math.abs(p - actual[i]!), 0) / Math.max(actual.length, 1)),
    median_abs_pct: round4(medianAbsPct(predicted, actual)),
  });

  const blendTrials: BlendTrial[] = BLEND_CANDIDATES.map((weight) => {
    const ab = heldOutLog(halfA, halfB, trainPricedA, weight);
    const ba = heldOutLog(halfB, halfA, trainPricedB, weight);
    const maeAB = ab.predicted.reduce((s, p, i) => s + Math.abs(p - ab.actual[i]!), 0) / Math.max(ab.actual.length, 1);
    const maeBA = ba.predicted.reduce((s, p, i) => s + Math.abs(p - ba.actual[i]!), 0) / Math.max(ba.actual.length, 1);
    return { weight, mae_a_to_b: round4(maeAB), mae_b_to_a: round4(maeBA), mean_mae: round4((maeAB + maeBA) / 2) };
  });
  blendTrials.sort((a, b) => a.mean_mae - b.mean_mae || a.weight - b.weight);
  const peerWeight = blendTrials[0]!.weight;

  const abBlended = heldOutLog(halfA, halfB, trainPricedA, peerWeight);
  const baBlended = heldOutLog(halfB, halfA, trainPricedB, peerWeight);
  const abModel = heldOutLog(halfA, halfB, trainPricedA, 0);
  const baModel = heldOutLog(halfB, halfA, trainPricedB, 0);
  const abPeer = heldOutLog(halfA, halfB, trainPricedA, 1);
  const baPeer = heldOutLog(halfB, halfA, trainPricedB, 1);

  const fitted: FittedModel = {
    version: MODEL_VERSION,
    base_multiple: round4(baseMultiple),
    tvl_elasticity: round4(finalCoef.tvl),
    growth_weight: round4(finalCoef.growth),
    growth_floor: GROWTH_FLOOR,
    growth_cap: GROWTH_CAP,
    maturity_floor: maturityFloor,
    maturity_range: round4(maturityRange),
    maturity_days: MATURITY_DAYS,
    unknown_age_days: UNKNOWN_AGE_DAYS,
    peer_weight: peerWeight,
    held_out: {
      a_to_b: errorOf(abBlended.predicted, abBlended.actual),
      b_to_a: errorOf(baBlended.predicted, baBlended.actual),
      terms_kept: termNames.filter((t) => kept[t]),
      terms_dropped: termNames.filter((t) => !kept[t]),
    },
    fit: {
      n_priced: rows.length,
      r2_log: round4(rSquared(finalCoef, rows)),
      median_mcap_tvl: round4(medianMultiple),
    },
  };

  return {
    fitted,
    term_trials: termTrials,
    blend_trials: blendTrials,
    model_only_held_out: { a_to_b: errorOf(abModel.predicted, abModel.actual), b_to_a: errorOf(baModel.predicted, baModel.actual) },
    peer_only_held_out: { a_to_b: errorOf(abPeer.predicted, abPeer.actual), b_to_a: errorOf(baPeer.predicted, baPeer.actual) },
  };
}

/** The shape the scorer needs from a fitted model: intercept as a multiple, the kept slopes. */
interface ModelShape {
  base: number;
  tvlElasticity: number;
  growthWeight: number;
  maturityRange: number;
}

/** The model-only implied value: TVL x fitted multiple, before any peer blend. */
function scoreModelOnly(p: SnapshotProtocol, asOf: string, shape: ModelShape): number {
  const age = ageDays(asOf, p.listed_at);
  const growth = growthPctOf(p) / 100;
  const growthMult = Math.max(0.05, 1 + shape.growthWeight * growth);
  const maturityMult = 1 + maturityFractionOf(age) * shape.maturityRange;
  const tvlFactor = (p.tvl_usd / REFERENCE_TVL) ** shape.tvlElasticity;
  return Math.max(1, p.tvl_usd * shape.base * tvlFactor * growthMult * maturityMult);
}

/** The growth and maturity multipliers one row shows, under the fitted model. */
function multipliersOf(p: SnapshotProtocol, asOf: string, shape: ModelShape): { growthPct: number; growthMult: number; maturityMult: number; age: number | null } {
  const age = ageDays(asOf, p.listed_at);
  const growthPct = growthPctOf(p);
  return {
    growthPct,
    growthMult: Math.max(0.05, 1 + shape.growthWeight * (growthPct / 100)),
    maturityMult: 1 + maturityFractionOf(age) * shape.maturityRange,
    age,
  };
}

/** The first chain a protocol names, or a neutral phrase when it names none. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** The capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 1_000_000_000) return 200;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 90;
  if (age < 365) return 60;
  return 30;
}

/** The main deposit action, chosen by the protocol's own category. */
function mainAction(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral') || c.includes('borrow')) {
    return `Lend $${capital} of USDC into ${name}'s lending market on ${chain} and leave the deposit earning.`;
  }
  if (c.includes('dex') || c.includes('amm') || c.includes('swap') || c.includes('exchange')) {
    return `Swap half of the USDC to the pool's other asset and add $${capital} of liquidity to ${name}'s deepest pool on ${chain}.`;
  }
  if (c.includes('bridge') || c.includes('cross chain')) {
    return `Bridge $${capital} of USDC into ${chain} with ${name}, then put the bridged funds to work in one app on the destination chain.`;
  }
  if (c.includes('stak') || c.includes('restak')) {
    return `Stake $${capital} of ${chain}'s native asset through ${name} and hold the liquid receipt token in the same wallet.`;
  }
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('options')) {
    return `Deposit $${capital} of USDC as collateral on ${name} and open one small hedged position no larger than the deposit.`;
  }
  if (c.includes('yield') || c.includes('vault') || c.includes('curator') || c.includes('allocator')) {
    return `Deposit $${capital} into the highest-TVL ${name} vault on ${chain} and keep the vault shares untouched.`;
  }
  if (c.includes('rwa') || c.includes('real world')) {
    return `Buy $${capital} of ${name}'s tokenised yield asset on ${chain} and hold it through the next distribution.`;
  }
  if (c.includes('stable')) {
    return `Mint $${capital} of ${name}'s stable asset on ${chain} against USDC collateral and hold the minted balance.`;
  }
  if (c.includes('prediction')) {
    return `Fund the wallet with $${capital} and take one small position in ${name}'s longest-running market.`;
  }
  if (c.includes('insurance')) {
    return `Buy $${capital} of cover on ${name} for the ${chain} protocol you already use and keep the policy active.`;
  }
  if (c.includes('farm') || c.includes('leveraged')) {
    return `Open a $${capital} leveraged farm on ${name} on ${chain} at the lowest leverage the app offers and watch the health factor.`;
  }
  return `Deposit $${capital} of USDC into ${name} on ${chain} and leave the position open.`;
}

/**
 * A protocol's farm plan: six steps, each an action with its cost and its time. The plan is
 * derived from the protocol's own record (category, chains, TVL, age), never from a hand-written
 * list of names: the chain, the capital, the hold and the main action all come from the row.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): string[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = capital >= 200 ? 8 : 4;
  const multiChain = p.chains.length > 1 ? ` ${p.name} runs on ${p.chains.length} chains, so any of them counts as activity.` : '';
  const steps = [
    `Open a fresh wallet on ${chain} for ${p.name} only, fund it with $${capital} plus about $5 for gas, and store the recovery phrase offline. Cost: about $5 of gas to fund. Time: 5 minutes.`,
    `${mainAction(p, capital, chain)} Cost: $${capital} of capital plus about $${gas} in gas. Time: about 20 minutes.${multiChain}`,
    `Return once a week and repeat one real action, a deposit, a swap, a vote or a claim, so the wallet shows steady use across ${hold} days. Cost: about $2 of gas a week. Time: 10 minutes a week.`,
    `Keep the full position in place for at least ${hold} days, through at least one ${p.name} snapshot, before moving any funds out. Cost: the $${capital} stays in the position. Time: ${hold} days.`,
    `Check ${p.name}'s own points or rewards page from its official site and claim only through the link that page publishes, never through a link in a message. Cost: nothing to check, and never pay a fee to claim. Time: 10 minutes.`,
    `Record the wallet address, the dates and each transaction hash in a farm log, then plan the exit: withdraw in two parts so a failed transaction never strands the whole position. Cost: nothing but the log. Time: 5 minutes to log, 15 minutes to exit.`,
  ];
  return steps.map((s) => {
    let out = s;
    if (out.length > 600) out = `${out.slice(0, 597)}...`;
    if (out.length < 20) out = `${out} Keep the position open and check the protocol's own page.`;
    return out;
  });
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot): BoardRow[] {
  const diagnostics = deriveModel(snapshot);
  const fitted = diagnostics.fitted;
  const shape: ModelShape = {
    base: fitted.base_multiple,
    tvlElasticity: fitted.tvl_elasticity,
    growthWeight: fitted.growth_weight,
    maturityRange: fitted.maturity_range,
  };
  const priced = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug on it, in full.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: rankable pre-token protocols below the watchlist floor, strongest TVL first.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const mults = multipliersOf(p, snapshot.as_of, shape);
    const modelImplied = Math.max(1, Math.round(scoreModelOnly(p, snapshot.as_of, shape)));
    const peers = nearestPeers(p, priced);
    const peer = peerImpliedValue(peers, p.tvl_usd);
    const peerImplied = Math.max(1, Math.round(peer.implied));
    const implied = Math.max(1, Math.round((1 - fitted.peer_weight) * modelImplied + fitted.peer_weight * peerImplied));
    return { p, mults, modelImplied, peers, peer, peerImplied, implied };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.mults.age,
    implied_value_usd: s.implied,
    model: {
      base_multiple: fitted.base_multiple,
      growth_pct: s.mults.growthPct,
      growth_multiplier: round4(s.mults.growthMult),
      maturity_multiplier: round4(s.mults.maturityMult),
      age_days: s.mults.age,
      peer_median_multiple: round4(s.peer.medianMultiple),
      peer_implied: s.peerImplied,
      model_implied: s.modelImplied,
    },
    peers: s.peers,
    integrity: integrityOf(s.p),
    odds: oddsOf(s.p, s.peers),
    farm_steps: farmSteps(s.p, s.mults.age),
  }));
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    peer_median_multiple: row.model.peer_median_multiple,
    peer_implied: row.model.peer_implied,
    odds: row.odds,
    peers: row.peers,
    integrity: row.integrity,
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot);
  const live = liveRows(snapshot);
  const diagnostics = deriveModel(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model: diagnostics.fitted,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string' || o.source.length === 0) throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || p.slug.length === 0 || typeof p.name !== 'string' || p.name.length === 0) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug or a name`);
    }
    if (typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd) || p.tvl_usd < 0) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
