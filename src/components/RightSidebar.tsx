import React, { useState } from 'react';
import { Sparkles, AlertCircle, ExternalLink, RefreshCw } from 'lucide-react';
import type {
  AiDailyBriefingReport,
  FundamentalsResponse,
  MarketSeriesResponse,
  ProviderStatus,
  TechnicalObservation,
} from '../types/terminal';

interface RightSidebarProps {
  activeTab: 'ai' | 'factors' | 'technicals' | 'sources';
  onTabChange: (tab: 'ai' | 'factors' | 'technicals' | 'sources') => void;
  marketData: MarketSeriesResponse | null;
  fundamentals: FundamentalsResponse | null;
  observations: TechnicalObservation[];
  aiReport: AiDailyBriefingReport | null;
  aiLoading: boolean;
  aiError: string | null;
  onRunAiResearch: (focusQuestion?: string) => void;
  providerStatus: ProviderStatus | null;
}

export const RightSidebar: React.FC<RightSidebarProps> = ({
  activeTab,
  onTabChange,
  marketData,
  fundamentals,
  observations,
  aiReport,
  aiLoading,
  aiError,
  onRunAiResearch,
  providerStatus,
}) => {
  const [focusQuestion, setFocusQuestion] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onRunAiResearch(focusQuestion.trim() || undefined);
  };

  return (
    <section className="flex flex-col w-full bg-[#0F1523] border border-slate-800/80 rounded-md overflow-hidden">
      {/* Tab Strip */}
      <div className="flex items-center justify-between border-b border-slate-800/80 bg-[#0B101B] px-3 pt-1.5 gap-2">
        <div className="flex items-center gap-1 overflow-x-auto">
          {(
            [
              { id: 'ai', label: 'AI Briefing' },
              { id: 'factors', label: 'Macro' },
              { id: 'technicals', label: 'Structure' },
              { id: 'sources', label: 'Provenance' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              onClick={() => onTabChange(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-t transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-[#0F1523] text-cyan-300 border-t border-x border-slate-800/90'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <span className="hidden sm:inline text-[11px] text-slate-500 font-mono pb-1">
          {marketData?.symbol ?? 'XAUUSD'} · {marketData?.timeframe ?? '1H'} Inspector
        </span>
      </div>

      {/* Tab Body */}
      <div className="p-4 space-y-4 text-xs leading-relaxed">
        {activeTab === 'ai' && (
          <div className="space-y-4">
            <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row sm:items-end gap-2">
              <div className="flex-1 space-y-1">
                <label className="block text-[11px] font-medium text-slate-400">
                  Briefing Focus (Optional)
                </label>
                <input
                  type="text"
                  value={focusQuestion}
                  onChange={(e) => setFocusQuestion(e.target.value)}
                  placeholder="e.g. How do TIPS real yields affect XAUUSD?"
                  maxLength={300}
                  className="w-full bg-[#0A0E17] border border-slate-700/80 rounded px-2.5 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500/60"
                />
              </div>
              <button
                type="submit"
                disabled={aiLoading}
                className="px-3.5 py-1.5 bg-amber-400/15 hover:bg-amber-400/25 disabled:opacity-50 text-amber-300 border border-amber-400/35 rounded font-medium flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {aiLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                {aiLoading ? 'Analyzing' : 'Briefing'}
              </button>
            </form>

            {aiError && (
              <div className="p-3 bg-red-500/10 border border-red-500/30 rounded text-red-300 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold mb-0.5">Daily Briefing Error</div>
                  <div className="text-[11px] text-red-200/90">{aiError}</div>
                </div>
              </div>
            )}

            {!aiReport && !aiLoading && !aiError && (
              <div className="p-4 border border-slate-800/80 rounded bg-[#0A0E17]/60 text-slate-400 space-y-2">
                <div className="text-slate-200 font-medium">Grounded 9-Point Daily Briefing</div>
                <p className="text-[11px]">
                  Click <span className="text-amber-300 font-medium">Briefing</span> to synthesize {marketData?.symbol ?? 'XAUUSD'} market action, macro drivers, fundamental & technical bias, conditional scenarios, conflicting evidence, and missing data.
                </p>
              </div>
            )}

            {aiReport && (
              <div className="space-y-4">
                <div className="text-[11px] text-slate-400 border-b border-slate-800 pb-2">
                  <span className="text-slate-200 font-semibold">{aiReport.symbol}</span>
                  <span className="mx-1.5">·</span>
                  <span>{aiReport.timeframe}</span>
                  <span className="mx-1.5">·</span>
                  <span className="font-mono">{new Date(aiReport.generatedAt).toISOString().slice(11, 19)} UTC</span>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <section className="space-y-1">
                    <h4 className="text-[11px] font-semibold text-cyan-300">1. What Happened</h4>
                    <p className="text-slate-300">{aiReport.whatHappened}</p>
                  </section>

                  <section className="space-y-1">
                    <h4 className="text-[11px] font-semibold text-cyan-300">2. Major Drivers of Gold</h4>
                    <ul className="list-disc pl-4 space-y-1 text-slate-300 text-[11px]">
                      {aiReport.majorDriversOfGold.map((d, idx) => (
                        <li key={idx}>{d}</li>
                      ))}
                    </ul>
                  </section>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-slate-800/70">
                  <section className="space-y-1">
                    <h4 className="text-[11px] font-semibold text-cyan-300">
                      3. Fundamental Bias: {aiReport.currentFundamentalBias.rating}
                    </h4>
                    <p className="text-slate-300">{aiReport.currentFundamentalBias.summary}</p>
                  </section>

                  <section className="space-y-1">
                    <h4 className="text-[11px] font-semibold text-cyan-300">
                      4. Technical Bias: {aiReport.currentTechnicalBias.rating}
                    </h4>
                    <p className="text-slate-300">{aiReport.currentTechnicalBias.summary}</p>
                  </section>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-slate-800/70">
                  <section className="space-y-2">
                    <h4 className="text-[11px] font-semibold text-emerald-400">5. Bullish Scenarios</h4>
                    {aiReport.bullishScenarios.map((s, idx) => (
                      <div key={idx} className="p-2.5 rounded bg-[#0A0E17] border border-emerald-500/25 space-y-1">
                        <div className="text-[11px] font-semibold text-slate-100">{s.title}</div>
                        <p className="text-slate-300 text-[11px]">{s.thesis}</p>
                        <div className="text-[10px] font-mono text-slate-400">
                          Levels: {s.keyLevels} · Invalidation: {s.invalidation}
                        </div>
                      </div>
                    ))}
                  </section>

                  <section className="space-y-2">
                    <h4 className="text-[11px] font-semibold text-red-400">6. Bearish Scenarios</h4>
                    {aiReport.bearishScenarios.map((s, idx) => (
                      <div key={idx} className="p-2.5 rounded bg-[#0A0E17] border border-red-500/25 space-y-1">
                        <div className="text-[11px] font-semibold text-slate-100">{s.title}</div>
                        <p className="text-slate-300 text-[11px]">{s.thesis}</p>
                        <div className="text-[10px] font-mono text-slate-400">
                          Levels: {s.keyLevels} · Invalidation: {s.invalidation}
                        </div>
                      </div>
                    ))}
                  </section>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-800/70">
                  <section className="space-y-1">
                    <h4 className="text-[11px] font-semibold text-cyan-300">7. Events That Could Change Outlook</h4>
                    <ul className="list-disc pl-4 space-y-1 text-slate-300 text-[11px]">
                      {aiReport.eventsThatCouldChangeOutlook.map((ev, idx) => (
                        <li key={idx}>{ev}</li>
                      ))}
                    </ul>
                  </section>

                  {aiReport.conflictingEvidence.length > 0 && (
                    <section className="space-y-1">
                      <h4 className="text-[11px] font-semibold text-amber-300">8. Conflicting Evidence</h4>
                      <ul className="list-disc pl-4 space-y-1 text-slate-300 text-[11px]">
                        {aiReport.conflictingEvidence.map((c, idx) => (
                          <li key={idx}>{c}</li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {aiReport.missingOrDelayedData.length > 0 && (
                    <section className="space-y-1">
                      <h4 className="text-[11px] font-semibold text-slate-300">9. Missing or Delayed Data</h4>
                      <ul className="list-disc pl-4 space-y-1 text-slate-400 text-[11px]">
                        {aiReport.missingOrDelayedData.map((u, idx) => (
                          <li key={idx}>{u}</li>
                        ))}
                      </ul>
                    </section>
                  )}
                </div>

                <div className="p-2.5 rounded bg-[#0A0E17] border border-slate-800 text-[10px] text-slate-400">
                  {aiReport.disclaimer}
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'factors' && (
          <div className="space-y-3">
            <div className="text-[11px] text-slate-400">
              Latest macro & Gold drivers from FRED, Treasury, CFTC & market adapters.
            </div>
            {!fundamentals ? (
              <div className="text-slate-400 py-6 text-center">Loading macro factor feed...</div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {fundamentals.factors.map((f) => (
                  <div key={f.id} className="p-2.5 rounded bg-[#0A0E17] border border-slate-800/90 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-medium text-slate-200">{f.name}</span>
                      <span
                        className={`font-mono tabular-nums font-semibold shrink-0 ${
                          !f.attribution.available ? 'text-amber-400' : 'text-cyan-300'
                        }`}
                      >
                        {f.latestDisplay}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono tabular-nums">
                      <span>Signal: {f.goldBiasSignal}</span>
                      <span>{f.changeDisplay}</span>
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {f.attribution.sourceName} · {f.latestDate ?? 'Unavailable'}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'technicals' && (
          <div className="space-y-3">
            <div className="text-[11px] text-slate-400">
              Deterministic detections computed strictly from retrieved {marketData?.symbol ?? ''} bars.
            </div>
            {observations.length === 0 ? (
              <div className="text-slate-400 py-6 text-center">
                No structural observations detected on the current visible bar window.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {observations.map((obs) => (
                  <div key={obs.id} className="p-2.5 rounded bg-[#0A0E17] border border-slate-800/90 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-200">{obs.title}</span>
                      <span
                        className={`text-[10px] font-mono font-semibold shrink-0 ${
                          obs.bias === 'Bullish'
                            ? 'text-emerald-400'
                            : obs.bias === 'Bearish'
                              ? 'text-red-400'
                              : 'text-slate-400'
                        }`}
                      >
                        {obs.bias.toUpperCase()}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-500 font-mono tabular-nums">
                      {obs.category} · {obs.confirmationStatus} · Level {obs.priceLevel.toFixed(2)}
                    </div>
                    <p className="text-[11px] text-slate-400">{obs.explanation}</p>
                    <p className="text-[10px] text-slate-500">Rule: {obs.ruleDescription}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'sources' && (
          <div className="space-y-3">
            <div className="text-[11px] text-slate-400">
              Explicit provenance, timezone, update cadence, and limitations.
            </div>

            {marketData && (
              <div className="p-3 rounded bg-[#0A0E17] border border-slate-800 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-200">{marketData.symbol}</span>
                  <span className="font-mono text-[10px] text-cyan-300 uppercase">
                    {marketData.attribution.dataType}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400">Provider: {marketData.attribution.sourceName}</div>
                <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                  Obs: {marketData.attribution.observationTimestamp ?? 'N/A'} ({marketData.attribution.timezone})
                </div>
                <div className="text-[10px] text-slate-400">Cadence: {marketData.attribution.updateFrequency}</div>
                <div className="text-[10px] text-slate-500">Limits: {marketData.attribution.knownLimitations}</div>
                {marketData.attribution.sourceUrl && (
                  <a
                    href={marketData.attribution.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-cyan-400 hover:underline pt-1"
                  >
                    Verify Source <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            )}

            {providerStatus && (
              <div className="space-y-2">
                <div className="text-[11px] font-semibold text-slate-300">Server Data Adapters</div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                  {providerStatus.providers.map((p) => (
                    <div key={p.id} className="p-2.5 rounded bg-[#0A0E17] border border-slate-800/80 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-200">{p.name}</span>
                        <span className={`font-mono text-[10px] ${p.configured ? 'text-emerald-400' : 'text-amber-400'}`}>
                          {p.configured ? p.mode : 'Key Not Set'}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-400">{p.updateFrequency}</div>
                      <div className="text-[10px] text-slate-500">{p.knownLimitations}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
