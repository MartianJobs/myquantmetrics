import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  fetchFundamentals,
  fetchMarketBars,
  fetchWatchlistQuotes,
  getCacheStats,
} from './server/dataAdapters.ts';
import {
  generateDailyGoldBriefing,
  generateWeeklyMarketForecast,
  type DailyBriefingRequestPayload,
  type WeeklyForecastRequestPayload,
} from './server/geminiResearch.ts';
import type { Timeframe } from './src/types/terminal.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_TIMEFRAMES: ReadonlySet<Timeframe> = new Set(['15m', '1H', '4H', '1D', '1W']);
const SYMBOL_REGEX = /^[A-Z0-9.\-=^]{1,16}$/;

const RATE_WINDOW_MS = 60_000;
const apiHits = new Map<string, number[]>();
const researchHits = new Map<string, number[]>();

function checkRateLimit(store: Map<string, number[]>, key: string, maxRequests: number): boolean {
  const now = Date.now();
  const prev = store.get(key) ?? [];
  const active = prev.filter((t) => now - t < RATE_WINDOW_MS);
  if (active.length >= maxRequests) {
    store.set(key, active);
    return false;
  }
  active.push(now);
  store.set(key, active);
  return true;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  app.use('/api', (req, res, next) => {
    const ip = req.ip || req.socket.remoteAddress || 'local';
    if (!checkRateLimit(apiHits, ip, 140)) {
      res.status(429).json({
        error: 'Rate limit exceeded for market data endpoints (max 140 requests per minute).',
      });
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/providers/status', (_req, res) => {
    const hasGemini = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY');
    const hasFred = Boolean(process.env.FRED_API_KEY?.trim());

    res.json({
      providers: [
        {
          id: 'swissquote',
          name: 'Swissquote Public BBO Quote Feed',
          role: 'OTC Spot Gold (XAU/USD) Bid/Ask/Mid Snapshot',
          mode: 'Public Free Tier',
          configured: true,
          updateFrequency: 'Real-time BBO during active FX hours (cached 20s)',
          knownLimitations: 'Provides live/last spot BBO snapshot only; no historical OHLC candles.',
        },
        {
          id: 'goldapi',
          name: 'Gold-API Spot Fallback',
          role: 'Spot Gold (XAU/USD) Secondary Quote Fallback',
          mode: 'Fallback Public Feed',
          configured: true,
          updateFrequency: 'Periodic snapshot (cached 30s)',
          knownLimitations: 'Mid price only without bid/ask spread or historical OHLC bars.',
        },
        {
          id: 'yahoo',
          name: 'Yahoo Finance Chart & News API',
          role: 'COMEX Gold Futures (GC=F), GLD ETF, DXY, ^TNX, ^VIX, Equities & Gold News',
          mode: 'Public Free Tier',
          configured: true,
          updateFrequency: '15m/1H delayed (~10–15m); 1D/1W EOD',
          knownLimitations: 'Does not provide spot XAUUSD FX bars; intraday futures/equity bars are delayed per exchange rules.',
        },
        {
          id: 'fred',
          name: 'FRED (St. Louis Fed / Treasury / BLS / BEA)',
          role: 'EFFR, 10Y TIPS Real Yield (DFII10), DGS10, DGS2, T10YIE, CPI, PCE, PPI, NFP, UNRATE',
          mode: hasFred ? 'Env Key Configured' : 'Public Free Tier',
          configured: true,
          updateFrequency: 'Daily T+1 (Yields/TIPS/EFFR) & Monthly (CPI/PCE/NFP)',
          knownLimitations: 'Official macro series publish with T+1 business day or monthly lags.',
          envVar: 'FRED_API_KEY',
        },
        {
          id: 'cftc',
          name: 'CFTC Public Reporting API',
          role: 'COMEX Gold Disaggregated Commitments of Traders (#088691)',
          mode: 'Public Free Tier',
          configured: true,
          updateFrequency: 'Weekly (Fridays 15:30 ET as of Tuesday close)',
          knownLimitations: '3-business-day reporting lag; covers COMEX futures only.',
        },
        {
          id: 'fed_rss',
          name: 'Federal Reserve Monetary Policy RSS',
          role: 'Official FOMC & Board Press Releases',
          mode: 'Public Free Tier',
          configured: true,
          updateFrequency: 'On Fed publication',
          knownLimitations: 'Official policy statements only.',
        },
        {
          id: 'calendar',
          name: 'FairEconomy Weekly Economic Calendar',
          role: 'Scheduled USD & High-Impact Events with Consensus & Previous',
          mode: 'Public Free Tier',
          configured: true,
          updateFrequency: 'Hourly / release windows',
          knownLimitations: 'Current calendar week only; actual prints may trail official wire slightly.',
        },
        {
          id: 'binance',
          name: 'Binance Public Spot Klines',
          role: 'Optional Secondary Crypto OHLCV Fallback (BTC-USD, ETH-USD)',
          mode: 'Fallback Public Feed',
          configured: true,
          updateFrequency: 'Real-time spot klines',
          knownLimitations: 'USDT-quoted crypto pairs only (secondary watchlist).',
        },
        {
          id: 'gemini',
          name: 'Gemini AI Daily Briefing Engine',
          role: 'Server-Side 9-Point Grounded Daily Gold Synthesis',
          mode: hasGemini ? 'Env Key Configured' : 'Public Free Tier',
          configured: hasGemini,
          updateFrequency: 'On researcher request (rate-limited 15/min)',
          knownLimitations: 'Grounded strictly in retrieved context; does not generate live price forecasts.',
          envVar: 'GEMINI_API_KEY',
        },
      ],
      cacheStats: {
        entries: getCacheStats().entries,
        rateLimitWindowSec: RATE_WINDOW_MS / 1000,
      },
      serverTime: new Date().toISOString(),
    });
  });

  app.get('/api/market', async (req, res) => {
    const rawSymbol = typeof req.query.symbol === 'string' ? req.query.symbol.trim().toUpperCase() : 'XAUUSD';
    const rawTimeframe = typeof req.query.timeframe === 'string' ? req.query.timeframe.trim() : '1H';
    const refresh = req.query.refresh === '1' || req.query.refresh === 'true';

    if (!SYMBOL_REGEX.test(rawSymbol)) {
      res.status(400).json({ error: 'Invalid instrument symbol format.' });
      return;
    }
    if (!ALLOWED_TIMEFRAMES.has(rawTimeframe as Timeframe)) {
      res.status(400).json({ error: 'Invalid timeframe. Allowed: 15m, 1H, 4H, 1D, 1W.' });
      return;
    }

    try {
      const data = await fetchMarketBars(rawSymbol, rawTimeframe as Timeframe, refresh);
      res.json(data);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Market data endpoint failed.' });
    }
  });

  app.get('/api/watchlist', async (req, res) => {
    const refresh = req.query.refresh === '1' || req.query.refresh === 'true';
    try {
      const items = await fetchWatchlistQuotes(refresh);
      res.json({
        items,
        fetchedAt: new Date().toISOString(),
      });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Watchlist endpoint failed.' });
    }
  });

  app.get('/api/fundamentals', async (req, res) => {
    const refresh = req.query.refresh === '1' || req.query.refresh === 'true';
    try {
      const data = await fetchFundamentals(refresh);
      res.json(data);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Fundamentals endpoint failed.' });
    }
  });

  app.post('/api/research', async (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'local';
    if (!checkRateLimit(researchHits, ip, 15)) {
      res.status(429).json({
        error: 'AI Briefing rate limit exceeded (max 15 requests per minute). Please wait briefly before retrying.',
      });
      return;
    }

    const body = req.body as Partial<DailyBriefingRequestPayload> | undefined;
    if (!body || typeof body.symbol !== 'string' || !SYMBOL_REGEX.test(body.symbol.trim().toUpperCase())) {
      res.status(400).json({ error: 'Valid instrument symbol is required for daily briefing.' });
      return;
    }
    if (!body.timeframe || !ALLOWED_TIMEFRAMES.has(body.timeframe)) {
      res.status(400).json({ error: 'Valid timeframe is required.' });
      return;
    }
    if (body.userFocus && (typeof body.userFocus !== 'string' || body.userFocus.length > 500)) {
      res.status(400).json({ error: 'Focus question must be under 500 characters.' });
      return;
    }
    if (!body.marketContext || !body.spotAndProxies) {
      res.status(400).json({ error: 'Grounded marketContext and spotAndProxies payloads are required.' });
      return;
    }

    try {
      const report = await generateDailyGoldBriefing(body as DailyBriefingRequestPayload);
      res.json(report);
    } catch (err) {
      const rawMessage = err instanceof Error ? err.message : 'Failed to generate AI daily briefing.';
      let cleanMessage = rawMessage;
      let status = rawMessage.includes('GEMINI_API_KEY') ? 503 : 500;
      try {
        const parsed = JSON.parse(rawMessage) as { error?: { code?: number; message?: string } };
        if (parsed?.error?.message) {
          cleanMessage = parsed.error.message;
        }
        if (typeof parsed?.error?.code === 'number' && parsed.error.code >= 400 && parsed.error.code < 600) {
          status = parsed.error.code;
        }
      } catch {
        if (rawMessage.includes('503') || rawMessage.includes('UNAVAILABLE')) status = 503;
        else if (rawMessage.includes('429') || rawMessage.includes('RESOURCE_EXHAUSTED')) status = 429;
        else if (rawMessage.includes('400') || rawMessage.includes('INVALID_ARGUMENT')) status = 400;
      }
      res.status(status).json({ error: cleanMessage });
    }
  });

  app.post('/api/forecast', async (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'local';
    if (!checkRateLimit(researchHits, ip, 15)) {
      res.status(429).json({
        error: 'AI Forecast rate limit exceeded (max 15 requests per minute). Please wait briefly before retrying.',
      });
      return;
    }

    const body = req.body as Partial<WeeklyForecastRequestPayload> | undefined;
    if (!body || typeof body.symbol !== 'string' || !SYMBOL_REGEX.test(body.symbol.trim().toUpperCase())) {
      res.status(400).json({ error: 'Valid instrument symbol is required for forecast.' });
      return;
    }
    if (!body.timeframe || !ALLOWED_TIMEFRAMES.has(body.timeframe)) {
      res.status(400).json({ error: 'Valid timeframe is required.' });
      return;
    }
    if (!body.marketContext || !body.spotAndProxies) {
      res.status(400).json({ error: 'Grounded marketContext and spotAndProxies payloads are required.' });
      return;
    }

    try {
      const forecast = await generateWeeklyMarketForecast(body as WeeklyForecastRequestPayload);
      res.json(forecast);
    } catch (err) {
      const rawMessage = err instanceof Error ? err.message : 'Failed to generate AI weekly forecast.';
      let cleanMessage = rawMessage;
      let status = rawMessage.includes('GEMINI_API_KEY') ? 503 : 500;
      try {
        const parsed = JSON.parse(rawMessage) as { error?: { code?: number; message?: string } };
        if (parsed?.error?.message) {
          cleanMessage = parsed.error.message;
        }
        if (typeof parsed?.error?.code === 'number' && parsed.error.code >= 400 && parsed.error.code < 600) {
          status = parsed.error.code;
        }
      } catch {
        if (rawMessage.includes('503') || rawMessage.includes('UNAVAILABLE')) status = 503;
        else if (rawMessage.includes('429') || rawMessage.includes('RESOURCE_EXHAUSTED')) status = 429;
        else if (rawMessage.includes('400') || rawMessage.includes('INVALID_ARGUMENT')) status = 400;
      }
      res.status(status).json({ error: cleanMessage });
    }
  });

  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.join(__dirname, 'dist', 'index.html'));

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`MyQuantMetrics server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup error:', err);
  process.exit(1);
});
