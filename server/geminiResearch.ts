import { GoogleGenAI, Type } from '@google/genai';
import type { AiDailyBriefingReport, Timeframe, WeeklyForecastReport } from '../src/types/terminal.ts';

export interface DailyBriefingRequestPayload {
  symbol: string;
  timeframe: Timeframe;
  userFocus?: string;
  spotAndProxies: {
    spotMid: number | null;
    spotBid: number | null;
    spotAsk: number | null;
    spotSource: string;
    spotDataType: string;
    spotTimestamp: string | null;
    futuresPrice: number | null;
    basisVsSpot: number | null;
    gldPrice: number | null;
  };
  marketContext: {
    available: boolean;
    sourceName: string;
    dataType: string;
    observationTimestamp: string | null;
    latestPrice: number | null;
    changePct: number | null;
    sessionRangeHigh: number | null;
    sessionRangeLow: number | null;
    currentSession: string;
    barCount: number;
    recentOhlcWindow: Array<{
      time: string;
      open: number;
      high: number;
      low: number;
      close: number;
    }>;
  };
  multiTimeframeTechnicals: Array<{
    timeframe: string;
    structureBias: string;
    emaAlignment: string;
    rsi14: number | null;
    keySupports: number[];
    keyResistances: number[];
    unfilledFvgs: string[];
    liquidityLevels: string[];
  }>;
  sessionRanges: Array<{
    sessionName: string;
    utcWindow: string;
    high: number | null;
    low: number | null;
    status: string;
  }>;
  fundamentalBias: {
    bias: string;
    rationale: string;
    supportingEvidence: string[];
    conflictingEvidence: string[];
  };
  macroFactors: Array<{
    name: string;
    latestDisplay: string;
    previousDisplay: string;
    changeDisplay: string;
    latestDate: string | null;
    sourceName: string;
    available: boolean;
  }>;
  cftcCot: {
    available: boolean;
    reportDate: string | null;
    managedMoneyNet: number | null;
    managedMoneyNetChange: number | null;
  };
  upcomingEvents: Array<{
    isoTime: string;
    event: string;
    consensus: string;
    previous: string;
    actual: string;
    impact: string;
    source: string;
  }>;
  newsHeadlines: Array<{
    title: string;
    publisher: string;
    publishedAt: string;
    category: string;
  }>;
}

