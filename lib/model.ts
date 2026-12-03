// lib/model.ts — Token Launch Radar v5: value model, odds, lanes, farm plans.
//
// Pure functions only: no I/O, no network, no clock. The model is the v3
// formula KEPT EXACTLY (diagnosis-v5: 24 candidates tested, none beats v3
// on both held-out directions AND walk-forward, so nothing new ships).
//
//   model_log_ratio   = -1.8356 + (-0.4777) * ln(tvl_usd / 100_000_000)
//   peer_log_ratio    = median ln(mcap_usd / tvl_usd) over the 5 nearest
//                       priced peers (same-category first, then
//                       |ln TVL diff|, then slug; the protocol itself is
//                       never its own peer)
//   blended_log_ratio = 0.9 * model_log_ratio + 0.1 * peer_log_ratio
//   implied_value_usd = max(1, round(tvl_usd * exp(blended_log_ratio)))
//
// Held-out 2x (slug-sorted A/B, 64/64) MAE-log 1.5683 / 1.5782;
// walk-forward (fit <= 2024-02-18, train 48 / test 47) MAE-log 1.5919.

export const INTERCEPT_LOG = -1.8356;
export const TVL_ELASTICITY = -0.4777;
export const REFERENCE_TVL_USD = 100_000_000;
export const BASE_MULTIPLE = 0.1595; // display only: exp(INTERCEPT_LOG)
export const PEER_WEIGHT = 0.1;
export const PEER_K = 5;

// Odds (display-only, v3 rule): TVL band x own category, smoothed toward
// the global launch rate with a pseudo-count of 10.
// Global rate 128/470: 128 priced protocols (mcap_usd > 0) out of 470
// protocols that are either priced or strictly pre-token (no token marker
// at all: mcap_usd, gecko_id and symbol all null). Protocols carrying a
// token marker but no market cap (288 of them) sit in neither bucket:
// their record names a token but prices none, so they count in neither
// the launched nor the total of any odds cell.
export const GLOBAL_LAUNCHED = 128;
export const GLOBAL_TOTAL = 470;
export const PRIOR_COUNT = 10;
export const GLOBAL_RATE = GLOBAL_LAUNCHED / GLOBAL_TOTAL; // 0.27234...

// Held-out / walk-forward numbers, for the data.js model block.
export const MODEL_NAME = 'v3 (kept)';
export const MODEL_VERSION = 'v3';
export const HELD_OUT_MAE_LOG_AB = 1.5683;
export const HELD_OUT_MAE_LOG_BA = 1.5782;
export const WALK_FORWARD_MAE_LOG = 1.5919;

// Farm-plan inputs (from the v4 diagnosis, kept for v5).
export const CAPITAL_AT_TVL_1B = 200;
export const CAPITAL_AT_TVL_100M = 100;
export const CAPITAL_DEFAULT = 50;
export const DEPOSIT_GAS_LARGE = 8; // when capital >= $200
export const DEPOSIT_GAS_SMALL = 4;
export const WEEKLY_GAS = 2; // dollars per week of the hold

export const LANE_NAMES = [
  'Lending',
  'DEX & Trading',
  'Yield & Restaking',
  'Infra & Other',
] as const;
export type LaneName = (typeof LANE_NAMES)[number];

/** One protocol row of the sealed snapshot (exactly its ten fields). */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null; // 'YYYY-MM-DD' or null
  gecko_id: string | null;
  symbol: string | null;
}

/** A protocol priced by the market: mcap_usd > 0 and tvl_usd > 0. */
export function isPriced(p: SnapshotProtocol): boolean {
  return (p.mcap_usd ?? 0) > 0 && (p.tvl_usd ?? 0) > 0;
}

/**
 * has_token (board + dashboard flag): the record carries any token marker
 * — a market cap, a gecko_id, or a symbol. "Records no token" is the
 * record's claim, never proof the protocol has none.
 */
export function hasToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd !== null || p.gecko_id !== null || p.symbol !== null;
}

/** Strictly pre-token: no token marker of any kind in the record. */
export function isStrictlyPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Median of a non-empty number list (even count: mean of the two middles). */
export function median(values: number[]): number {
  const xs = values.slice().sort((a, b) => a - b);
  const m = Math.floor(xs.length / 2);
  return xs.length % 2 === 1 ? xs[m]! : (xs[m - 1]! + xs[m]!) / 2;
}

/** ln(mcap_usd / tvl_usd) for a priced protocol. */
export function logRatio(p: SnapshotProtocol): number {
  return Math.log(p.mcap_usd! / p.tvl_usd);
}

/** The TVL-only leg of the model. */
export function modelLogRatio(tvlUsd: number): number {
  return INTERCEPT_LOG + TVL_ELASTICITY * Math.log(tvlUsd / REFERENCE_TVL_USD);
}

