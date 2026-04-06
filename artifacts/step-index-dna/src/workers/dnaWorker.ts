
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

export interface DNAResult {
  entropy: DigitEntropy;
  markov: MarkovState;
  exhaustion: StepExhaustion;
  confidence: MasterConfidence;
  regimes: Regime[];
  windowSize: number;
  totalTicks: number;
}

const DIGIT_COLORS: Record<number, string> = {
  0: "#6366f1",
  1: "#8b5cf6",
  2: "#a855f7",
  3: "#ec4899",
  4: "#f43f5e",
  5: "#f97316",
  6: "#eab308",
  7: "#22c55e",
  8: "#14b8a6",
  9: "#06b6d4",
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
  for (const p of slice) {
    counts[extractDigit(p)]++;
  }
  const expected = N * 0.1;
  const stdDev = Math.sqrt(N * 0.1 * 0.9);
  const zScores = counts.map((x) => stdDev > 0 ? (x - expected) / stdDev : 0);
  const anchors = zScores.map((z, i) => z < -2.0 ? i : -1).filter((i) => i >= 0);
  const avoids = zScores.map((z, i) => z > 2.0 ? i : -1).filter((i) => i >= 0);
  return { counts, zScores, anchors, avoids };
}

function calcMarkov(prices: number[]): MarkovState {
  if (prices.length < 3) {
    return {
      transitions: { UU: { U: 0, D: 0 }, UD: { U: 0, D: 0 }, DU: { U: 0, D: 0 }, DD: { U: 0, D: 0 } },
      probabilities: { UU: { U: 0.5, D: 0.5 }, UD: { U: 0.5, D: 0.5 }, DU: { U: 0.5, D: 0.5 }, DD: { U: 0.5, D: 0.5 } },
      currentState: "UU",
      trendLock: false,
      fakeOut: false,
      dominantBias: "neutral",
    };
  }

  const states = ["UU", "UD", "DU", "DD"];
  const transitions: Record<string, Record<string, number>> = {};
  for (const s of states) {
    transitions[s] = { U: 0, D: 0 };
  }

  const dirs: string[] = [];
  for (let i = 1; i < prices.length; i++) {
    dirs.push(prices[i] >= prices[i - 1] ? "U" : "D");
  }

  for (let i = 2; i < dirs.length; i++) {
    const state = dirs[i - 2] + dirs[i - 1];
    const next = dirs[i];
    if (transitions[state]) {
      transitions[state][next] = (transitions[state][next] || 0) + 1;
    }
  }

  const probabilities: Record<string, Record<string, number>> = {};
  for (const s of states) {
    const total = (transitions[s].U || 0) + (transitions[s].D || 0);
    probabilities[s] = {
      U: total > 0 ? (transitions[s].U || 0) / total : 0.5,
      D: total > 0 ? (transitions[s].D || 0) / total : 0.5,
    };
  }

  const lastTwo = dirs.slice(-2);
  const currentState = lastTwo.length >= 2 ? lastTwo[0] + lastTwo[1] : "UU";

  const trendLock = probabilities["UU"]?.U >= 0.65 || probabilities["DD"]?.D >= 0.65;
  const fakeOut = probabilities["UU"]?.D >= 0.60 || probabilities["DD"]?.U >= 0.60;

  let dominantBias: "expansion" | "reversion" | "neutral" = "neutral";
  if (trendLock) dominantBias = "expansion";
  else if (fakeOut) dominantBias = "reversion";

  return { transitions, probabilities, currentState, trendLock, fakeOut, dominantBias };
}

function calcExhaustion(prices: number[]): StepExhaustion {
  if (prices.length < 2) {
    return { ema50: prices[0] || 0, strain: 0, maxStrain24h: 0, strainRatio: 0, snapBackAlert: false };
  }

  const emas = calcEMA(prices, 50);
  const ema50 = emas[emas.length - 1];
  const currentPrice = prices[prices.length - 1];
  const strain = Math.abs(currentPrice - ema50) / 0.1;

  const strains = prices.map((p, i) => Math.abs(p - emas[i]) / 0.1);
  const maxStrain24h = Math.max(...strains);
  const strainRatio = maxStrain24h > 0 ? strain / maxStrain24h : 0;
  const snapBackAlert = strainRatio >= 0.9;

  return { ema50, strain, maxStrain24h, strainRatio, snapBackAlert };
}

