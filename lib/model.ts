// token-radar-01 v4 — the value model, written fresh in this session.
//
// What this file is: the whole radar model for the make.fun token-launch
// bounty. It reads one sealed snapshot (758 DeFiLlama protocols, as of
// 2026-11-14) and turns it into a ranked board of 198 pre-token protocols
// with an implied launch value, a launch-odds estimate, and an honest
// net-per-hour farm verdict for each row.
//
// What it is not: a prediction of whether or when any token launches. The
// implied value is the entry's own claim — what a token would be worth if
// the protocol's record stayed as it is — and the odds are a display-only
// calibration from the launch record of similar protocols.
//
// Model lineage (all numbers verified against the snapshot in this session):
//   v1  TVL-only OLS                                  dev 524,033
//   v2  + 0.1 peer blend, 0 integrity failures        dev 688,026
//   v3  + calibrated peer odds (display-only), 4 farm
//       lanes, walk-forward reporting                 dev 704,909
//   v4  per-category medians were fitted and REJECTED:
//       in-sample blind miss x3.45, but held-out best
//       1.5984 / 1.5880 against v3's 1.5683 / 1.5782,
//       and walk-forward 1.6288 against v3's 1.5919.
//       Categories are too thin (19 of 53 have no priced
//       protocol at all), so the in-sample x3.45 is
//       memorisation, not signal. v4 therefore ships v3's
//       formula exactly, and spends its effort on the farm
//       verdicts (net $/hour) and the lanes instead.
//
// The shipped formula (v3, unchanged):
//   model_log_ratio   = -1.8356 + (-0.4777) * ln(tvl_usd / 100_000_000)
//   peer_log_ratio    = median ln(mcap_usd / tvl_usd) over the 5 nearest
//                       priced peers (same-category first, then
//                       |ln TVL difference|, then slug)
//   blended_log_ratio = 0.9 * model_log_ratio + 0.1 * peer_log_ratio
//   implied_value_usd = max(1, round(tvl_usd * exp(blended_log_ratio)))
//
// Odds (display-only, never used to rank): the launch record of the
// protocol's own TVL band crossed with its own category — how many
// protocols in that band x category already have a token (launched) out
// of how many are in the record at all (priced + pre-token) — shrunk
// toward the global launch rate 128/470 with a prior of 10:
//   odds = (launched + 10 * (128/470)) / (total + 10)
// The record counts the target row itself in the total (it is a member
// of its own band x category); a pre-token target can never count as
// launched. Unit check: sentora-curator (Risk Curators, TVL
// $2,757,585,593, band >= $500M) sits in a record of 0 launched / 4
// total, so odds = (0 + 10 * 128/470) / 14 = 0.1945.
//
// Net-per-hour farm verdicts: expected value = implied_value_usd * odds
// (unrounded odds), spread over the farm plan's hours, minus costs per
// hour (deposit gas + $2/week gas + a 5%/yr opportunity cost on the
// locked capital). The 5%/yr is an ASSUMPTION, labelled wherever the
// verdict is shown. The $/hour figures are hypothetical-EV-per-hour for
// ranking lanes only, NOT expected farmer earnings: the snapshot carries
// no airdrop-allocation share, so no payout can be derived, and the only
// honest cash figure in the formula is the costs/hour (~$0.02).
//
// No network, no imports, no state: every function here is pure.

// ---------------------------------------------------------------- constants

