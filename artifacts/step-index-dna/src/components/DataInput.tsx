
import { useState, useRef, useCallback } from "react";
import { Upload, Wifi, WifiOff, RefreshCw, Trash2 } from "lucide-react";

interface Props {
  onCSVLoad: (text: string) => void;
  onAddTick: (price: number) => void;
  onClear: () => void;
  totalTicks: number;
  isProcessing: boolean;
}

export function DataInput({ onCSVLoad, onAddTick, onClear, totalTicks, isProcessing }: Props) {
  const [mode, setMode] = useState<"csv" | "realtime">("csv");
  const [wsUrl, setWsUrl] = useState("wss://");
  const [wsStatus, setWsStatus] = useState<"idle" | "connecting" | "connected" | "error">("idle");
  const [manualPrice, setManualPrice] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const wsRef = useRef<WebSocket | null>(null);

  const handleFile = useCallback((file: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      if (text) onCSVLoad(text);
    };
    reader.readAsText(file);
  }, [onCSVLoad]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  };

  const connectWS = () => {
    if (wsRef.current) {
      wsRef.current.close();
    }
    setWsStatus("connecting");
    try {
      const ws = new WebSocket(wsUrl);
      ws.onopen = () => setWsStatus("connected");
      ws.onclose = () => setWsStatus("idle");
      ws.onerror = () => setWsStatus("error");
      ws.onmessage = (e) => {
        try {
          const data = JSON.parse(e.data);
          if (typeof data.price === "number") {
            onAddTick(data.price);
          }
        } catch {}
      };
      wsRef.current = ws;
    } catch {
      setWsStatus("error");
    }
  };

  const disconnectWS = () => {
    wsRef.current?.close();
    wsRef.current = null;
    setWsStatus("idle");
  };

  const addManualTick = () => {
    const p = parseFloat(manualPrice);
    if (!isNaN(p)) {
      onAddTick(p);
      setManualPrice("");
    }
  };

  return (
    <div className="rounded-xl border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-cyan-400 tracking-wider uppercase">Data Input</h3>
        <div className="flex items-center gap-2">
          {isProcessing && (
            <div className="flex items-center gap-1.5 text-xs text-yellow-400">
              <RefreshCw className="w-3 h-3 animate-spin" />
              Processing
            </div>
          )}
          {totalTicks > 0 && (
            <span className="text-xs text-gray-400 font-mono">{totalTicks.toLocaleString()} ticks loaded</span>
          )}
          {totalTicks > 0 && (
            <button
              onClick={onClear}
              className="text-gray-500 hover:text-rose-400 transition-colors"
              data-testid="button-clear"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div className="flex gap-1 mb-4 rounded-lg bg-white/5 p-1">
        <button
          className={`flex-1 rounded py-1.5 text-xs font-semibold transition-all ${mode === "csv" ? "bg-cyan-500/30 text-cyan-300 border border-cyan-500/40" : "text-gray-400 hover:text-gray-200"}`}
          onClick={() => setMode("csv")}
          data-testid="button-mode-csv"
        >
          CSV Upload
        </button>
        <button
          className={`flex-1 rounded py-1.5 text-xs font-semibold transition-all ${mode === "realtime" ? "bg-cyan-500/30 text-cyan-300 border border-cyan-500/40" : "text-gray-400 hover:text-gray-200"}`}
          onClick={() => setMode("realtime")}
          data-testid="button-mode-realtime"
        >
          Real-Time
        </button>
      </div>

      {mode === "csv" && (
        <div className="space-y-3">
          <div
            className={`rounded-lg border-2 border-dashed transition-all cursor-pointer flex flex-col items-center justify-center p-6 gap-2
              ${dragOver ? "border-cyan-400 bg-cyan-500/10" : "border-white/15 bg-white/3 hover:border-white/30 hover:bg-white/5"}`}
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            onClick={() => fileRef.current?.click()}
            data-testid="dropzone-csv"
          >
            <Upload className={`w-6 h-6 ${dragOver ? "text-cyan-400" : "text-gray-500"}`} />
            <div className="text-sm text-gray-400 text-center">
              <span className="text-cyan-400 font-medium">Click to upload</span> or drag &amp; drop
            </div>
            <div className="text-xs text-gray-500">CSV with TICK rows (price in column 3)</div>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".csv"
            className="hidden"
            onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
            data-testid="input-file-csv"
          />
        </div>
      )}

      {mode === "realtime" && (
        <div className="space-y-3">
          <div className="flex gap-2">
            <input
              value={wsUrl}
              onChange={(e) => setWsUrl(e.target.value)}
              placeholder="wss://your-feed-url"
              className="flex-1 rounded-lg bg-white/8 border border-white/15 text-white placeholder-gray-500 px-3 py-2 text-sm focus:outline-none focus:border-cyan-500/50"
              data-testid="input-ws-url"
            />
            {wsStatus !== "connected" ? (
              <button
                onClick={connectWS}
                className="rounded-lg bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 px-3 py-2 text-xs font-semibold hover:bg-cyan-500/30 transition-colors flex items-center gap-1.5"
                data-testid="button-ws-connect"
              >
                <Wifi className="w-3.5 h-3.5" />
                Connect
              </button>
            ) : (
              <button
                onClick={disconnectWS}
                className="rounded-lg bg-rose-500/20 text-rose-300 border border-rose-500/40 px-3 py-2 text-xs font-semibold hover:bg-rose-500/30 transition-colors flex items-center gap-1.5"
                data-testid="button-ws-disconnect"
              >
                <WifiOff className="w-3.5 h-3.5" />
                Disconnect
              </button>
            )}
          </div>
          <div
            className={`text-xs px-2 py-1 rounded font-mono ${
              wsStatus === "connected" ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20" :
              wsStatus === "connecting" ? "bg-yellow-500/10 text-yellow-400 border border-yellow-500/20" :
              wsStatus === "error" ? "bg-rose-500/10 text-rose-400 border border-rose-500/20" :
              "bg-white/5 text-gray-500 border border-white/10"
            }`}
          >
            {wsStatus === "connected" ? "● Connected — receiving ticks" :
             wsStatus === "connecting" ? "⟳ Connecting..." :
             wsStatus === "error" ? "✕ Connection failed" :
             "○ Disconnected"}
          </div>

          <div className="border-t border-white/10 pt-3">
            <div className="text-xs text-gray-400 mb-2">Manual tick injection (for testing)</div>
            <div className="flex gap-2">
              <input
                value={manualPrice}
                onChange={(e) => setManualPrice(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && addManualTick()}
                placeholder="Price (e.g. 7940.50)"
                className="flex-1 rounded-lg bg-white/8 border border-white/15 text-white placeholder-gray-500 px-3 py-2 text-sm focus:outline-none focus:border-cyan-500/50"
                data-testid="input-manual-price"
              />
              <button
                onClick={addManualTick}
                className="rounded-lg bg-violet-500/20 text-violet-300 border border-violet-500/40 px-3 py-2 text-xs font-semibold hover:bg-violet-500/30 transition-colors"
                data-testid="button-add-tick"
              >
                Add
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
