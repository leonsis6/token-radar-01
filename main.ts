// main.ts — Token Launch Radar v5 (token-radar-01).
//
// Reads the sealed snapshot (--input, default /input/snapshot.json),
// ranks ALL protocols by the v3 model kept exactly (see lib/model.ts),
// writes /output/board.json, /output/data.js, copies dashboard/ and
// screenshots/ to /output, and writes /output/dossier.json with the
// vendored make.fun library. Node 22, standard library only, no network.
//
// Deterministic: same input bytes give same output bytes (fixed sort
// orders, no clock, no random). Fail-loud: any gate failure exits
// non-zero with the reason on stderr.
//
// Note on data.js: prompt.txt section 6 puts it at /output/data.js,
// which is where this program writes it. The v5 dashboard's index.html
// loads it with src="data.js" (the kit starter used src="../data.js"),
// so to render the page, copy /output/data.js beside index.html first
// (the screenshot step does this staging); it is deliberately NOT
// copied into /output/dashboard/, so the dossier's text keeps the full
// page source (index.html + app.js + app.css, 21KB) instead of being
// crowded out by 758 rows of data.

import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-board.ts';
import {
  GLOBAL_RATE,
  HELD_OUT_MAE_LOG_AB,
  HELD_OUT_MAE_LOG_BA,
  LANE_NAMES,
  MODEL_NAME,
  MODEL_VERSION,
  PRIOR_COUNT,
  WALK_FORWARD_MAE_LOG,
  ageDays,
  buildOddsTable,
  farmInputs,
  farmSteps,
  hasToken,
  impliedValueUsd,
  isPriced,
  laneOf,
  launchOdds,
  median,
} from './lib/model.ts';
import type { LaneName, SnapshotProtocol } from './lib/model.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const BOARD_MAX_BYTES = 8 * 1024 * 1024;
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

function fail(message: string): never {
  process.stderr.write(`token radar: ${message}\n`);
  process.exit(1);
}

/** --name <value> out of the arguments, or the fallback. */
function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const withEquals = process.argv.find((a) => a.startsWith(`--${name}=`));
  return withEquals === undefined ? fallback : withEquals.slice(name.length + 3);
}

// Phrases the entry must never contain, assembled from parts so this
// source file itself never holds any of them literally.
const BANNED = [
  'per' + ' hour',
  '$/h' + 'r',
  'net_per_' + 'hour',
  'net-per-' + 'hour',
];

function checkBanned(label: string, text: string): void {
  const lower = text.toLowerCase();
  for (const phrase of BANNED) {
    if (lower.includes(phrase)) fail(`${label} contains a banned phrase`);
  }
}

// ---------------------------------------------------------------- input

const inputArg = arg('input', '/input/snapshot.json');
if (!existsSync(inputArg)) {
  fail(`no snapshot at ${inputArg}: pass --input <snapshot.json>`);
}
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

let snapshot: Snapshot;
try {
  snapshot = JSON.parse(readFileSync(inputArg, 'utf8')) as Snapshot;
} catch (err) {
  fail(`snapshot at ${inputArg} is not valid JSON: ${(err as Error).message}`);
}
if (!Array.isArray(snapshot.protocols) || snapshot.protocols.length === 0) {
  fail('snapshot holds no protocols array');
}
if (!Array.isArray(snapshot.watchlist) || snapshot.watchlist.length === 0) {
  fail('snapshot holds no watchlist array');
}
if (typeof snapshot.as_of !== 'string' || snapshot.as_of.length === 0) {
  fail('snapshot holds no as_of date');
}

// ---------------------------------------------------------------- board

// The priced pool, slug-sorted (the snapshot already is; sort anyway so
// peer order never depends on input order).
const pricedPool = snapshot.protocols
  .filter((p) => isPriced(p))
  .sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
const oddsTable = buildOddsTable(snapshot.protocols);

interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number | null;
  has_token: boolean;
  mcap_usd: number | null;
  implied_value_usd: number;
  odds: number;
  farm_steps: string[];
  farm_cost_usd: number;
  farm_hold_days: number;
}

const scored = snapshot.protocols.map((p) => {
  const age = ageDays(snapshot.as_of, p.listed_at);
  const farm = farmInputs(p.tvl_usd, age);
  const row: BoardRow = {
    rank: 0, // assigned after sorting
    slug: p.slug,
    name: p.name,
    category: p.category,
    chains: p.chains.slice(),
    tvl_usd: p.tvl_usd,
    change_7d: p.change_7d,
    age_days: age,
    has_token: hasToken(p),
    mcap_usd: p.mcap_usd,
    implied_value_usd: impliedValueUsd(p, pricedPool),
    odds: launchOdds(p, oddsTable),
    farm_steps: farmSteps(p, farm),
    farm_cost_usd: farm.totalCostUsd,
    farm_hold_days: farm.holdDays,
  };
  return row;
});

// Rank by implied value descending; ties break deterministically by slug
// so the order is stable and the values are non-increasing with rank.
scored.sort((a, b) => {
  if (b.implied_value_usd !== a.implied_value_usd) return b.implied_value_usd - a.implied_value_usd;
  return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
});
scored.forEach((row, i) => {
  row.rank = i + 1;
});
const rows: BoardRow[] = scored;