/** Fitted global log-ratio model: intercept of ln(mcap_usd / tvl_usd). */
export const INTERCEPT_LOG = -1.8356;
/** Fitted global log-ratio model: slope on ln(tvl_usd / reference). */
export const TVL_ELASTICITY = -0.4777;
/** Reference TVL the slope is measured against, in whole US dollars. */
export const REFERENCE_TVL_USD = 100_000_000;
/** exp(INTERCEPT_LOG): the model multiple at the reference TVL. Display only. */
export const BASE_MULTIPLE = 0.1595;
/** Weight of the peer median in the blended log-ratio (0.9 model / 0.1 peer). */
export const PEER_WEIGHT = 0.1;
/** How many nearest priced peers feed the peer median. */
export const PEER_K = 5;
/** Prior strength (in protocols) shrinking the odds toward the global rate. */
export const ODDS_PRIOR = 10;
/** Priced protocols in the snapshot: mcap_usd > 0 and tvl_usd > 0. */
export const ODDS_LAUNCHED_TOTAL = 128;
/** Record universe: priced (128) + pre-token (342) protocols. */
export const ODDS_UNIVERSE_TOTAL = 470;
/** Global launch rate, kept exact as a fraction; 0.2723 is its 4dp display. */
export const ODDS_GLOBAL_RATE_NUMERATOR = 128;
export const ODDS_GLOBAL_RATE_DENOMINATOR = 470;
/** Global launch rate rounded to 4dp, for display in the model object. */
export const ODDS_GLOBAL_RATE_DISPLAY = 0.2723;
/** Held-out MAE-log, slug-alternating split, fit A test B. */
export const HELD_OUT_MAE_LOG_AB = 1.5683;
/** Held-out MAE-log, slug-alternating split, fit B test A. */
export const HELD_OUT_MAE_LOG_BA = 1.5782;
/** Walk-forward MAE-log (fit listed <= 2024-02-18, test newer). */
export const WALK_FORWARD_MAE_LOG = 1.5919;
/** Opportunity cost on locked capital, per year. An ASSUMPTION, not a fact. */
export const OPPORTUNITY_RATE_PER_YEAR = 0.05;
/** Weekly gas budget for a live farm position, in whole US dollars. */
export const WEEKLY_GAS_USD = 2;
/** Watchlist floor in the snapshot, in whole US dollars. */
export const WATCHLIST_FLOOR_USD = 50_000_000;
/** Rows on the board: 40 watchlist + 158 early pre-token by TVL. */
export const BOARD_ROWS = 198;
/** Extra rows beyond the watchlist, taken by TVL. */
export const EXTRA_ROWS = 158;
/** Model version stamped into the dashboard's data. */
export const MODEL_VERSION = "radar-4-fitted";

// ---------------------------------------------------------------- snapshot types

/** One protocol row of the sealed snapshot (its ten fields, as fetched). */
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

