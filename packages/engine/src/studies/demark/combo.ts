import { z } from 'zod';
import { bool, choice, int, num } from '../../core/params';
import type { SeriesCtx, StudyDef, StudyStatus, StyleGroupSpec, Writer } from '../../core/types';
import {
  type Countdown,
  type SetupInfo,
  type SetupSide,
  type Sg,
  SIDE_UP,
  SIDES,
  countdownMgmtShape,
  f,
  markerPos,
  mC,
  mL,
  newCountdown,
  newSetupSide,
  longSetupRecycle,
  newSetupStep,
  pruneCountdowns,
  pushCountdown,
  setupShape,
  setupStep,
  shouldRecycle,
  startCountdown,
  tdstCancelled,
} from './common';

export const comboSchema = z.object({
  ...setupShape,
  comboVersion: choice(['strict', 'v2'] as const, 'v2', {
    title: 'Combo version',
    group: 'Countdown',
    verify: 'INDICATORS §2 — v2 relaxes the rules from countdown 11 onward.',
  }),
  v2From: int(11, 2, 13, { title: 'v2 relaxed from countdown #', group: 'Countdown', verify: 'INDICATORS §2 / VERIFY_LOG "bar 11+"' }),
  v2Last: choice(['closeVsLow2', 'closeOnly'] as const, 'closeVsLow2', {
    title: 'v2 final bar (13)',
    group: 'Countdown',
    description:
      'closeVsLow2: the last bar needs a close at or below the low two bars earlier and a low at or below the previous countdown close (buy; sell mirrors) · closeOnly: a close below the previous countdown close, like bars 11–12.',
    verify: 'INDICATORS §2 (reference charts, VERIFY_LOG note 9)',
  }),
  countdownLength: int(13, 5, 30, { title: 'Countdown length', group: 'Countdown' }),
  reactionBars: int(12, 1, 50, {
    title: 'Reaction window after 13 (bars)',
    group: 'Countdown',
    description: '12-bar rule: a reversal should follow a 13 within this many bars; the status chip stays up for the window.',
  }),
  ...countdownMgmtShape,
  // Combo-only default: the BTC weekly reference keeps a countdown running past a setup 1.30× its size, while the BTC 2017
  // reference recycles at 1.915× — any minimum in between fits both (VERIFY_LOG note 9)
  recycleMin: num(1.618, 1, 5, {
    title: 'Recycle minimum',
    group: 'Recycling',
    step: 0.001,
    description: 'The new setup must be at least this many times the size of the prior one to recycle (1 = 100%).',
    verify: 'INDICATORS §2 recycling (reference charts, VERIFY_LOG note 9)',
  }),
  showSetup: bool(false, { title: 'Show setup counts', group: 'Display', description: 'Off by default so Sequential and Combo can share a chart.' }),
  showCountdown: bool(true, { title: 'Show combo countdown', group: 'Display' }),
  markerRow: int(2, 0, 5, { title: 'Marker row', group: 'Display', description: 'Stacking row so Combo numbers sit beyond Sequential’s.' }),
});
export type ComboCfg = z.infer<typeof comboSchema>;

interface Side {
  su: SetupSide;
  last: SetupInfo | null;
  /** the lead countdown: the most advanced active one (or the last one, inactive) */
  cd: Countdown;
  /** every active countdown on this side, oldest first (more than one with `concurrentCountdowns`) */
  cds: Countdown[];
  last13: number;
  /** count already labelled at bar j (slot j % SHOWN), so concurrent countdowns label each bar once with the highest count */
  shownI: Int32Array;
  shownN: Int8Array;
}

const SHOWN = 64;

export interface ComboState {
  sides: [Side, Side];
}

const newSide = (): Side => ({
  su: newSetupSide(),
  last: null,
  cd: newCountdown(),
  cds: [],
  last13: -1,
  shownI: new Int32Array(SHOWN).fill(-1),
  shownN: new Int8Array(SHOWN),
});

/** Combo countdown bar predicate in mirrored space (INDICATORS §2). */
export function comboCond(cfg: ComboCfg, cd: Countdown, x: SeriesCtx, s: Sg, i: number): boolean {
  if (i < 2) return false;
  const c = mC(x, s, i);
  const beatsPrev = !Number.isFinite(cd.lastClose) || c < cd.lastClose;
  if (cfg.comboVersion === 'v2' && cd.count >= cfg.v2From - 1) {
    // The final bar: close at/below the low two bars earlier and a low at/below the previous countdown close (VERIFY_LOG note 9).
    if (cfg.v2Last === 'closeVsLow2' && cd.count === cfg.countdownLength - 1) return c <= mL(x, s, i - 2) && mL(x, s, i) <= cd.lastClose;
    return beatsPrev;
  }
  return c <= mL(x, s, i - 2) && mL(x, s, i) < mL(x, s, i - 1) && c < mC(x, s, i - 1) && beatsPrev;
}

