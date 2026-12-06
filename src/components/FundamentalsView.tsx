import React, { useState } from 'react';
import { ExternalLink, RefreshCw, AlertTriangle } from 'lucide-react';
import type { FundamentalsResponse, MacroFactor } from '../types/terminal';

interface FundamentalsViewProps {
  fundamentals: FundamentalsResponse | null;
  loading: boolean;
  onRefresh: () => void;
}

export const FundamentalsView: React.FC<FundamentalsViewProps> = ({
  fundamentals,
  loading,
  onRefresh,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<'All' | MacroFactor['category']>('All');
  const [newsFilter, setNewsFilter] = useState<'All' | 'Federal Reserve' | 'Gold Catalysts' | 'Macro & Markets' | 'Geopolitics'>('All');

  const categories: Array<'All' | MacroFactor['category']> = [
    'All',
    'Dollar & FX',
    'Treasury Yields',
    'Real Yields',
    'Inflation',
    'Monetary Policy',
    'Labor Market',
    'Volatility & Positioning',
    'Gold Benchmarks',
  ];

  const factors = (fundamentals?.factors ?? []).filter(
    (f) => categoryFilter === 'All' || f.category === categoryFilter
  );

  const newsItems = (fundamentals?.news ?? []).filter(
    (n) => newsFilter === 'All' || n.category === newsFilter
  );

  return (
    <div className="flex-1 overflow-y-auto p-5 space-y-6 bg-[#0A0E17]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 pb-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">Fundamental & Macroeconomic Research</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Official Federal Reserve, BLS, BEA, and market benchmark observations with full source attribution and historical context.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {fundamentals && (
            <span className="text-[11px] font-mono text-slate-400 tabular-nums">
              Synced: {new Date(fundamentals.fetchedAt).toISOString().slice(0, 19).replace('T', ' ')} UTC
            </span>
          )}
          <button
            onClick={onRefresh}
            disabled={loading}
            className="px-3 py-1.5 text-xs font-medium bg-[#141C2E] hover:bg-slate-800 text-slate-200 border border-slate-700/80 rounded flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Macro Data
          </button>
        </div>
      </div>

      {/* Category Filter */}
      <div className="flex flex-wrap items-center gap-1.5">
        {categories.map((cat) => (
          <button
            key={cat}
            onClick={() => setCategoryFilter(cat)}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              categoryFilter === cat
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                : 'bg-[#0F1523] text-slate-400 border border-slate-800 hover:text-slate-200'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Macro Factor Cards Grid */}
      {loading && !fundamentals ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="h-48 rounded-md bg-[#0F1523] border border-slate-800/80 animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {factors.map((f) => (
            <div
              key={f.id}
              className="bg-[#0F1523] border border-slate-800/80 rounded-md p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] text-slate-400">
                      {f.category} · {f.attribution.dataType.toUpperCase()}
                    </div>
                    <h3 className="text-sm font-semibold text-slate-100 mt-0.5">{f.name}</h3>
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      className={`text-base font-mono font-semibold tabular-nums ${
                        f.attribution.available ? 'text-cyan-300' : 'text-amber-400'
                      }`}
                    >
                      {f.latestDisplay}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400 tabular-nums">{f.changeDisplay}</div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 py-2 border-y border-slate-800/70 text-[11px] font-mono tabular-nums">
                  <div>
                    <div className="text-slate-500 font-sans text-[10px]">Latest Observation</div>
                    <div className="text-slate-200">{f.latestDate ?? 'Unavailable'}</div>
                  </div>
                  <div>
                    <div className="text-slate-500 font-sans text-[10px]">Previous ({f.previousDisplay})</div>
                    <div className="text-slate-300">{f.previousDate ?? 'Prior period'}</div>
                  </div>
                </div>

                <div className="space-y-1.5 text-xs">
                  <p className="text-slate-300 leading-relaxed">{f.historicalContext}</p>
                  <p className="text-slate-400 text-[11px] leading-relaxed">{f.goldImpactExplanation}</p>
                </div>

                {!f.attribution.available && f.attribution.error && (
                  <div className="p-2 rounded bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{f.attribution.error}</span>
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-slate-800/60 flex items-center justify-between gap-2 text-[10px] text-slate-500">
                <span className="truncate">{f.attribution.sourceName}</span>
                {f.attribution.sourceUrl && (
                  <a
                    href={f.attribution.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-cyan-400 hover:underline shrink-0"
                  >
                    Source <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Economic Calendar & Surprises + Fed / Geopolitical News */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 pt-2">
        {/* Economic Surprises & Calendar */}
        <div className="bg-[#0F1523] border border-slate-800/80 rounded-md p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-100">Economic Calendar & Consensus Surprises</h3>
            <span className="text-[11px] font-mono text-slate-400">US Macro Releases</span>
          </div>
          <p className="text-xs text-slate-400">{fundamentals?.economicCalendarNote ?? 'Loading calendar status...'}</p>

          {fundamentals && fundamentals.economicEvents.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-[11px] text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Date</th>
                    <th className="py-2 pr-3 font-medium">Release</th>
                    <th className="py-2 pr-3 font-medium text-right">Actual</th>
                    <th className="py-2 pr-3 font-medium text-right">Est.</th>
                    <th className="py-2 font-medium text-right">Prev.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums text-[11px]">
                  {fundamentals.economicEvents.map((ev, idx) => (
                    <tr key={idx} className="hover:bg-slate-800/30">
                      <td className="py-2 pr-3 text-slate-400 whitespace-nowrap">{ev.isoTime.slice(0, 10)}</td>
                      <td className="py-2 pr-3 font-sans text-slate-200">{ev.event}</td>
                      <td className="py-2 pr-3 text-right text-cyan-300">{ev.actual}</td>
                      <td className="py-2 pr-3 text-right text-slate-400">{ev.consensus}</td>
                      <td className="py-2 text-right text-slate-400">{ev.previous}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-4 rounded bg-[#0A0E17] border border-slate-800/80 text-xs text-slate-400">
              No consensus surprise rows returned. Realized official macro prints are displayed above with zero fabricated estimates.
            </div>
          )}
        </div>

        {/* Federal Reserve Announcements & Geopolitical / Macro News */}
        <div className="bg-[#0F1523] border border-slate-800/80 rounded-md p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-100">Federal Reserve & Macro News Feed</h3>
            <div className="flex items-center gap-1">
              {(['All', 'Federal Reserve', 'Gold Catalysts', 'Macro & Markets', 'Geopolitics'] as const).map((cat) => (
                <button
                  key={cat}
                  onClick={() => setNewsFilter(cat)}
                  className={`px-2 py-1 text-[11px] rounded cursor-pointer ${
                    newsFilter === cat ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-800/70 max-h-[380px] overflow-y-auto pr-1">
            {newsItems.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                No headlines available for this filter or upstream RSS feed temporarily unreachable.
              </div>
            ) : (
              newsItems.map((item) => (
                <a
                  key={item.id}
                  href={item.url}
                  target="_blank"
                  rel="noreferrer"
                  className="block py-2.5 hover:bg-slate-800/25 px-1.5 rounded transition-colors group"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-medium text-slate-200 group-hover:text-cyan-300 transition-colors">
                      {item.title}
                    </span>
                    <ExternalLink className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500 flex items-center gap-2">
                    <span className="text-slate-400">{item.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.publisher}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {new Date(item.publishedAt).toISOString().slice(0, 16).replace('T', ' ')} UTC
                    </span>
                  </div>
                </a>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
