# token-radar-01 — v2 entry

[![token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/leonsis6/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/leonsis6/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01)

A token launch radar: it ranks 198 pre-token DeFi protocols by the implied
value of the token each would carry if its record stayed as it is, shows the
market's own values for 24 live-token protocols beside the board, and gives
every ranked protocol a six-step farm plan with concrete costs and times.

## What it is

- **Board (198 rows):** the 40-protocol house watchlist in full, plus 138
  clean pre-token protocols below the $50M floor and 20 clean pre-token
  protocols above the floor that sit off the watchlist. Ranked by implied
  value, strongest first. Every row passes the integrity strip (no token
  recorded, not a wrapped/staked/bridged product, not a versioned pool, not
  an exchange).
- **Live view (24 rows):** protocols that already trade, shown at the
  market's own `mcap_usd` — clearly separated from the ranked board, never
  ranked by implied value.
- **Detail per protocol:** TVL, model-implied and peer-implied values with
  the 5 peers listed, odds, growth and age shown as context, the integrity
  strip, and the farm steps.
- **Dashboard:** a static page (`dashboard/`, no framework, no network)
  reading `data.js`; board, detail, filter (category / watchlist-only /
  pre-token status, search by name/slug) and live-token views.

## The v2 model — `radar-3-fitted`

Fitted offline on the snapshot's 128 priced protocols
(`mcap_usd > 0` and `tvl_usd > 0`), then hard-coded — this program does not
re-fit anything:

```
model_log_ratio   = -1.8356 + (-0.4777) * ln(tvl_usd / 100,000,000)
peer_log_ratio    = median over the 5 nearest priced peers of ln(mcap_usd / tvl_usd)
blended_log_ratio = 0.9 * model_log_ratio + 0.1 * peer_log_ratio
implied_value_usd = max(1, round(tvl_usd * exp(blended_log_ratio)))
```

- **Peers:** the 5 nearest priced peers — same category first, then closest
  `|ln TVL|`, ties by slug. The peer anchor is geometric (median in log
  space), weight 0.1.
- **Held-out errors** (priced protocols dealt alternately into halves A/B,
  fit on one half, tested on the other): MAE-log **1.5683** (A→B) and
  **1.5782** (B→A); median absolute error 87.42% / 83.04%. In-sample
  r²_log 0.1676, median mcap/TVL 0.2138, residual SD 2.08 log points — so an
  implied value is a model estimate, not a prediction of a launch price.
- **Terms kept:** `tvl`, `peer_blend_geometric_w0.1_k5`.
- **Terms dropped:** `growth`, `maturity`, `category`, `chain_count`,
  `quadratic_tvl`, `robust_huber`, `robust_lad`, `robust_theil_sen`,
  `winsorised_target`, `fixed_growth_weight`, `fixed_age_weight`. A term
  was kept only when it lowered held-out MAE in **both** directions.
- **Growth and age are display-only.** Their fitted coefficients flip across
  the held-out halves — growth −0.32 on half A vs −6.95 on half B; log-age
  −0.44 vs +0.21 — so neither enters the formula. Both are still shown per
  row (`change_7d`, `age_days`) as context, with `growth_multiplier` and
  `maturity_multiplier` fixed at 1.

Top 5 on this snapshot:

| Rank | Protocol | Implied value |
| --- | --- | --- |
| 1 | sentora-curator | $108,328,967 |
| 2 | steakhouse-financial | $108,248,232 |
| 3 | gauntlet | $68,692,464 |
| 4 | veda | $64,066,801 |
| 5 | usdd | $49,452,271 |

## How to run

Node 22+, standard library only — no install, no build step.

```sh
mkdir -p /tmp/v2-out
MAKEFUN_OUTPUT_DIR=/tmp/v2-out node main.ts --input <kit>/input/snapshot.json
```

`--input` takes a `snapshot.json` file or a directory holding one (default
`/input`); `--output` takes the output directory (default
`$MAKEFUN_OUTPUT_DIR`, else `/output`). The run writes
`board.json`, `data.js`, copies `dashboard/` and `screenshots/` to the
output, and writes `dossier.json` with `buildDossier` from
`vendor/makefun-board.ts`. Two runs into different directories write
byte-identical output.

## Layout

- `main.ts` — entrypoint: reads the snapshot, writes the board, data,
  dashboard, screenshots and dossier.
- `lib/model.ts` — the v2 model: snapshot parsing, fitted value formula,
  peer selection, integrity checks, board builder (198 rows), farm-step
  generator, dashboard data.
- `vendor/makefun-board.ts` — make.fun's dossier library, copied verbatim
  from the kit.
- `dashboard/` — the static dashboard page.
- `screenshots/` — board, detail and filtered views.
- `.makefun/owner.json` — the owner's wallet.
