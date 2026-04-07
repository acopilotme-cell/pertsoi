
export interface TickData {
  price: number;
  tickTime?: number;
}

export interface DigitEntropy {
  counts: number[];
  zScores: number[];
  anchors: number[];
  avoids: number[];
}

export interface MarkovState {
  transitions: Record<string, Record<string, number>>;
  probabilities: Record<string, Record<string, number>>;
  currentState: string;
  trendLock: boolean;
  fakeOut: boolean;
  dominantBias: "expansion" | "reversion" | "neutral";
}

export interface StepExhaustion {
  ema50: number;
  strain: number;
  maxStrain24h: number;
  strainRatio: number;
  snapBackAlert: boolean;
}

export interface MasterConfidence {
  markovEdge: number;
  strainRatio: number;
  entropyBias: number;
  mcs: number;
  signal: "STRONG_ENTRY" | "EXIT" | "NO_TRADE" | "HOLD";
  anchorDigit: number | null;
  avoidDigit: number | null;
  currentPriceDigit: number;
}

export interface Regime {
  startIndex: number;
  endIndex: number;
  anchorDigit: number | null;
  dominantColor: string;
  markovBias: "expansion" | "reversion" | "neutral";
  volatility: number;
  tickCount: number;
  primaryBias: string;
}

// ─── Discovery Intelligence Types ────────────────────────────────────────────

export interface HeatmapBucket {
  ticks: number;
  count: number;
  pct: number;
}

export interface DiscoveryPattern {
  key: string;
  phase: 3 | 4;
  direction: "UP" | "DOWN" | "mixed";
  frequency: number;
  avgTicksBetween: number;
  lastSeenTicksAgo: number;
  avgContinuation: number;
  confidence: number;
  promoted: boolean;
  heatmap: HeatmapBucket[];
  avgRSI: number;
  avgADX: number;
  avgDigitZ: number;
}

export interface LiveSignal {
  key: string;
  phase: 3 | 4;
  direction: "UP" | "DOWN";
  state: "signal" | "confirm" | "entry" | "result";
  ticksAfter: number;
  confidence: number;
  avgContinuation: number;
  cancelled: boolean;
  cancelReason?: string;
}

export interface DiscoveryIntelligence {
  patterns3: DiscoveryPattern[];
  patterns4: DiscoveryPattern[];
  liveSignal: LiveSignal | null;
  currentRSI: number;
  currentADX: number;
}

export interface DNAResult {
  entropy: DigitEntropy;
  markov: MarkovState;
  exhaustion: StepExhaustion;
  confidence: MasterConfidence;
  regimes: Regime[];
  discoveryIntelligence: DiscoveryIntelligence;
  windowSize: number;
  totalTicks: number;
}

// ─── Internal Types ───────────────────────────────────────────────────────────

interface DirTick {
  dir: "U" | "D";
  priceIdx: number;
}

interface PatternOccurrence {
  dirIdx: number;
  priceIdx: number;
  contDir: "UP" | "DOWN" | "none";
  contLength: number;
  rsi: number;
  adx: number;
  digitZ: number;
}

// ─── Existing Helpers ─────────────────────────────────────────────────────────

const DIGIT_COLORS: Record<number, string> = {
  0: "#6366f1", 1: "#8b5cf6", 2: "#a855f7", 3: "#ec4899", 4: "#f43f5e",
  5: "#f97316", 6: "#eab308", 7: "#22c55e", 8: "#14b8a6", 9: "#06b6d4",
};

function extractDigit(price: number): number {
  return Math.round(Math.round(price * 10) % 10);
}

function calcEMA(prices: number[], period: number): number[] {
  if (prices.length === 0) return [];
  const k = 2 / (period + 1);
  const emas: number[] = [prices[0]];
  for (let i = 1; i < prices.length; i++) {
    emas.push(prices[i] * k + emas[i - 1] * (1 - k));
  }
  return emas;
}