export async function generateDailyGoldBriefing(
  payload: DailyBriefingRequestPayload
): Promise<AiDailyBriefingReport> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in server secrets. Please configure it in Settings > Secrets.');
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const systemInstruction = [
    'You are a senior quantitative Gold (XAU/USD) macro & market structure research analyst.',
    'STRICT EPISTEMIC & COMPLIANCE RULES:',
    '1. Ground every number, price level, date, yield, and event strictly in the Retrieved Grounded Context JSON.',
    '2. NEVER invent probabilities (e.g. do NOT output "70% chance"), price forecasts, or unretrieved prints.',
    '3. Distinguish clearly between Spot Gold (XAU/USD OTC quote), COMEX Gold Futures (GC=F), and SPDR Gold Shares (GLD).',
    '4. Answer all 9 daily briefing questions directly, concisely, and transparently.',
    '5. Highlight conflicting evidence and explicitly list every missing, lagging, or delayed data feed in missingOrDelayedData.',
    '6. Frame all bullish and bearish scenarios strictly as conditional, hypothetical educational scenarios with explicit price invalidation levels—never financial advice or live trade recommendations.',
  ].join('\n');

  const prompt = [
    `Generate the MyQuantMetrics AI Daily Briefing for ${payload.symbol} (primary Gold research overview, active chart ${payload.timeframe}).`,
    payload.userFocus ? `Specific researcher focus question: ${payload.userFocus}` : '',
    'Retrieved Grounded Context JSON:',
    JSON.stringify(payload, null, 2),
  ]
    .filter(Boolean)
    .join('\n\n');

  let responseText = '';
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              whatHappened: {
                type: Type.STRING,
                description: '1. What happened in the Gold and macro markets recently based strictly on retrieved prices, session ranges, and news.',
              },
              majorDriversOfGold: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '2. Major observable drivers of Gold (DXY, 10Y TIPS real yields, nominal 10Y/2Y yields, Fed policy path, geopolitics, CFTC COT).',
              },
              currentFundamentalBias: {
                type: Type.OBJECT,
                properties: {
                  rating: { type: Type.STRING, enum: ['Bullish', 'Bearish', 'Neutral', 'Mixed'] },
                  summary: { type: Type.STRING },
                },
                required: ['rating', 'summary'],
                description: '3. Current fundamental bias grounded in macro drivers.',
              },
              currentTechnicalBias: {
                type: Type.OBJECT,
                properties: {
                  rating: { type: Type.STRING, enum: ['Bullish', 'Bearish', 'Neutral', 'Mixed'] },
                  summary: { type: Type.STRING },
                },
                required: ['rating', 'summary'],
                description: '4. Current multi-timeframe technical structure bias (1D, 4H, 1H, 15M, FVGs, liquidity, Asian/London/NY ranges).',
              },
              bullishScenarios: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    thesis: { type: Type.STRING },
                    keyLevels: { type: Type.STRING },
                    invalidation: { type: Type.STRING },
                  },
                  required: ['title', 'thesis', 'keyLevels', 'invalidation'],
                },
                description: '5. Conditional hypothetical bullish scenarios grounded in observed structure/macro triggers.',
              },
              bearishScenarios: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    thesis: { type: Type.STRING },
                    keyLevels: { type: Type.STRING },
                    invalidation: { type: Type.STRING },
                  },
                  required: ['title', 'thesis', 'keyLevels', 'invalidation'],
                },
                description: '6. Conditional hypothetical bearish scenarios grounded in observed structure/macro triggers.',
              },
              eventsThatCouldChangeOutlook: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '7. Specific scheduled economic releases, Fed communications, or level breaks that could invalidate/shift the outlook.',
              },
              conflictingEvidence: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '8. Evidence or cross-asset divergences that conflict with the primary bias.',
              },
              missingOrDelayedData: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '9. Explicit list of unavailable, lagging (e.g. T+1 Treasury/TIPS, weekly CFTC, monthly CPI), or proxy data feeds.',
              },
              citedSources: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    source: { type: Type.STRING },
                    observationTime: { type: Type.STRING },
                    detail: { type: Type.STRING },
                  },
                  required: ['source', 'observationTime', 'detail'],
                },
              },
            },
            required: [
              'whatHappened',
              'majorDriversOfGold',
              'currentFundamentalBias',
              'currentTechnicalBias',
              'bullishScenarios',
              'bearishScenarios',
              'eventsThatCouldChangeOutlook',
              'conflictingEvidence',
              'missingOrDelayedData',
              'citedSources',
            ],
          },
        },
      });
      responseText = (response.text ?? '').trim();
      break;
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : String(err);
      const isTransient = rawMsg.includes('503') || rawMsg.includes('UNAVAILABLE') || rawMsg.includes('429');
      if (attempt === 0 && isTransient) {
        await new Promise((r) => setTimeout(r, 1200));
        continue;
      }
      throw err;
    }
  }

  if (!responseText) {
    throw new Error('Gemini returned an empty response payload.');
  }

  const parsed = JSON.parse(responseText) as Omit<
    AiDailyBriefingReport,
    'generatedAt' | 'modelName' | 'symbol' | 'timeframe' | 'disclaimer'
  >;

  return {
    generatedAt: new Date().toISOString(),
    modelName: 'Gemini 4 Hydrogen (Daily Gold Briefing)',
    symbol: payload.symbol,
    timeframe: payload.timeframe,
    ...parsed,
    disclaimer:
      'Educational research briefing only. Contains no fabricated probabilities, personalized investment advice, or live execution signals.',
  };
}

export interface WeeklyForecastRequestPayload extends DailyBriefingRequestPayload {
  quantMetrics?: {
    currentRegime: string;
    annualizedVolPct: number;
    volPercentile: number;
    efficiencyRatio: number;
    atr14: number | null;
    monteCarloP10Pct: number;
    monteCarloP50Pct: number;
    monteCarloP90Pct: number;
  };
}

