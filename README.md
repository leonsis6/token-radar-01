[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/leonsis6/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/leonsis6/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
Bounty: https://make.fun/bounty/token-radar-01

# Token Launch Radar — v5

A token launch radar over all 758 protocols in the snapshot (as of
2026-11-14, watchlist floor $50M), ranked by the implied value a token
would carry if each protocol's record stayed as it is. The board defaults
to the pre-token view; protocols whose token already trades are marked,
separated, and shown only under the Trading / All toggle.

What v5 carries:

- **758-row board** — every protocol in the snapshot, ranks 1..758 exactly
  once, implied value non-increasing with rank, all 40 watchlist protocols
  covered.
- **Fitted value model (v3, kept)** — `implied = TVL * exp(0.9 * model +
  0.1 * peer)`, with `model = -1.8356 - 0.4777 * ln(TVL / 100,000,000)`
  and `peer` the median ln(mcap / TVL) over the 5 nearest priced peers
  (same category first, then TVL distance, then slug). Held-out 2x
  MAE-log 1.5683 / 1.5782; walk-forward 1.5919.
- **Calibrated odds, display only** — TVL band crossed with own category,
  smoothed toward the global launch rate 0.2723 (128 launched of 470).
  Board range 0.1164–0.4159. Odds never set a rank and never drive a
  farm decision.
- **Costed farm plans** — every row carries 3–12 concrete steps with a
  total cost in dollars and a hold in days. Pre-token rows get
  airdrop-farm steps; trading-token rows get post-token steps (provide
  liquidity, stake, governance participation).
- **Dashboard** — sortable board (rank, value, TVL, odds), text / category /
  lane / token-status filters, a detail view per protocol (implied value,
  odds against category peers, TVL, 7-day change, age, farm plan), and a
  methodology panel. 50 rows a page, so the full 758-row board renders
  fast. No network references in the dashboard source.

## Build / run

Requires Node.js 22.18 or later, standard library only.

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot>
```

`main.ts` reads the snapshot from `--input` (default `/input/snapshot.json`)
and writes to `$MAKEFUN_OUTPUT_DIR` (default `/output`): `board.json`,
`data.js`, `dashboard/`, `screenshots/`, and `dossier.json`. Runs are
deterministic — two runs write byte-identical outputs. The program exits
non-zero on a missing snapshot, an invalid board, missing dashboard files,
or a wrong screenshot count/size.

To view the dashboard locally, open the generated `output/dashboard/index.html`
in a browser (it reads `data.js` written beside it).

## Methodology summary

The value model is fitted on the 128 priced protocols (mcap and TVL both
above zero). It is a log-linear fit of ln(mcap / TVL) on ln(TVL), blended
10% toward the median of the 5 nearest priced peers. Candidates were
tested against this control on held-out 2x splits and walk-forward; a
candidate ships only if it beats the control on both held-out directions
and walk-forward.

Rejected approaches, tested and dropped:

- **Per-category medians** — fitted and rejected. In-sample they looked
  strong (x3.45) but collapsed out of sample: held-out best 1.5984 /
  1.5880 against the v3 control 1.5683 / 1.5782, worse in both directions
  and in walk-forward.
- **Odds-based ranking** — rejected three times on held-out tests. Odds
  stay display-only.

Farm lanes: Lending, DEX & Trading, Yield & Restaking, Infra & Other.
Farm cost inputs: capital $200 at TVL >= $1B, $100 at >= $100M, else $50;
hold 45 days when age is unknown, 90 when age < 180 days, 60 when
< 365 days, else 30; deposit gas $8 when capital >= $200 else $4;
weekly gas $2 a week.

Implied value is this entry's own claim from the snapshot's figures; it
is not a prediction of whether or when a token launches. A protocol is
shown as pre-token when its record carries no token — the record is not
proof it has none.
