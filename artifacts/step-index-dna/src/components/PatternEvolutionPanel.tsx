
import { useCallback } from "react";
import { Download } from "lucide-react";
import type { EvolutionaryState, PatternEntry, RegimeName } from "../workers/dnaWorker";

interface Props {
  data: EvolutionaryState;
}

const REGIME_LABELS: Record<string, string> = {
  Regime_A: "Squeeze (A)",
  Regime_B: "Slide (B)",
  Regime_C: "Snap (C)",
  Regime_D: "Noise (D)",
};

const ACTION_COLORS: Record<string, string> = {
  CALL:    "text-emerald-300 bg-emerald-500/15 border-emerald-500/35",
  PUT:     "text-rose-300 bg-rose-500/15 border-rose-500/35",
  NEUTRAL: "text-gray-400 bg-white/5 border-white/15",
};

function SafetyBoxBar({ range, max, color }: { range: [number, number]; max: number; color: string }) {
  const left  = (range[0] / max) * 100;
  const width = ((range[1] - range[0]) / max) * 100;
  return (
    <div className="relative h-1.5 rounded-full bg-white/10 overflow-hidden">
      <div
        className={`absolute h-full rounded-full ${color}`}
        style={{ left: `${left}%`, width: `${Math.max(width, 4)}%` }}
      />
    </div>
  );
}

