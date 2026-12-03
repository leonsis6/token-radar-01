// Token launch radar, model radar-5-v4.
//
// What v4 ships is v3's formula, untouched. The model worker fitted the
// per-category median in v4 and it did NOT ship: in-sample it looks strong
// (MAE-log 1.2380, blind miss x3.45) and held-out it collapses — the best
// shrunk variant (shared slope, k=10) scores 1.5984 / 1.5880 against v3's
// 1.5683 / 1.5782, and blending that variant with the peer anchor (w=0.05)
// still loses at 1.5934 / 1.5903. The in-sample number is memorisation: the
// category median of a protocol's own category contains the protocol itself,
// and 19 of the snapshot's 53 categories have no priced protocol at all, so
// 14 test rows in one direction fall back to the global value. A per-category
// effect that cannot survive a held-out split is not a signal, however good
// it looks on the training set.
//
// The same held-out discipline kills EV-ranking: multiplying implied value by
// odds loses Spearman in both directions (0.457/0.419 value-only vs
// 0.405/0.340 value x odds), so odds stays display-only, as in v3.
//
// NEW in v4: every board row carries a net-per-hour farm verdict. It is an
// expected-value-per-hour ranking signal built from the fitted implied value,
// the row's odds, the farm plan's own stated costs and hold, and one explicit
// assumption (a 5%/yr opportunity cost on the locked capital). It is NOT
// expected farmer earnings: the snapshot carries no airdrop-allocation share,
// so no payout is derivable from it, and the dashboard must say so next to
// every verdict. The only honest cash figure in the formula is costs/hour,
// about $0.02.
//
// Everything below is deterministic and stdlib-only (Node 22, TypeScript
// as-is). The same snapshot always builds the same 198-row board.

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

/** The fitted model, as the dashboard reports it. */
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
  peer_k: number;
  odds_method: string;
  odds_bands: string;
  walk_forward: {
    train_cutoff: string;
    n_train: number;
    n_test: number;
    mae_log: number;
    median_abs_pct: number;
  };
  held_out: {
    a_to_b: { n: number; mae_log: number; median_abs_pct: number };
    b_to_a: { n: number; mae_log: number; median_abs_pct: number };
    terms_kept: string[];
    terms_dropped: string[];
  };
  fit: { n_priced: number; r2_log: number; median_mcap_tvl: number; residual_sd: number };
  rejected: {
    per_category_in_sample_mae_log: number;
    per_category_in_sample_blind: number;
    per_category_best_held_out_a_to_b: number;
    per_category_best_held_out_b_to_a: number;
    per_category_blend_best_held_out_a_to_b: number;
    per_category_blend_best_held_out_b_to_a: number;
    categories_without_priced: number;
    categories_total: number;
    ev_spearman_value_only_a_to_b: number;
    ev_spearman_value_only_b_to_a: number;
    ev_spearman_value_x_odds_a_to_b: number;
    ev_spearman_value_x_odds_b_to_a: number;
  };
  net_per_hour: {
    opportunity_rate_per_year: number;
    weekly_gas_usd: number;
    assumption: string;
    honesty: string;
  };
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

/** A row's token-launch record: how many protocols in its own category + TVL
 *  band already launched a token (priced) out of priced + pre-token in the band. */
export interface OddsRecord {
  launched: number;
  total: number;
  rate: number;
}

/** A row's net-per-hour farm economics (v4). All money figures are US dollars;
 *  per-hour figures are rounded to 2 decimals, totals to 2 decimals. */
export interface FarmEconomics {
  capital_usd: number;
  hold_days: number;
  deposit_gas_usd: number;
  weekly_gas_usd: number;
  opp_cost_usd: number;
  total_cost_usd: number;
  expected_value_usd: number;
  gross_per_hour_usd: number;
  costs_per_hour_usd: number;
  net_per_hour_usd: number;
  gross_of_capital_cost_per_hour_usd: number;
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
  odds_record: OddsRecord;
  lane: string;
  farm_steps: string[];
  farm: FarmEconomics;
}

/** A board row's compact form for data.js. */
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
  growth_multiplier: number;
  maturity_multiplier: number;
  peer_median_multiple: number;
  peer_implied: number;
  odds: number;
  odds_record: OddsRecord;
  lane: string;
  peers: Peer[];
  integrity: Integrity;
  farm_steps: string[];
  farm: FarmEconomics;
}