/** Count bar j on one countdown; returns the new count, or 0 when j is not a countdown bar. */
function evalBar(cfg: ComboCfg, side: Side, cd: Countdown, x: SeriesCtx, s: Sg, j: number, w: Writer, P: string): number {
  if (!cd.active) return 0;
  const ok = comboCond(cfg, cd, x, s, j);
  if (w.inspecting && j === w.i)
    w.inspect(
      `Combo ${s > 0 ? 'BUY' : 'SELL'} countdown bar (${cfg.comboVersion}${cfg.comboVersion === 'v2' && cd.count >= cfg.v2From - 1 ? ', relaxed' : ''})`,
      ok,
      `C=${f(x.c[j])} · prev CD close ${f(s * cd.lastClose)} · count ${cd.count}`,
    );
  if (!ok) return 0;
  cd.count++;
  cd.lastClose = mC(x, s, j);
  if (cd.count >= cfg.countdownLength) {
    cd.active = false;
    side.last13 = j;
    w.signal(`${P}_${s > 0 ? 'BUY' : 'SELL'}_13`, s > 0 ? 'bull' : 'bear', x.c[j]);
  }
  return cd.count;
}

/** Label bar j with `n` unless a concurrent countdown already labelled it with an equal or higher count. */
function showCount(cfg: ComboCfg, side: Side, s: Sg, j: number, n: number, w: Writer): void {
  if (n <= 0) return;
  const slot = j % SHOWN;
  if (side.shownI[slot] === j && side.shownN[slot] >= n) return;
  side.shownI[slot] = j;
  side.shownN[slot] = n;
  if (!cfg.showCountdown) return;
  const N = cfg.countdownLength;
  const color = s > 0 ? 'info' : 'warn';
  const group = s > 0 ? 'buy-cd' : 'sell-cd';
  if (n >= N) w.marker({ i: j, text: String(N), pos: markerPos(s), color, row: cfg.markerRow, size: 3, style: 'boxed', tooltip: `Combo ${s > 0 ? 'buy' : 'sell'} ${N}`, signal: 'countdown', group });
  else w.marker({ i: j, text: String(n), pos: markerPos(s), color, row: cfg.markerRow, size: 1, group });
}

const STEPS = [newSetupStep(), newSetupStep()];

/** Style tab sections for the Combo labels */
export const COMBO_STYLE_GROUPS: StyleGroupSpec[] = [
  { id: 'buy-setup', title: 'Buy setup', kind: 'text' },
  { id: 'sell-setup', title: 'Sell setup', kind: 'text' },
  { id: 'buy-cd', title: 'Buy Combo countdown', kind: 'text' },
  { id: 'sell-cd', title: 'Sell Combo countdown', kind: 'text' },
];

export function comboStep(cfg: ComboCfg, st: ComboState, x: SeriesCtx, w: Writer, i: number, P = 'COMBO'): void {
  const steps = STEPS;
  setupStep(cfg, st.sides[0].su, x, 1, i, steps[0]);
  setupStep(cfg, st.sides[1].su, x, -1, i, steps[1]);
  for (let k = 0; k < 2; k++) {
    const s = SIDES[k];
    const side = st.sides[k];
    const step = steps[k];
    const name = s > 0 ? 'BUY' : 'SELL';
    if (cfg.showSetup && side.su.count > 0 && side.su.count <= cfg.setupLength)
      w.marker({ i, text: String(side.su.count), pos: markerPos(s), color: s > 0 ? 'bull' : 'bear', row: 0, size: side.su.count === cfg.setupLength ? 2 : 1, group: s > 0 ? 'buy-setup' : 'sell-setup' });

    if (side.cds.length) {
      const opp = cfg.cancelOnOppositeSetup && steps[1 - k].completed !== null;
      for (const cd of side.cds) {
        const reason = opp ? 'opposite setup' : tdstCancelled(cfg, cd, x, s, i) ? 'TDST break' : '';
        if (!reason) continue;
        cd.active = false;
        w.signal(`${P}_${name}_CD_CANCEL`, 'neutral', x.c[i], reason);
      }
      side.cd = pruneCountdowns(side.cds, side.cd);
    }

    const done = step.completed;
    if (done) side.last = done;
    // Start on a fresh setup, recycle on a qualifying later setup (size test at its 9, or the long-setup count), or run a
    // new countdown alongside the old one (concurrentCountdowns).
    const newest = side.cds.length ? side.cds[side.cds.length - 1] : null;
    // a later setup that reached the long count recycles an older countdown (its own concurrent one gives way)
    const last = side.last;
    const longTarget = !done && last ? (side.cds.find((cd) => longSetupRecycle(cfg, cd, side.su, last)) ?? null) : null;
    const from = done ?? (longTarget ? last : null);
    const target = longTarget ?? (done && newest && shouldRecycle(cfg, newest, done) ? newest : null);
    let fresh: Countdown | null = null;
    if (from && target) {
      w.signal(`${P}_${name}_CD_RECYCLE`, 'neutral', x.c[i], longTarget ? `setup reached ${cfg.recycleSetupCount}` : undefined);
      if (longTarget) for (const cd of side.cds) if (cd !== target && cd.setupI1 === from.i1) cd.active = false;
      startCountdown(target, from, from.i1);
      fresh = target;
    } else if (from && (!newest || cfg.concurrentCountdowns)) fresh = pushCountdown(side.cds, from, from.i1);
    // Combo countdown begins on setup bar 1: evaluate bars 1…i−1 retroactively now that the setup is known…
    if (fresh) for (let j = fresh.startI; j < i; j++) showCount(cfg, side, s, j, evalBar(cfg, side, fresh, x, s, j, w, P), w);
    // …then this bar on every countdown, labelled once with the most advanced count (VERIFY_LOG note 9).
    let top = 0;
    for (const cd of side.cds) top = Math.max(top, evalBar(cfg, side, cd, x, s, i, w, P));
    showCount(cfg, side, s, i, top, w);
    if (side.cds.length) side.cd = pruneCountdowns(side.cds, side.cd);
  }
}