/** The sealed snapshot: protocols, the watchlist, and the fetch date. */
export interface Snapshot {
  as_of: string;
  source?: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

// ---------------------------------------------------------------- board types

/** The launch record behind one row's odds (target included in total). */
export interface OddsRecord {
  launched: number;
  total: number;
}

/** The net-per-hour farm verdict for one board row. */
export interface FarmVerdict {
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

/** The four integrity checks carried by every board row. */
export interface Integrity {
  passed: boolean;
  checks: string[];
}

/** One ranked board row, as written to board.json and data.js alike. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string;
  chain: string;
  tvl_usd: number;
  mcap_usd: number | null;
  implied_value_usd: number;
  odds: number;
  odds_record: OddsRecord;
  lane: string;
  farm: FarmVerdict;
  farm_steps: string[];
  integrity: Integrity;
}

/** One farm lane with its medians over its rows. */
export interface LaneSummary {
  name: string;
  rows: number;
  median_net_per_hour_usd: number;
  median_gross_per_hour_usd: number;
  median_expected_value_usd: number;
  median_total_cost_usd: number;
}

/** The model object the dashboard renders its model panel from. */
export interface ModelInfo {
  version: string;
  intercept_log: number;
  tvl_elasticity: number;
  reference_tvl_usd: number;
  base_multiple: number;
  peer_weight: number;
  peer_k: number;
  odds_prior: number;
  odds_global_rate: number;
  held_out_mae_log_ab: number;
  held_out_mae_log_ba: number;
  walk_forward_mae_log: number;
  rejected: string[];
  net_per_hour: {
    opportunity_rate_per_year: number;
    honesty_note: string;
  };
}

/** Everything buildBoard returns: rows, lanes, and the model object. */
export interface BuiltBoard {
  as_of: string;
  model: ModelInfo;
  lanes: LaneSummary[];
  watchlist: string[];
  rows: BoardRow[];
}

// ---------------------------------------------------------------- small helpers

/** Median of a non-empty list of finite numbers. */
export function median(values: number[]): number {
  if (values.length === 0) throw new Error("median of an empty list");
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid]!;
  return (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Round to 2 decimal places (money display). */
export function round2(x: number): number {
  return Math.round(x * 100) / 100;
}

/** Round to 4 decimal places (odds and small-money display). */
export function round4(x: number): number {
  return Math.round(x * 10000) / 10000;
}

/** Whole dollars with thousands separators, for farm-step text. */
export function dollars(x: number): string {
  return Math.round(x).toLocaleString("en-US");
}

// ---------------------------------------------------------------- classification

/**
 * A priced protocol: it records a token with a positive market cap and a
 * positive TVL. Sixteen snapshot rows record mcap_usd <= 0 (one of them
 * -1); all of them are excluded from every fit and every peer set.
 */
export function isPriced(p: SnapshotProtocol): boolean {
  return p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0;
}

/**
 * A pre-token protocol: the snapshot records no token for it at all
 * (both gecko_id and symbol are null). This is the stricter of the two
 * no-token readings — mcap_usd alone is null for 614 rows, most of which
 * do record a token id — and it is the reading the 342-count in the
 * model-fit record uses.
 */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.gecko_id === null && p.symbol === null;
}

/** TVL band index: 0 <$50M, 1 $50-100M, 2 $100-500M, 3 >= $500M. */
export function tvlBand(tvlUsd: number): number {
  if (tvlUsd < 50_000_000) return 0;
  if (tvlUsd < 100_000_000) return 1;
  if (tvlUsd < 500_000_000) return 2;
  return 3;
}

/**
 * Days from a protocol's first listing to the snapshot date, or null
 * when the snapshot records no listing date. The snapshot date is the
 * reference: a protocol listed 2025-10-03 is 407 days old on 2026-11-14.
 */
export function ageDays(p: SnapshotProtocol, asOf: string): number | null {
  if (p.listed_at === null) return null;
  const listed = Date.parse(`${p.listed_at}T00:00:00Z`);
  const ref = Date.parse(`${asOf}T00:00:00Z`);
  if (Number.isNaN(listed) || Number.isNaN(ref)) return null;
  return Math.floor((ref - listed) / 86_400_000);
}

// ---------------------------------------------------------------- the value model

/** The global TVL model, in log-ratio space, for one TVL. */
export function modelLogRatio(tvlUsd: number): number {
  return INTERCEPT_LOG + TVL_ELASTICITY * Math.log(tvlUsd / REFERENCE_TVL_USD);
}

/**
 * The log-ratios ln(mcap_usd / tvl_usd) of the target's PEER_K nearest
 * priced peers, nearest first. Ordering: same category first, then
 * |ln TVL difference| ascending, then slug ascending — a total order,
 * so the peer set is deterministic. The target itself is never a peer:
 * board rows are pre-token, and priced rows are the only peer pool.
 */
export function nearestPeerLogRatios(
  target: SnapshotProtocol,
  priced: SnapshotProtocol[],
): number[] {
  const targetLogTvl = Math.log(target.tvl_usd);
  const ranked = priced
    .filter((q) => q.slug !== target.slug)
    .map((q) => ({
      sameCategory: q.category === target.category ? 0 : 1,
      tvlGap: Math.abs(Math.log(q.tvl_usd) - targetLogTvl),
      slug: q.slug,
      logRatio: Math.log(q.mcap_usd! / q.tvl_usd),
    }))
    .sort(
      (a, b) =>
        a.sameCategory - b.sameCategory ||
        a.tvlGap - b.tvlGap ||
        (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0),
    );
  return ranked.slice(0, PEER_K).map((r) => r.logRatio);
}

/** Median peer log-ratio for one protocol (the peer anchor). */
export function peerLogRatio(
  target: SnapshotProtocol,
  priced: SnapshotProtocol[],
): number {
  return median(nearestPeerLogRatios(target, priced));
}

/** Blended log-ratio: 0.9 global model, 0.1 peer median. */
export function blendedLogRatio(
  target: SnapshotProtocol,
  priced: SnapshotProtocol[],
): number {
  return (
    (1 - PEER_WEIGHT) * modelLogRatio(target.tvl_usd) +
    PEER_WEIGHT * peerLogRatio(target, priced)
  );
}

/**
 * Implied launch value in whole dollars: TVL times exp(blended
 * log-ratio), rounded, floored at $1. Unit check: sentora-curator
 * $108,328,967; steakhouse-financial $108,248,232; gauntlet
 * $68,692,464; veda $64,066,801; usdd $49,452,271.
 */
export function impliedValueUsd(
  target: SnapshotProtocol,
  priced: SnapshotProtocol[],
): number {
  const value = target.tvl_usd * Math.exp(blendedLogRatio(target, priced));
  return Math.max(1, Math.round(value));
}

// ---------------------------------------------------------------- odds (display-only)

/**
 * Launch odds for one protocol from its TVL band x category record.
 *
 * The record counts the priced protocols (launched) and the pre-token
 * protocols (not yet launched) in the same band and category, over the
 * whole record universe — and it counts the target row itself in the
 * total, because the target is a member of its own band x category. A
 * pre-token target can never count as launched. The raw count is shrunk
 * toward the global launch rate with a prior of 10:
 *
 *   odds = (launched + 10 * (128/470)) / (total + 10)
 *
 * The global rate is kept as the exact fraction 128/470 while computing;
 * 0.2723 is only its 4dp display. Odds never feed the ranking: the
 * EV-ranking test lost Spearman on both held-out directions (0.457 /
 * 0.419 value-only against 0.405 / 0.340 value x odds), so odds stay
 * display-only — this is the third odds-as-signal failure (v3's fitted
 * alpha and multiplicative forms failed as well).
 */
export function launchOdds(
  target: SnapshotProtocol,
  recordPool: SnapshotProtocol[],
): { odds: number; record: OddsRecord } {
  const band = tvlBand(target.tvl_usd);
  let launched = 0;
  let total = 0;
  for (const q of recordPool) {
    if (tvlBand(q.tvl_usd) !== band) continue;
    if (q.category !== target.category) continue;
    total += 1;
    if (isPriced(q)) launched += 1;
  }
  const globalRate =
    ODDS_GLOBAL_RATE_NUMERATOR / ODDS_GLOBAL_RATE_DENOMINATOR;
  const odds = (launched + ODDS_PRIOR * globalRate) / (total + ODDS_PRIOR);
  return { odds, record: { launched, total } };
}

// ---------------------------------------------------------------- farm verdicts

/** Capital at risk: $200 at TVL >= $1B, $100 at >= $100M, else $50. */
export function capitalUsd(tvlUsd: number): number {
  if (tvlUsd >= 1_000_000_000) return 200;
  if (tvlUsd >= 100_000_000) return 100;
  return 50;
}

/**
 * Hold in days from the protocol's age: 45 when the listing date is
 * unknown, 90 when younger than 180 days, 60 when younger than a year,
 * else 30. Older protocols need less waiting because their record is
 * longer; the youngest need the longest runway.
 */
export function holdDays(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 90;
  if (age < 365) return 60;
  return 30;
}

/** Deposit gas: $8 on a $200 position, else $4. */
export function depositGasUsd(capital: number): number {
  return capital >= 200 ? 8 : 4;
}

/**
 * The net-per-hour farm verdict for one row, from the row's own figures
 * plus the fitted model — nothing invented.
 *
 *   expected_value_usd = implied_value_usd * odds   (odds UNROUNDED)
 *   gross_per_hour     = expected_value / (hold_days * 24)
 *   costs_per_hour     = (deposit_gas + weekly_gas + opp_cost)
 *                          / (hold_days * 24)
 *   net_per_hour       = gross_per_hour - costs_per_hour
 *
 * where weekly_gas = $2/week over the hold (2 * hold_days / 7) and
 * opp_cost = capital * 5%/yr * hold_days/365. The 5%/yr is an
 * ASSUMPTION: it is printed next to every verdict, and the
 * gross-of-capital-cost figure ships alongside so a reader can see the
 * assumption costs almost nothing here.
 *
 * Worked example (must reproduce exactly): sentora-curator, age 407
 * days -> hold 30, capital $200, deposit $8, weekly $8.57, opp $0.82,
 * total cost $17.39, EV $21,073,112.12, net/hour $29,268.19.
 */
export function farmVerdict(
  impliedValue: number,
  odds: number,
  tvlUsd: number,
  age: number | null,
): FarmVerdict {
  const capital = capitalUsd(tvlUsd);
  const hold = holdDays(age);
  const depositGas = depositGasUsd(capital);
  const weeklyGas = WEEKLY_GAS_USD * (hold / 7);
  const oppCost = capital * OPPORTUNITY_RATE_PER_YEAR * (hold / 365);
  const totalCost = depositGas + weeklyGas + oppCost;
  const expectedValue = impliedValue * odds;
  const hours = hold * 24;
  const grossPerHour = expectedValue / hours;
  const costsPerHour = totalCost / hours;
  return {
    capital_usd: capital,
    hold_days: hold,
    deposit_gas_usd: depositGas,
    weekly_gas_usd: round4(weeklyGas),
    opp_cost_usd: round4(oppCost),
    total_cost_usd: round4(totalCost),
    expected_value_usd: round2(expectedValue),
    gross_per_hour_usd: grossPerHour,
    costs_per_hour_usd: costsPerHour,
    net_per_hour_usd: grossPerHour - costsPerHour,
    gross_of_capital_cost_per_hour_usd:
      (expectedValue - depositGas - weeklyGas) / hours,
  };
}

// ---------------------------------------------------------------- farm lanes

/**
 * The four farm lanes, as category sets. Derived by semantic grouping of
 * the snapshot's 53 categories, then verified against the lane counts
 * and per-lane medians the model-fit record reports: Lending 28 rows
 * (median net/hour $2,538.14), DEX & Trading 38 ($1,401.73), Yield &
 * Restaking 106 ($1,687.64), Infra & Other 26 ($2,624.72), all-board
 * median $1,875.63.
 *
 * Two placements are data-driven, not obvious from the names alone:
 * Privacy sits in DEX & Trading (its one board row is a privacy pool
 * that trades), and Basis Trading sits in Infra & Other while RWA sits
 * in Yield & Restaking — the counts and medians only close that way.
 * Every other placement follows the plain meaning of the category:
 * lending and collateral work in Lending; exchanges, derivatives and
 * markets in DEX & Trading; vaults, staking, restaking and capital
 * allocation in Yield & Restaking; chains, bridges, payments and the
 * rest in Infra & Other. A category this file does not name falls in
 * Infra & Other, so no board row is ever lane-less.
 */
export const LANE_CATEGORIES: Record<string, string[]> = {
  Lending: [
    "Lending",
    "CDP",
    "CDP Manager",
    "Collateral Markets",
    "Uncollateralized Lending",
  ],
  "DEX & Trading": [
    "Dexs",
    "Derivatives",
    "Interest Rate Derivatives",
    "Prediction Market",
    "Privacy",
  ],
  "Yield & Restaking": [
    "Dual-Token Stablecoin",
    "Farm",
    "Leveraged Farming",
    "Liquidity Manager",
    "Onchain Capital Allocator",
    "RWA",
    "Restaking",
    "Risk Curators",
    "Stablecoin Wrapper",
    "Staking Pool",
    "Yield",
    "Yield Aggregator",
  ],
  "Infra & Other": [
    "Anchor BTC",
    "Basis Trading",
    "CeDeFi",
    "Chain",
    "Cross Chain Bridge",
    "Crypto Card Issuer",
    "Decentralized BTC",
    "Governance Incentives",
    "Indexes",
    "Insurance",
    "Options Vault",
    "OTC Marketplace",
    "Payments",
  ],
};

/** The lane names, in the order the dashboard lists them. */
export const LANE_NAMES = [
  "Lending",
  "DEX & Trading",
  "Yield & Restaking",
  "Infra & Other",
] as const;

/** Which lane a category belongs to (Infra & Other when unnamed). */
export function laneForCategory(category: string | null): string {
  if (category === null) return "Infra & Other";
  for (const name of LANE_NAMES) {
    if (LANE_CATEGORIES[name]!.includes(category)) return name;
  }
  return "Infra & Other";
}

// ---------------------------------------------------------------- board selection

/** Categories the watchlist rule keeps off the board's extra rows. */
export const EXCLUDED_CATEGORIES = new Set([
  "Bridge",
  "Canonical Bridge",
  "Liquid Staking",
  "Liquid Restaking",
  "Restaked BTC",
  "CEX",
]);

/** Exchange names a protocol name must not begin with. */
export const EXCHANGE_PREFIXES = [
  "Binance",
  "Coinbase",
  "Bybit",
  "Kraken",
  "Bitget",
  "OKX",
  "Bitfinex",
  "Gemini",
];

/**
 * A version marker at the end of a name: a space followed by V2, v2,
 * 2.0, V3, v3 or 3.0. The house rule lists V2, v2 and 2.0 "or the
 * like"; later versions (V3 family) read as "the like". Names ending
 * in V1 are not treated as version-marked here: the rule's examples
 * are all later versions, and the board's V1 rows (metric-v1,
 * privacy-pools-v1) are genuine first versions, not re-releases.
 */
export const VERSION_MARKER = /\s(V2|v2|2\.0|V3|v3|3\.0)\s*$/;

/** A whole word wrapped, staked or staking anywhere in a name. */
export const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/**
 * Whether a pre-token protocol is excluded from the board's extra rows
 * by the watchlist-style rules: its category is a bridge / liquid
 * staking / restaked-BTC / CEX category, its name begins with an
 * exchange's name, ends in a version marker, or carries a whole word
 * wrapped, staked or staking. The parent-protocol part of the house
 * rule cannot be checked from the snapshot (it carries no parent
 * field), so it is not applied here — the watchlist itself already
 * embodies it.
 */
export function isExcludedFromExtras(p: SnapshotProtocol): boolean {
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return true;
  if (EXCHANGE_PREFIXES.some((prefix) => p.name.startsWith(prefix))) {
    return true;
  }
  if (VERSION_MARKER.test(p.name)) return true;
  if (WRAPPED_WORD.test(p.name)) return true;
  return false;
}

/**
 * The board's rows, before ranking: every watchlist protocol, plus the
 * EXTRA_ROWS pre-token protocols with the most TVL among the ones the
 * watchlist leaves out and the exclusion rules keep. "Early" here means
 * pre-token and below the house's watchlist rule, not young: the
 * highest-TVL pre-token protocols include above-floor ones the
 * watchlist itself leaves out (sentora-curator at $2.76B is the board's
 * top row and is not on the watchlist). Selection is by TVL descending,
 * slug ascending on ties — a total order, so the board is deterministic.
 */
export function selectBoardProtocols(snapshot: Snapshot): SnapshotProtocol[] {
  const bySlug = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const watchlist = snapshot.watchlist
    .map((slug) => bySlug.get(slug))
    .filter((p): p is SnapshotProtocol => p !== undefined);
  const watchlistSlugs = new Set(snapshot.watchlist);
  const extras = snapshot.protocols
    .filter((p) => isPreToken(p))
    .filter((p) => !watchlistSlugs.has(p.slug))
    .filter((p) => !isExcludedFromExtras(p))
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1))
    .slice(0, EXTRA_ROWS);
  return [...watchlist, ...extras];
}

