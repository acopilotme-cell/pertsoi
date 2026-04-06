
import { useState } from "react";
import { Activity, Brain, Sliders, Dna } from "lucide-react";
import { useDNA } from "../hooks/useDNA";
import { DigitEntropyGauge } from "../components/DigitEntropyGauge";
import { MarkovMatrix } from "../components/MarkovMatrix";
import { ExhaustionNeedle } from "../components/ExhaustionNeedle";
import { SignalPanel } from "../components/SignalPanel";
import { RegimeTimeline } from "../components/RegimeTimeline";
import { DataInput } from "../components/DataInput";
import { PriceChart } from "../components/PriceChart";

export function Dashboard() {
  const [windowSize, setWindowSize] = useState(500);

  const { result, isProcessing, totalTicks, loadCSV, addTick, clearData, prices } = useDNA({
    windowSize,
  });

  return (
    <div className="min-h-screen bg-[#0a0d14] text-white">
      <header className="border-b border-white/8 bg-[#0d1017]/80 backdrop-blur-sm sticky top-0 z-50">
        <div className="max-w-screen-2xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-cyan-500/20 border border-cyan-500/40 flex items-center justify-center">
              <Dna className="w-4 h-4 text-cyan-400" />
            </div>
            <div>
              <h1 className="text-sm font-bold text-white tracking-wide">
                Step Index 100
              </h1>
              <p className="text-[10px] text-cyan-400/70 tracking-widest uppercase">
                Synthetic DNA Engine
              </p>
            </div>
          </div>

          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2">
              <Sliders className="w-3.5 h-3.5 text-gray-400" />
              <span className="text-xs text-gray-400">Look-back:</span>
              <input
                type="range"
                min={100}
                max={5000}
                step={100}
                value={windowSize}
                onChange={(e) => setWindowSize(Number(e.target.value))}
                className="w-28 accent-cyan-400"
                data-testid="slider-window-size"
              />
              <span className="text-xs font-mono text-cyan-300 w-12">{windowSize.toLocaleString()}</span>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <Activity className={`w-3.5 h-3.5 ${isProcessing ? "text-yellow-400 animate-pulse" : totalTicks > 0 ? "text-emerald-400" : "text-gray-500"}`} />
              <span className={`font-mono ${isProcessing ? "text-yellow-400" : totalTicks > 0 ? "text-emerald-400" : "text-gray-500"}`}>
                {isProcessing ? "Computing..." : totalTicks > 0 ? `${totalTicks.toLocaleString()} ticks` : "No data"}
              </span>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-screen-2xl mx-auto px-4 py-4 space-y-4">
        {result && (
          <div className="rounded-xl border border-white/8 bg-white/3 p-3">
            <RegimeTimeline regimes={result.regimes} totalTicks={totalTicks} />
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
          <div className="lg:col-span-1 space-y-4">
            <DataInput
              onCSVLoad={loadCSV}
              onAddTick={addTick}
              onClear={clearData}
              totalTicks={totalTicks}
              isProcessing={isProcessing}
            />

            {result && (
              <SignalPanel confidence={result.confidence} />
            )}

            {!result && !isProcessing && (
              <div className="rounded-xl border border-white/10 bg-white/5 p-6 text-center">
                <Brain className="w-8 h-8 text-gray-600 mx-auto mb-3" />
                <div className="text-sm text-gray-500">
                  Upload a CSV or inject ticks to activate the engine
                </div>
                <div className="mt-3 text-xs text-gray-600">
                  Supports bulk CSV (up to 20,000 ticks) with background processing
                </div>
              </div>
            )}
          </div>

          {result ? (
            <div className="lg:col-span-3 space-y-4">
              <PriceChart
                prices={prices}
                windowSize={windowSize}
                ema50={result.exhaustion.ema50}
                currentPrice={prices[prices.length - 1] || 0}
              />

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <DigitEntropyGauge entropy={result.entropy} />
                <MarkovMatrix markov={result.markov} />
                <ExhaustionNeedle exhaustion={result.exhaustion} />
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="rounded-xl border border-white/10 bg-white/5 p-3 text-center" data-testid="stat-total-ticks">
                  <div className="text-xs text-gray-400 uppercase tracking-wide">Total Ticks</div>
                  <div className="text-xl font-black font-mono text-white mt-1">{totalTicks.toLocaleString()}</div>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/5 p-3 text-center" data-testid="stat-window">
                  <div className="text-xs text-gray-400 uppercase tracking-wide">Window</div>
                  <div className="text-xl font-black font-mono text-white mt-1">{result.windowSize.toLocaleString()}</div>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/5 p-3 text-center" data-testid="stat-regimes">
                  <div className="text-xs text-gray-400 uppercase tracking-wide">Regimes</div>
                  <div className="text-xl font-black font-mono text-white mt-1">{result.regimes.length}</div>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/5 p-3 text-center" data-testid="stat-current-state">
                  <div className="text-xs text-gray-400 uppercase tracking-wide">Markov State</div>
                  <div className="text-xl font-black font-mono text-cyan-400 mt-1">{result.markov.currentState}</div>
                </div>
              </div>
            </div>
          ) : (
            <div className="lg:col-span-3 rounded-xl border border-white/10 bg-white/5 flex items-center justify-center min-h-64">
              {isProcessing ? (
                <div className="text-center space-y-3">
                  <div className="w-10 h-10 border-2 border-cyan-400/30 border-t-cyan-400 rounded-full animate-spin mx-auto" />
                  <div className="text-sm text-cyan-400">Reverse-engineering the DNA...</div>
                  <div className="text-xs text-gray-500">Processing in background worker</div>
                </div>
              ) : (
                <div className="text-center text-gray-500">
                  <Dna className="w-12 h-12 mx-auto mb-3 opacity-20" />
                  <div className="text-sm">Engine standing by</div>
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