function calcDigitEntropy(prices: number[], windowSize: number): DigitEntropy {
  const slice = prices.slice(-windowSize);
  const N = slice.length;
  const counts = new Array(10).fill(0);
  for (const p of slice) counts[extractDigit(p)]++;
  const expected = N * 0.1;
  const stdDev = Math.sqrt(N * 0.1 * 0.9);
  const zScores = counts.map((x) => stdDev > 0 ? (x - expected) / stdDev : 0);
  const anchors = zScores.map((z, i) => z < -2.0 ? i : -1).filter((i) => i >= 0);
  const avoids  = zScores.map((z, i) => z >  2.0 ? i : -1).filter((i) => i >= 0);
  return { counts, zScores, anchors, avoids };
}

function calcMarkov(prices: number[]): MarkovState {
  if (prices.length < 3) {
    return {
      transitions: { UU:{U:0,D:0}, UD:{U:0,D:0}, DU:{U:0,D:0}, DD:{U:0,D:0} },
      probabilities: { UU:{U:.5,D:.5}, UD:{U:.5,D:.5}, DU:{U:.5,D:.5}, DD:{U:.5,D:.5} },
      currentState: "UU", trendLock: false, fakeOut: false, dominantBias: "neutral",
    };
  }
  const states = ["UU","UD","DU","DD"];
  const transitions: Record<string, Record<string, number>> = {};
  for (const s of states) transitions[s] = { U: 0, D: 0 };
  const dirs: string[] = [];
  for (let i = 1; i < prices.length; i++) dirs.push(prices[i] >= prices[i-1] ? "U" : "D");
  for (let i = 2; i < dirs.length; i++) {
    const state = dirs[i-2] + dirs[i-1];
    if (transitions[state]) transitions[state][dirs[i]] = (transitions[state][dirs[i]] || 0) + 1;
  }
  const probabilities: Record<string, Record<string, number>> = {};
  for (const s of states) {
    const total = (transitions[s].U||0) + (transitions[s].D||0);
    probabilities[s] = {
      U: total > 0 ? (transitions[s].U||0)/total : 0.5,
      D: total > 0 ? (transitions[s].D||0)/total : 0.5,
    };
  }
  const lastTwo = dirs.slice(-2);
  const currentState = lastTwo.length >= 2 ? lastTwo[0]+lastTwo[1] : "UU";
  const trendLock = probabilities["UU"]?.U >= 0.65 || probabilities["DD"]?.D >= 0.65;
  const fakeOut   = probabilities["UU"]?.D >= 0.60 || probabilities["DD"]?.U >= 0.60;
  const dominantBias: MarkovState["dominantBias"] = trendLock ? "expansion" : fakeOut ? "reversion" : "neutral";
  return { transitions, probabilities, currentState, trendLock, fakeOut, dominantBias };
}

function calcExhaustion(prices: number[]): StepExhaustion {
  if (prices.length < 2) return { ema50: prices[0]||0, strain:0, maxStrain24h:0, strainRatio:0, snapBackAlert:false };
  const emas = calcEMA(prices, 50);
  const ema50 = emas[emas.length-1];
  const currentPrice = prices[prices.length-1];
  const strain = Math.abs(currentPrice - ema50) / 0.1;
  const strains = prices.map((p,i) => Math.abs(p - emas[i]) / 0.1);
  const maxStrain24h = Math.max(...strains);
  const strainRatio = maxStrain24h > 0 ? strain / maxStrain24h : 0;
  return { ema50, strain, maxStrain24h, strainRatio, snapBackAlert: strainRatio >= 0.9 };
}

function calcRegimeStability(prices: number[], windowSize: number): number {
  const slice = prices.slice(-windowSize);
  if (slice.length < 20) return 50;
  const mean = slice.reduce((a,b)=>a+b,0)/slice.length;
  const variance = slice.reduce((a,b)=>a+(b-mean)**2,0)/slice.length;
  const cv = variance > 0 ? (Math.sqrt(variance)/Math.abs(mean))*100 : 0;
  return Math.max(0, Math.min(100, 100 - cv*10));
}