// ---------------------------------------------------------------- farm steps

/**
 * Six concrete farm steps for one row, each 20-600 characters, built
 * only from the row's own figures: its name, first chain, lane,
 * capital, hold days, gas budget, implied value and odds. No slogans,
 * no invented numbers: every dollar and day in the text is one the
 * model computed for this row.
 */
export function buildFarmSteps(row: {
  name: string;
  chain: string;
  lane: string;
  tvl_usd: number;
  implied_value_usd: number;
  odds: number;
  farm: FarmVerdict;
}): string[] {
  const f = row.farm;
  const oddsPct = (row.odds * 100).toFixed(2);
  return [
    `Open ${row.name} on ${row.chain} and connect a wallet holding at least $${f.capital_usd} plus $${f.deposit_gas_usd} for the deposit gas.`,
    `Deposit $${f.capital_usd} into the ${row.lane} position on ${row.chain} and confirm the $${f.deposit_gas_usd} deposit gas charge before continuing.`,
    `Budget $${round2(f.weekly_gas_usd)} total gas for ${f.hold_days} days of weekly check-ins at $2 per week on ${row.chain}.`,
    `Hold the position for ${f.hold_days} days; the model implies $${dollars(row.implied_value_usd)} at launch odds ${oddsPct}%, from $${dollars(row.tvl_usd)} TVL.`,
    `Check ${row.name} weekly on ${row.chain}; exit early if TVL falls below $${dollars(row.tvl_usd)} or the position stops earning.`,
    `Withdraw after ${f.hold_days} days, pay the final gas from the $${round2(f.total_cost_usd)} total-cost budget, and record the outcome.`,
  ];
}

