# token-radar-01 — v4

[![token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/leonsis6/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/leonsis6/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01)

The best token launch radar: a ranked board of 198 pre-token protocols, each
valued from the snapshot's own figures, with a concrete farm plan, a
record-calibrated token-launch odds, named farm lanes, and a net-per-hour
farm verdict on every row — plus a static sortable/filterable dashboard.

## The model — radar-5-v4

A least-squares fit of log(mcap / TVL) on log(TVL / $100M) over the snapshot's
128 priced protocols (r²_log 0.1676, residual SD 2.08 log points), blended
geometrically with the median log-ratio of the 5 nearest priced peers at
weight 0.1. Nothing is hardcoded by name: every row's implied value, peers,
odds record, lane, farm plan and net-per-hour verdict come from that
protocol's own ten snapshot fields.

**v4 keeps v3's formula exactly.** The per-category median was fitted in v4
and rejected: in-sample MAE-log 1.2380 (blind miss ×3.45) collapses held-out
— the best shrunk variant scores 1.5984 / 1.5880 against the shipped
1.5683 / 1.5782, and blending it with the peer anchor (1.5934 / 1.5903 at
w=0.05) does not rescue it. The in-sample figure is memorisation: 19 of the
snapshot's 53 categories have no priced protocol at all. EV-ranking was
tested and rejected too: ranking by implied value × odds loses Spearman in
both directions (0.457 / 0.419 value-only vs 0.405 / 0.340 value × odds), so
odds stays display-only.

Honest fit, measured twice:

| check | result |
| --- | --- |
| held-out A→B (n 64) | MAE-log 1.5683, median abs error 87.42% |
| held-out B→A (n 64) | MAE-log 1.5782, median abs error 83.04% |
| walk-forward (fit ≤ 2024-02-18, test newer, n 48/47) | MAE-log 1.5919, median abs error 89.49% |
| per-category best held-out (rejected) | 1.5984 / 1.5880 |
| integrity failures | 0 of 198 rows |
| watchlist coverage | 40 of 40 |
| board rows | 198 |

What v4 adds over v3: a net-per-hour farm verdict on every row and a median
net-per-hour per lane. Expected value is implied value × odds; gross per hour
spreads it over the farm hold; costs per hour cover deposit gas, $2/week gas
and an opportunity cost on the locked capital at 5%/yr — an explicit
assumption, labelled on the dashboard. Median net per hour by lane: Lending
$2,538.14, DEX & Trading $1,401.73, Yield & Restaking $1,687.64, Infra &
Other $2,624.72 (all-board $1,875.63). Read the label: $/hr is a
hypothetical-EV-per-hour ranking signal, NOT expected farmer earnings — the
snapshot carries no airdrop-allocation share, so no payout is derivable;
costs/hr (~$0.02) is the only honest cash figure.

The value model has hit its ceiling on these ten snapshot fields: growth,
maturity, category, chain count, quadratic TVL, robust fits and now
per-category medians were all re-tried and all failed the both-directions
held-out rule, so the formula is unchanged on purpose. Odds is display-only:
it is calibrated from the peers' actual launch record (launched / total in
the row's own category + TVL band, shrunk toward the global launch rate
0.2723 with a 10-protocol prior), because as a rank signal it flips sign
across halves and hurts both held-out directions.

One hard rule: no soft spots — a run with a missing dashboard or screenshot
fails loudly instead of writing a partial entry.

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

Exit codes: 2 when the snapshot cannot be found or is not usable, 1 when the
board fails the gate, the dashboard or the three 1440x900 screenshots are
missing, or the dossier build refuses the output, 0 on a clean full run.

## Layout

- `main.ts` — entrypoint: read snapshot, build board, write outputs, fail loudly on anything incomplete.
- `lib/model.ts` — the fitted model, the board, the farm plans, the lanes, the odds record, the net-per-hour verdicts.
- `dashboard/` — static dashboard (index.html, app.css, app.js; 43,950 bytes total, no network).
- `screenshots/` — 3 renders of the dashboard at 1440x900 (board, detail, filtered).
- `vendor/makefun-board.ts` — make.fun's dossier library, copied byte-for-byte from the kit.