/**
 * Peer leg: median ln(mcap/TVL) over the PEER_K nearest priced peers.
 * Ordering: same category first, then |ln TVL difference|, then slug.
 * The protocol itself is never a peer (excluded by slug).
 */
export function peerLogRatio(
  target: SnapshotProtocol,
  pricedPool: SnapshotProtocol[],
): number {
  const cands = pricedPool.filter((p) => p.slug !== target.slug);
  const targetLnTvl = Math.log(target.tvl_usd);
  cands.sort((a, b) => {
    const sameA = a.category !== null && a.category === target.category ? 0 : 1;
    const sameB = b.category !== null && b.category === target.category ? 0 : 1;
    if (sameA !== sameB) return sameA - sameB;
    const dA = Math.abs(Math.log(a.tvl_usd) - targetLnTvl);
    const dB = Math.abs(Math.log(b.tvl_usd) - targetLnTvl);
    if (dA !== dB) return dA - dB;
    return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
  });
  return median(cands.slice(0, PEER_K).map((p) => logRatio(p)));
}

/** Blended log-ratio: 0.9 model + 0.1 peer. */
export function blendedLogRatio(
  target: SnapshotProtocol,
  pricedPool: SnapshotProtocol[],
): number {
  return (
    (1 - PEER_WEIGHT) * modelLogRatio(target.tvl_usd) +
    PEER_WEIGHT * peerLogRatio(target, pricedPool)
  );
}

/** Implied value in whole dollars, floored at $1. */
export function impliedValueUsd(
  target: SnapshotProtocol,
  pricedPool: SnapshotProtocol[],
): number {
  return Math.max(1, Math.round(target.tvl_usd * Math.exp(blendedLogRatio(target, pricedPool))));
}

/** TVL band index: 0 <$50M, 1 $50-100M, 2 $100-500M, 3 >=$500M. */
export function tvlBand(tvlUsd: number): number {
  if (tvlUsd < 50_000_000) return 0;
  if (tvlUsd < 100_000_000) return 1;
  if (tvlUsd < 500_000_000) return 2;
  return 3;
}

export interface OddsCell {
  launched: number;
  total: number;
}

/**
 * Odds table keyed by `${band}|${category}`. A cell's population is the
 * priced protocols plus the strictly pre-token ones in that cell; the
 * launched count is the priced ones. Marker-only rows (token named, no
 * market cap) are in no cell's population.
 */
export function buildOddsTable(
  protocols: SnapshotProtocol[],
): Map<string, OddsCell> {
  const table = new Map<string, OddsCell>();
  for (const p of protocols) {
    const priced = isPriced(p);
    if (!priced && !isStrictlyPreToken(p)) continue;
    const key = `${tvlBand(p.tvl_usd)}|${p.category ?? 'Unknown'}`;
    const cell = table.get(key) ?? { launched: 0, total: 0 };
    cell.total += 1;
    if (priced) cell.launched += 1;
    table.set(key, cell);
  }
  return table;
}

/**
 * Launch odds for one protocol, display-only (never a ranking input):
 * (launched + 10 * 0.2723...) / (total + 10). A cell with no population
 * at all still yields the smoothed global rate.
 */
export function launchOdds(p: SnapshotProtocol, table: Map<string, OddsCell>): number {
  const key = `${tvlBand(p.tvl_usd)}|${p.category ?? 'Unknown'}`;
  const cell = table.get(key) ?? { launched: 0, total: 0 };
  const odds = (cell.launched + PRIOR_COUNT * GLOBAL_RATE) / (cell.total + PRIOR_COUNT);
  return Math.round(odds * 1e6) / 1e6;
}

/**
 * Lane from the category name. This MUST match the dashboard's laneOf in
 * dashboard/app.js exactly (same order, same tests), because the dashboard
 * derives the lane from the category itself and the lane medians in
 * data.js are grouped by this function.
 *
 *   Lending         — category contains "lend" (Lending, Uncollateralized
 *                     Lending, Collateral Markets is not lending: it has
 *                     no "lend" in it, so it lands in Infra & Other)
 *   DEX & Trading   — dex | trad | deriv | perp | option | predict | spot
 *                     | aggregat (Dexs, Derivatives, Basis Trading,
 *                     Prediction Market, Options, Options Vault, Yield
 *                     Aggregator via "aggregat", DEX-adjacent names)
 *   Yield & Restaking — yield | restak | farm | liquid (Yield, Liquid
 *                     Staking, Liquid Restaking, Restaking, Restaked BTC,
 *                     Leveraged Farming, Farm, Liquidity Manager)
 *   Infra & Other   — everything else (CEX, Bridge, RWA, CDP, Chain, ...)
 */