// ---------------------------------------------------------------- integrity

/**
 * Four integrity checks per row. All four must pass on all 198 rows
 * (0 failures): the implied value is a positive whole number of
 * dollars, the TVL is positive, the slug is one of the snapshot's
 * protocols, and the farm plan is exactly 6 steps of 20-600 characters
 * each. A failed check is reported as a fail line, never hidden.
 */
export function integrityChecks(
  row: BoardRow,
  snapshotSlugs: Set<string>,
): Integrity {
  const checks: string[] = [];
  checks.push(
    Number.isInteger(row.implied_value_usd) && row.implied_value_usd > 0
      ? "pass: implied_value_usd is a positive integer"
      : "fail: implied_value_usd is not a positive integer",
  );
  checks.push(
    row.tvl_usd > 0
      ? "pass: tvl_usd is positive"
      : "fail: tvl_usd is not positive",
  );
  checks.push(
    snapshotSlugs.has(row.slug)
      ? "pass: slug is present in the snapshot"
      : "fail: slug is not present in the snapshot",
  );
  const stepsOk =
    row.farm_steps.length === 6 &&
    row.farm_steps.every((s) => {
      const n = s.trim().length;
      return n >= 20 && n <= 600;
    });
  checks.push(
    stepsOk
      ? "pass: farm_steps has 6 steps of 20-600 characters each"
      : "fail: farm_steps is not 6 steps of 20-600 characters each",
  );
  return { passed: checks.every((c) => c.startsWith("pass:")), checks };
}

