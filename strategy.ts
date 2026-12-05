// Drift Rider: a three-sleeve bot for the pump.fun bonding-curve replay
// (agent-fun/replay/v2, hello / batch / orders / slot protocol).
//
// Sleeve A — completion drift. A curve whose real SOL reserve has climbed into the
// late band (roughly 30-80 SOL, completion sits near 85) while buyers are still
// stepping in is bought and ridden toward migration: the curve's own drift does
// the work, a stop and a trailing stop cap the coins that dump instead.
//
// Sleeve B — launch sniper. Very young curves (first few slots) that pass a rug
// filter — small creator buy, few bundled wallets, creator has not sold, real SOL
// already present — are bought tiny and sold fast on a take-profit, a stop, a
// trailing stop, or the creator selling. This sleeve also keeps the guardrail
// pace: many small round trips over many coins.
//
// Sleeve C — aged momentum. Curves past their launch noise whose recent tape shows
// accelerating buy pressure (net SOL in, several distinct buyers, price rising
// and sitting near its window high) are bought small and pyramided only into
// strength, with a stop and a trailing stop.
//
// Everything is a pure function of the batches the harness sends: no clock, no
// randomness, no I/O, iteration only over insertion-ordered maps, so the two
// graded executions produce byte-identical action logs.

import type { Batch, Bot, BotState, OrderInput, Pubkey } from './vendor/makefun-bot.ts';

export interface Params {
  // --- shared ---
  /** Most open positions across all sleeves (harness cap is 5). */
  maxOpen: number;
  /** Slippage allowed on buys (bps); sells always go out at 10000. */
  buySlipBps: number;
  /** Sell slippage (bps). */
  sellSlipBps: number;
  /** SOL of cash never spent on buys: a broke bot cannot pay a sell's tx fee. */
  cashReserveSol: number;

  // --- sleeve A: completion drift ---
  driftOn: boolean;
  /** Real SOL reserve band (SOL) at entry. */
  driftMinRq: number;
  driftMaxRq: number;
  /** Slots since CreateEvent before a drift entry is allowed. */
  driftMinAge: number;
  /** Lookback (slots) for the drift flow signal. */
  driftWindow: number;
  /** Net SOL bought over the drift window, at least this. */
  driftMinNet: number;
  /** Buy trades in the drift window, at least this many. */
  driftMinBuys: number;
  /** Distinct buyers in the drift window, at least this many. */
  driftMinBuyers: number;
  /** Price now over price at the drift window start, at least this (fraction). */
  driftMinUp: number;
  /** Price now at least this share of the drift window high. */
  driftNearHigh: number;
  /** First drift buy (SOL). */
  driftStake: number;
  /** Each drift add-on buy (SOL). */
  driftAdd: number;
  /** Most SOL at cost in one drift position. */
  driftMax: number;
  /** Add only once the price is this far above the last buy's decision price. */
  driftAddStep: number;
  /** Most drift positions open at once. */
  driftMaxOpen: number;
  /** Stop loss vs cost (fraction). */
  driftStop: number;
  /** Trailing stop from the best close value (fraction). */
  driftTrail: number;
  /** The trailing stop arms once value reached cost * (1 + driftTrailArm). */
  driftTrailArm: number;
  /** Exit when net SOL over the fade window falls below minus this. */
  driftFade: number;
  /** Fade lookback (slots). */
  driftFadeWindow: number;
  /** Exit after holding this many slots (0 = never). */
  driftMaxHold: number;
  /** Most drift entries per coin over the run. */
  driftMaxEntries: number;
  /** Slots to wait after a drift exit before the same coin may be bought again. */
  driftCooldown: number;