/** A live-token protocol: it already trades, so it is shown at the market's own value. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** One farm lane's summary for data.js. */
export interface LaneSummary {
  name: string;
  board_rows: number;
  farmable: number;
  median_cost_usd: number;
  median_days: number;
  median_net_per_hour_usd: number;
}

/** Everything the dashboard needs: the board, the live set, and the fitted model. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: FittedModel;
  model_version: string;
  watchlist: string[];
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  farmable_universe: number;
  lanes: LaneSummary[];
  rows: RadarRow[];
  live: LiveRow[];
}

/** The model's version label. */
export const MODEL_VERSION = 'radar-5-v4';

/** The fitted constants. INTERCEPT_LOG and TVL_ELASTICITY drive the formula;
 *  BASE_MULTIPLE is exp(INTERCEPT_LOG) rounded to 4 decimals for display.
 *  These are the four-decimal fitted values: they reproduce the fitted board's
 *  top 5 model-implied and blended values to the dollar. (The six-decimal
 *  figures from the raw OLS run, -1.835627 / -0.477734, do not — they put rank
 *  1 at $108,315,341 instead of $108,328,967 — so the board-generating
 *  constants win.) */
export const INTERCEPT_LOG = -1.8356;
export const TVL_ELASTICITY = -0.4777;
export const REFERENCE_TVL_USD = 100_000_000;
export const BASE_MULTIPLE = 0.1595;
export const PEER_WEIGHT = 0.1;
export const PEER_K = 5;

/** Display window for the seven-day change, in per cent. */
export const GROWTH_FLOOR = -60;
export const GROWTH_CAP = 120;

/** Board sizes the spec fixes for this snapshot. */
export const LIVE_ROWS = 24;

/** Prior strength for the odds shrinkage: thin category+band cells are pulled
 *  toward the global launch rate with a weight of 10 notional protocols. */
export const ODDS_PRIOR = 10;

/** TVL band edges for the odds record, in dollars. */
export const ODDS_BAND_EDGES = [50_000_000, 100_000_000, 500_000_000];

/** Weekly gas the farm plan budgets, in dollars. */
export const WEEKLY_GAS_USD = 2;

/** Opportunity cost on locked capital, per year. An explicit assumption, not
 *  a snapshot fact — the dashboard labels it next to every verdict. */
export const OPPORTUNITY_RATE_PER_YEAR = 0.05;

/** Why a snapshot file cannot be scored. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A number rounded to four decimals, for the multipliers the dashboard shows. */
function round4(n: number): number {
  return Math.round(n * 1e4) / 1e4;
}