// ---------------------------------------------------------------- model info

/** The model object the dashboard renders, from the constants above. */
export function modelInfo(): ModelInfo {
  return {
    version: MODEL_VERSION,
    intercept_log: INTERCEPT_LOG,
    tvl_elasticity: TVL_ELASTICITY,
    reference_tvl_usd: REFERENCE_TVL_USD,
    base_multiple: BASE_MULTIPLE,
    peer_weight: PEER_WEIGHT,
    peer_k: PEER_K,
    odds_prior: ODDS_PRIOR,
    odds_global_rate: ODDS_GLOBAL_RATE_DISPLAY,
    held_out_mae_log_ab: HELD_OUT_MAE_LOG_AB,
    held_out_mae_log_ba: HELD_OUT_MAE_LOG_BA,
    walk_forward_mae_log: WALK_FORWARD_MAE_LOG,
    rejected: [
      "per-category median (in-sample x3.45, held-out best 1.5984/1.5880)",
      "per-category OLS",
      "odds as ranking signal (Spearman 0.457/0.419 vs 0.405/0.340)",
    ],
    net_per_hour: {
      opportunity_rate_per_year: OPPORTUNITY_RATE_PER_YEAR,
      honesty_note:
        "Hypothetical EV/hour (ranking signal, not expected earnings)",
    },
  };
}