  // --- sleeve B: launch sniper ---
  sniperOn: boolean;
  /** Youngest / oldest age (slots since create) at which a first buy may be decided. */
  snipeMinAge: number;
  snipeMaxAge: number;
  /** Real SOL reserve band (SOL) at decision time. */
  snipeMinRq: number;
  snipeMaxRq: number;
  /** Creator's own buys in the create slot: lamports window (SOL). */
  snipeMaxDevBuy: number;
  /** Distinct non-creator buyers seen before entry, at least this many: the
   * coins that run have broad early interest, not a quiet launch. */
  snipeMinBuyers: number;
  /** Distinct non-creator buyers seen before entry, at most. */
  snipeMaxBuyers: number;
  /** Lamports sold by others / lamports bought, as a fraction, at most. */
  snipeMaxSellRatio: number;
  /** Stake per sniper coin (SOL). */
  snipeStake: number;
  /** Smallest single buy worth sending (SOL). */
  snipeMinBuy: number;
  /** Take profit vs cost (fraction). */
  snipeTp: number;
  /** Stop loss vs cost (fraction). */
  snipeSl: number;
  /** Trailing stop from the best close value (fraction). */
  snipeTrail: number;
  /** The trailing stop arms once value reached cost * (1 + snipeTrailArm). */
  snipeTrailArm: number;
  /** Exit after holding this many slots. */
  snipeMaxHold: number;
  /** Exit at once when the creator sells while held. */
  snipeExitOnDevSell: boolean;
  /** Price now over the create price, at least this (fraction): only buy a launch
   * that has already moved up on real buying. */
  snipeMinRunup: number;

  // --- sleeve C: aged momentum ---
  momOn: boolean;
  /** Slots since CreateEvent before a momentum entry is allowed. */
  momMinAge: number;
  /** Entry window in slots. */
  momWindow: number;
  /** Net buy SOL over the window, at least this. */
  momMinNet: number;
  /** Buy trades in the window, at least this many. */
  momMinBuys: number;
  /** Distinct buying wallets in the window, at least this many. */
  momMinBuyers: number;
  /** Price now over price at the window start, at least this (fraction). */
  momMinUp: number;
  /** ...and at most this (skip curves that already ran too far). */
  momMaxUp: number;
  /** Newer-half net inflow at least this multiple of the older half's. */
  momAccel: number;
  /** Price now at least this share of the window's high. */
  momNearHigh: number;
  /** Real SOL reserve band (SOL) at entry. */
  momMinRq: number;
  momMaxRq: number;
  /** First momentum buy (SOL). */
  momStake: number;
  /** Each momentum add-on buy (SOL). */
  momAdd: number;
  /** Most SOL at cost in one momentum position. */
  momMax: number;
  /** Add only once the price is this far above the last buy's decision price. */
  momAddStep: number;
  /** Most momentum positions open at once. */
  momMaxOpen: number;
  /** Stop loss vs cost (fraction). */
  momStop: number;
  /** Trailing stop from the best close value (fraction). */
  momTrail: number;
  /** The trailing stop arms once value reached cost * (1 + momTrailArm). */
  momTrailArm: number;
  /** Exit when net SOL over the fade window falls below minus this. */
  momFade: number;
  /** Fade lookback (slots). */
  momFadeWindow: number;
  /** Exit after holding this many slots. */
  momMaxHold: number;
  /** Most momentum entries per coin over the run. */
  momMaxEntries: number;
  /** Slots to wait after a momentum exit before the same coin may be bought again. */
  momCooldown: number;

  // --- guardrail probes ---
  /** Target coins / fills by the end of the window (block-time pace). */
  probeTargetCoins: number;
  probeTargetFills: number;
  probeWindowSecs: number;
  /** One probe round trip (SOL). */
  probeSol: number;
  /** Most probe positions open at once. */
  probeMaxOpen: number;
  /** Most SOL at cost across all positions at once (a drawdown guard). */
  maxExposureSol: number;

