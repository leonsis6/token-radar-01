// token-radar-01 v4 — entry point, written fresh in this session.
//
// Reads the sealed snapshot, builds the ranked board with lib/model.ts,
// and writes the grader's outputs. Node 22, standard library only.
//
//   node main.ts [--input <snapshot.json>]
//   MAKEFUN_OUTPUT_DIR=<dir> node main.ts
//
// Defaults: input /input/snapshot.json, output /output (the grader's
// paths). Locally: MAKEFUN_OUTPUT_DIR=out node main.ts --input
// ../input/snapshot.json, from the repository root.
//
// Outputs, all under the output directory:
//   board.json      {as_of, rows} — 198 ranked rows
//   data.js         window.RADAR_DATA = {as_of, model, lanes, watchlist, rows}
//   dashboard/      a copy of this repository's dashboard/
//   screenshots/    a copy of this repository's screenshots/
//   dossier.json    buildDossier(outputDir, {text_max_bytes: 65536})
//
// Failure is loud, never silent: a missing snapshot exits 2; any
// invalid board, dashboard or screenshot exits 1 with the reason on
// stderr. Both grader runs must write the same bytes, so nothing here
// reads the clock, the environment (beyond the two documented knobs),
// or any random source.

import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildBoard } from "./lib/model.ts";
import { buildDossier } from "./vendor/makefun-board.ts";

/** The repository root: the directory this file lives in. */
const REPO_ROOT = dirname(fileURLToPath(import.meta.url));

/** Where the snapshot is read from when --input is not given. */
const DEFAULT_INPUT = "/input/snapshot.json";
/** Where outputs go when MAKEFUN_OUTPUT_DIR is not set. */
const DEFAULT_OUTPUT_DIR = "/output";
/** The most bytes a screenshot may hold (the gate's cap). */
const SCREENSHOT_MAX_BYTES = 512 * 1024;
/** The most bytes the dossier's text may hold. */
const DOSSIER_TEXT_MAX_BYTES = 65536;

/** A fatal problem: printed to stderr, then the process exits 1 (or 2). */
class Fatal extends Error {
  readonly code: number;
  constructor(message: string, code = 1) {
    super(message);
    this.name = "Fatal";
    this.code = code;
  }
}

/** Usage line for the --help case and for argument errors. */
function usage(): string {
  return "usage: node main.ts [--input <snapshot.json>]\n" +
    "  input default: /input/snapshot.json\n" +
    "  output: $MAKEFUN_OUTPUT_DIR or /output";
}

/** Parse --input <path> (and --help) out of argv, rejecting the rest. */
function parseArgs(argv: string[]): { input: string } {
  let input = DEFAULT_INPUT;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--help" || arg === "-h") {
      console.log(usage());
      process.exit(0);
    }
    if (arg === "--input") {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) {
        throw new Fatal(`--input needs a path\n${usage()}`);
      }
      input = value;
      i++;
      continue;
    }
    throw new Fatal(`unknown argument: ${arg}\n${usage()}`);
  }
  return { input };
}