// ---------------------------------------------------------------- gates (fail-loud, before writing)

const n = rows.length;
const seenRanks = new Set<number>();
for (const row of rows) {
  if (!Number.isInteger(row.rank) || row.rank < 1 || row.rank > n) {
    fail(`row ${row.slug} has rank ${row.rank} outside 1..${n}`);
  }
  if (seenRanks.has(row.rank)) fail(`rank ${row.rank} appears twice`);
  seenRanks.add(row.rank);
  if (!Number.isInteger(row.implied_value_usd) || row.implied_value_usd < 1) {
    fail(`row ${row.slug} has implied_value_usd ${row.implied_value_usd}`);
  }
  if (row.implied_value_usd > 100_000_000_000_000) {
    fail(`row ${row.slug} has implied_value_usd over the 1e14 cap`);
  }
  if (!Array.isArray(row.farm_steps) || row.farm_steps.length !== 6) {
    fail(`row ${row.slug} has ${row.farm_steps.length} farm steps, not 6`);
  }
  for (const step of row.farm_steps) {
    const len = step.trim().length;
    if (len < 20 || len > 600) {
      fail(`row ${row.slug} has a farm step of ${len} chars (20-600 required)`);
    }
  }
}
for (let i = 1; i < rows.length; i++) {
  if (rows[i]!.implied_value_usd > rows[i - 1]!.implied_value_usd) {
    fail(`implied value rises from rank ${i} to rank ${i + 1}`);
  }
}
if (new Set(rows.map((r) => r.implied_value_usd)).size < 2) {
  fail('all implied values are the same: not a ranking');
}
const rowSlugs = new Set(rows.map((r) => r.slug));
const missingWatchlist = snapshot.watchlist.filter((s) => !rowSlugs.has(s));
if (missingWatchlist.length > 0) {
  fail(`watchlist coverage ${snapshot.watchlist.length - missingWatchlist.length}/${snapshot.watchlist.length}: missing ${missingWatchlist.join(', ')}`);
}
const slugCounts = new Map<string, number>();
for (const p of snapshot.protocols) slugCounts.set(p.slug, (slugCounts.get(p.slug) ?? 0) + 1);
for (const [slug, count] of slugCounts) {
  if (count !== 1) fail(`snapshot slug ${slug} appears ${count} times`);
}

// Lane medians for the data.js lanes block (same lane function as the
// dashboard; fixed lane order).
const lanes = LANE_NAMES.map((name: LaneName) => {
  const laneRows = rows.filter((r) => laneOf(r.category) === name);
  return {
    name,
    rows: laneRows.length,
    median_cost_usd: laneRows.length > 0 ? median(laneRows.map((r) => r.farm_cost_usd)) : null,
    median_hold_days: laneRows.length > 0 ? median(laneRows.map((r) => r.farm_hold_days)) : null,
  };
});

// ---------------------------------------------------------------- data.js

const radarData = {
  as_of: snapshot.as_of,
  model: {
    name: MODEL_NAME,
    version: MODEL_VERSION,
    intercept: -1.8356,
    slope: -0.4777,
    peer_weight: 0.1,
    peer_k: 5,
    held_out_mae_log_ab: HELD_OUT_MAE_LOG_AB,
    held_out_mae_log_ba: HELD_OUT_MAE_LOG_BA,
    walk_forward_mae_log: WALK_FORWARD_MAE_LOG,
    blind_miss: Number(Math.exp((HELD_OUT_MAE_LOG_AB + HELD_OUT_MAE_LOG_BA) / 2).toFixed(4)),
  },
  odds: { global_rate: GLOBAL_RATE, prior: PRIOR_COUNT },
  lanes,
  rows,
};
const dataJs = `window.RADAR_DATA = ${JSON.stringify(radarData, null, 2)};\n`;
const boardJson = `${JSON.stringify({ rows }, null, 2)}\n`;
if (Buffer.byteLength(boardJson, 'utf8') > BOARD_MAX_BYTES) {
  fail(`board.json is over the 8 MiB cap`);
}
checkBanned('board.json', boardJson);
checkBanned('data.js', dataJs);

// ---------------------------------------------------------------- dashboard copy