// ---------------------------------------------------------------- build the board

/**
 * Lane medians over the built rows: median net/hour, gross/hour,
 * expected value and total cost, plus the row count. Medians are
 * rounded to 2dp for display; the rows themselves keep full precision.
 */
export function laneSummaries(rows: BoardRow[]): LaneSummary[] {
  return LANE_NAMES.map((name) => {
    const laneRows = rows.filter((r) => r.lane === name);
    return {
      name,
      rows: laneRows.length,
      median_net_per_hour_usd: round2(
        median(laneRows.map((r) => r.farm.net_per_hour_usd)),
      ),
      median_gross_per_hour_usd: round2(
        median(laneRows.map((r) => r.farm.gross_per_hour_usd)),
      ),
      median_expected_value_usd: round2(
        median(laneRows.map((r) => r.farm.expected_value_usd)),
      ),
      median_total_cost_usd: round2(
        median(laneRows.map((r) => r.farm.total_cost_usd)),
      ),
    };
  });
}

/**
 * Build the whole board from the snapshot.
 *
 * 1. Priced pool: the 128 protocols with mcap_usd > 0 and tvl_usd > 0
 *    (peer pool and odds numerator source).
 * 2. Record pool: priced (128) + pre-token (342) = 470 protocols
 *    (odds denominator source).
 * 3. Selection: the 40 watchlist rows plus the 158 highest-TVL
 *    pre-token extras the exclusion rules keep.
 * 4. Per row: implied value from the blended model, odds from the
 *    band x category record, farm verdict from the row's own figures,
 *    six farm steps, four integrity checks.
 * 5. Ranking: implied value descending, slug ascending on ties; ranks
 *    1..198. The gate requires the implied values to be distinct and
 *    non-increasing with rank — a tie throws here instead of shipping
 *    a board the gate would refuse.
 */