function calcMCS(
  entropy: DigitEntropy, markov: MarkovState, exhaustion: StepExhaustion,
  currentPrice: number, windowSize: number, prices: number[]
): MasterConfidence {
  const currentPriceDigit = extractDigit(currentPrice);
  const anchorDigit = entropy.anchors.length > 0 ? entropy.anchors[0] : null;
  const avoidDigit  = entropy.avoids.length  > 0 ? entropy.avoids[0]  : null;
  const maxZ = Math.max(...entropy.zScores.map(Math.abs));
  const entropyBias = Math.min(1, maxZ / 3);
  const stateProb = markov.probabilities[markov.currentState];
  const markovEdge = stateProb ? Math.abs((stateProb.U||0) - 0.5)*2 : 0;
  const strainRatio = exhaustion.strainRatio;
  const mcs = (0.4*markovEdge + 0.3*strainRatio + 0.3*entropyBias)*100;
  let signal: MasterConfidence["signal"] = "HOLD";
  const stability = calcRegimeStability(prices, windowSize);
  if (stability < 30) signal = "NO_TRADE";
  else if (avoidDigit !== null && currentPriceDigit === avoidDigit) signal = "EXIT";
  else if (mcs > 75) signal = "STRONG_ENTRY";
  return { markovEdge, strainRatio, entropyBias, mcs, signal, anchorDigit, avoidDigit, currentPriceDigit };
}

function detectRegimes(prices: number[]): Regime[] {
  if (prices.length < 200) {
    const entropy = calcDigitEntropy(prices, prices.length);
    const markov  = calcMarkov(prices);
    const mean = prices.reduce((a,b)=>a+b,0)/prices.length;
    const variance = prices.reduce((a,b)=>a+(b-mean)**2,0)/prices.length;
    const anchorDigit = entropy.anchors.length > 0 ? entropy.anchors[0] : null;
    return [{ startIndex:0, endIndex:prices.length-1, anchorDigit,
      dominantColor: anchorDigit!==null ? DIGIT_COLORS[anchorDigit] : "#6366f1",
      markovBias: markov.dominantBias, volatility: Math.sqrt(variance),
      tickCount: prices.length, primaryBias: markov.dominantBias }];
  }
  const CHUNK=200, STEP=50;
  const regimes: Regime[] = [];
  let start=0, prevAnchor: number|null=null, prevProb=0.5, prevVol=0;
  for (let i=0; i+CHUNK<=prices.length; i+=STEP) {
    const chunk = prices.slice(i,i+CHUNK);
    const entropy = calcDigitEntropy(chunk, chunk.length);
    const markov  = calcMarkov(chunk);
    const mean = chunk.reduce((a,b)=>a+b,0)/chunk.length;
    const variance = chunk.reduce((a,b)=>a+(b-mean)**2,0)/chunk.length;
    const vol = Math.sqrt(variance);
    const anchorDigit = entropy.anchors.length>0?entropy.anchors[0]:null;
    const prob = markov.probabilities["UU"]?.U||0.5;
    const anchorChanged = anchorDigit!==prevAnchor && prevAnchor!==null && i>0;
    const markovShifted = Math.abs(prob-prevProb)>0.15 && i>0;
    const volDoubled = prevVol>0&&(vol>prevVol*2||vol<prevVol/2)&&i>0;
    if ((anchorChanged||markovShifted||volDoubled)&&i>start) {
      const seg=prices.slice(start,i), se=calcDigitEntropy(seg,seg.length), sm=calcMarkov(seg);
      const smean=seg.reduce((a,b)=>a+b,0)/seg.length, svar=seg.reduce((a,b)=>a+(b-smean)**2,0)/seg.length;
      const sa=se.anchors.length>0?se.anchors[0]:null;
      regimes.push({ startIndex:start, endIndex:i-1, anchorDigit:sa,
        dominantColor:sa!==null?DIGIT_COLORS[sa]:"#64748b", markovBias:sm.dominantBias,
        volatility:Math.sqrt(svar), tickCount:seg.length, primaryBias:sm.dominantBias });
      start=i;
    }
    prevAnchor=anchorDigit; prevProb=prob; prevVol=vol;
  }
  if (start < prices.length) {
    const seg=prices.slice(start), se=calcDigitEntropy(seg,seg.length), sm=calcMarkov(seg);
    const smean=seg.reduce((a,b)=>a+b,0)/seg.length, svar=seg.reduce((a,b)=>a+(b-smean)**2,0)/seg.length;
    const sa=se.anchors.length>0?se.anchors[0]:null;
    regimes.push({ startIndex:start, endIndex:prices.length-1, anchorDigit:sa,
      dominantColor:sa!==null?DIGIT_COLORS[sa]:"#64748b", markovBias:sm.dominantBias,
      volatility:Math.sqrt(svar), tickCount:seg.length, primaryBias:sm.dominantBias });
  }
  return regimes.length>0 ? regimes : [{
    startIndex:0, endIndex:prices.length-1, anchorDigit:null, dominantColor:"#64748b",
    markovBias:"neutral", volatility:0, tickCount:prices.length, primaryBias:"neutral" }];
}