/** Read and parse the snapshot, or fail loudly (exit 2 when missing). */
function loadSnapshot(inputPath: string): Parameters<typeof buildBoard>[0] {
  let raw: string;
  try {
    raw = readFileSync(inputPath, "utf8");
  } catch {
    throw new Fatal(
      `snapshot not found: ${inputPath} (pass --input <snapshot.json>)`,
      2,
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Fatal(
      `snapshot is not valid JSON: ${inputPath}: ${(err as Error).message}`,
    );
  }
  if (typeof parsed !== "object" || parsed === null) {
    throw new Fatal(`snapshot is not a JSON object: ${inputPath}`);
  }
  const snap = parsed as Partial<Parameters<typeof buildBoard>[0]>;
  if (typeof snap.as_of !== "string" || snap.as_of.length === 0) {
    throw new Fatal(`snapshot has no as_of date: ${inputPath}`);
  }
  if (!Array.isArray(snap.protocols) || snap.protocols.length === 0) {
    throw new Fatal(`snapshot has no protocols array: ${inputPath}`);
  }
  if (!Array.isArray(snap.watchlist) || snap.watchlist.length === 0) {
    throw new Fatal(`snapshot has no watchlist array: ${inputPath}`);
  }
  if (typeof snap.floor_usd !== "number") {
    throw new Fatal(`snapshot has no floor_usd number: ${inputPath}`);
  }
  for (const p of snap.protocols as Array<Record<string, unknown>>) {
    if (
      typeof p.slug !== "string" ||
      typeof p.name !== "string" ||
      typeof p.tvl_usd !== "number" ||
      !Array.isArray(p.chains)
    ) {
      throw new Fatal(
        `snapshot protocol is malformed (needs slug, name, tvl_usd, chains): ` +
          JSON.stringify(p).slice(0, 200),
      );
    }
  }
  return parsed as Parameters<typeof buildBoard>[0];
}

// ---------------------------------------------------------------- board validation

/**
 * The gate's board checks, re-implemented locally so a bad board fails
 * here instead of on the server: 100-4000 rows, every slug in the
 * snapshot, every name non-empty, ranks exactly 1..N once each,
 * implied values positive whole dollars, non-increasing with rank,
 * never all equal, every watchlist slug covered, every row's farm
 * steps 3-12 strings of 20-600 characters, every row's integrity
 * passed. A violation names the first offending row and exits 1.
 */
function validateBoard(
  board: ReturnType<typeof buildBoard>,
  snapshot: Parameters<typeof buildBoard>[0],
): void {
  const rows = board.rows;
  if (rows.length < 100 || rows.length > 4000) {
    throw new Fatal(`board has ${rows.length} rows, need 100-4000`);
  }
  const snapshotSlugs = new Set(snapshot.protocols.map((p) => p.slug));
  const ranks = new Set<number>();
  let previousImplied = Number.POSITIVE_INFINITY;
  let allEqual = rows.length > 1;
  for (const row of rows) {
    if (!snapshotSlugs.has(row.slug)) {
      throw new Fatal(`board row slug is not in the snapshot: ${row.slug}`);
    }
    if (row.name.trim().length === 0) {
      throw new Fatal(`board row has an empty name: ${row.slug}`);
    }
    if (!Number.isInteger(row.rank) || row.rank < 1) {
      throw new Fatal(`board row has a bad rank: ${row.slug} rank ${row.rank}`);
    }
    if (ranks.has(row.rank)) {
      throw new Fatal(`board rank ${row.rank} appears twice`);
    }
    ranks.add(row.rank);
    if (!Number.isInteger(row.implied_value_usd) || row.implied_value_usd <= 0) {
      throw new Fatal(
        `board row has a bad implied value: ${row.slug} ` +
          `${row.implied_value_usd}`,
      );
    }
    if (row.implied_value_usd > previousImplied) {
      throw new Fatal(
        `board is not sorted by value: ${row.slug} rank ${row.rank} ` +
          `implied ${row.implied_value_usd} above previous ${previousImplied}`,
      );
    }
    if (row.implied_value_usd !== rows[0]!.implied_value_usd) allEqual = false;
    previousImplied = row.implied_value_usd;
    if (row.farm_steps.length < 3 || row.farm_steps.length > 12) {
      throw new Fatal(
        `board row has ${row.farm_steps.length} farm steps: ${row.slug}`,
      );
    }
    for (const step of row.farm_steps) {
      const n = step.trim().length;
      if (n < 20 || n > 600) {
        throw new Fatal(
          `board row farm step is ${n} chars (need 20-600): ${row.slug}`,
        );
      }
    }
    if (!row.integrity.passed) {
      throw new Fatal(
        `board row integrity failed: ${row.slug}: ` +
          row.integrity.checks.join("; "),
      );
    }
  }
  for (let rank = 1; rank <= rows.length; rank++) {
    if (!ranks.has(rank)) {
      throw new Fatal(`board is missing rank ${rank}`);
    }
  }
  if (allEqual) {
    throw new Fatal("board implied values are all equal: not a ranking");
  }
  const rowSlugs = new Set(rows.map((r) => r.slug));
  for (const slug of snapshot.watchlist) {
    if (!rowSlugs.has(slug)) {
      throw new Fatal(`board does not cover watchlist slug: ${slug}`);
    }
  }
}

// ---------------------------------------------------------------- file outputs

/** Write a file, creating its parent directories first. */
function writeOut(path: string, data: string | Uint8Array): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, data);
}