export const newComboState = (): ComboState => ({ sides: [newSide(), newSide()] });

const comboValue = (st: ComboState, i: number, N: number): number => {
  const [b, s] = st.sides;
  // a 13 on this bar wins over a concurrent countdown still running
  if (s.last13 === i) return N;
  if (b.last13 === i) return -N;
  if (s.cd.active) return s.cd.count;
  if (b.cd.active) return -b.cd.count;
  return 0;
};

export function comboStatus(cfg: ComboCfg, st: ComboState, x: SeriesCtx): StudyStatus {
  const last = x.len - 1;
  const chips: StudyStatus['chips'] = [];
  st.sides.forEach((side, k) => {
    const s: Sg = k === 0 ? 1 : -1;
    const dir = s > 0 ? 'bull' : 'bear';
    if (side.cd.active) chips.push({ text: `Combo ${SIDE_UP(s)} ${side.cd.count}`, dir, strength: side.cd.count / cfg.countdownLength });
    if (side.last13 >= 0 && last - side.last13 <= cfg.reactionBars) chips.push({ text: `Combo ${cfg.countdownLength} ✓`, dir, strength: 1 });
  });
  const [b, s] = st.sides;
  return {
    chips,
    values: {
      buyCombo: b.cd.active ? b.cd.count : null,
      sellCombo: s.cd.active ? s.cd.count : null,
      barsSinceBuy13: b.last13 >= 0 ? last - b.last13 : null,
      barsSinceSell13: s.last13 >= 0 ? last - s.last13 : null,
    },
  };
}

export const combo: StudyDef<ComboCfg, ComboState> = {
  id: 'td-combo',
  name: 'DeMark-style Combo',
  shortName: 'Combo',
  version: '1.0.0',
  category: 'DeMark',
  description:
    'Same setup as Sequential, but the countdown starts on setup bar 1 and each counted bar must make a lower low, a lower close and a close below the previous countdown close (strict or v2).',
  overlay: true,
  schema: comboSchema,
  presets: { Strict: { comboVersion: 'strict' }, 'Version 2': { comboVersion: 'v2' } },
  verify: [
    { key: 'comboVersion', note: 'INDICATORS §2' },
    { key: 'v2From', note: 'VERIFY_LOG: version 2 threshold' },
  ],
  outputs: () => [{ kind: 'data', id: 'combo', title: 'Combo countdown (+sell / −buy)' }],
  styleGroups: COMBO_STYLE_GROUPS,
  signals: [
    { id: 'COMBO_BUY_13', dir: 'bull', description: 'Combo buy countdown 13' },
    { id: 'COMBO_SELL_13', dir: 'bear', description: 'Combo sell countdown 13' },
    { id: 'COMBO_BUY_CD_CANCEL', dir: 'neutral', description: 'Combo buy countdown cancelled' },
    { id: 'COMBO_SELL_CD_CANCEL', dir: 'neutral', description: 'Combo sell countdown cancelled' },
    { id: 'COMBO_BUY_CD_RECYCLE', dir: 'neutral', description: 'Combo buy countdown recycled' },
    { id: 'COMBO_SELL_CD_RECYCLE', dir: 'neutral', description: 'Combo sell countdown recycled' },
  ],
  init: () => newComboState(),
  update(cfg, st, x, w) {
    comboStep(cfg, st, x, w, w.i);
    w.line(0, comboValue(st, w.i, cfg.countdownLength));
  },
  status: (cfg, st, x) => comboStatus(cfg, st, x),
  golden: (r, i) => ({ combo: r.lines.combo[i] }),
};