export async function generateWeeklyMarketForecast(
  payload: WeeklyForecastRequestPayload
): Promise<WeeklyForecastReport> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in server secrets. Please configure it in Settings > Secrets.');
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const systemInstruction = [
    'You are a senior quantitative market strategist specializing in XAU/USD (Gold), FX macro, and multi-timeframe technical structure.',
    'TASK: Synthesize retrieved technical indicators, market structure, statistical volatility metrics, macroeconomic factors, CFTC positioning, and scheduled calendar catalysts into a detailed forecast and playbook for BOTH (a) the upcoming Market Open (Asian -> London -> New York open) and (b) Next Week.',
    'STRICT EPISTEMIC RULES:',
    '1. Ground every price level, yield, date, ATR value, and calendar catalyst strictly in the Retrieved Grounded Context JSON.',
    '2. Never invent exact percentage probabilities or fabricated economic consensus prints.',
    '3. Frame directional expectations as conditional, probability-aware research scenarios with explicit invalidation prices.',
    '4. Clearly explain WHY technical structure (1D/4H/1H BOS/CHoCH, EMAs, RSI, FVGs, Liquidity, Session Ranges) and fundamentals (DXY, 10Y TIPS real yields, Treasury curve, Fed policy, CFTC COT, geopolitics) align or conflict.',
  ].join('\n');

  const prompt = [
    `Generate a detailed Market-Open & Next-Week Forecast for ${payload.symbol} (active chart ${payload.timeframe}) after analyzing technicals, quantitative volatility regimes, and macro fundamentals.`,
    payload.userFocus ? `Researcher specific focus: ${payload.userFocus}` : '',
    'Retrieved Grounded Context JSON:',
    JSON.stringify(payload, null, 2),
  ]
    .filter(Boolean)
    .join('\n\n');

  let responseText = '';
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              overallOutlookBias: {
                type: Type.STRING,
                enum: ['Bullish', 'Bearish', 'Neutral', 'Mixed'],
              },
              confidenceLevel: {
                type: Type.STRING,
                enum: ['Low', 'Moderate', 'High'],
              },
              executiveForecast: {
                type: Type.STRING,
                description: 'Detailed multi-sentence synthesis combining technical structure, statistical regime, and macro fundamentals for the week ahead.',
              },
              marketOpenExpectations: {
                type: Type.OBJECT,
                properties: {
                  sessionOutlook: {
                    type: Type.STRING,
                    description: 'Detailed description of what to expect during the Asian, London, and New York market opens.',
                  },
                  openingVolatilityNote: {
                    type: Type.STRING,
                    description: 'Expected opening volatility and gap/expansion behavior grounded in ATR and regime metrics.',
                  },
                  keyLevelsToWatch: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description: 'Specific price levels (session highs/lows, S/R, FVGs, liquidity pools) to watch at market open.',
                  },
                  liquidityAndGapBehavior: {
                    type: Type.STRING,
                    description: 'How liquidity sweeps, opening range breakouts, or FVG rebalances are likely to play out at the open.',
                  },
                },
                required: ['sessionOutlook', 'openingVolatilityNote', 'keyLevelsToWatch', 'liquidityAndGapBehavior'],
              },
              nextWeekTechnicalOutlook: {
                type: Type.OBJECT,
                properties: {
                  structureSummary: {
                    type: Type.STRING,
                    description: 'Detailed next-week technical roadmap across 1D, 4H, 1H, and 15m structure, EMAs, and momentum.',
                  },
                  projectedRangeNote: {
                    type: Type.STRING,
                    description: 'Expected price dispersion / range bounds grounded in ATR and Monte Carlo bootstrap percentiles.',
                  },
                  supportZones: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  resistanceZones: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                },
                required: ['structureSummary', 'projectedRangeNote', 'supportZones', 'resistanceZones'],
              },
              nextWeekFundamentalOutlook: {
                type: Type.OBJECT,
                properties: {
                  macroSummary: {
                    type: Type.STRING,
                    description: 'Detailed analysis of how DXY, TIPS real yields, Treasury yields, Fed policy, and CFTC COT shape next week.',
                  },
                  keyMacroDrivers: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  calendarCatalysts: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description: 'Specific upcoming economic releases and what outcomes could move Gold.',
                  },
                },
                required: ['macroSummary', 'keyMacroDrivers', 'calendarCatalysts'],
              },
              scenarios: {
                type: Type.OBJECT,
                properties: {
                  bullishCase: {
                    type: Type.OBJECT,
                    properties: {
                      trigger: { type: Type.STRING },
                      expectedPath: { type: Type.STRING },
                      invalidation: { type: Type.STRING },
                    },
                    required: ['trigger', 'expectedPath', 'invalidation'],
                  },
                  bearishCase: {
                    type: Type.OBJECT,
                    properties: {
                      trigger: { type: Type.STRING },
                      expectedPath: { type: Type.STRING },
                      invalidation: { type: Type.STRING },
                    },
                    required: ['trigger', 'expectedPath', 'invalidation'],
                  },
                },
                required: ['bullishCase', 'bearishCase'],
              },
              risksAndCaveats: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: [
              'overallOutlookBias',
              'confidenceLevel',
              'executiveForecast',
              'marketOpenExpectations',
              'nextWeekTechnicalOutlook',
              'nextWeekFundamentalOutlook',
              'scenarios',
              'risksAndCaveats',
            ],
          },
        },
      });
      responseText = (response.text ?? '').trim();
      break;
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : String(err);
      const isTransient = rawMsg.includes('503') || rawMsg.includes('UNAVAILABLE') || rawMsg.includes('429');
      if (attempt === 0 && isTransient) {
        await new Promise((r) => setTimeout(r, 1200));
        continue;
      }
      throw err;
    }
  }

  if (!responseText) {
    throw new Error('Gemini returned an empty forecast payload.');
  }

  const parsed = JSON.parse(responseText) as Omit<
    WeeklyForecastReport,
    'generatedAt' | 'modelName' | 'symbol' | 'timeframe' | 'disclaimer'
  >;

  return {
    generatedAt: new Date().toISOString(),
    modelName: 'Gemini 4 Hydrogen (Weekly & Market-Open Forecast)',
    symbol: payload.symbol,
    timeframe: payload.timeframe,
    ...parsed,
    disclaimer:
      'Educational quantitative research projection only. Not investment advice; conditional scenarios depend on incoming macro prints and liquidity conditions.',
  };
}