/** A number rounded to two decimals, for money and lane medians. */
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** A finite number, else `fallback`. */
function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** The fitted model object the dashboard ships, constants hard-coded from the fit. */
export function fittedModel(): FittedModel {
  return {
    version: MODEL_VERSION,
    base_multiple: BASE_MULTIPLE,
    tvl_elasticity: -0.4777,
    growth_weight: 0,
    growth_floor: GROWTH_FLOOR,
    growth_cap: GROWTH_CAP,
    maturity_floor: 1,
    maturity_range: 0,
    maturity_days: 1095,
    unknown_age_days: 365,
    peer_weight: PEER_WEIGHT,
    peer_k: PEER_K,
    odds_method:
      'odds = (launched + 10*0.2723) / (total + 10), where launched/total counts priced vs priced+pre-token protocols in the row\'s category + TVL band; the 10-protocol prior pulls thin cells toward the global launch rate 0.2723 (128 priced of 470 priced+pre-token). Odds is display-only: it does not enter implied value.',
    odds_bands: 'TVL bands <$50M, $50M-$100M, $100M-$500M, >=$500M, crossed with the protocol\'s own category',
    walk_forward: {
      train_cutoff: '2024-02-18',
      n_train: 48,
      n_test: 47,
      mae_log: 1.5919,
      median_abs_pct: 89.4932,
    },
    held_out: {
      a_to_b: { n: 64, mae_log: 1.5683, median_abs_pct: 87.4209 },
      b_to_a: { n: 64, mae_log: 1.5782, median_abs_pct: 83.0389 },
      terms_kept: ['tvl', 'peer_blend_geometric_w0.1_k5'],
      terms_dropped: [
        'growth',
        'maturity',
        'growth_maturity_joint',
        'category',
        'chain_count',
        'quadratic_tvl',
        'robust_huber',
        'robust_lad',
        'robust_theil_sen',
        'winsorised_target',
        'fixed_growth_weight',
        'fixed_age_weight',
        'odds_as_rank_signal',
        'per_category_median',
        'per_category_median_shrunk',
        'per_category_shared_slope',
        'peer_blend_on_category_median',
        'ev_ranking',
      ],
    },
    fit: { n_priced: 128, r2_log: 0.1676, median_mcap_tvl: 0.2138, residual_sd: 2.08 },
    rejected: {
      per_category_in_sample_mae_log: 1.238,
      per_category_in_sample_blind: 3.45,
      per_category_best_held_out_a_to_b: 1.5984,
      per_category_best_held_out_b_to_a: 1.588,
      per_category_blend_best_held_out_a_to_b: 1.5934,
      per_category_blend_best_held_out_b_to_a: 1.5903,
      categories_without_priced: 19,
      categories_total: 53,
      ev_spearman_value_only_a_to_b: 0.457,
      ev_spearman_value_only_b_to_a: 0.419,
      ev_spearman_value_x_odds_a_to_b: 0.405,
      ev_spearman_value_x_odds_b_to_a: 0.34,
    },
    net_per_hour: {
      opportunity_rate_per_year: OPPORTUNITY_RATE_PER_YEAR,
      weekly_gas_usd: WEEKLY_GAS_USD,
      assumption:
        'Opportunity cost uses a 5%/yr rate on the locked capital — an assumption, not a snapshot fact.',
      honesty:
        '$/hr is a hypothetical-EV-per-hour ranking signal, NOT expected farmer earnings — the snapshot carries no airdrop-allocation share, so no payout is derivable; costs/hr (~$0.02) is the only honest cash figure.',
    },
  };
}

/** Whole days from `listedAt` to `asOf`, clamped at zero; null when the listing date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const end = Date.parse(`${asOf}T00:00:00Z`);
  const start = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(end) || !Number.isFinite(start)) return null;
  return Math.max(0, Math.floor((end - start) / DAY_MS));
}

/** The seven-day change in per cent, clamped to the display window, 0 when unreported. Display only. */
function growthPctOf(p: SnapshotProtocol): number {
  return Math.min(GROWTH_CAP, Math.max(GROWTH_FLOOR, finiteOr(p.change_7d, 0)));
}

/** A protocol records no token when all three of its token fields are null. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** The categories the watchlist rule treats as wrapped, staked or bridged products. */
const EXCLUDED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/** The exchange names a protocol name must not start with, under the watchlist rule. */
const EXCHANGE_NAMES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/** A name ending in a release marker is a versioned pool of another protocol. */
const VERSIONED_NAME = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** A whole word wrapped, staked or staking, in any case, inside a name. */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** The integrity strip, read off the protocol's own ten snapshot fields and nothing else. */
export function integrityOf(p: SnapshotProtocol): Integrity {
  const recordsNoToken = isPreToken(p);
  const categoryOk = p.category === null || !EXCLUDED_CATEGORIES.has(p.category);
  const startsWithExchange = EXCHANGE_NAMES.some((n) => p.name.toLowerCase().startsWith(n.toLowerCase()));
  const nameOk = !WRAPPED_WORD.test(p.name) && !VERSIONED_NAME.test(p.name) && !startsWithExchange;
  const notWrapped = categoryOk && nameOk;
  return {
    records_no_token: recordsNoToken,
    not_wrapped: notWrapped,
    category_ok: categoryOk,
    name_ok: nameOk,
    passed: recordsNoToken && categoryOk && nameOk,
  };
}

// ---------------------------------------------------------------- odds record

/** Which TVL band a TVL falls in: 0 is <$50M, 1 is $50M-$100M, 2 is $100M-$500M, 3 is >=$500M. */
function tvlBand(tvlUsd: number): number {
  if (tvlUsd < ODDS_BAND_EDGES[0]) return 0;
  if (tvlUsd < ODDS_BAND_EDGES[1]) return 1;
  if (tvlUsd < ODDS_BAND_EDGES[2]) return 2;
  return 3;
}

/** The cell key for the odds record: the protocol's own category crossed with its TVL band. */
function oddsCellKey(p: SnapshotProtocol): string {
  return `${p.category === null ? '(null)' : p.category}|${tvlBand(p.tvl_usd)}`;
}

