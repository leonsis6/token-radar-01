# token-radar-01 — v3

[![token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/leonsis6/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/leonsis6/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01)

The best token launch radar: a ranked board of 198 pre-token protocols, each
valued from the snapshot's own figures, with a concrete farm plan, a
record-calibrated token-launch odds, and a static sortable/filterable dashboard.

## The model — radar-4-fitted

A least-squares fit of log(mcap / TVL) on log(TVL / $100M) over the snapshot's
128 priced protocols (r²_log 0.1676, residual SD 2.08 log points), blended
geometrically with the median log-ratio of the 5 nearest priced peers at
weight 0.1. Nothing is hardcoded by name: every row's implied value, peers,
odds record, lane and farm plan come from that protocol's own ten snapshot
fields.

Honest fit, measured twice:

| check | result |
| --- | --- |
| held-out A→B (n 64) | MAE-log 1.5683, median abs error 87.42% |
| held-out B→A (n 64) | MAE-log 1.5782, median abs error 83.04% |
| walk-forward (fit ≤ 2024-02-18, test newer, n 48/47) | MAE-log 1.5919, median abs error 89.49% |
| integrity failures | 0 of 198 rows |
| watchlist coverage | 40 of 40 |
| board rows | 198 |

The value model has hit its ceiling on these ten snapshot fields: growth,
maturity, category, chain count, quadratic TVL and robust fits were all
re-tried and all failed the both-directions held-out rule, so the formula is
unchanged from v2 on purpose. Odds is display-only: it is calibrated from the
peers' actual launch record (launched / total in the row's own category + TVL
band, shrunk toward the global launch rate 0.2723 with a 10-protocol prior),
because as a rank signal it flips sign across halves and hurts both held-out
directions.

What v3 adds over v2: four named farm lanes (Lending / DEX & Trading /
Yield & Restaking / Infra & Other) with per-lane cost + time summaries and a
farmable universe count, the odds record on every row, walk-forward validation
in the model panel, and a sharper detail view (odds chart vs peers, implied
vs peer-implied, integrity strip). And one hard rule: no soft spots — a run
with a missing dashboard or screenshot fails loudly instead of writing a
partial entry.

## Run it

Node 22, standard library only, no install, no build:

```sh
MAKEFUN_OUTPUT_DIR=/tmp/out node main.ts --input <kit>/input/snapshot.json
```

Reads `/input/snapshot.json` by default (`--input` takes a snapshot file or a
directory; `--output` overrides `$MAKEFUN_OUTPUT_DIR`, else `/output`).
Writes `board.json`, `data.js`, `dashboard/`, `screenshots/` and
`dossier.json` into the output directory. Deterministic: the same snapshot
always writes the same bytes.

Exit codes: 2 when the snapshot cannot be found, 1 when the board fails the
gate, the dashboard or the three 1440x900 screenshots are missing, or the
dossier build refuses the output, 0 on a clean full run.

## Layout

- `main.ts` — entrypoint: read snapshot, build board, write outputs, fail loudly on anything incomplete.
- `lib/model.ts` — the fitted model, the board, the farm plans, the lanes, the odds record.
- `dashboard/` — static dashboard (index.html, app.css, app.js; 38,713 bytes total, no network).
- `screenshots/` — 3 renders of the dashboard at 1440x900 (board, detail, filtered).
- `vendor/makefun-board.ts` — make.fun's dossier library, copied byte-for-byte from the kit.