function calcMCS(
  entropy: DigitEntropy,
  markov: MarkovState,
  exhaustion: StepExhaustion,
  currentPrice: number,
  windowSize: number,
  prices: number[]
): MasterConfidence {
  const currentPriceDigit = extractDigit(currentPrice);
  const anchorDigit = entropy.anchors.length > 0 ? entropy.anchors[0] : null;
  const avoidDigit = entropy.avoids.length > 0 ? entropy.avoids[0] : null;

  const maxZ = Math.max(...entropy.zScores.map(Math.abs));
  const entropyBias = Math.min(1, maxZ / 3);

  const stateProb = markov.probabilities[markov.currentState];
  const markovEdge = stateProb
    ? Math.abs((stateProb.U || 0) - 0.5) * 2
    : 0;

  const strainRatio = exhaustion.strainRatio;

  const mcs = (0.4 * markovEdge + 0.3 * strainRatio + 0.3 * entropyBias) * 100;

  let signal: MasterConfidence["signal"] = "HOLD";

  const regimeStability = calcRegimeStability(prices, windowSize);
  if (regimeStability < 30) {
    signal = "NO_TRADE";
  } else if (avoidDigit !== null && currentPriceDigit === avoidDigit) {
    signal = "EXIT";
  } else if (mcs > 75 && anchorDigit !== null && currentPriceDigit === anchorDigit) {
    signal = "STRONG_ENTRY";
  } else if (mcs > 75) {
    signal = "STRONG_ENTRY";
  }

  return { markovEdge, strainRatio, entropyBias, mcs, signal, anchorDigit, avoidDigit, currentPriceDigit };
}

function calcRegimeStability(prices: number[], windowSize: number): number {
  const slice = prices.slice(-windowSize);
  if (slice.length < 20) return 50;
  const mean = slice.reduce((a, b) => a + b, 0) / slice.length;
  const variance = slice.reduce((a, b) => a + (b - mean) ** 2, 0) / slice.length;
  const cv = variance > 0 ? (Math.sqrt(variance) / Math.abs(mean)) * 100 : 0;
  return Math.max(0, Math.min(100, 100 - cv * 10));
}