/** The global launch rate over the snapshot: priced / (priced + pre-token). */
export function globalLaunchRate(snapshot: Snapshot): number {
  let priced = 0;
  let pre = 0;
  for (const p of snapshot.protocols) {
    if (p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0) priced += 1;
    else if (isPreToken(p)) pre += 1;
  }
  return priced + pre === 0 ? 0 : priced / (priced + pre);
}

/**
 * A protocol's token-launch record, counted over the whole snapshot: among the
 * protocols in its own category + TVL band, how many already launched a token
 * (priced) out of priced + pre-token. The raw rate is reported as-is; thin
 * cells are common (median cell total 2 of 104 cells), which is why `odds`
 * shrinks toward the global rate instead of quoting the raw rate.
 */
export function oddsRecordOf(target: SnapshotProtocol, snapshot: Snapshot): OddsRecord {
  const key = oddsCellKey(target);
  let launched = 0;
  let total = 0;
  for (const p of snapshot.protocols) {
    if (oddsCellKey(p) !== key) continue;
    if (p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0) {
      launched += 1;
      total += 1;
    } else if (isPreToken(p)) {
      total += 1;
    }
  }
  return { launched, total, rate: total === 0 ? 0 : round4(launched / total) };
}

/**
 * A protocol's odds of a token launch, calibrated from its launch record:
 * odds = (launched + prior * globalRate) / (total + prior), prior = 10.
 * A cell with no history of its own lands near the global rate (0.2723);
 * a cell with a long record lands near its raw rate. Display only — the
 * record does not predict held-out mcap, so odds never enters the implied value.
 */
export function oddsOf(target: SnapshotProtocol, snapshot: Snapshot): number {
  return round4(oddsRawOf(target, snapshot));
}

/** The unrounded launch odds. The dashboard shows the 4-decimal `odds`, but
 *  the net-per-hour verdict multiplies by the unrounded value: rounding odds
 *  first would move the worked example (sentora-curator, net/hr $29,268.19)
 *  by ~$4/hr on rounding noise alone, and the verdict is computed from the
 *  record, not from a display figure. */
export function oddsRawOf(target: SnapshotProtocol, snapshot: Snapshot): number {
  const record = oddsRecordOf(target, snapshot);
  const globalRate = globalLaunchRate(snapshot);
  const odds = (record.launched + ODDS_PRIOR * globalRate) / (record.total + ODDS_PRIOR);
  return Math.min(1, Math.max(0, odds));
}

// ---------------------------------------------------------------- lanes

/** The four farm lanes, in first-match order. */
export const LANES = ['Lending', 'DEX & Trading', 'Yield & Restaking', 'Infra & Other'];

/**
 * A protocol's farm lane, from its category substring — first match wins:
 * Lending (lend|cdp|collateral|borrow|credit), then DEX & Trading
 * (dex|amm|swap|exchange|perpetual|derivative|options|prediction), then
 * Yield & Restaking (yield|vault|curator|allocator|farm|stak|restak|rwa|
 * stable|insurance), else Infra & Other.
 */
export function laneOf(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  if (/lend|cdp|collateral|borrow|credit/.test(c)) return 'Lending';
  if (/dex|amm|swap|exchange|perpetual|derivative|options|prediction/.test(c)) return 'DEX & Trading';
  if (/yield|vault|curator|allocator|farm|stak|restak|rwa|stable|insurance/.test(c)) return 'Yield & Restaking';
  return 'Infra & Other';
}

// ---------------------------------------------------------------- peers + value

/** The priced protocols (mcap over a positive TVL), in slug order. */
function pricedProtocols(snapshot: Snapshot): SnapshotProtocol[] {
  return snapshot.protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
    .sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
}

/**
 * A target's five nearest priced peers: same-category peers first, then the closest
 * log TVL, ties broken by slug ascending. The median of their log multiples is the
 * peer anchor.
 */
