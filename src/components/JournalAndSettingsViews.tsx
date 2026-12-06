import React, { useState } from 'react';
import {
  LogIn,
  LogOut,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  FundamentalsResponse,
  ProviderStatus,
  WatchlistItem,
} from '../types/terminal';

interface MarketWatchViewProps {
  items: WatchlistItem[];
  loading: boolean;
  activeSymbol: string;
  fundamentals: FundamentalsResponse | null;
  onSelectSymbol: (symbol: string) => void;
  onRefresh: () => void;
}

export const MarketWatchView: React.FC<MarketWatchViewProps> = ({
  items,
  loading,
  activeSymbol,
  fundamentals,
  onSelectSymbol,
  onRefresh,
}) => {
  const [showSecondaryEquitiesCrypto, setShowSecondaryEquitiesCrypto] = useState(false);

  const primaryItems = items.filter((i) => i.group !== 'optional_other');
  const secondaryItems = items.filter((i) => i.group === 'optional_other');

  const renderRows = (list: WatchlistItem[]) =>
    list.map((item) => {
      const isActive = item.symbol === activeSymbol;
      const min = Math.min(...(item.sparkline.length ? item.sparkline : [0]));
      const max = Math.max(...(item.sparkline.length ? item.sparkline : [1]));
      const span = max - min || 1;
      const points = item.sparkline
        .map((v, i) => {
          const x = (i / Math.max(1, item.sparkline.length - 1)) * 84;
          const y = 22 - ((v - min) / span) * 18;
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ');

      return (
        <tr key={item.symbol} className={`hover:bg-slate-800/30 ${isActive ? 'bg-cyan-500/5' : ''}`}>
          <td className="py-2.5 px-4">
            <div className="font-mono font-semibold text-slate-100">{item.symbol}</div>
            <div className="text-[11px] text-slate-400">
              {item.name} · <span className="uppercase">{item.instrumentKind}</span>
            </div>
          </td>
          <td className="py-2.5 px-3 text-slate-400">{item.category}</td>
          <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-100">
            {item.price !== null ? item.price.toFixed(2) : 'Unavailable'}
          </td>
          <td
            className={`py-2.5 px-3 text-right font-mono font-semibold ${
              item.changePct === null
                ? 'text-slate-500'
                : item.changePct >= 0
                  ? 'text-emerald-400'
                  : 'text-red-400'
            }`}
          >
            {item.changePct !== null ? `${item.changePct >= 0 ? '+' : ''}${item.changePct.toFixed(2)}%` : 'N/A'}
          </td>
          <td className="py-2.5 px-3">
            {item.sparkline.length > 2 ? (
              <svg width="88" height="26" className="mx-auto">
                <polyline
                  fill="none"
                  stroke={(item.changePct ?? 0) >= 0 ? '#10B981' : '#EF4444'}
                  strokeWidth="1.5"
                  points={points}
                />
              </svg>
            ) : (
              <div className="text-center text-slate-500 text-[10px]">—</div>
            )}
          </td>
          <td className="py-2.5 px-3 text-[11px] text-slate-400">
            <div>
              <span className="font-mono uppercase text-cyan-300">{item.attribution.dataType}</span>
              <span className="mx-1">·</span>
              <span>{item.attribution.sourceName}</span>
            </div>
            <div className="text-[10px] text-slate-500 font-mono">
              {item.attribution.observationTimestamp ?? 'Unavailable'} ({item.attribution.timezone})
            </div>
          </td>
          <td className="py-2.5 px-4 text-right">
            <button
              onClick={() => onSelectSymbol(item.symbol)}
              className="px-2.5 py-1 text-[11px] font-medium bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/35 rounded cursor-pointer"
            >
              Inspect Chart
            </button>
          </td>
        </tr>
      );
    });

  return (
    <div className="flex-1 overflow-y-auto p-5 space-y-6 bg-[#0A0E17]">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 pb-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">Gold Watchlist & Data Provenance Registry</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Primary Gold & macro references first; optional equities and crypto separated below. Every feed displays its classification, timezone, cadence, and limitations.
          </p>
        </div>
        <button
          onClick={onRefresh}
          disabled={loading}
          className="px-3 py-1.5 text-xs font-medium bg-[#141C2E] hover:bg-slate-800 text-slate-200 border border-slate-700/80 rounded flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Feeds
        </button>
      </div>

      {/* Primary Gold & Macro Watchlist */}
      <div className="bg-[#0F1523] border border-slate-800/80 rounded-md overflow-hidden">
        <div className="px-4 py-2.5 bg-[#0B101B] border-b border-slate-800 text-xs font-semibold text-amber-300">
          Primary Gold, Macro & Benchmark References
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-[11px] text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-2 px-4 font-medium">Instrument</th>
                <th className="py-2 px-3 font-medium">Group</th>
                <th className="py-2 px-3 font-medium text-right">Last Price</th>
                <th className="py-2 px-3 font-medium text-right">Change %</th>
                <th className="py-2 px-3 font-medium text-center">24-Bar Trend</th>
                <th className="py-2 px-3 font-medium">Classification & Source</th>
                <th className="py-2 px-4 font-medium text-right">Chart</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 tabular-nums">{renderRows(primaryItems)}</tbody>
          </table>
        </div>
      </div>

      {/* Optional Secondary Watchlist (Equities & Crypto) */}
      <div className="bg-[#0F1523] border border-slate-800/80 rounded-md overflow-hidden">
        <button
          onClick={() => setShowSecondaryEquitiesCrypto((v) => !v)}
          className="w-full px-4 py-3 bg-[#0B101B] flex items-center justify-between text-xs font-medium text-slate-300 hover:text-slate-100 cursor-pointer"
        >
          <span>Optional Secondary Watchlist — Equities, Bonds & Crypto ({secondaryItems.length} instruments)</span>
          {showSecondaryEquitiesCrypto ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
        {showSecondaryEquitiesCrypto && (
          <div className="overflow-x-auto border-t border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="text-[11px] text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2 px-4 font-medium">Instrument</th>
                  <th className="py-2 px-3 font-medium">Group</th>
                  <th className="py-2 px-3 font-medium text-right">Last Price</th>
                  <th className="py-2 px-3 font-medium text-right">Change %</th>
                  <th className="py-2 px-3 font-medium text-center">24-Bar Trend</th>
                  <th className="py-2 px-3 font-medium">Classification & Source</th>
                  <th className="py-2 px-4 font-medium text-right">Chart</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 tabular-nums">{renderRows(secondaryItems)}</tbody>
            </table>
          </div>
        )}
      </div>

      {/* Full Macro & Gold Feed Provenance Matrix */}
      {fundamentals && (
        <div className="bg-[#0F1523] border border-slate-800/80 rounded-md overflow-hidden">
          <div className="px-4 py-2.5 bg-[#0B101B] border-b border-slate-800 text-xs font-semibold text-slate-200">
            Complete Feed Provenance Audit (Provider, Timestamp, Timezone, Classification, Frequency & Limitations)
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[11px]">
              <thead className="text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2 px-3 font-medium">Instrument / Series</th>
                  <th className="py-2 px-3 font-medium">Provider</th>
                  <th className="py-2 px-3 font-medium">Timestamp & Timezone</th>
                  <th className="py-2 px-3 font-medium">Classification</th>
                  <th className="py-2 px-3 font-medium">Update Frequency</th>
                  <th className="py-2 px-3 font-medium">Known Limitations</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 tabular-nums">
                {[
                  fundamentals.spotGold.attribution,
                  fundamentals.futuresGold.attribution,
                  fundamentals.gldEtf.attribution,
                  fundamentals.cftcCot.attribution,
                  fundamentals.calendarAttribution,
                  ...fundamentals.factors.map((f) => f.attribution),
                ].map((attr, idx) => (
                  <tr key={idx} className="hover:bg-slate-800/25">
                    <td className="py-2 px-3 font-medium text-slate-200">{attr.instrumentLabel ?? 'Series'}</td>
                    <td className="py-2 px-3 text-slate-300">{attr.sourceName}</td>
                    <td className="py-2 px-3 font-mono text-slate-400">
                      {attr.observationTimestamp ?? 'Unavailable'} · {attr.timezone}
                    </td>
                    <td className="py-2 px-3 font-mono uppercase text-cyan-300">{attr.dataType}</td>
                    <td className="py-2 px-3 text-slate-300">{attr.updateFrequency}</td>
                    <td className="py-2 px-3 text-slate-400 max-w-md">{attr.knownLimitations}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

interface SettingsViewProps {
  user: User | null;
  firestoreConnected: boolean | null;
  firestoreError: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
  providerStatus: ProviderStatus | null;
  onRefreshProviders: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  firestoreConnected,
  firestoreError,
  onSignIn,
  onSignOut,
  providerStatus,
  onRefreshProviders,
}) => {
  return (
    <div className="flex-1 overflow-y-auto p-5 space-y-6 bg-[#0A0E17] text-xs">
      <div className="border-b border-slate-800/80 pb-4">
        <h2 className="text-lg font-semibold text-slate-100">Settings, Cloud Persistence & Provider Diagnostics</h2>
        <p className="text-xs text-slate-400 mt-0.5">
          Manage optional Firebase Firestore workspace sync and inspect server-side data adapters. API keys are managed strictly via server environment variables.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-[#0F1523] border border-slate-800/80 rounded-md p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-100">Optional Cloud Persistence (Firebase Firestore)</h3>
            <span className={`font-mono text-[11px] ${firestoreConnected ? 'text-emerald-400' : 'text-amber-400'}`}>
              {firestoreConnected ? 'Firestore Reachable' : 'Local Mode'}
            </span>
          </div>
          <p className="text-slate-400 leading-relaxed">
            Sign in with Google to synchronize chart drawings and workspace settings across sessions. Without signing in, data persists locally in your browser.
          </p>

          {firestoreError && (
            <div className="p-2.5 rounded bg-red-500/10 border border-red-500/30 text-red-300 text-[11px]">
              {firestoreError}
            </div>
          )}

          {user ? (
            <div className="flex items-center justify-between p-3 rounded bg-[#0A0E17] border border-slate-800">
              <div>
                <div className="font-semibold text-slate-200">{user.displayName || 'Authenticated Researcher'}</div>
                <div className="text-[11px] text-slate-400 font-mono">{user.email}</div>
              </div>
              <button
                onClick={onSignOut}
                className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          ) : (
            <button
              onClick={onSignIn}
              className="px-4 py-2 rounded bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-500/40 font-medium flex items-center gap-2 cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              Sign In with Google to Sync Workspace
            </button>
          )}
        </div>

        <div className="bg-[#0F1523] border border-slate-800/80 rounded-md p-4 space-y-3">
          <h3 className="text-sm font-semibold text-slate-100">Keyboard Shortcuts</h3>
          <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
            <div className="flex justify-between p-2 rounded bg-[#0A0E17] border border-slate-800">
              <span className="text-slate-400">Switch Module</span>
              <span className="text-cyan-300">Alt + 1..5</span>
            </div>
            <div className="flex justify-between p-2 rounded bg-[#0A0E17] border border-slate-800">
              <span className="text-slate-400">Refresh Feeds</span>
              <span className="text-cyan-300">Alt + R</span>
            </div>
            <div className="flex justify-between p-2 rounded bg-[#0A0E17] border border-slate-800">
              <span className="text-slate-400">Cursor Tool</span>
              <span className="text-cyan-300">Escape</span>
            </div>
            <div className="flex justify-between p-2 rounded bg-[#0A0E17] border border-slate-800">
              <span className="text-slate-400">AI Daily Briefing</span>
              <span className="text-cyan-300">Alt + A</span>
            </div>
          </div>
        </div>
      </div>

      <div className="bg-[#0F1523] border border-slate-800/80 rounded-md p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-100">Server-Side Data Adapters, Cadence & Limitations</h3>
          <button
            onClick={onRefreshProviders}
            className="px-2.5 py-1 text-[11px] bg-[#141C2E] hover:bg-slate-800 text-slate-200 border border-slate-700/80 rounded flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            Check Status
          </button>
        </div>

        {providerStatus && (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="text-[11px] text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2 pr-4 font-medium">Adapter</th>
                  <th className="py-2 pr-4 font-medium">Coverage</th>
                  <th className="py-2 pr-4 font-medium">Update Frequency</th>
                  <th className="py-2 pr-4 font-medium">Known Limitations</th>
                  <th className="py-2 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {providerStatus.providers.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2.5 pr-4 font-medium text-slate-200">{p.name}</td>
                    <td className="py-2.5 pr-4 text-slate-400">{p.role}</td>
                    <td className="py-2.5 pr-4 text-slate-300">{p.updateFrequency}</td>
                    <td className="py-2.5 pr-4 text-slate-400 max-w-xs">{p.knownLimitations}</td>
                    <td className="py-2.5 text-right">
                      <span className={`inline-flex items-center gap-1 font-mono text-[11px] ${p.configured ? 'text-emerald-400' : 'text-amber-400'}`}>
                        {p.configured ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
                        {p.configured ? p.mode : 'Not Configured'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-3 text-[11px] font-mono text-slate-500">
              Active Server Cache Entries: {providerStatus.cacheStats.entries} · Rate Limit Window: {providerStatus.cacheStats.rateLimitWindowSec}s
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
