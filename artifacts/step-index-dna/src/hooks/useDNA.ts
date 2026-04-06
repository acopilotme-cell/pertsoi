
import { useState, useEffect, useRef, useCallback } from "react";
import type { DNAResult } from "../workers/dnaWorker";

export type { DNAResult };

interface UseDNAOptions {
  windowSize: number;
}

interface UseDNAReturn {
  result: DNAResult | null;
  isProcessing: boolean;
  totalTicks: number;
  loadCSV: (text: string) => void;
  addTick: (price: number) => void;
  clearData: () => void;
  prices: number[];
}

export function useDNA({ windowSize }: UseDNAOptions): UseDNAReturn {
  const [result, setResult] = useState<DNAResult | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [prices, setPrices] = useState<number[]>([]);
  const workerRef = useRef<Worker | null>(null);
  const pendingRef = useRef(false);
  const latestPricesRef = useRef<number[]>([]);
  const windowSizeRef = useRef(windowSize);

  useEffect(() => {
    windowSizeRef.current = windowSize;
    if (latestPricesRef.current.length > 0) {
      triggerCompute(latestPricesRef.current);
    }
  }, [windowSize]);

  useEffect(() => {
    const worker = new Worker(
      new URL("../workers/dnaWorker.ts", import.meta.url),
      { type: "module" }
    );

    worker.onmessage = (e) => {
      const { type, data } = e.data;
      if (type === "result") {
        setResult(data);
        setIsProcessing(false);
        pendingRef.current = false;
      } else if (type === "error") {
        setIsProcessing(false);
        pendingRef.current = false;
      }
    };

    workerRef.current = worker;

    return () => {
      worker.terminate();
    };
  }, []);

  const triggerCompute = useCallback((p: number[]) => {
    if (!workerRef.current) return;
    setIsProcessing(true);
    pendingRef.current = true;
    workerRef.current.postMessage({
      type: "compute",
      prices: p,
      windowSize: windowSizeRef.current,
    });
  }, []);

  const loadCSV = useCallback((text: string) => {
    const lines = text.trim().split("\n");
    const extracted: number[] = [];

    for (const line of lines) {
      const cols = line.split(",");
      if (cols[0] === "TICK" || cols[0]?.trim() === "TICK") {
        const priceStr = cols[2]?.trim();
        if (priceStr) {
          const p = parseFloat(priceStr);
          if (!isNaN(p)) extracted.push(p);
        }
      }
    }

    if (extracted.length > 0) {
      latestPricesRef.current = extracted;
      setPrices(extracted);
      triggerCompute(extracted);
    }
  }, [triggerCompute]);

  const addTick = useCallback((price: number) => {
    const newPrices = [...latestPricesRef.current, price];
    latestPricesRef.current = newPrices;
    setPrices(newPrices);
    if (!pendingRef.current) {
      triggerCompute(newPrices);
    }
  }, [triggerCompute]);

  const clearData = useCallback(() => {
    latestPricesRef.current = [];
    setPrices([]);
    setResult(null);
    setIsProcessing(false);
    pendingRef.current = false;
  }, []);

  return {
    result,
    isProcessing,
    totalTicks: prices.length,
    loadCSV,
    addTick,
    clearData,
    prices,
  };
}