export function nearestPeers(target: SnapshotProtocol, priced: SnapshotProtocol[], count = PEER_K): Peer[] {
  const targetLog = Math.log(Math.max(target.tvl_usd, 1));
  const scored = priced
    .filter((p) => p.slug !== target.slug)
    .map((p) => ({
      p,
      same: p.category !== null && p.category === target.category,
      distance: Math.abs(Math.log(Math.max(p.tvl_usd, 1)) - targetLog),
    }));
  scored.sort(
    (a, b) =>
      (a.same === b.same ? a.distance - b.distance : a.same ? -1 : 1) ||
      (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0),
  );
  return scored.slice(0, count).map((s) => ({
    slug: s.p.slug,
    name: s.p.name,
    mcap_tvl: (s.p.mcap_usd === null ? 0 : s.p.mcap_usd) / s.p.tvl_usd,
    tvl_usd: s.p.tvl_usd,
    same_category: s.same,
  }));
}

/** The middle of a sorted copy; with five peers this is the third value. */
function medianOf(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] as number;
}

/** The fitted log-ratio for a TVL, before any peer blend. */
function modelLogRatio(tvlUsd: number): number {
  return INTERCEPT_LOG + TVL_ELASTICITY * Math.log(tvlUsd / REFERENCE_TVL_USD);
}

/**
 * One protocol's scored values: the model-only implied value, the peer-median implied
 * value, and the 90/10 geometric blend of the two in log space.
 */
function scoreValues(p: SnapshotProtocol, peers: Peer[]): {
  modelImplied: number;
  peerImplied: number;
  peerMedianMultiple: number;
  implied: number;
} {
  const modelLog = modelLogRatio(p.tvl_usd);
  const peerLog = medianOf(peers.map((peer) => Math.log(peer.mcap_tvl)));
  const blendedLog = (1 - PEER_WEIGHT) * modelLog + PEER_WEIGHT * peerLog;
  return {
    modelImplied: Math.max(1, Math.round(p.tvl_usd * Math.exp(modelLog))),
    peerImplied: Math.max(1, Math.round(p.tvl_usd * Math.exp(peerLog))),
    peerMedianMultiple: round4(Math.exp(peerLog)),
    implied: Math.max(1, Math.round(p.tvl_usd * Math.exp(blendedLog))),
  };
}

// ---------------------------------------------------------------- farm plan + economics

/** The first chain a protocol names, or a neutral phrase when it names none. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? (p.chains[0] as string) : 'its main chain';
}

/** The capital one farm position needs, from the protocol's own TVL. */
export function capitalFor(tvlUsd: number): number {
  if (tvlUsd >= 1_000_000_000) return 200;
  if (tvlUsd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
export function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 90;
  if (age < 365) return 60;
  return 30;
}

/** The gas for the deposit step: $8 on a $200 position, $4 otherwise. */
export function gasFor(capital: number): number {
  return capital >= 200 ? 8 : 4;
}

/**
 * A row's net-per-hour farm verdict (v4). expected_value is the fitted implied
 * value times the row's launch odds — a hypothetical launch market cap times a
 * launch probability, NOT a payout: the farmer's actual share of that value is
 * the airdrop allocation, which the snapshot does not carry. Costs are the
 * farm plan's own stated costs plus the opportunity cost of the locked capital
 * at 5%/yr, an explicit assumption. Every figure is computed from unrounded
 * inputs and rounded only for display, so the components reconcile.
 */
export function farmEconomics(impliedValueUsd: number, odds: number, tvlUsd: number, age: number | null): FarmEconomics {
  const capital = capitalFor(tvlUsd);
  const hold = holdDaysFor(age);
  const depositGas = gasFor(capital);
  const holdWeeks = hold / 7;
  const weeklyGas = WEEKLY_GAS_USD * holdWeeks;
  const oppCost = capital * OPPORTUNITY_RATE_PER_YEAR * (hold / 365);
  const totalCost = depositGas + weeklyGas + oppCost;
  const expectedValue = impliedValueUsd * odds;
  const hours = hold * 24;
  const grossPerHour = expectedValue / hours;
  const costsPerHour = totalCost / hours;
  return {
    capital_usd: capital,
    hold_days: hold,
    deposit_gas_usd: depositGas,
    weekly_gas_usd: round2(weeklyGas),
    opp_cost_usd: round2(oppCost),
    total_cost_usd: round2(totalCost),
    expected_value_usd: round2(expectedValue),
    gross_per_hour_usd: round2(grossPerHour),
    costs_per_hour_usd: round2(costsPerHour),
    net_per_hour_usd: round2(grossPerHour - costsPerHour),
    gross_of_capital_cost_per_hour_usd: round2((expectedValue - depositGas - weeklyGas) / hours),
  };
}

/** The main deposit action, chosen by the protocol's own category — first match wins. */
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
 * A protocol's farm plan: six steps, each an action with its cost and its time. The
 * plan is derived from the protocol's own record (category, chains, TVL, age), never
 * from a hand-written list of names: the chain, the capital, the hold and the main
 * action all come from the row.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): string[] {
  const chain = chainOf(p);
  const capital = capitalFor(p.tvl_usd);
  const hold = holdDaysFor(age);
  const gas = gasFor(capital);
  const multiChain =
    p.chains.length > 1 ? ` ${p.name} runs on ${p.chains.length} chains, so any of them counts as activity.` : '';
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

// ---------------------------------------------------------------- board

/** TVL descending, slug ascending as tiebreak — the order the early radar fills in. */
function byTvlDesc(a: SnapshotProtocol, b: SnapshotProtocol): number {
  return b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0);
}

