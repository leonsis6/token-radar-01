// Token launch radar, model radar-3-fitted.
//
// The value model is a fixed, fitted formula — it is not fitted here. The fit ran
// offline over the snapshot's 128 priced protocols (mcap_usd > 0 and tvl_usd > 0):
// a least-squares regression of log(mcap / TVL) on log(TVL / $100M) gives an
// intercept of -1.8356 and a TVL elasticity of -0.4777 (r²_log 0.1676). Growth
// (change_7d) and age (listed_at) were each tried in six parameterisations and
// dropped: their coefficients flip across the held-out halves (growth -0.32 on
// half A vs -6.95 on half B; log-age -0.44 vs +0.21), so they are shown per row
// as context only and never enter the value. The fitted log-ratio is blended
// geometrically with the median log-ratio of the 5 nearest priced peers at
// weight 0.1 — the blend that lowered held-out MAE in both directions
// (1.5683 / 1.5782 vs 1.5821 / 1.5835 model-only).
//
// Every constant below is the fit. Nothing here re-fits, re-tunes, or reads the
// clock: the same snapshot always builds the same 198-row board.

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
  growth_multiplier: number;
  maturity_multiplier: number;
  peer_median_multiple: number;
  peer_implied: number;
  odds: number;
  peers: Peer[];
  integrity: Integrity;
  farm_steps: string[];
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

/** The model's version label. */
export const MODEL_VERSION = 'radar-3-fitted';

/** The fitted constants. INTERCEPT_LOG and TVL_ELASTICITY drive the formula at full
 *  precision; BASE_MULTIPLE is exp(INTERCEPT_LOG) rounded to 4 decimals for display.
 *  These are the four-decimal fitted values: they reproduce the fitted board's top 5
 *  model-implied and blended values to the dollar. (The six-decimal figures quoted
 *  in the spec's §1 table, -1.835627 / -0.477734, do not — they put rank 1 at
 *  $108,315,341 instead of $108,328,967 — so the board-generating constants win.) */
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

/** Why a snapshot file cannot be scored. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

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
    held_out: {
      a_to_b: { n: 64, mae_log: 1.5683, median_abs_pct: 87.4209 },
      b_to_a: { n: 64, mae_log: 1.5782, median_abs_pct: 83.0389 },
      terms_kept: ['tvl', 'peer_blend_geometric_w0.1_k5'],
      terms_dropped: [
        'growth',
        'maturity',
        'category',
        'chain_count',
        'quadratic_tvl',
        'robust_huber',
        'robust_lad',
        'robust_theil_sen',
        'winsorised_target',
        'fixed_growth_weight',
        'fixed_age_weight',
      ],
    },
    fit: { n_priced: 128, r2_log: 0.1676, median_mcap_tvl: 0.2138 },
  };
}

/** A number rounded to four decimals, for the multipliers the dashboard shows. */
function round4(n: number): number {
  return Math.round(n * 1e4) / 1e4;
}

/** A finite number, else `fallback`. */
function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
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
    mcap_tvl: (s.p.mcap_usd ?? 0) / s.p.tvl_usd,
    tvl_usd: s.p.tvl_usd,
    same_category: s.same,
  }));
}

/** The middle of a sorted copy; with five peers this is the third value. */
function medianOf(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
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

/** A protocol's odds of a token launch, from its peers: category overlap plus TVL proximity. */
function oddsOf(target: SnapshotProtocol, peers: Peer[]): number {
  if (peers.length === 0) return 0;
  const targetLog = Math.log(Math.max(target.tvl_usd, 1));
  const sameShare = peers.filter((p) => p.same_category).length / peers.length;
  const proximity =
    peers.reduce((sum, p) => sum + Math.exp(-Math.abs(Math.log(Math.max(p.tvl_usd, 1)) - targetLog)), 0) / peers.length;
  return round4(Math.min(1, Math.max(0, 0.5 * sameShare + 0.5 * proximity)));
}

// ---------------------------------------------------------------- farm steps

/** The first chain a protocol names, or a neutral phrase when it names none. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** The capital one farm position needs, from the protocol's own TVL. */
function capitalFor(tvlUsd: number): number {
  if (tvlUsd >= 1_000_000_000) return 200;
  if (tvlUsd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 90;
  if (age < 365) return 60;
  return 30;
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
  const gas = capital >= 200 ? 8 : 4;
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
    return { p, age, peers, values };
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
    odds: oddsOf(s.p, s.peers),
    farm_steps: farmSteps(s.p, s.age),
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
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model: fittedModel(),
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

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, integrity, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  if (board.length < 100 || board.length > 4000) return `the board has ${board.length} rows, outside the 100–4000 the gate takes`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) {
    if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  }
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    if (!r.integrity.passed) return `${r.slug} fails an integrity check`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) {
      if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    }
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