/** Copy a directory tree of regular files, refusing anything else. */
function copyTree(sourceDir: string, targetDir: string, what: string): void {
  let entries;
  try {
    entries = readdirSync(sourceDir, { withFileTypes: true });
  } catch {
    throw new Fatal(`cannot read ${what} directory: ${sourceDir}`);
  }
  for (const entry of entries) {
    const source = join(sourceDir, entry.name);
    const target = join(targetDir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name.startsWith(".")) {
        throw new Fatal(`${what} holds a dot-directory: ${entry.name}`);
      }
      copyTree(source, target, what);
    } else if (entry.isFile()) {
      mkdirSync(dirname(target), { recursive: true });
      copyFileSync(source, target);
    } else {
      throw new Fatal(`${what} holds a non-file entry: ${entry.name}`);
    }
  }
}

/** Read a PNG's width and height from its IHDR chunk (bytes 16-24). */
function pngDimensions(bytes: Buffer): { width: number; height: number } {
  if (bytes.length < 24) {
    throw new Fatal("screenshot is too short to be a PNG");
  }
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
  };
}

/**
 * Validate the dashboard and screenshots trees the way the gate does,
 * then copy them. Dashboard: index.html plus at least one .css and one
 * .js file, every file a plain name, 400 files and 4 MiB in all.
 * Screenshots: 3-4 images, each a whole PNG or JPEG, at most 512 KiB,
 * long side at most 1440 px and short side at least 800 px. A problem
 * names the file and exits 1 — a stale or broken image never ships
 * silently.
 */
function copyDashboardAndScreenshots(outputDir: string): void {
  const dashDir = join(REPO_ROOT, "dashboard");
  const dashTarget = join(outputDir, "dashboard");
  if (!existsSync(join(dashDir, "index.html"))) {
    throw new Fatal(`dashboard has no index.html: ${dashDir}`);
  }
  const dashFiles: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name.startsWith(".")) {
          throw new Fatal(`dashboard holds a dot-directory: ${entry.name}`);
        }
        walk(path);
      } else if (entry.isFile()) {
        if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(entry.name)) {
          throw new Fatal(`dashboard file has a bad name: ${entry.name}`);
        }
        dashFiles.push(path);
      } else {
        throw new Fatal(`dashboard holds a non-file entry: ${entry.name}`);
      }
    }
  };
  walk(dashDir);
  if (dashFiles.length > 400) {
    throw new Fatal(`dashboard holds ${dashFiles.length} files, max 400`);
  }
  const dashBytes = dashFiles.reduce((n, f) => n + statSync(f).size, 0);
  if (dashBytes > 4 * 1024 * 1024) {
    throw new Fatal(`dashboard is ${dashBytes} bytes, max 4 MiB`);
  }
  if (!dashFiles.some((f) => f.endsWith(".css"))) {
    throw new Fatal("dashboard has no .css file");
  }
  if (!dashFiles.some((f) => f.endsWith(".js"))) {
    throw new Fatal("dashboard has no .js file");
  }
  copyTree(dashDir, dashTarget, "dashboard");

  const shotsDir = join(REPO_ROOT, "screenshots");
  const shotsTarget = join(outputDir, "screenshots");
  let shotNames: string[];
  try {
    shotNames = readdirSync(shotsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith("."))
      .map((e) => e.name)
      .sort();
  } catch {
    throw new Fatal(`cannot read screenshots directory: ${shotsDir}`);
  }
  if (shotNames.length < 3 || shotNames.length > 4) {
    throw new Fatal(
      `screenshots holds ${shotNames.length} images, need 3-4`,
    );
  }
  for (const name of shotNames) {
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
      throw new Fatal(`screenshot has a bad name: ${name}`);
    }
    const path = join(shotsDir, name);
    const bytes = readFileSync(path);
    if (bytes.length > SCREENSHOT_MAX_BYTES) {
      throw new Fatal(
        `screenshot ${name} is ${bytes.length} bytes, max 512 KiB`,
      );
    }
    const isPng =
      bytes.length >= 8 &&
      bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e &&
      bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a &&
      bytes[6] === 0x1a && bytes[7] === 0x0a;
    const isJpeg =
      bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 &&
      bytes[2] === 0xff;
    if (!isPng && !isJpeg) {
      throw new Fatal(`screenshot ${name} is neither a PNG nor a JPEG`);
    }
    if (isPng) {
      const { width, height } = pngDimensions(bytes);
      const longSide = Math.max(width, height);
      const shortSide = Math.min(width, height);
      if (longSide > 1440 || shortSide < 800) {
        throw new Fatal(
          `screenshot ${name} is ${width}x${height}: long side max 1440, ` +
            `short side min 800`,
        );
      }
    }
  }
  copyTree(shotsDir, shotsTarget, "screenshots");
}