export function buildBoard(snapshot: Snapshot): BuiltBoard {
  const priced = snapshot.protocols.filter(isPriced);
  const recordPool = snapshot.protocols.filter(
    (p) => isPriced(p) || isPreToken(p),
  );
  const selected = selectBoardProtocols(snapshot);
  if (selected.length !== BOARD_ROWS) {
    throw new Error(
      `board selection produced ${selected.length} rows, expected ${BOARD_ROWS}`,
    );
  }
  const snapshotSlugs = new Set(snapshot.protocols.map((p) => p.slug));

  const unranked: BoardRow[] = selected.map((p) => {
    const implied = impliedValueUsd(p, priced);
    const { odds, record } = launchOdds(p, recordPool);
    const age = ageDays(p, snapshot.as_of);
    const farm = farmVerdict(implied, odds, p.tvl_usd, age);
    const category = p.category ?? "Uncategorized";
    const row: BoardRow = {
      rank: 0,
      slug: p.slug,
      name: p.name,
      category,
      chain: p.chains.length > 0 ? p.chains[0]! : "Unknown",
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      implied_value_usd: implied,
      odds: round4(odds),
      odds_record: record,
      lane: laneForCategory(p.category),
      farm,
      farm_steps: [],
      integrity: { passed: false, checks: [] },
    };
    row.farm_steps = buildFarmSteps(row);
    row.integrity = integrityChecks(row, snapshotSlugs);
    if (!row.integrity.passed) {
      throw new Error(
        `integrity failed for ${row.slug}: ${row.integrity.checks.join("; ")}`,
      );
    }
    return row;
  });

  unranked.sort(
    (a, b) =>
      b.implied_value_usd - a.implied_value_usd ||
      (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0),
  );
  for (let i = 1; i < unranked.length; i++) {
    if (unranked[i]!.implied_value_usd === unranked[i - 1]!.implied_value_usd) {
      throw new Error(
        `tied implied value at ranks ${i} and ${i + 1} ` +
          `(${unranked[i]!.slug} / ${unranked[i - 1]!.slug}): ` +
          "the board must rank strictly by value",
      );
    }
  }
  unranked.forEach((row, i) => {
    row.rank = i + 1;
  });

  return {
    as_of: snapshot.as_of,
    model: modelInfo(),
    lanes: laneSummaries(unranked),
    watchlist: [...snapshot.watchlist],
    rows: unranked,
  };
}