// ─── Discovery Intelligence Engine ───────────────────────────────────────────

/** Build U/D direction tick list, skipping flat prices */
function calcDirTicks(prices: number[]): DirTick[] {
  const result: DirTick[] = [];
  for (let i = 1; i < prices.length; i++) {
    if (prices[i] > prices[i-1]) result.push({ dir: "U", priceIdx: i });
    else if (prices[i] < prices[i-1]) result.push({ dir: "D", priceIdx: i });
    // flat: skip — handled separately in signal phase cancellation
  }
  return result;
}

/** Wilder RSI at every price index (O(n)) */
function calcRSIArray(prices: number[], period = 14): number[] {
  const result = new Array(prices.length).fill(50);
  if (prices.length <= period) return result;
  let avgGain = 0, avgLoss = 0;
  for (let i = 1; i <= period; i++) {
    const d = prices[i] - prices[i-1];
    avgGain += Math.max(d, 0) / period;
    avgLoss += Math.max(-d, 0) / period;
  }
  result[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  for (let i = period + 1; i < prices.length; i++) {
    const d = prices[i] - prices[i-1];
    avgGain = (avgGain * (period-1) + Math.max(d, 0)) / period;
    avgLoss = (avgLoss * (period-1) + Math.max(-d, 0)) / period;
    result[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return result;
}

/** Wilder ADX at every price index (O(n)) — simplified for single-price series */
function calcADXArray(prices: number[], period = 14): number[] {
  const out = new Array(prices.length).fill(20);
  if (prices.length < period * 2 + 1) return out;
  const plusDM: number[] = [0], minusDM: number[] = [0], tr: number[] = [0];
  for (let i = 1; i < prices.length; i++) {
    const d = prices[i] - prices[i-1];
    plusDM.push(Math.max(d, 0));
    minusDM.push(Math.max(-d, 0));
    tr.push(Math.abs(d));
  }
  let sPlus = plusDM.slice(1, period+1).reduce((a,b)=>a+b,0);
  let sMinus= minusDM.slice(1, period+1).reduce((a,b)=>a+b,0);
  let sTR   = tr.slice(1, period+1).reduce((a,b)=>a+b,0);
  const dxList: { idx: number; val: number }[] = [];
  for (let i = period + 1; i < prices.length; i++) {
    sPlus  = sPlus  - sPlus/period  + plusDM[i];
    sMinus = sMinus - sMinus/period + minusDM[i];
    sTR    = sTR    - sTR/period    + tr[i];
    if (sTR === 0) { dxList.push({ idx: i, val: 0 }); continue; }
    const pDI = 100 * sPlus  / sTR;
    const mDI = 100 * sMinus / sTR;
    const diSum = pDI + mDI;
    dxList.push({ idx: i, val: diSum === 0 ? 0 : 100 * Math.abs(pDI - mDI) / diSum });
  }
  if (dxList.length < period) return out;
  let adx = dxList.slice(0, period).reduce((a,b)=>a+b.val,0) / period;
  out[dxList[period-1].idx] = adx;
  for (let k = period; k < dxList.length; k++) {
    adx = (adx * (period-1) + dxList[k].val) / period;
    out[dxList[k].idx] = adx;
  }
  // fill gaps forward
  let last = 20;
  for (let i = 0; i < out.length; i++) {
    if (out[i] !== 20) last = out[i];
    else out[i] = last;
  }
  return out;
}

/** Rolling last-digit Z-score (window=100 prices) at every index */
function calcDigitZArray(prices: number[], window = 100): number[] {
  const result = new Array(prices.length).fill(0);
  const counts = new Array(10).fill(0);
  for (let i = 0; i < prices.length; i++) {
    counts[extractDigit(prices[i])]++;
    if (i >= window) counts[extractDigit(prices[i - window])]--;
    const N = Math.min(i + 1, window);
    const expected = N * 0.1;
    const stdDev = Math.sqrt(N * 0.1 * 0.9);
    const d = extractDigit(prices[i]);
    result[i] = stdDev > 0 ? (counts[d] - expected) / stdDev : 0;
  }
  return result;
}

function buildDiscoveryPatterns(
  dirTicks: DirTick[],
  prices: number[],
  patLen: 3 | 4,
  rsiArr: number[],
  adxArr: number[],
  digitZArr: number[]
): Map<string, PatternOccurrence[]> {
  const store = new Map<string, PatternOccurrence[]>();
  if (dirTicks.length < patLen + 1) return store;

  // Only start analysis after first 50 price ticks
  const startDirIdx = dirTicks.findIndex(d => d.priceIdx >= 50);
  if (startDirIdx < 0) return store;
  const iStart = Math.max(startDirIdx, patLen - 1);

  // Leave enough room for at least 1 continuation tick
  const iEnd = dirTicks.length - 2;

  for (let i = iStart; i <= iEnd; i++) {
    const patStart = i - (patLen - 1);
    if (patStart < 0) continue;
    const key = dirTicks.slice(patStart, i + 1).map(d => d.dir).join("");

    // Measure continuation length (consecutive same-direction direction-ticks after pattern)
    const contStart = i + 1;
    let contDir: "UP" | "DOWN" | "none" = "none";
    let contLength = 0;
    if (contStart < dirTicks.length) {
      const firstDir = dirTicks[contStart].dir;
      contDir = firstDir === "U" ? "UP" : "DOWN";
      contLength = 1;
      for (let j = contStart + 1; j < dirTicks.length && j < contStart + 12; j++) {
        if (dirTicks[j].dir === firstDir) contLength++;
        else break;
      }
    }

    const priceIdx = dirTicks[i].priceIdx;
    const occ: PatternOccurrence = {
      dirIdx: i,
      priceIdx,
      contDir,
      contLength,
      rsi: rsiArr[priceIdx] ?? 50,
      adx: adxArr[priceIdx] ?? 20,
      digitZ: digitZArr[priceIdx] ?? 0,
    };
    if (!store.has(key)) store.set(key, []);
    store.get(key)!.push(occ);
  }
  return store;
}

function summarizePatterns(
  store: Map<string, PatternOccurrence[]>,
  phase: 3 | 4,
  totalDirTicks: number
): DiscoveryPattern[] {
  // For promotion: continuation must reach >=4 ticks (both phase 3 and 4)
  const MIN_CONT = 4;

  const results: DiscoveryPattern[] = [];

  for (const [key, occs] of store) {
    if (occs.length < 2) continue;

    const contLengths = occs.map(o => o.contLength);
    const avgContinuation = contLengths.reduce((a,b)=>a+b,0) / contLengths.length;

    // Occurrences where continuation ran >=4 direction-ticks in one direction
    const promotable = occs.filter(o => o.contDir !== "none" && o.contLength >= MIN_CONT);

    // Determine dominant direction among promotable occurrences
    const upCount   = promotable.filter(o => o.contDir === "UP").length;
    const downCount = promotable.filter(o => o.contDir === "DOWN").length;
    let direction: "UP" | "DOWN" | "mixed";
    if (promotable.length === 0) {
      direction = "mixed";
    } else if (upCount > downCount * 1.4) {
      direction = "UP";
    } else if (downCount > upCount * 1.4) {
      direction = "DOWN";
    } else {
      direction = "mixed";
    }

    const confidence = (promotable.length / occs.length) * 100;
    const promoted = confidence >= 50 && direction !== "mixed";

    // Heatmap: buckets 1–10+
    const heatmap: HeatmapBucket[] = [];
    for (let t = 1; t <= 10; t++) {
      const count = contLengths.filter(l => (t < 10 ? l === t : l >= 10)).length;
      heatmap.push({ ticks: t, count, pct: (count / occs.length) * 100 });
    }

    // Tick intervals between occurrences (in price ticks)
    const sortedPriceIdxs = occs.map(o => o.priceIdx).sort((a,b) => a-b);
    let avgTicksBetween = 0;
    if (sortedPriceIdxs.length > 1) {
      const diffs: number[] = [];
      for (let k = 1; k < sortedPriceIdxs.length; k++) diffs.push(sortedPriceIdxs[k] - sortedPriceIdxs[k-1]);
      avgTicksBetween = diffs.reduce((a,b)=>a+b,0) / diffs.length;
    }

    const lastOcc = occs.reduce((a,b) => a.dirIdx > b.dirIdx ? a : b);
    const lastSeenTicksAgo = totalDirTicks - 1 - lastOcc.dirIdx;

    const avgRSI    = occs.reduce((a,o)=>a+o.rsi,0)    / occs.length;
    const avgADX    = occs.reduce((a,o)=>a+o.adx,0)    / occs.length;
    const avgDigitZ = occs.reduce((a,o)=>a+o.digitZ,0) / occs.length;

    results.push({
      key, phase, direction, frequency: occs.length,
      avgTicksBetween, lastSeenTicksAgo, avgContinuation,
      confidence, promoted, heatmap,
      avgRSI, avgADX, avgDigitZ,
    });
  }

  return results.sort((a,b) => b.confidence - a.confidence || b.frequency - a.frequency);
}

function detectLiveSignal(
  dirTicks: DirTick[],
  prices: number[],
  promoted3: DiscoveryPattern[],
  promoted4: DiscoveryPattern[]
): LiveSignal | null {
  if (dirTicks.length < 5) return null;

  const map3 = new Map(promoted3.filter(p => p.promoted).map(p => [p.key, p]));
  const map4 = new Map(promoted4.filter(p => p.promoted).map(p => [p.key, p]));

  const tryDetect = (patLen: 3 | 4, promotedMap: Map<string, DiscoveryPattern>): LiveSignal | null => {
    // Check ticksAfter = 1 (signal), 2 (confirm), 3 (entry), 4 (result)
    for (let ticksAfter = 1; ticksAfter <= 4; ticksAfter++) {
      const patEnd   = dirTicks.length - 1 - ticksAfter;
      const patStart = patEnd - (patLen - 1);
      if (patStart < 0 || patEnd < 0) continue;

      const key = dirTicks.slice(patStart, patEnd + 1).map(d => d.dir).join("");
      const pattern = promotedMap.get(key);
      if (!pattern) continue;

      // Check for flat ticks in the execution window (patEnd price -> current price)
      const winStart = dirTicks[patEnd].priceIdx + 1;
      let cancelled = false;
      let cancelReason: string | undefined;

      for (let p = winStart; p < prices.length; p++) {
        if (prices[p] === prices[p-1]) {
          cancelled = true;
          cancelReason = "Flat tick in execution window";
          break;
        }
      }

      // In confirm/entry/result states: direction-ticks after the pattern must match signal direction
      if (!cancelled && ticksAfter >= 2) {
        const expectedDir = pattern.direction === "UP" ? "U" : "D";
        for (let j = patEnd + 1; j <= patEnd + ticksAfter - 1 && j < dirTicks.length; j++) {
          if (dirTicks[j].dir !== expectedDir) {
            cancelled = true;
            cancelReason = "Direction mismatch in confirmation";
            break;
          }
        }
      }

      const states = ["signal", "confirm", "entry", "result"] as const;
      return {
        key,
        phase: patLen,
        direction: pattern.direction as "UP" | "DOWN",
        state: states[ticksAfter - 1],
        ticksAfter,
        confidence: pattern.confidence,
        avgContinuation: pattern.avgContinuation,
        cancelled,
        cancelReason,
      };
    }
    return null;
  };

  // Prefer 4-tick patterns (more specific); fall back to 3-tick
  return tryDetect(4, map4) ?? tryDetect(3, map3);
}

function calcDiscoveryIntelligence(prices: number[]): DiscoveryIntelligence {
  if (prices.length < 55) {
    return { patterns3: [], patterns4: [], liveSignal: null, currentRSI: 50, currentADX: 20 };
  }

  const dirTicks  = calcDirTicks(prices);
  const rsiArr    = calcRSIArray(prices);
  const adxArr    = calcADXArray(prices);
  const digitZArr = calcDigitZArray(prices);

  const currentRSI = rsiArr[rsiArr.length - 1];
  const currentADX = adxArr[adxArr.length - 1];

  const store3 = buildDiscoveryPatterns(dirTicks, prices, 3, rsiArr, adxArr, digitZArr);
  const store4 = buildDiscoveryPatterns(dirTicks, prices, 4, rsiArr, adxArr, digitZArr);

  // Show top-10 patterns per phase
  const patterns3 = summarizePatterns(store3, 3, dirTicks.length).slice(0, 10);
  const patterns4 = summarizePatterns(store4, 4, dirTicks.length).slice(0, 10);

  const liveSignal = detectLiveSignal(dirTicks, prices, patterns3, patterns4);

  return { patterns3, patterns4, liveSignal, currentRSI, currentADX };
}

// ─── Worker Message Handler ───────────────────────────────────────────────────

self.onmessage = (e: MessageEvent) => {
  const { type, prices, windowSize } = e.data as {
    type: string; prices: number[]; windowSize: number;
  };

  if (type === "compute") {
    if (!prices || prices.length === 0) {
      self.postMessage({ type: "error", message: "No price data" });
      return;
    }

    const window = Math.min(windowSize, prices.length);
    const slicedPrices = prices.slice(-window);

    const entropy    = calcDigitEntropy(prices, window);
    const markov     = calcMarkov(slicedPrices);
    const exhaustion = calcExhaustion(prices);
    const currentPrice = prices[prices.length - 1];
    const confidence = calcMCS(entropy, markov, exhaustion, currentPrice, window, prices);
    const regimes    = detectRegimes(prices);
    const discoveryIntelligence = calcDiscoveryIntelligence(prices);

    const result: DNAResult = {
      entropy, markov, exhaustion, confidence,
      regimes, discoveryIntelligence,
      windowSize: window, totalTicks: prices.length,
    };

    self.postMessage({ type: "result", data: result });
  }
};
