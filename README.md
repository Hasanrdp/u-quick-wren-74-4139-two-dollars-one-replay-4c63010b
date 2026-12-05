# Drift Rider — Two Dollars, One Replay

[![make.fun](https://make.fun/badge/u-quick-wren-74-4139-two-dollars-one-replay-4c63010b.svg)](https://make.fun/bounty/u-quick-wren-74-4139-two-dollars-one-replay-4c63010b)
[![rank](https://make.fun/badge/u-quick-wren-74-4139-two-dollars-one-replay-4c63010b/Hasanrdp/u-quick-wren-74-4139-two-dollars-one-replay-4c63010b/rank.svg)](https://make.fun/bounty/u-quick-wren-74-4139-two-dollars-one-replay-4c63010b)
[![reward](https://make.fun/badge/u-quick-wren-74-4139-two-dollars-one-replay-4c63010b/Hasanrdp/u-quick-wren-74-4139-two-dollars-one-replay-4c63010b/reward.svg)](https://make.fun/bounty/u-quick-wren-74-4139-two-dollars-one-replay-4c63010b)

A paper trading bot for the make.fun pump.fun bonding-curve replay
(`agent-fun/replay/v2`, TypeScript, standard library only). It trades 10 SOL
of paper money on replayed pump.fun chain data; the best net PnL takes the $2.

## Strategy

Launch sniper with a rug filter, tuned on the dev window:

- **Buys only very young curves** (first 3 slots after creation) whose price has
  already risen at least 50% from creation on real buying — a launch that has
  moved up fast, not a quiet one.
- **Rug filter:** the creator's own buy in the create slot is at most 2.5 SOL,
  at most 3 distinct non-creator buyers have piled in, the creator has not sold,
  and the curve already holds 0.3–30 SOL of real reserve.
- **Exits fast:** take profit at +40% over cost, stop loss at −20%, a 15%
  trailing stop once up 20%, exit at once if the creator sells, and never hold
  past 30 slots. Stakes are 0.1 SOL per coin, so a false start costs little.
- **Guardrail probes:** when filled orders or coins traded lag the pace the
  run needs (25 coins / 240 fills over the window), the bot opens tiny
  0.01 SOL probe round trips on liquid curves and sells them as soon as they
  land, keeping the entry above the minimum bar of 20 coins with a round trip
  of at least 0.01 SOL each.
- A cash reserve is never spent on buys, so the bot can always pay a sell's
  transaction fee. Everything is deterministic: no clock, no randomness, no I/O,
  so the two graded executions produce byte-identical action logs.

The strategy file also carries three further sleeves (completion drift, aged
momentum, dip scalping) that were researched on the dev window and are switched
off in the shipped settings: each of them lost money on the dev data, and the
sniper alone scored best.

## Dev-window result (kit grade-local, process driver)

- **Net PnL −0.221 SOL** (return −2.2%, 90% interval −0.476 … +0.030 SOL)
- 292 fills over 68 coins, 146 round trips, win rate 8.9%
- Max drawdown 3.3% — guardrails met (68 coins hold a round trip ≥ 0.01 SOL)
- Fees: 0.088 SOL curve + 0.032 SOL transaction; at 2× fees −0.337 SOL
- Two executions reproduced byte for byte

## Layout

- `main.ts` — entrypoint: runs the strategy through the SDK shim.
- `strategy.ts` — the whole strategy (one file, no dependencies).
- `vendor/makefun-bot.ts` — the kit's SDK shim, vendored byte for byte.
- `.makefun/owner.json` — claim file naming the payout wallet.
- `LICENSE` — MIT.

## Run locally

```sh
node main.ts
```

The grader runs `node /bot/main.ts` (Node 22.23.4, TypeScript stripped as-is).
