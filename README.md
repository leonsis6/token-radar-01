[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/leonsis6/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/leonsis6/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Bounty: https://make.fun/bounty/token-radar-01

# token-radar-01 v4

A token launch radar for the make.fun bounty "Build the best token launch
radar" ($1,325, 10 paid, deadline 14 Dec 2026 17:00 WIB). It reads the
sealed snapshot at `/input/snapshot.json` and writes a ranked board of
198 pre-token protocols to `/output/board.json`, plus the dashboard data
(`data.js`), the dashboard itself, three screenshots, and `dossier.json`.

## Model

v4 ships v3's formula exactly — the per-category model was fitted and
**rejected**, and this file says so plainly:

- Per-category median multiple: in-sample blind miss x3.45
  (MAE-log 1.2380), but held-out best 1.5984 / 1.5880 against v3's
  1.5683 / 1.5782, and walk-forward 1.6288 against v3's 1.5919.
  Categories are too thin — 19 of 53 have no priced protocol at all —
  so the in-sample x3.45 is memorisation, not signal.
- Odds as a ranking signal was also rejected a third time
  (Spearman 0.457 / 0.419 value-only vs 0.405 / 0.340 value x odds).
  Odds stay display-only.

Shipped formula (`lib/model.ts`, constants verified on the snapshot):

```
model_log_ratio   = -1.8356 + (-0.4777) * ln(tvl_usd / 100_000_000)
peer_log_ratio    = median ln(mcap/tvl) of the 5 nearest priced peers
                    (same-category first, then |ln TVL diff|, then slug)
blended           = 0.9 * model + 0.1 * peer
implied_value_usd = max(1, round(tvl_usd * exp(blended)))
```

Odds are the launch record of the protocol's own TVL band x category,
shrunk toward the global rate 128/470 with a prior of 10.

## Farm verdicts

Each row carries a net $/hour verdict: expected value
(`implied_value_usd` x odds, unrounded odds) spread over the farm
plan's hours, minus costs/hour (deposit gas + $2/week gas + a 5%/yr
opportunity cost on locked capital). The 5%/yr is an **assumption**,
labelled wherever the verdict is shown. The $/hour figures are
hypothetical-EV-per-hour for ranking lanes only, **not** expected farmer
earnings: the snapshot carries no airdrop-allocation share, so no payout
can be derived; costs/hour (~$0.02) is the only honest cash figure.

Four lanes: Lending (28 rows), DEX & Trading (38), Yield & Restaking
(106), Infra & Other (26). Board: 40 watchlist + 158 early pre-token
protocols by TVL, ranked by implied value.

## Run

```
MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

Node 22, standard library only. Exit 2 when the snapshot is missing,
exit 1 on any board, dashboard or screenshot problem. Two runs write
byte-identical output.