function PatternCard({ pattern, active }: { pattern: PatternEntry; active: boolean }) {
  const actionStyle = ACTION_COLORS[pattern.action];
  const scoreColor =
    pattern.persistenceScore >= 70 ? "text-emerald-300" :
    pattern.persistenceScore >= 55 ? "text-yellow-300" :
    "text-gray-400";

  // Render U/D letters with colors
  const seqLetters = pattern.sequence.split("").map((c, i) => (
    <span key={i} className={c === "U" ? "text-emerald-400" : "text-rose-400"}>{c}</span>
  ));

  return (
    <div className={`rounded-lg border p-3 ${
      pattern.isElite
        ? "border-yellow-500/25 bg-yellow-500/5"
        : "border-white/10 bg-white/3"
    } ${active ? "ring-1 ring-cyan-500/30" : ""}`}>
      {/* Header row */}
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <span className="font-mono font-black text-sm tracking-widest">{seqLetters}</span>
          {pattern.isElite && (
            <span className="text-[9px] rounded px-1 py-0.5 bg-yellow-500/20 text-yellow-300 border border-yellow-500/30 font-bold">ELITE</span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <span className={`text-[10px] rounded px-1.5 py-0.5 border font-bold ${actionStyle}`}>
            {pattern.action}
          </span>
          <span className={`text-sm font-black font-mono ${scoreColor}`}>
            {pattern.persistenceScore.toFixed(0)}%
          </span>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-1 mb-2 text-center">
        <div>
          <div className="text-[9px] text-gray-600 uppercase">Seen</div>
          <div className="text-xs font-bold font-mono text-white">{pattern.totalSeen}</div>
        </div>
        <div>
          <div className="text-[9px] text-gray-600 uppercase">Success</div>
          <div className="text-xs font-bold font-mono text-emerald-400">{pattern.successCount}</div>
        </div>
        <div>
          <div className="text-[9px] text-gray-600 uppercase">Avg Ext</div>
          <div className="text-xs font-bold font-mono text-cyan-400">{pattern.avgExtension.toFixed(1)}t</div>
        </div>
      </div>

      {/* Safety box */}
      <div className="space-y-1.5">
        <div>
          <div className="flex justify-between text-[9px] text-gray-600 mb-0.5">
            <span>RSI</span>
            <span className="font-mono">{pattern.safetyBox.rsi[0].toFixed(0)}–{pattern.safetyBox.rsi[1].toFixed(0)}</span>
          </div>
          <SafetyBoxBar range={pattern.safetyBox.rsi} max={100} color="bg-cyan-400/60" />
        </div>
        <div>
          <div className="flex justify-between text-[9px] text-gray-600 mb-0.5">
            <span>BBW</span>
            <span className="font-mono">{pattern.safetyBox.bbw[0].toFixed(2)}–{pattern.safetyBox.bbw[1].toFixed(2)}</span>
          </div>
          <SafetyBoxBar range={pattern.safetyBox.bbw} max={2} color="bg-amber-400/60" />
        </div>
        <div>
          <div className="flex justify-between text-[9px] text-gray-600 mb-0.5">
            <span>Strain</span>
            <span className="font-mono">{pattern.safetyBox.strain[0].toFixed(2)}–{pattern.safetyBox.strain[1].toFixed(2)}</span>
          </div>
          <SafetyBoxBar range={pattern.safetyBox.strain} max={3} color="bg-rose-400/60" />
        </div>
      </div>
    </div>
  );
}

export function PatternEvolutionPanel({ data }: Props) {
  const { regimeAtlas, activeRegime, globalConfig, persistenceRatio,
    physicsMetrics, generatedAt, version } = data;

  const handleDownload = useCallback(() => {
    const payload = {
      version,
      generatedAt,
      activeRegime,
      persistenceRatio,
      regimeAtlas,
      globalConfig,
    };
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "strategy-atlas.json";
    a.click();
    URL.revokeObjectURL(url);
  }, [regimeAtlas, activeRegime, persistenceRatio, globalConfig, generatedAt, version]);

  const activeKey = `Regime_${activeRegime}`;
  const activeAtlas = regimeAtlas[activeKey];
  const activeElite = activeAtlas?.elitePatterns ?? [];
  const activeAll   = activeAtlas?.allPatterns   ?? [];

  const otherRegimes = Object.entries(regimeAtlas).filter(([k]) => k !== activeKey);
  const totalElite = Object.values(regimeAtlas).reduce((s, r) => s + r.elitePatterns.length, 0);

  return (
    <div className="rounded-xl border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="text-sm font-bold text-cyan-400 tracking-wider uppercase">Pattern Evolution Atlas</h3>
          <p className="text-[10px] text-gray-500 mt-0.5">
            5-tick pre-sequences · Streak survival logic · {totalElite} elite patterns across all regimes
          </p>
        </div>
        <button
          onClick={handleDownload}
          className="flex items-center gap-2 rounded-lg bg-violet-500/20 text-violet-300 border border-violet-500/40 px-3 py-1.5 text-xs font-bold hover:bg-violet-500/30 transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          Download Strategy
        </button>
      </div>

      {/* Config bar */}
      <div className="flex flex-wrap gap-4 text-[10px] text-gray-500 mb-4 pb-3 border-b border-white/8">
        <span>Min persistence to trade: <span className="text-cyan-300 font-mono">{globalConfig.minPersistenceToTrade}%</span></span>
        <span>Min occurrences: <span className="text-cyan-300 font-mono">{globalConfig.minOccurrencesToPromote}</span></span>
        <span>Hysteresis window: <span className="text-cyan-300 font-mono">{globalConfig.hysteresisWindow}</span></span>
        <span className="ml-auto">Safety box check: RSI {physicsMetrics.rsi.toFixed(0)} · BBW {physicsMetrics.bbw.toFixed(3)} · Strain {physicsMetrics.strain.toFixed(3)}</span>
      </div>

      {/* Active regime patterns */}
      <div className="mb-4">
        <div className="flex items-center justify-between mb-2">
          <div className="text-[10px] font-semibold uppercase tracking-widest text-cyan-400/70">
            Active Regime {activeRegime} — {REGIME_LABELS[activeKey] ?? activeKey}
          </div>
          {activeElite.length > 0 && (
            <span className="text-[10px] text-yellow-400">{activeElite.length} elite</span>
          )}
        </div>

        {activeAll.length === 0 ? (
          <div className="text-center py-6 text-gray-600 text-xs">
            No patterns yet — needs 55+ ticks and 5-tick streak occurrences
          </div>
        ) : (
          <>
            {/* Top 3 elite for current regime */}
            {activeElite.length > 0 && (
              <div className="mb-3">
                <div className="text-[9px] text-yellow-500/60 uppercase mb-1.5">Elite Signals (top 3)</div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                  {activeElite.slice(0, 3).map(p => (
                    <PatternCard key={p.sequence} pattern={p} active={true} />
                  ))}
                </div>
              </div>
            )}

            {/* Rest of patterns for active regime */}
            {activeAll.filter(p => !p.isElite).length > 0 && (
              <div>
                <div className="text-[9px] text-gray-600 uppercase mb-1.5">Learning Phase</div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                  {activeAll.filter(p => !p.isElite).slice(0, 4).map(p => (
                    <PatternCard key={p.sequence} pattern={p} active={false} />
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Other regimes vault */}
      {otherRegimes.filter(([,r]) => r.allPatterns.length > 0).length > 0 && (
        <div className="border-t border-white/8 pt-4">
          <div className="text-[10px] text-gray-500 font-semibold uppercase tracking-widest mb-3">
            Pattern Vault (other regimes)
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {otherRegimes.map(([regimeKey, atlas]) => {
              if (atlas.allPatterns.length === 0) return null;
              const top3 = atlas.elitePatterns.slice(0, 3).length > 0
                ? atlas.elitePatterns.slice(0, 3)
                : atlas.allPatterns.slice(0, 3);
              return (
                <div key={regimeKey}>
                  <div className="text-[9px] text-gray-500 uppercase mb-1.5">
                    {REGIME_LABELS[regimeKey] ?? regimeKey}
                    {atlas.elitePatterns.length > 0 && (
                      <span className="ml-1 text-yellow-500">· {atlas.elitePatterns.length} elite</span>
                    )}
                  </div>
                  <div className="space-y-2">
                    {top3.map(p => <PatternCard key={p.sequence} pattern={p} active={false} />)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Legend */}
      <div className="mt-4 pt-3 border-t border-white/8 flex flex-wrap gap-4 text-[10px] text-gray-600">
        <span><span className="text-yellow-400">ELITE</span> = totalSeen ≥ 10 AND persistence ≥ 55%</span>
        <span>Safety box = Min/Max RSI·BBW·Strain at confirmed streak start</span>
        <span>Avg Ext = avg ticks the streak lasted beyond 5</span>
      </div>
    </div>
  );
}