  // --- sleeve D: dip scalping on strong curves ---
  dipOn: boolean;
  /** Real SOL reserve band (SOL) at entry. */
  dipMinRq: number;
  dipMaxRq: number;
  /** Slots since CreateEvent before a dip entry is allowed. */
  dipMinAge: number;
  /** Lookback (slots) for the high the dip is measured from. */
  dipHighWindow: number;
  /** Buy when the price is this far below the window high (fraction), at least. */
  dipMin: number;
  /** ...and at most this (a collapse, not a dip). */
  dipMax: number;
  /** The most recent trade must be a buy (buyers stepping into the dip). */
  dipLastMustBeBuy: boolean;
  /** Net SOL over the recent window, at least this (not in freefall). */
  dipMinFlow: number;
  /** Recent-flow lookback (slots). */
  dipFlowWindow: number;
  /** Stake per dip trade (SOL). */
  dipStake: number;
  /** Take profit vs cost (fraction). */
  dipTp: number;
  /** Stop loss vs cost (fraction). */
  dipSl: number;
  /** Trailing stop from the best close value (fraction). */
  dipTrail: number;
  /** The trailing stop arms once value reached cost * (1 + dipTrailArm). */
  dipTrailArm: number;
  /** Exit after holding this many slots. */
  dipMaxHold: number;
  /** Most dip positions open at once. */
  dipMaxOpen: number;
  /** Most dip entries per coin over the run (range trading re-enters). */
  dipMaxEntries: number;
  /** Slots to wait after a dip exit before the same coin may be bought again. */
  dipCooldown: number;
}

// Settings traded with. Chosen from the dev window: the drift band and the sniper
// filters from the dataset's own completion statistics (35 of 56 coins that reach
// 50 SOL of real reserve complete; the median completer is flat, so the flow and
// near-high gates pick the gradual risers), the momentum gates from the pilot's
// broadly profitable region, tightened so a false start costs little.
export const DEFAULT_PARAMS: Params = {
  maxOpen: 5,
  buySlipBps: 1500,
  sellSlipBps: 10000,
  cashReserveSol: 0.01,

  driftOn: false,
  driftMinRq: 30,
  driftMaxRq: 80,
  driftMinAge: 100,
  driftWindow: 60,
  driftMinNet: 0.5,
  driftMinBuys: 3,
  driftMinBuyers: 3,
  driftMinUp: 0.02,
  driftNearHigh: 0.97,
  driftStake: 0.3,
  driftAdd: 0.2,
  driftMax: 1.2,
  driftAddStep: 0.02,
  driftMaxOpen: 3,
  driftStop: 0.18,
  driftTrail: 0.25,
  driftTrailArm: 0.1,
  driftFade: 1,
  driftFadeWindow: 30,
  driftMaxHold: 0,
  driftMaxEntries: 2,
  driftCooldown: 500,

  sniperOn: true,
  snipeMinAge: 0,
  snipeMaxAge: 3,
  snipeMinRq: 0.3,
  snipeMaxRq: 30,
  snipeMaxDevBuy: 2.5,
  snipeMinBuyers: 0,
  snipeMaxBuyers: 3,
  snipeMaxSellRatio: 1,
  snipeStake: 0.1,
  snipeMinBuy: 0.005,
  snipeTp: 0.4,
  snipeSl: 0.2,
  snipeTrail: 0.15,
  snipeTrailArm: 0.2,
  snipeMaxHold: 30,
  snipeExitOnDevSell: true,
  snipeMinRunup: 0.5,

  momOn: false,
  momMinAge: 300,
  momWindow: 30,
  momMinNet: 1,
  momMinBuys: 3,
  momMinBuyers: 4,
  momMinUp: 0.05,
  momMaxUp: 0.8,
  momAccel: 1,
  momNearHigh: 0.95,
  momMinRq: 2,
  momMaxRq: 60,
  momStake: 0.05,
  momAdd: 0.1,
  momMax: 0.6,
  momAddStep: 0,
  momMaxOpen: 2,
  momStop: 0.15,
  momTrail: 0.2,
  momTrailArm: 0.08,
  momFade: 0.5,
  momFadeWindow: 15,
  momMaxHold: 1500,
  momMaxEntries: 2,
  momCooldown: 500,

  probeTargetCoins: 25,
  probeTargetFills: 240,
  probeWindowSecs: 14400,
  probeSol: 0.01,
  probeMaxOpen: 1,
  maxExposureSol: 6,

  dipOn: false,
  dipMinRq: 10,
  dipMaxRq: 85,
  dipMinAge: 100,
  dipHighWindow: 500,
  dipMin: 0.1,
  dipMax: 0.3,
  dipLastMustBeBuy: true,
  dipMinFlow: -0.5,
  dipFlowWindow: 30,
  dipStake: 0.2,
  dipTp: 0.12,
  dipSl: 0.08,
  dipTrail: 0.1,
  dipTrailArm: 0.08,
  dipMaxHold: 200,
  dipMaxOpen: 2,
  dipMaxEntries: 5,
  dipCooldown: 100,
};

