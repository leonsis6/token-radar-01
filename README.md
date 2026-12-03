# token-radar-01

[![token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![Rank](https://make.fun/badge/token-radar-01/leonsis6/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01)
[![Reward](https://make.fun/badge/token-radar-01/leonsis6/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01)

A token launch radar for the make.fun bounty "Build the best token launch radar".

## What it is

The entry reads the sealed DefiLlama snapshot (758 protocols, 40 on the
house watchlist) and ranks the protocols that record no token by an
implied value, so a reader can see what a token would be worth if the
protocol's record stayed as it is — and what to do to farm it before or
after it issues one.

- **Value model** — a fitted value term built from each protocol's own
  figures (TVL, seven-day growth, how long it has run with no token),
  fit and then tested on held-out data twice, so the ranking follows the
  snapshot rather than a hardcoded list of names. Protocols whose token
  already trades are set aside from the ranking.
- **Odds model** — the fitted value is turned into token odds from peer
  protocols, so the board's numbers are comparable across the field.
- **Board** — 198 rows, every watchlist protocol covered, each row
  carrying a concrete farm plan (steps, costs, time).
- **Dashboard** — a static page with the ranked board, a detail view per
  protocol and a filter. No network, no framework.

## How to run it

Node 22.18 or later, standard library only:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <kit>/input/snapshot.json
```

`main.ts` reads the snapshot, writes `out/board.json` (the ranked board),
`out/data.js` (the dashboard's data), copies `dashboard/` and
`screenshots/` into `out/`, and writes `out/dossier.json` with the
vendored make.fun library. Exit code 2 means the snapshot was not found;
exit code 1 means the model produced a board the gate would refuse.

## Layout

- `main.ts` — the entrypoint (this file's contract above).
- `lib/model.ts` — the fitted value + odds model and the board builder.
- `dashboard/` — the static page (`index.html`, `app.css`, `app.js`).
- `screenshots/` — three screenshots of the dashboard: the board, a
  detail view and a filtered view.
- `vendor/makefun-board.ts` — the make.fun dossier library, as shipped
  in the competition kit.