export function laneOf(category: string | null): LaneName {
  const c = (category ?? '').toLowerCase();
  if (c.indexOf('lend') >= 0) return 'Lending';
  if (/dex|trad|deriv|perp|option|predict|spot|aggregat/.test(c)) return 'DEX & Trading';
  if (/yield|restak|farm|liquid/.test(c)) return 'Yield & Restaking';
  return 'Infra & Other';
}

/**
 * Age in whole days between listed_at and the snapshot's as_of date
 * (UTC calendar days), floored at 0; null when listed_at is null.
 */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const parse = (s: string): number => {
    const [y, m, d] = s.split('-').map((x) => Number(x));
    return Date.UTC(y!, m! - 1, d!);
  };
  return Math.max(0, Math.round((parse(asOf) - parse(listedAt)) / 86_400_000));
}

export interface FarmInputs {
  capitalUsd: number;
  holdDays: number;
  depositGasUsd: number;
  weeklyGasUsd: number;
  weeks: number;
  /** Total plan cost: capital at risk + deposit gas + exit gas + weekly gas. */
  totalCostUsd: number;
}

/**
 * Farm-plan cost inputs. Capital scales with TVL; the hold shortens as
 * the protocol ages (young protocols need a longer hold to age the
 * position; unknown age takes the middle 45 days).
 */
export function farmInputs(tvlUsd: number, age: number | null): FarmInputs {
  const capitalUsd =
    tvlUsd >= 1_000_000_000
      ? CAPITAL_AT_TVL_1B
      : tvlUsd >= 100_000_000
        ? CAPITAL_AT_TVL_100M
        : CAPITAL_DEFAULT;
  const holdDays = age === null ? 45 : age < 180 ? 90 : age < 365 ? 60 : 30;
  const depositGasUsd = capitalUsd >= 200 ? DEPOSIT_GAS_LARGE : DEPOSIT_GAS_SMALL;
  const weeks = Math.ceil(holdDays / 7);
  const totalCostUsd = capitalUsd + 2 * depositGasUsd + WEEKLY_GAS * weeks;
  return { capitalUsd, holdDays, depositGasUsd, weeklyGasUsd: WEEKLY_GAS, weeks, totalCostUsd };
}

function mainChain(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/**
 * Six concrete farm steps (each 20-600 chars) with costs and time.
 * Pre-token rows get airdrop-farm steps; rows whose token already trades
 * get post-token usage steps (provide liquidity / stake / govern) — two
 * clearly different templates, never mixed.
 */
export function farmSteps(p: SnapshotProtocol, f: FarmInputs): string[] {
  const chain = mainChain(p);
  if (!hasToken(p)) {
    return [
      `Move $${f.capitalUsd} in stablecoins to ${chain} and keep it in the wallet you will farm ${p.name} from (allow 30 minutes for the transfer to confirm).`,
      `Deposit the full $${f.capitalUsd} into ${p.name} as a ${laneOf(p.category)} position in one transaction and pay the $${f.depositGasUsd} deposit gas (about 10 minutes).`,
      `Use the position at least once a week for ${f.weeks} weeks: claim rewards, re-supply or top up so the position stays active (about $${f.weeklyGasUsd} gas per week, 15 minutes each visit).`,
      `Leave the $${f.capitalUsd} working for the full ${f.holdDays}-day hold so the position ages past the short-term window (no extra cost, just time).`,
      `Record the deposit transaction hash, the wallet address and the position size in a note so you can prove the farm later (free, 10 minutes).`,
      `After ${f.holdDays} days, withdraw the $${f.capitalUsd} plus any rewards in one transaction (about $${f.depositGasUsd} exit gas); total farm cost $${f.totalCostUsd} over ${f.holdDays} days.`,
    ];
  }
  return [
    `Buy $${f.capitalUsd} of the ${p.name} token on its deepest ${chain} market and move it to your own wallet (allow 30 minutes for the trade and transfer).`,
    `Stake half of the $${f.capitalUsd} position in ${p.name} staking for ${f.holdDays} days to earn yield while you hold (about $${f.weeklyGasUsd} gas to stake, 10 minutes).`,
    `Provide the other half as liquidity in the main ${p.name} pool on ${chain} and keep the LP position open for ${f.holdDays} days (about $${f.weeklyGasUsd} gas per week to manage, 15 minutes a week).`,
    `Vote in every ${p.name} governance proposal that opens during the ${f.holdDays}-day hold so the position counts as active (about $${f.weeklyGasUsd} gas per vote, 10 minutes each).`,
    `Claim staking and LP rewards once a week for ${f.weeks} weeks and re-stake them into the same position (about $${f.weeklyGasUsd} gas per claim, 10 minutes each).`,
    `After ${f.holdDays} days, unstake, remove liquidity and sell or keep the $${f.capitalUsd} position as you choose (about $${f.depositGasUsd} exit gas); total plan cost $${f.totalCostUsd} over ${f.holdDays} days.`,
  ];
}