/** The protocols the board ranks: the watchlist in full, then the clean early set. */
function boardProtocols(snapshot: Snapshot): SnapshotProtocol[] {
  const bySlug = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = bySlug.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // Early, below the floor: pre-token, clean by every snapshot-visible check, strongest TVL first.
  const belowFloor = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isPreToken(p) && p.tvl_usd < snapshot.floor_usd && integrityOf(p).passed)
    .sort(byTvlDesc);
  for (const p of belowFloor) chosen.set(p.slug, p);
  // Early, above the floor, off the watchlist: pre-token, clean, strongest TVL first.
  const aboveFloor = snapshot.protocols
    .filter(
      (p) =>
        !chosen.has(p.slug) &&
        isPreToken(p) &&
        p.tvl_usd >= snapshot.floor_usd &&
        !snapshot.watchlist.includes(p.slug) &&
        integrityOf(p).passed,
    )
    .sort(byTvlDesc);
  for (const p of aboveFloor) chosen.set(p.slug, p);
  return [...chosen.values()];
}

/** The ranked board: every chosen protocol scored, strongest implied value first, ranks 1..n. */
export function buildBoard(snapshot: Snapshot): BoardRow[] {
  const priced = pricedProtocols(snapshot);
  const scored = boardProtocols(snapshot).map((p) => {
    const age = ageDays(snapshot.as_of, p.listed_at);
    const peers = nearestPeers(p, priced);
    const values = scoreValues(p, peers);
    const odds = oddsOf(p, snapshot);
    // The verdict uses the unrounded odds (see oddsRawOf): the display odds
    // is a 4-decimal rounding, and the verdict is computed from the record.
    const oddsRaw = oddsRawOf(p, snapshot);
    return { p, age, peers, values, odds, oddsRaw };
  });
  scored.sort((a, b) => b.values.implied - a.values.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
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
    token_status: 'pre-token' as const,
    age_days: s.age,
    implied_value_usd: s.values.implied,
    model: {
      base_multiple: BASE_MULTIPLE,
      growth_pct: growthPctOf(s.p),
      growth_multiplier: 1,
      maturity_multiplier: 1,
      age_days: s.age,
      peer_median_multiple: s.values.peerMedianMultiple,
      peer_implied: s.values.peerImplied,
      model_implied: s.values.modelImplied,
    },
    peers: s.peers,
    integrity: integrityOf(s.p),
    odds: s.odds,
    odds_record: oddsRecordOf(s.p, snapshot),
    lane: laneOf(s.p),
    farm_steps: farmSteps(s.p, s.age),
    farm: farmEconomics(s.values.implied, s.oddsRaw, s.p.tvl_usd, s.age),
  }));
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd === null ? 0 : b.mcap_usd) - (a.mcap_usd === null ? 0 : a.mcap_usd) || b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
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
    model: {
      base_multiple: row.model.base_multiple,
      growth_pct: row.model.growth_pct,
      growth_multiplier: row.model.growth_multiplier,
      maturity_multiplier: row.model.maturity_multiplier,
      age_days: row.model.age_days,
      peer_median_multiple: row.model.peer_median_multiple,
      peer_implied: row.model.peer_implied,
      model_implied: row.model.model_implied,
    },
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    peer_median_multiple: row.model.peer_median_multiple,
    peer_implied: row.model.peer_implied,
    odds: row.odds,
    odds_record: row.odds_record,
    lane: row.lane,
    peers: row.peers,
    integrity: row.integrity,
    farm_steps: row.farm_steps,
    farm: row.farm,
  };
}