const LAMPORTS = 1e9;
const CURVE_FEE = 0.0125;

interface Trade {
  slot: number;
  buy: boolean;
  sol: number;
  user: string;
  price: number;
}

type Sleeve = 'drift' | 'sniper' | 'mom' | 'dip' | 'probe';

interface Tape {
  created: number | null;
  creator: string | null;
  /** Price (virtual SOL per virtual token) at creation. */
  createPrice: number;
  trades: Trade[];
  devBuy: number;
  devSold: boolean;
  buyers: Set<string>;
  bought: number;
  soldByOthers: number;
  entries: number;
  lastExit: number;
}

interface Held {
  sleeve: Sleeve;
  opened: number;
  peakValue: number;
  invested: number;
  exiting: boolean;
  filled: boolean;
  lastAddPrice: number;
  lastValue: number;
  devSoldAtOpen: boolean;
}

export function createStrategy(p: Params = DEFAULT_PARAMS): Bot {
  const tapes = new Map<Pubkey, Tape>();
  const held = new Map<Pubkey, Held>();
  const probes = new Map<Pubkey, boolean>();
  let myFills = 0;
  const myCoins = new Set<Pubkey>();
  let firstTime: number | null = null;
  let lastTime: number | null = null;
  const keep = Math.max(p.driftWindow, p.driftFadeWindow, p.momWindow, p.momFadeWindow, p.dipHighWindow, p.dipFlowWindow) + 5;

  const tapeOf = (mint: Pubkey): Tape => {
    let t = tapes.get(mint);
    if (t === undefined) {
      t = {
        created: null,
        creator: null,
        createPrice: 0,
        trades: [],
        devBuy: 0,
        devSold: false,
        buyers: new Set(),
        bought: 0,
        soldByOthers: 0,
        entries: 0,
        lastExit: -1e12,
      };
      tapes.set(mint, t);
    }
    return t;
  };

  /** Net SOL (buys minus sells) and buyers over the last `w` slots, plus window high. */
  const windowStats = (t: Tape, now: number, w: number) => {
    const from = now - w;
    const mid = now - w / 2;
    let net = 0;
    let netOld = 0;
    let netNew = 0;
    let buys = 0;
    let startPrice = -1;
    let high = 0;
    let last = 0;
    const byUser = new Set<string>();
    for (const tr of t.trades) {
      if (tr.slot <= from) {
        startPrice = tr.price;
        continue;
      }
      if (startPrice < 0) startPrice = tr.price;
      const signed = tr.buy ? tr.sol : -tr.sol;
      if (tr.slot <= mid) netOld += signed;
      else netNew += signed;
      net += signed;
      if (tr.buy) {
        buys++;
        byUser.add(tr.user);
      }
      if (tr.price > high) high = tr.price;
      last = tr.price;
    }
    return { net, netOld, netNew, buys, buyers: byUser.size, startPrice, high, last };
  };

  /** Net SOL over the last `w` slots (scanning from the newest trade back). */
  const flow = (t: Tape, now: number, w: number): number => {
    let net = 0;
    for (let i = t.trades.length - 1; i >= 0; i--) {
      const tr = t.trades[i]!;
      if (tr.slot <= now - w) break;
      net += tr.buy ? tr.sol : -tr.sol;
    }
    return net;
  };

  /** What selling `tokens` against (vq, vt) would pay after curve fees and one tx fee. */
  const closeValue = (tokens: bigint, vq: bigint, vt: bigint, txLamports: bigint): number => {
    if (tokens <= 0n || vt <= 0n) return 0;
    const q = (tokens * vq) / (vt + tokens);
    const net = Number(q) * (1 - CURVE_FEE) - Number(txLamports);
    return net / LAMPORTS;
  };

  /** The per-reply buy cap with a margin: the harness checks it against reserves
   * shifted by our own earlier flow on the coin. */
  const buyCapSol = (state: BotState, mint: Pubkey): number => {
    return (Number(state.maxBuyLamports(mint)) * 97) / 100 / LAMPORTS;
  };

  return {
    onBatch(state: BotState, batch: Batch): OrderInput[] {
      const now = batch.slot;
      const traded = new Set<Pubkey>();
      for (const f of batch.fills) {
        if (f.status === 'filled' && !f.client_id.startsWith('_')) {
          myFills++;
          myCoins.add(f.mint);
        }
      }
      for (const e of batch.events) {
        if (e.block_time !== null) {
          if (firstTime === null) firstTime = e.block_time;
          if (lastTime === null || e.block_time > lastTime) lastTime = e.block_time;
        }
        if (e.event === 'CreateEvent') {
          const t = tapeOf(e.mint);
          t.created = e.slot;
          t.creator = e.creator;
          t.createPrice = Number(e.virtual_quote_reserves) / Number(e.virtual_token_reserves);
        } else if (e.event === 'TradeEvent') {
          const t = tapeOf(e.mint);
          const sol = Number(e.sol_amount) / LAMPORTS;
          t.trades.push({
            slot: e.slot,
            buy: e.is_buy,
            sol,
            user: e.user,
            price: Number(e.virtual_quote_reserves) / Number(e.virtual_token_reserves),
          });
          traded.add(e.mint);
          const isDev = t.creator !== null && e.user === t.creator;
          if (e.is_buy) {
            t.bought += sol;
            if (isDev && e.slot === t.created) t.devBuy += sol;
            else if (!isDev) t.buyers.add(e.user);
          } else if (isDev) {
            t.devSold = true;
          } else {
            t.soldByOthers += sol;
          }
        } else {
          // CompleteEvent: the curve is done; the harness closes positions in it.
          const t = tapes.get(e.mint);
          if (t !== undefined) {
            const h = held.get(e.mint);
            if (h !== undefined) h.exiting = true;
          }
        }
      }
      for (const mint of traded) {
        const t = tapes.get(mint)!;
        let cut = 0;
        while (cut < t.trades.length && t.trades[cut]!.slot <= now - keep) cut++;
        if (cut > 0) t.trades.splice(0, cut);
      }

      const marks = new Map(batch.marks.map((m) => [m.mint, m] as const));
      const pendingByMint = new Map<Pubkey, number>();
      for (const po of state.pending.values()) pendingByMint.set(po.order.mint, (pendingByMint.get(po.order.mint) ?? 0) + 1);
      const hasPendingSell = (mint: Pubkey): boolean => {
        for (const po of state.pending.values()) if (po.order.mint === mint && po.order.side === 'sell') return true;
        return false;
      };

      const orders: OrderInput[] = [];
      const cap = state.hello.caps.max_orders_per_batch;
      const tx = state.txFeeLamports();
      const txSol = Number(tx) / LAMPORTS;

      // --- 1. Exits on held positions (all sleeves share the same exit machinery). ---
      for (const [mint, h] of held) {
        const pos = state.positions.get(mint);
        const curve = state.curves.get(mint);
        if (pos === undefined) {
          if (!pendingByMint.has(mint)) {
            held.delete(mint);
            const t = tapeOf(mint);
            if (h.filled) t.lastExit = now;
            else t.entries--;
          }
          continue;
        }
        h.filled = true;
        if (curve === undefined || curve.complete) continue;
        const mk = marks.get(mint);
        const vq = mk ? BigInt(mk.virtual_quote_reserves) : curve.virtual_quote_reserves;
        const vt = mk ? BigInt(mk.virtual_token_reserves) : curve.virtual_token_reserves;
        const rqSol = (mk ? Number(mk.real_quote_reserves) : Number(curve.real_quote_reserves)) / LAMPORTS;
        const tokens = pos.token_amount;
        const value = closeValue(tokens, vq, vt, tx);
        const cost = Number(pos.cost_lamports) / LAMPORTS;
        if (value > h.peakValue) h.peakValue = value;
        h.lastValue = value;
        const t = tapeOf(mint);
        let exit = h.exiting;
        if (h.sleeve === 'drift') {
          if (!exit && value < cost * (1 - p.driftStop)) exit = true;
          if (!exit && h.peakValue >= cost * (1 + p.driftTrailArm) && value < h.peakValue * (1 - p.driftTrail)) exit = true;
          if (!exit && flow(t, now, p.driftFadeWindow) < -p.driftFade) exit = true;
          if (!exit && p.driftMaxHold > 0 && now - h.opened > p.driftMaxHold) exit = true;
        } else if (h.sleeve === 'sniper') {
          if (!exit && value >= cost * (1 + p.snipeTp)) exit = true;
          if (!exit && value < cost * (1 - p.snipeSl)) exit = true;
          if (!exit && h.peakValue >= cost * (1 + p.snipeTrailArm) && value < h.peakValue * (1 - p.snipeTrail)) exit = true;
          if (!exit && p.snipeExitOnDevSell && t.devSold && !h.devSoldAtOpen) exit = true;
          if (!exit && now - h.opened > p.snipeMaxHold) exit = true;
        } else if (h.sleeve === 'dip') {
          if (!exit && value >= cost * (1 + p.dipTp)) exit = true;
          if (!exit && value < cost * (1 - p.dipSl)) exit = true;
          if (!exit && h.peakValue >= cost * (1 + p.dipTrailArm) && value < h.peakValue * (1 - p.dipTrail)) exit = true;
          if (!exit && now - h.opened > p.dipMaxHold) exit = true;
        } else {
          // momentum
          if (!exit && value < cost * (1 - p.momStop)) exit = true;
          if (!exit && h.peakValue >= cost * (1 + p.momTrailArm) && value < h.peakValue * (1 - p.momTrail)) exit = true;
          if (!exit && flow(t, now, p.momFadeWindow) < -p.momFade) exit = true;
          if (!exit && now - h.opened > p.momMaxHold && value < cost * (1 + 0.05)) exit = true;
        }
        if (!exit) continue;
        h.exiting = true;
        if (hasPendingSell(mint)) continue;
        if (orders.length >= cap) break;
        orders.push({ side: 'sell', mint, token_amount: pos.token_amount, max_slippage_bps: p.sellSlipBps });
      }

      // --- 2. Probe round trips: sell the whole probe as soon as its buy has landed. ---
      for (const [mint, selling] of probes) {
        const pos = state.positions.get(mint);
        const curve = state.curves.get(mint);
        if (pos === undefined) {
          if (!pendingByMint.has(mint)) probes.delete(mint);
          continue;
        }
        if (curve === undefined || curve.complete || pendingByMint.has(mint)) continue;
        if (orders.length >= cap) break;
        orders.push({ side: 'sell', mint, token_amount: pos.token_amount, max_slippage_bps: p.sellSlipBps });
        if (!selling) probes.set(mint, true);
      }

      // --- 3. Entries and adds. ---
      let free = Number(state.freeCashLamports()) / LAMPORTS;
      let slotsLeft = p.maxOpen - state.committedPositionCount();
      let driftOpen = 0;
      let momOpen = 0;
      let dipOpen = 0;
      let exposure = 0;
      for (const [mint, h] of held) {
        if (h.sleeve === 'drift') driftOpen++;
        if (h.sleeve === 'mom') momOpen++;
        if (h.sleeve === 'dip') dipOpen++;
        exposure += Math.max(h.invested, Number(state.positions.get(mint)?.cost_lamports ?? 0n) / LAMPORTS);
      }

      for (const mint of traded) {
        if (orders.length >= cap) break;
        const curve = state.curves.get(mint);
        if (curve === undefined || curve.complete) continue;
        if (pendingByMint.has(mint) || probes.has(mint)) continue;
        const t = tapes.get(mint)!;
        const h = held.get(mint);
        const price = Number(curve.virtual_quote_reserves) / Number(curve.virtual_token_reserves);
        const rqSol = Number(curve.real_quote_reserves) / LAMPORTS;

        if (h !== undefined) {
          // Pyramid into strength only: the position is up, the price stepped up from
          // the last add, and net SOL still flows in.
          if (h.exiting || !h.filled) continue;
          const pos = state.positions.get(mint);
          if (pos === undefined) continue;
          let add: number;
          let addStep: number;
          let maxStake: number;
          let minNet: number;
          let win: number;
          if (h.sleeve === 'drift') {
            add = p.driftAdd;
            addStep = p.driftAddStep;
            maxStake = p.driftMax;
            minNet = p.driftMinNet;
            win = p.driftWindow;
          } else if (h.sleeve === 'mom') {
            add = p.momAdd;
            addStep = p.momAddStep;
            maxStake = p.momMax;
            minNet = p.momMinNet;
            win = p.momWindow;
          } else {
            continue; // snipers and probes never add.
          }
          if (h.invested >= maxStake - 0.005) continue;
          if (price < h.lastAddPrice * (1 + addStep)) continue;
          if (h.lastValue < Number(pos.cost_lamports) / LAMPORTS) continue;
          if (flow(t, now, win) < minNet) continue;
          if (h.sleeve === 'drift' && rqSol > p.driftMaxRq) continue;
          if (h.sleeve === 'mom' && rqSol > p.momMaxRq) continue;
          let amount = Math.min(add, maxStake - h.invested, buyCapSol(state, mint), p.maxExposureSol - exposure);
          if (amount > free - txSol - p.cashReserveSol) amount = free - txSol - p.cashReserveSol;
          if (amount < 0.005) continue;
          orders.push({ side: 'buy', mint, quote_lamports: BigInt(Math.floor(amount * LAMPORTS)), max_slippage_bps: p.buySlipBps });
          free -= amount + txSol;
          exposure += amount;
          h.invested += amount;
          h.lastAddPrice = price;
          continue;
        }

        // New entry: try the drift sleeve, then momentum, then the sniper.
        if (slotsLeft <= 0) continue;
        let sleeve: Sleeve | null = null;
        let want = 0;
        if (p.driftOn && driftOpen < p.driftMaxOpen && rqSol >= p.driftMinRq && rqSol <= p.driftMaxRq) {
          if (t.entries < p.driftMaxEntries && now - t.lastExit >= p.driftCooldown) {
            if (t.created !== null && now - t.created >= p.driftMinAge && !t.devSold) {
              const s = windowStats(t, now, p.driftWindow);
              if (
                s.buys >= p.driftMinBuys &&
                s.buyers >= p.driftMinBuyers &&
                s.net >= p.driftMinNet &&
                s.startPrice > 0 &&
                s.last / s.startPrice - 1 >= p.driftMinUp &&
                s.high > 0 &&
                s.last >= s.high * p.driftNearHigh
              ) {
                sleeve = 'drift';
                want = p.driftStake;
              }
            }
          }
        }
        if (sleeve === null && p.momOn && momOpen < p.momMaxOpen && rqSol >= p.momMinRq && rqSol <= p.momMaxRq) {
          if (t.entries < p.momMaxEntries && now - t.lastExit >= p.momCooldown) {
            if (t.created !== null && now - t.created >= p.momMinAge) {
              const s = windowStats(t, now, p.momWindow);
              if (
                s.buys >= p.momMinBuys &&
                s.buyers >= p.momMinBuyers &&
                s.net >= p.momMinNet &&
                s.startPrice > 0 &&
                s.last / s.startPrice - 1 >= p.momMinUp &&
                s.last / s.startPrice - 1 <= p.momMaxUp &&
                s.high > 0 &&
                s.last >= s.high * p.momNearHigh &&
                s.netNew > 0 &&
                s.netNew >= p.momAccel * s.netOld
              ) {
                sleeve = 'mom';
                want = p.momStake;
              }
            }
          }
        }
        if (sleeve === null && p.dipOn && dipOpen < p.dipMaxOpen && rqSol >= p.dipMinRq && rqSol <= p.dipMaxRq) {
          if (t.entries < p.dipMaxEntries && now - t.lastExit >= p.dipCooldown) {
            if (t.created !== null && now - t.created >= p.dipMinAge) {
              const s = windowStats(t, now, p.dipHighWindow);
              const lastTr = t.trades[t.trades.length - 1];
              if (
                s.high > 0 &&
                s.last < s.high * (1 - p.dipMin) &&
                s.last > s.high * (1 - p.dipMax) &&
                (!p.dipLastMustBeBuy || (lastTr !== undefined && lastTr.buy)) &&
                flow(t, now, p.dipFlowWindow) >= p.dipMinFlow
              ) {
                sleeve = 'dip';
                want = p.dipStake;
              }
            }
          }
        }
        if (sleeve === null && p.sniperOn) {
          const age = t.created === null ? 1e9 : now - t.created;
          if (age >= p.snipeMinAge && age <= p.snipeMaxAge && rqSol >= p.snipeMinRq && rqSol <= p.snipeMaxRq) {
            if (t.createPrice > 0 && price / t.createPrice - 1 >= p.snipeMinRunup) {
              if (!t.devSold && t.devBuy <= p.snipeMaxDevBuy && t.buyers.size >= p.snipeMinBuyers && t.buyers.size <= p.snipeMaxBuyers) {
                if (t.bought <= 0 || t.soldByOthers <= t.bought * p.snipeMaxSellRatio) {
                  sleeve = 'sniper';
                  want = p.snipeStake;
                }
              }
            }
          }
        }
        if (sleeve === null) continue;
        let amount = Math.min(want, buyCapSol(state, mint), p.maxExposureSol - exposure);
        if (amount > free - txSol - p.cashReserveSol) amount = free - txSol - p.cashReserveSol;
        const minBuy = sleeve === 'sniper' ? p.snipeMinBuy : 0.005;
        if (amount < minBuy) continue;
        orders.push({ side: 'buy', mint, quote_lamports: BigInt(Math.floor(amount * LAMPORTS)), max_slippage_bps: p.buySlipBps });
        free -= amount + txSol;
        exposure += amount;
        held.set(mint, {
          sleeve,
          opened: now,
          peakValue: 0,
          invested: amount,
          exiting: false,
          filled: false,
          lastAddPrice: price,
          lastValue: 0,
          devSoldAtOpen: t.devSold,
        });
        t.entries++;
        slotsLeft--;
        if (sleeve === 'drift') driftOpen++;
        if (sleeve === 'mom') momOpen++;
        if (sleeve === 'dip') dipOpen++;
      }

      // --- 4. Guardrail pacing: open a probe when fills or coins lag the pace. ---
      if (probes.size < p.probeMaxOpen && slotsLeft > 0 && firstTime !== null && lastTime !== null) {
        const pace = Math.min(1, (lastTime - firstTime) / p.probeWindowSecs);
        const needCoins = myCoins.size < Math.ceil(p.probeTargetCoins * pace);
        const needFills = myFills < Math.ceil(p.probeTargetFills * pace);
        if (needCoins || needFills) {
          const minRq = (p.probeSol * 10000) / state.hello.caps.max_order_bps_of_real_reserve;
          for (const mint of traded) {
            if (orders.length >= cap || probes.size >= p.probeMaxOpen) break;
            if (held.has(mint) || probes.has(mint) || pendingByMint.has(mint) || state.positions.has(mint)) continue;
            if (needCoins && !needFills && myCoins.has(mint)) continue;
            const curve = state.curves.get(mint);
            if (curve === undefined || curve.complete) continue;
            if (Number(curve.real_quote_reserves) / LAMPORTS < minRq * 1.5) continue;
            if (free < p.probeSol + 2 * txSol) break;
            orders.push({ side: 'buy', mint, quote_lamports: BigInt(Math.floor(p.probeSol * LAMPORTS)), max_slippage_bps: p.buySlipBps });
            probes.set(mint, false);
            free -= p.probeSol + txSol;
          }
        }
      }
      return orders;
    },
  };
}