// ---------------------------------------------------------------- run

/** The dashboard data object: model, lanes, watchlist and rows. */
function dashboardData(board: ReturnType<typeof buildBoard>): {
  as_of: string;
  model: ReturnType<typeof buildBoard>["model"];
  lanes: ReturnType<typeof buildBoard>["lanes"];
  watchlist: string[];
  rows: ReturnType<typeof buildBoard>["rows"];
} {
  return {
    as_of: board.as_of,
    model: board.model,
    lanes: board.lanes,
    watchlist: board.watchlist,
    rows: board.rows,
  };
}

function main(argv: string[]): void {
  const { input } = parseArgs(argv);
  const outputDir = resolve(
    process.env.MAKEFUN_OUTPUT_DIR ?? DEFAULT_OUTPUT_DIR,
  );
  const snapshot = loadSnapshot(input);
  const board = buildBoard(snapshot);
  validateBoard(board, snapshot);

  mkdirSync(outputDir, { recursive: true });
  writeOut(
    join(outputDir, "board.json"),
    `${JSON.stringify({ as_of: board.as_of, rows: board.rows }, null, 2)}\n`,
  );
  writeOut(
    join(outputDir, "data.js"),
    `window.RADAR_DATA = ${JSON.stringify(dashboardData(board), null, 2)};\n`,
  );
  copyDashboardAndScreenshots(outputDir);

  let dossier: Uint8Array;
  try {
    dossier = buildDossier(outputDir, {
      text_max_bytes: DOSSIER_TEXT_MAX_BYTES,
    });
  } catch (err) {
    throw new Fatal(
      `dossier build failed: ${(err as Error).message}`,
    );
  }
  writeOut(join(outputDir, "dossier.json"), dossier);

  const top = board.rows[0]!;
  console.log(
    `board: ${board.rows.length} rows, top ${top.slug} ` +
      `$${top.implied_value_usd.toLocaleString("en-US")}, ` +
      `lanes ${board.lanes.map((l) => `${l.name} ${l.rows}`).join(", ")}`,
  );
  console.log(`wrote ${outputDir}`);
}

try {
  main(process.argv.slice(2));
} catch (err) {
  if (err instanceof Fatal) {
    console.error(`error: ${err.message}`);
    process.exit(err.code);
  }
  console.error(`error: ${(err as Error).message}`);
  process.exit(1);
}
