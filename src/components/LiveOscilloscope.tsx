import React from 'react';
import { HistorySample } from '../types/binary';

interface LiveOscilloscopeProps {
  history: HistorySample[];
  variableName: string;
  onClearHistory: () => void;
}

export const LiveOscilloscope: React.FC<LiveOscilloscopeProps> = ({
  history,
  variableName,
  onClearHistory,
}) => {
  const samples = history.length > 0 ? history : [{ ts: Date.now(), numeric: 0, byte0: 0 }];
  const width = 640;
  const waveHeight = 68;
  const logicHeight = 96;

  const numerics = samples.map((s) => s.numeric);
  const minVal = Math.min(...numerics);
  const maxVal = Math.max(...numerics);
  const span = maxVal - minVal || 1;
  const latest = samples[samples.length - 1];

  // Build numeric waveform polyline points
  const polyPoints = samples
    .map((s, idx) => {
      const x =
        samples.length === 1 ? width : (idx / (samples.length - 1)) * width;
      const norm = (s.numeric - minVal) / span;
      const y = waveHeight - 8 - norm * (waveHeight - 16);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const areaPoints = `0,${waveHeight} ${polyPoints} ${width},${waveHeight}`;

  // Build 8 digital bit channels (b7 down to b0) from byte0
  const channels = [7, 6, 5, 4, 3, 2, 1, 0];
  const rowH = logicHeight / 8;

  return (
    <section
      aria-label={`Osciloscópio e analisador lógico de ${variableName}`}
      className="border-t border-slate-200 dark:border-slate-800/90 px-5 py-3.5 bg-white dark:bg-[#0B0F17]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 mb-2.5">
        <div className="flex items-center gap-3 text-xs">
          <h3 className="font-semibold text-slate-800 dark:text-slate-100">
            Histórico Temporal e Canais Lógicos (b7–b0)
          </h3>
          <span className="text-slate-400 dark:text-slate-500" aria-hidden="true">
            ·
          </span>
          <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
            Mín {minVal.toLocaleString('pt-BR')} · Máx {maxVal.toLocaleString('pt-BR')} · Atual{' '}
            <strong className="text-slate-800 dark:text-slate-200 font-semibold">
              {latest.numeric.toLocaleString('pt-BR')}
            </strong>
          </span>
        </div>

        <button
          type="button"
          onClick={onClearHistory}
          className="px-2.5 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          Limpar Traço
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        {/* Analog / Numeric Trend */}
        <div className="border border-slate-200 dark:border-slate-800 rounded-md bg-slate-50/60 dark:bg-[#101622] p-2.5">
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 mb-1">
            <span>Tendência Numérica ({samples.length} amostras)</span>
            <span className="font-mono tabular-nums">
              Δ {(maxVal - minVal).toLocaleString('pt-BR')}
            </span>
          </div>
          <svg
            viewBox={`0 0 ${width} ${waveHeight}`}
            className="w-full h-[68px] overflow-visible"
            preserveAspectRatio="none"
          >
            <line
              x1="0"
              y1={waveHeight / 2}
              x2={width}
              y2={waveHeight / 2}
              stroke="currentColor"
              className="text-slate-200 dark:text-slate-800"
              strokeDasharray="3 3"
              strokeWidth="1"
            />
            <polygon
              points={areaPoints}
              className="fill-blue-500/10 dark:fill-blue-400/10"
            />
            <polyline
              fill="none"
              stroke="#3B82F6"
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={polyPoints}
            />
          </svg>
        </div>

        {/* 8-Channel Digital Logic Analyzer */}
        <div className="border border-slate-200 dark:border-slate-800 rounded-md bg-slate-50/60 dark:bg-[#101622] p-2.5">
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 mb-1">
            <span>Analisador Lógico (Byte Inferior)</span>
            <span className="font-mono tabular-nums">
              0b{latest.byte0.toString(2).padStart(8, '0')}
            </span>
          </div>
          <div className="flex items-stretch gap-2">
            <div className="flex flex-col justify-between text-[9px] font-mono tabular-nums text-slate-400 dark:text-slate-500 leading-none py-0.5 select-none">
              {channels.map((bit) => (
                <span key={bit}>b{bit}</span>
              ))}
            </div>
            <svg
              viewBox={`0 0 ${width} ${logicHeight}`}
              className="w-full h-[80px] flex-1"
              preserveAspectRatio="none"
            >
              {channels.map((bit, rowIdx) => {
                const baseY = rowIdx * rowH;
                const highY = baseY + 2;
                const lowY = baseY + rowH - 2;
                let d = '';
                samples.forEach((s, idx) => {
                  const x =
                    samples.length === 1
                      ? 0
                      : (idx / (samples.length - 1)) * width;
                  const isHigh = ((s.byte0 >> bit) & 1) === 1;
                  const y = isHigh ? highY : lowY;
                  if (idx === 0) {
                    d += `M ${x.toFixed(1)} ${y.toFixed(1)}`;
                  } else {
                    const prevHigh = ((samples[idx - 1].byte0 >> bit) & 1) === 1;
                    const prevY = prevHigh ? highY : lowY;
                    if (prevY !== y) {
                      d += ` L ${x.toFixed(1)} ${prevY.toFixed(1)} L ${x.toFixed(1)} ${y.toFixed(1)}`;
                    } else {
                      d += ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
                    }
                  }
                });
                if (samples.length === 1) {
                  const isHigh = ((samples[0].byte0 >> bit) & 1) === 1;
                  const y = isHigh ? highY : lowY;
                  d = `M 0 ${y.toFixed(1)} L ${width} ${y.toFixed(1)}`;
                }
                const activeHigh = ((latest.byte0 >> bit) & 1) === 1;
                return (
                  <path
                    key={bit}
                    d={d}
                    fill="none"
                    stroke={activeHigh ? '#3B82F6' : '#64748B'}
                    strokeOpacity={activeHigh ? 0.95 : 0.45}
                    strokeWidth="1.5"
                  />
                );
              })}
            </svg>
          </div>
        </div>
      </div>
    </section>
  );
};