/** The median of a list of numbers (average of the two middles when even). */
function medianList(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  if (n === 0) return 0;
  if (n % 2 === 1) return sorted[(n - 1) / 2] as number;
  return ((sorted[n / 2 - 1] as number) + (sorted[n / 2] as number)) / 2;
}

/**
 * Per-lane summaries: board_rows and the median farm cost / hold / net-per-hour
 * come from the board rows in the lane; farmable counts every integrity-passing
 * pre-token protocol in the whole snapshot in the lane. Cost per row is capital +
 * the deposit-step gas (capital $200/$100/$50 by TVL, gas $8/$4); days is the
 * hold from the row's age. The net-per-hour median is taken over the rows'
 * unrounded verdicts, so it is the lane's own median, not the median of a
 * rounded display figure.
 */
export function laneSummaries(board: BoardRow[], snapshot: Snapshot): LaneSummary[] {
  const farmable = new Map<string, number>();
  for (const p of snapshot.protocols) {
    if (isPreToken(p) && integrityOf(p).passed) {
      const lane = laneOf(p);
      farmable.set(lane, (farmable.get(lane) ?? 0) + 1);
    }
  }
  return LANES.map((name) => {
    const rows = board.filter((r) => r.lane === name);
    const costs = rows.map((r) => capitalFor(r.tvl_usd) + gasFor(capitalFor(r.tvl_usd)));
    const days = rows.map((r) => holdDaysFor(r.age_days));
    const netPerHour = rows.map((r) => {
      const f = r.farm;
      // Rebuild the unrounded verdict from its inputs so the median is exact:
      // the expected value uses the unrounded odds (see oddsRawOf), not the
      // 4-decimal display odds.
      const hours = f.hold_days * 24;
      const protocol = snapshot.protocols.find((p) => p.slug === r.slug);
      const oddsRaw = protocol === undefined ? r.odds : oddsRawOf(protocol, snapshot);
      const expected = r.implied_value_usd * oddsRaw;
      const total = f.deposit_gas_usd + (WEEKLY_GAS_USD * f.hold_days) / 7 + f.capital_usd * OPPORTUNITY_RATE_PER_YEAR * (f.hold_days / 365);
      return expected / hours - total / hours;
    });
    return {
      name,
      board_rows: rows.length,
      farmable: farmable.get(name) ?? 0,
      median_cost_usd: round2(medianList(costs)),
      median_days: round2(medianList(days)),
      median_net_per_hour_usd: round2(medianList(netPerHour)),
    };
  });
}

/** How many pre-token protocols in the whole snapshot pass integrity: the farmable universe. */
export function farmableUniverse(snapshot: Snapshot): number {
  return snapshot.protocols.filter((p) => isPreToken(p) && integrityOf(p).passed).length;
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model: fittedModel(),
    model_version: MODEL_VERSION,
    watchlist: [...snapshot.watchlist],
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    farmable_universe: farmableUniverse(snapshot),
    lanes: laneSummaries(board, snapshot),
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
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) {
    throw new SnapshotError('snapshot.json has no floor_usd');
  }
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) {
    throw new SnapshotError('snapshot.json has no watchlist of slugs');
  }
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

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, integrity, farm steps, and farm economics. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  if (board.length < 100 || board.length > 4000) return `the board has ${board.length} rows, outside the 100–4000 the gate takes`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) {
    const prev = board[i - 1] as BoardRow;
    const cur = board[i] as BoardRow;
    if (cur.implied_value_usd > prev.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  }
  if (board.length >= 2) {
    const first = board[0] as BoardRow;
    const last = board[board.length - 1] as BoardRow;
    if (first.implied_value_usd === last.implied_value_usd) {
      return `all ${board.length} rows share the same implied value $${first.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
    }
  }
  for (const r of board) {
    if (!r.integrity.passed) return `${r.slug} fails an integrity check`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) {
      if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    }
    if (!LANES.includes(r.lane)) return `${r.slug} has lane ${r.lane}`;
    if (r.odds_record.total < 1) return `${r.slug} has an empty odds record`;
    if (!Number.isFinite(r.farm.net_per_hour_usd) || !Number.isFinite(r.farm.expected_value_usd) || r.farm.hold_days <= 0) {
      return `${r.slug} has no net-per-hour verdict`;
    }
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
