// token-radar-01 entrypoint (Node 22+, standard library only).
//
// Reads the sealed snapshot, asks lib/model.ts to rank the pre-token protocols
// by fitted implied value, and lays out everything the gate and the judge read:
// the ranked board, the dashboard's data, the dashboard itself, its three
// screenshots, and the dossier the vendor library builds from them.
//
// Run it from this directory:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <kit>/input/snapshot.json
//
// Flags:
//   --input <snapshot.json|directory>   default /input (a directory means <dir>/snapshot.json)
//   --output <dir>                      default $MAKEFUN_OUTPUT_DIR, else /output
//
// Exit codes: 2 when the snapshot cannot be found, 1 when the model hands back
// a board the gate would refuse, 0 on a clean run. Nothing here depends on the
// clock or on chance, so two runs write the same bytes.
//
// One deliberate soft spot: dashboard/ and screenshots/ are owned by a parallel
// worker. When either is not there yet, the run still writes board.json and
// data.js, warns on stderr, and skips the dossier instead of failing — the
// model can be verified on its own. Once both are present, the run enforces
// the 3-screenshot rule and writes dossier.json exactly as the gate expects.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const root = fileURLToPath(new URL('.', import.meta.url));

const DOSSIER_TEXT_MAX_BYTES = 65_536;
const DOSSIER_SCREENSHOTS = { max: 4, max_bytes: 524_288 };
const DOSSIER_DASHBOARD = { max_files: 400, max_bytes: 4_194_304 };
const SHOT_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

function fail(message: string, code: number): never {
  process.stderr.write(`token-radar-01: ${message}\n`);
  process.exit(code);
}

/** Value of `--name <value>` or `--name=<value>`, or `fallback` when absent. */
function flag(name: string, fallback: string): string {
  const argv = process.argv;
  const i = argv.indexOf(`--${name}`);
  if (i !== -1 && i + 1 < argv.length) return argv[i + 1]!;
  const joined = argv.find((a) => a.startsWith(`--${name}=`));
  return joined === undefined ? fallback : joined.slice(name.length + 3);
}

const inputGiven = flag('input', '/input');
const inputPath = inputGiven.endsWith('.json') ? inputGiven : join(inputGiven, 'snapshot.json');
if (!existsSync(inputPath)) {
  fail(`no snapshot at ${inputPath} — pass --input <snapshot.json|directory> or mount the sealed /input`, 2);
}
const outDir = flag('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputPath, 'utf8'));
const { board, radar } = buildRadar(snapshot);
const problem = boardIssue(board, snapshot);
if (problem !== null) {
  fail(`board refused by the gate: ${problem}`, 1);
}

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(outDir, 'data.js'), dataScript(radar));

/** Copy a directory's regular files into `dest`, skipping dot-names. Returns the names copied. */
function copyDir(from: string, dest: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(dest, { recursive: true });
  const names: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const src = join(from, name);
    if (!statSync(src).isFile()) continue;
    copyFileSync(src, join(dest, name));
    names.push(name);
  }
  return names;
}

const dashboardFiles = copyDir(join(root, 'dashboard'), join(outDir, 'dashboard'));
const shots = copyDir(join(root, 'screenshots'), join(outDir, 'screenshots'));

let dossier = false;
if (dashboardFiles.length === 0 || shots.length === 0) {
  process.stderr.write(
    `token-radar-01: warning: ${dashboardFiles.length === 0 ? 'dashboard/' : 'screenshots/'} not delivered yet — wrote board.json and data.js, skipped dossier.json\n`,
  );
} else {
  if (shots.length < 3) {
    fail(`screenshots/ holds ${shots.length} file${shots.length === 1 ? '' : 's'} — hand in 3: the board, a detail view and a filtered view`, 1);
  }
  for (const name of shots) {
    if (!SHOT_NAME.test(name)) {
      fail(`screenshots/${name}: names are 1–128 chars of letters, digits and . _ -, not starting with a dot`, 1);
    }
  }
  // Dossier last: the scorer rebuilds it from this output directory and compares bytes.
  writeFileSync(
    join(outDir, 'dossier.json'),
    buildDossier(outDir, {
      text_max_bytes: DOSSIER_TEXT_MAX_BYTES,
      screenshots: DOSSIER_SCREENSHOTS,
      dashboard: DOSSIER_DASHBOARD,
    }),
  );
  dossier = true;
}

process.stdout.write(
  `token-radar-01: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} on the watchlist, ${board.length} board rows\n` +
    `token-radar-01: wrote ${join(outDir, 'board.json')}, ${join(outDir, 'data.js')}, ` +
    `${join(outDir, 'dashboard')} (${dashboardFiles.length} files), ${join(outDir, 'screenshots')} (${shots.length} images)` +
    `${dossier ? `, ${join(outDir, 'dossier.json')}` : ' (no dossier: dashboard/screenshots pending)'}\n`,
);