function detectRegimes(prices: number[]): Regime[] {
  if (prices.length < 200) {
    const entropy = calcDigitEntropy(prices, prices.length);
    const markov = calcMarkov(prices);
    const slice = prices;
    const mean = slice.reduce((a, b) => a + b, 0) / slice.length;
    const variance = slice.reduce((a, b) => a + (b - mean) ** 2, 0) / slice.length;
    const anchorDigit = entropy.anchors.length > 0 ? entropy.anchors[0] : null;
    return [{
      startIndex: 0,
      endIndex: prices.length - 1,
      anchorDigit,
      dominantColor: anchorDigit !== null ? DIGIT_COLORS[anchorDigit] : "#6366f1",
      markovBias: markov.dominantBias,
      volatility: Math.sqrt(variance),
      tickCount: prices.length,
      primaryBias: markov.dominantBias,
    }];
  }

  const CHUNK = 200;
  const STEP = 50;
  const regimes: Regime[] = [];
  let currentRegimeStart = 0;
  let prevAnchor: number | null = null;
  let prevMarkovProb = 0.5;
  let prevVolatility = 0;

  for (let i = 0; i + CHUNK <= prices.length; i += STEP) {
    const chunk = prices.slice(i, i + CHUNK);
    const entropy = calcDigitEntropy(chunk, chunk.length);
    const markov = calcMarkov(chunk);
    const mean = chunk.reduce((a, b) => a + b, 0) / chunk.length;
    const variance = chunk.reduce((a, b) => a + (b - mean) ** 2, 0) / chunk.length;
    const volatility = Math.sqrt(variance);
    const anchorDigit = entropy.anchors.length > 0 ? entropy.anchors[0] : null;
    const stateProb = markov.probabilities["UU"]?.U || 0.5;

    const anchorChanged = anchorDigit !== prevAnchor && prevAnchor !== null && i > 0;
    const markovShifted = Math.abs(stateProb - prevMarkovProb) > 0.15 && i > 0;
    const volDoubled = prevVolatility > 0 && (volatility > prevVolatility * 2 || volatility < prevVolatility / 2) && i > 0;

    if ((anchorChanged || markovShifted || volDoubled) && i > currentRegimeStart) {
      const segSlice = prices.slice(currentRegimeStart, i);
      const segEntropy = calcDigitEntropy(segSlice, segSlice.length);
      const segMarkov = calcMarkov(segSlice);
      const segMean = segSlice.reduce((a, b) => a + b, 0) / segSlice.length;
      const segVar = segSlice.reduce((a, b) => a + (b - segMean) ** 2, 0) / segSlice.length;
      const segAnchor = segEntropy.anchors.length > 0 ? segEntropy.anchors[0] : null;
      regimes.push({
        startIndex: currentRegimeStart,
        endIndex: i - 1,
        anchorDigit: segAnchor,
        dominantColor: segAnchor !== null ? DIGIT_COLORS[segAnchor] : "#64748b",
        markovBias: segMarkov.dominantBias,
        volatility: Math.sqrt(segVar),
        tickCount: segSlice.length,
        primaryBias: segMarkov.dominantBias,
      });
      currentRegimeStart = i;
    }

    prevAnchor = anchorDigit;
    prevMarkovProb = stateProb;
    prevVolatility = volatility;
  }

  if (currentRegimeStart < prices.length) {
    const segSlice = prices.slice(currentRegimeStart);
    const segEntropy = calcDigitEntropy(segSlice, segSlice.length);
    const segMarkov = calcMarkov(segSlice);
    const segMean = segSlice.reduce((a, b) => a + b, 0) / segSlice.length;
    const segVar = segSlice.reduce((a, b) => a + (b - segMean) ** 2, 0) / segSlice.length;
    const segAnchor = segEntropy.anchors.length > 0 ? segEntropy.anchors[0] : null;
    regimes.push({
      startIndex: currentRegimeStart,
      endIndex: prices.length - 1,
      anchorDigit: segAnchor,
      dominantColor: segAnchor !== null ? DIGIT_COLORS[segAnchor] : "#64748b",
      markovBias: segMarkov.dominantBias,
      volatility: Math.sqrt(segVar),
      tickCount: segSlice.length,
      primaryBias: segMarkov.dominantBias,
    });
  }

  return regimes.length > 0 ? regimes : [{
    startIndex: 0,
    endIndex: prices.length - 1,
    anchorDigit: null,
    dominantColor: "#64748b",
    markovBias: "neutral",
    volatility: 0,
    tickCount: prices.length,
    primaryBias: "neutral",
  }];
}

self.onmessage = (e: MessageEvent) => {
  const { type, prices, windowSize } = e.data as {
    type: string;
    prices: number[];
    windowSize: number;
  };

  if (type === "compute") {
    if (!prices || prices.length === 0) {
      self.postMessage({ type: "error", message: "No price data" });
      return;
    }

    const window = Math.min(windowSize, prices.length);
    const slicedPrices = prices.slice(-window);

    const entropy = calcDigitEntropy(prices, window);
    const markov = calcMarkov(slicedPrices);
    const exhaustion = calcExhaustion(prices);
    const currentPrice = prices[prices.length - 1];
    const confidence = calcMCS(entropy, markov, exhaustion, currentPrice, window, prices);
    const regimes = detectRegimes(prices);

    const result: DNAResult = {
      entropy,
      markov,
      exhaustion,
      confidence,
      regimes,
      windowSize: window,
      totalTicks: prices.length,
    };

    self.postMessage({ type: "result", data: result });
  }
};