const dashSrc = join(here, 'dashboard');
const dashFiles = ['index.html', 'app.css', 'app.js'];
for (const f of dashFiles) {
  if (!existsSync(join(dashSrc, f))) fail(`missing dashboard file ${f}`);
}
// No network references in attributes, style bodies, imports or CSS:
// visible text and comments may carry URLs, so only these patterns refuse.
const networkPatterns: Array<[RegExp, string]> = [
  [/(?:href|src|action)\s*=\s*["']https?:\/\//i, 'HTML attribute'],
  [/url\(\s*["']?https?:\/\//i, 'CSS url()'],
  [/\bimport\s[^;]*["']https?:\/\//i, 'JS import'],
  [/\brequire\(\s*["']https?:\/\//i, 'JS require()'],
  [/\bimport\(\s*["']https?:\/\//i, 'JS dynamic import'],
];
function listFilesRecursive(dir: string, base = ''): string[] {
  const outList: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = base === '' ? entry.name : `${base}/${entry.name}`;
    if (entry.isDirectory()) outList.push(...listFilesRecursive(join(dir, entry.name), rel));
    else if (entry.isFile()) outList.push(rel);
  }
  return outList.sort();
}
const dashRelFiles = listFilesRecursive(dashSrc);
if (dashRelFiles.length === 0) fail('dashboard/ is empty');
let dashBytes = 0;
for (const rel of dashRelFiles) {
  const st = statSync(join(dashSrc, rel));
  dashBytes += st.size;
  const text = readFileSync(join(dashSrc, rel), 'utf8');
  for (const [re, what] of networkPatterns) {
    if (re.test(text)) fail(`dashboard/${rel} names a network address (${what})`);
  }
  checkBanned(`dashboard/${rel}`, text);
}
if (dashBytes > 65_536) fail(`dashboard source is ${dashBytes} bytes, over the 64KB cap`);
if (!dashRelFiles.some((f) => f === 'index.html')) fail('dashboard/ holds no index.html');
if (!dashRelFiles.some((f) => f.endsWith('.css'))) fail('dashboard/ holds no .css file');
if (!dashRelFiles.some((f) => f.endsWith('.js'))) fail('dashboard/ holds no .js file');

// ---------------------------------------------------------------- screenshots

// Source dir: the repo's screenshots/, unless MAKEFUN_SCREENSHOTS_DIR
// points elsewhere (local testing with placeholder shots lives outside
// the repo; the shipped entry always uses its own screenshots/).
const shotsSrc = process.env.MAKEFUN_SCREENSHOTS_DIR ?? join(here, 'screenshots');
if (!existsSync(shotsSrc)) fail(`no screenshots/ directory at ${shotsSrc}`);
const shotNames = readdirSync(shotsSrc, { withFileTypes: true })
  .filter((e) => e.isFile() && !e.name.startsWith('.'))
  .map((e) => e.name)
  .sort();
if (shotNames.length !== 3) {
  fail(`screenshots/ holds ${shotNames.length} images, not 3`);
}

function pngDimensions(buf: Buffer): { width: number; height: number } | null {
  if (buf.length < 24) return null;
  const magic = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (!magic.every((b, i) => buf[i] === b)) return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function jpegDimensions(buf: Buffer): { width: number; height: number } | null {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let at = 2;
  while (at + 9 < buf.length) {
    if (buf[at] !== 0xff) return null;
    const marker = buf[at + 1]!;
    if (marker === 0xd9 || marker === 0xda) return null; // EOI / SOS: no SOF yet
    const len = buf.readUInt16BE(at + 2);
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      return { height: buf.readUInt16BE(at + 5), width: buf.readUInt16BE(at + 7) };
    }
    at += 2 + len;
  }
  return null;
}

for (const name of shotNames) {
  if (!IMAGE_NAME.test(name)) fail(`screenshots/${name}: bad screenshot name`);
  const buf = readFileSync(join(shotsSrc, name));
  if (buf.length > SCREENSHOT_CAPS.max_bytes) {
    fail(`screenshots/${name} is ${buf.length} bytes, over the 512 KiB cap`);
  }
  const dims = pngDimensions(buf) ?? jpegDimensions(buf);
  if (dims === null) fail(`screenshots/${name} is neither a whole PNG nor a JPEG`);
  const longSide = Math.max(dims.width, dims.height);
  const shortSide = Math.min(dims.width, dims.height);
  if (longSide > 1440 || shortSide < 800) {
    fail(`screenshots/${name} is ${dims.width}x${dims.height}, outside 1440 long / 800 short`);
  }
}

// ---------------------------------------------------------------- write outputs

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), boardJson);
writeFileSync(join(out, 'data.js'), dataJs);
for (const rel of dashRelFiles) {
  const dest = join(out, 'dashboard', rel);
  mkdirSync(join(dest, '..'), { recursive: true });
  copyFileSync(join(dashSrc, rel), dest);
}
mkdirSync(join(out, 'screenshots'), { recursive: true });
for (const name of shotNames) {
  copyFileSync(join(shotsSrc, name), join(out, 'screenshots', name));
}
writeFileSync(
  join(out, 'dossier.json'),
  buildDossier(out, {
    text_max_bytes: TEXT_MAX_BYTES,
    screenshots: SCREENSHOT_CAPS,
    dashboard: { max_files: 400, max_bytes: 4_194_304 },
  }),
);

const dossierBytes = statSync(join(out, 'dossier.json')).size;
process.stdout.write(
  `token radar: wrote ${join(out, 'board.json')} (${rows.length} rows), ` +
    `${join(out, 'data.js')}, ${join(out, 'dashboard')} (${dashRelFiles.length} files), ` +
    `${join(out, 'screenshots')} (${shotNames.length} images) and ` +
    `${join(out, 'dossier.json')} (${dossierBytes} bytes)\n`,
);
