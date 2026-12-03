// token-radar-01 v4 entrypoint — Node 22, standard library only, no build step.
//
// Pipeline, in order:
//   1. read the sealed snapshot (a file, or a directory holding snapshot.json),
//   2. build the 198-row board with ./lib/model.ts (v3 formula, v4 net-per-hour verdicts),
//   3. write board.json + data.js, copy dashboard/ + screenshots/ into the
//      output directory, and write dossier.json via ./vendor/makefun-board.ts.
//
// Run it from this directory:
//   MAKEFUN_OUTPUT_DIR=/tmp/out node main.ts --input <kit>/input/snapshot.json
//
// Flags:
//   --input <snapshot.json|directory>   default /input (a directory means <dir>/snapshot.json)
//   --output <dir>                      default $MAKEFUN_OUTPUT_DIR, else /output
//
// This entrypoint has no soft spots. A run that cannot hand in the complete
// entry fails loudly and leaves no partial output the gate would take:
//   exit 2  the snapshot file is not there, or it is not a snapshot
//   exit 1  the board fails the gate, dashboard/ or screenshots/ are missing
//           or incomplete (exactly 3 PNGs at 1440x900 are required), a
//           screenshot is not a whole PNG or is over the byte cap, or
//           buildDossier refuses the output
//   exit 0  a clean full run: board.json, data.js, dashboard/, screenshots/,
//           dossier.json
//
// Nothing here reads the clock or rolls dice: the same snapshot always writes
// the same bytes, so two runs into two directories diff clean.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const entryDir = fileURLToPath(new URL('.', import.meta.url));

const TEXT_MAX_BYTES = 65_536;
const SHOT_LIMITS = { max: 4, max_bytes: 524_288 };
const DASHBOARD_LIMITS = { max_files: 400, max_bytes: 4_194_304 };
const REQUIRED_DASHBOARD = ['index.html', 'app.css', 'app.js'];
const REQUIRED_SHOTS = 3;
const SHOT_WIDTH = 1440;
const SHOT_HEIGHT = 900;
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function die(message: string, code: number): never {
  process.stderr.write(`token-radar-01 v4: FAIL: ${message}\n`);
  process.exit(code);
}

/** Value of `--name <value>` or `--name=<value>`, else `fallback`. */
function flag(name: string, fallback: string): string {
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] as string;
    if (arg === `--${name}` && i + 1 < argv.length) return argv[i + 1] as string;
    if (arg.startsWith(`--${name}=`)) return arg.slice(name.length + 3);
  }
  return fallback;
}

/** Width and height out of a PNG's IHDR chunk, or null when the bytes are not a PNG. */
function pngSize(bytes: Buffer): { width: number; height: number } | null {
  if (bytes.length < 24 || !bytes.subarray(0, 8).equals(PNG_MAGIC)) return null;
  if (bytes.toString('ascii', 12, 16) !== 'IHDR') return null;
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

/** The regular files of `dir`, sorted by name; dies when the directory is absent. */
function listFiles(dir: string, what: string): string[] {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    die(`${what} is missing from the entry directory (${dir}) — refusing a partial run`, 1);
  }
  return readdirSync(dir)
    .filter((name) => !name.startsWith('.') && statSync(join(dir, name)).isFile())
    .sort();
}

const inputArg = flag('input', '/input');
const inputPath = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputPath)) {
  die(`no snapshot at ${inputPath} — pass --input <snapshot.json|directory> or mount the sealed /input`, 2);
}
const outDir = flag('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

let snapshot;
try {
  snapshot = parseSnapshot(readFileSync(inputPath, 'utf8'));
} catch (error) {
  die(`snapshot at ${inputPath} is not usable: ${error instanceof Error ? error.message : String(error)}`, 2);
}
const { board, radar } = buildRadar(snapshot);
const issue = boardIssue(board, snapshot);
if (issue !== null) die(`board refused by the gate: ${issue}`, 1);

// All-or-nothing: the dashboard and the three screenshots must be present in
// the entry directory before anything is written, so a partial run never
// leaves a dossier behind that the scorer would read as an entry.
const dashboardNames = listFiles(join(entryDir, 'dashboard'), 'dashboard/');
for (const required of REQUIRED_DASHBOARD) {
  if (!dashboardNames.includes(required)) {
    die(`dashboard/ is missing ${required} — refusing a partial run`, 1);
  }
}
const shotNames = listFiles(join(entryDir, 'screenshots'), 'screenshots/');
const pngNames = shotNames.filter((name) => name.toLowerCase().endsWith('.png'));
if (pngNames.length !== REQUIRED_SHOTS || shotNames.length !== REQUIRED_SHOTS) {
  die(
    `screenshots/ holds ${shotNames.length} file${shotNames.length === 1 ? '' : 's'} (${pngNames.length} PNG) — hand in exactly ${REQUIRED_SHOTS} PNGs: the board, a detail view and a filtered view`,
    1,
  );
}
for (const name of pngNames) {
  const bytes = readFileSync(join(entryDir, 'screenshots', name));
  if (bytes.length > SHOT_LIMITS.max_bytes) {
    die(`screenshots/${name} is ${bytes.length} bytes, over the ${SHOT_LIMITS.max_bytes} cap`, 1);
  }
  const size = pngSize(bytes);
  if (size === null) die(`screenshots/${name} is not a whole PNG`, 1);
  if (size.width !== SHOT_WIDTH || size.height !== SHOT_HEIGHT) {
    die(`screenshots/${name} is ${size.width}x${size.height}, expected ${SHOT_WIDTH}x${SHOT_HEIGHT}`, 1);
  }
}

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(outDir, 'data.js'), dataScript(radar));

mkdirSync(join(outDir, 'dashboard'), { recursive: true });
for (const name of dashboardNames) copyFileSync(join(entryDir, 'dashboard', name), join(outDir, 'dashboard', name));
mkdirSync(join(outDir, 'screenshots'), { recursive: true });
for (const name of pngNames) copyFileSync(join(entryDir, 'screenshots', name), join(outDir, 'screenshots', name));

// Dossier last: the scorer rebuilds it from this output directory and compares bytes.
let dossier: Uint8Array;
try {
  dossier = buildDossier(outDir, {
    text_max_bytes: TEXT_MAX_BYTES,
    screenshots: SHOT_LIMITS,
    dashboard: DASHBOARD_LIMITS,
  });
} catch (error) {
  die(`buildDossier refused the output: ${error instanceof Error ? error.message : String(error)}`, 1);
}
writeFileSync(join(outDir, 'dossier.json'), dossier);

process.stdout.write(
  `token-radar-01 v4: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} on the watchlist, ${board.length} board rows\n` +
    `token-radar-01 v4: wrote ${join(outDir, 'board.json')}, ${join(outDir, 'data.js')}, ` +
    `${join(outDir, 'dashboard')} (${dashboardNames.length} files), ${join(outDir, 'screenshots')} (${pngNames.length} images), ${join(outDir, 'dossier.json')}\n`,
);
