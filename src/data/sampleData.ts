import { Asset, PriceBar, DataQualityReport, Universe } from '../domain/types';

// Deterministic Seeded Random Number Generator
export class SeededRandom {
  private seed: number;

  constructor(seed: number) {
    this.seed = seed;
  }

  // Returns number between 0 and 1
  next(): number {
    const x = Math.sin(this.seed++) * 10000;
    return x - Math.floor(x);
  }

  // Box-Muller transform for normal distribution
  nextNormal(): number {
    const u1 = this.next() || 0.0001;
    const u2 = this.next() || 0.0001;
    return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
  }

  // Range helper
  nextRange(min: number, max: number): number {
    return min + this.next() * (max - min);
  }
}

export const ASSETS: Asset[] = [
  { id: 'SPY', name: 'SPDR S&P 500 ETF Trust', type: 'EQUITY', exchange: 'NYSE Arca', currency: 'USD', tickSize: 0.01 },
  { id: 'QQQ', name: 'Invesco QQQ Trust Series 1', type: 'EQUITY', exchange: 'NASDAQ', currency: 'USD', tickSize: 0.01 },
  { id: 'AAPL', name: 'Apple Inc.', type: 'EQUITY', exchange: 'NASDAQ', currency: 'USD', tickSize: 0.01 },
  { id: 'MSFT', name: 'Microsoft Corporation', type: 'EQUITY', exchange: 'NASDAQ', currency: 'USD', tickSize: 0.01 },
  { id: 'NVDA', name: 'NVIDIA Corporation', type: 'EQUITY', exchange: 'NASDAQ', currency: 'USD', tickSize: 0.01 },
  { id: 'BTC-USD', name: 'Bitcoin USD', type: 'CRYPTO', exchange: 'BINANCE', currency: 'USD', tickSize: 1.0 },
  { id: 'ETH-USD', name: 'Ethereum USD', type: 'CRYPTO', exchange: 'BINANCE', currency: 'USD', tickSize: 0.01 },
];

export const DEFAULT_UNIVERSES: Universe[] = [
  {
    id: 'core_momentum',
    name: 'Core Momentum Universe',
    description: 'Tech giants, core index trackers, and major cryptocurrencies selected for high trend and momentum factor signals.',
    assetIds: ['SPY', 'QQQ', 'AAPL', 'MSFT', 'NVDA', 'BTC-USD', 'ETH-USD'],
    isCustom: false,
    createdAt: '2024-07-01T00:00:00Z',
  },
  {
    id: 'crypto_only',
    name: 'Crypto Speculative Universe',
    description: 'High volatility digital assets suited for momentum rotation and mean reversion strategies.',
    assetIds: ['BTC-USD', 'ETH-USD'],
    isCustom: false,
    createdAt: '2024-07-01T00:00:00Z',
  },
  {
    id: 'equity_core',
    name: 'US Equity Core',
    description: 'Liquid US index ETFs and mega-cap tech stocks.',
    assetIds: ['SPY', 'QQQ', 'AAPL', 'MSFT', 'NVDA'],
    isCustom: false,
    createdAt: '2024-07-01T00:00:00Z',
  }
];

// Generate deterministic historical date strings between startDate and endDate (daily)
export function generateDateRange(startDate: string, endDate: string): string[] {
  const dates: string[] = [];
  const start = new Date(startDate);
  const end = new Date(endDate);
  const current = new Date(start);

  while (current <= end) {
    const yyyy = current.getFullYear();
    const mm = String(current.getMonth() + 1).padStart(2, '0');
    const dd = String(current.getDate()).padStart(2, '0');
    dates.push(`${yyyy}-${mm}-${dd}`);
    current.setDate(current.getDate() + 1);
  }
  return dates;
}

// Generate raw data with seeded random paths
export function generateRawMarketData(): PriceBar[] {
  const dates = generateDateRange('2024-07-01', '2026-07-01');
  const rawBars: PriceBar[] = [];

  // Seed for each asset
  const assetConfigs: Record<string, { startPrice: number; drift: number; vol: number; seed: number }> = {
    'SPY': { startPrice: 540, drift: 0.0003, vol: 0.008, seed: 100 },
    'QQQ': { startPrice: 470, drift: 0.0004, vol: 0.012, seed: 200 },
    'AAPL': { startPrice: 210, drift: 0.0003, vol: 0.014, seed: 300 },
    'MSFT': { startPrice: 415, drift: 0.0002, vol: 0.011, seed: 400 },
    'NVDA': { startPrice: 120, drift: 0.0018, vol: 0.028, seed: 500 }, // Mega trend
    'BTC-USD': { startPrice: 62000, drift: 0.0008, vol: 0.035, seed: 600 }, // High volatility crypto
    'ETH-USD': { startPrice: 3400, drift: 0.0007, vol: 0.042, seed: 700 }, // Crypto tracker
  };

  for (const asset of ASSETS) {
    const config = assetConfigs[asset.id];
    const rand = new SeededRandom(config.seed);
    let currentPrice = config.startPrice;

    dates.forEach((date, index) => {
      // Market day check (Equities closed on weekends)
      const dateObj = new Date(date);
      const isWeekend = dateObj.getDay() === 0 || dateObj.getDay() === 6;

      // Base price random walk
      const shock = rand.nextNormal();
      const dailyReturn = config.drift + config.vol * shock;
      
      // If weekend and equity, price doesn't walk, volume is 0
      const isEquity = asset.type === 'EQUITY';
      const actualReturn = (isEquity && isWeekend) ? 0 : dailyReturn;
      currentPrice = currentPrice * (1 + actualReturn);

      // OHLC construction
      const priceDriftRange = currentPrice * config.vol;
      const open = currentPrice * (1 + rand.nextRange(-0.002, 0.002));
      let high = Math.max(open, currentPrice) * (1 + rand.nextRange(0, 0.01));
      let low = Math.min(open, currentPrice) * (1 - rand.nextRange(0, 0.01));
      const close = currentPrice;

      // Adjust high and low bounds
      if (high < open || high < close) high = Math.max(open, close) * 1.001;
      if (low > open || low > close) low = Math.min(open, close) * 0.999;

      let volume = isEquity && isWeekend ? 0 : Math.round(rand.nextRange(10000, 50000000 / config.startPrice));

      const bar: PriceBar = {
        assetId: asset.id,
        timestamp: dateObj.getTime(),
        date,
        open: Number(open.toFixed(2)),
        high: Number(high.toFixed(2)),
        low: Number(low.toFixed(2)),
        close: Number(close.toFixed(2)),
        volume,
      };

      rawBars.push(bar);
    });
  }

  // Let's inject explicit, traceable imperfections into "BTC-USD" so the Data Quality tool has real work to do!
  // 1. Missing bar: completely remove 2025-01-15
  const btcIndexToSkip = rawBars.findIndex(b => b.assetId === 'BTC-USD' && b.date === '2025-01-15');
  if (btcIndexToSkip !== -1) {
    rawBars.splice(btcIndexToSkip, 1);
  }

  // 2. Duplicate bar: Add another identical bar for 2025-03-10
  const btcIndexToDup = rawBars.findIndex(b => b.assetId === 'BTC-USD' && b.date === '2025-03-10');
  if (btcIndexToDup !== -1) {
    const original = rawBars[btcIndexToDup];
    const duplicate = { ...original };
    rawBars.splice(btcIndexToDup, 0, duplicate);
  }

  // 3. Negative volume: set volume to -12500 on 2025-05-20
  const btcIndexNegativeVol = rawBars.findIndex(b => b.assetId === 'BTC-USD' && b.date === '2025-05-20');
  if (btcIndexNegativeVol !== -1) {
    rawBars[btcIndexNegativeVol].volume = -12500;
  }

  // 4. Volume outlier: set volume to 100x normal on 2025-06-15
  const btcIndexVolOutlier = rawBars.findIndex(b => b.assetId === 'BTC-USD' && b.date === '2025-06-15');
  if (btcIndexVolOutlier !== -1) {
    rawBars[btcIndexVolOutlier].volume = rawBars[btcIndexVolOutlier].volume * 100;
  }

  // 5. Price spike outlier: multiply prices of 2025-08-01 by 6x
  const btcIndexPriceOutlier = rawBars.findIndex(b => b.assetId === 'BTC-USD' && b.date === '2025-08-01');
  if (btcIndexPriceOutlier !== -1) {
    const o = rawBars[btcIndexPriceOutlier];
    o.open = o.open * 6;
    o.high = o.high * 6;
    o.low = o.low * 6;
    o.close = o.close * 6;
  }

  return rawBars;
}

export interface NormalizationResults {
  normalizedMarketData: Record<string, PriceBar[]>;
  rawMarketData: Record<string, PriceBar[]>;
  qualityReports: Record<string, DataQualityReport>;
}

// Perform high-fidelity normalization and quality checks
export function normalizeMarketData(rawBars: PriceBar[], assetsList: Asset[] = ASSETS): NormalizationResults {
  // Get date range from rawBars or fallback to standard
  let minDate = '2024-07-01';
  let maxDate = '2026-07-01';
  if (rawBars.length > 0) {
    const datesInRaw = rawBars.map(b => b.date).filter(Boolean).sort();
    if (datesInRaw.length > 0) {
      minDate = datesInRaw[0];
      maxDate = datesInRaw[datesInRaw.length - 1];
    }
  }
  const dates = generateDateRange(minDate, maxDate);
  
  // Group raw data by asset
  const rawGrouped: Record<string, PriceBar[]> = {};
  assetsList.forEach(a => { rawGrouped[a.id] = []; });
  rawBars.forEach(bar => {
    if (!rawGrouped[bar.assetId]) {
      rawGrouped[bar.assetId] = [];
    }
    rawGrouped[bar.assetId].push(bar);
  });

  const normalizedGrouped: Record<string, PriceBar[]> = {};
  const qualityReports: Record<string, DataQualityReport> = {};

  assetsList.forEach(asset => {
    const rawAssetBars = rawGrouped[asset.id] || [];
    const normalized: PriceBar[] = [];
    const issues: string[] = [];
    
    let duplicateCount = 0;
    let missingCount = 0;
    let negativeVolCount = 0;
    let priceSpikeCount = 0;

    // Deduplicate first
    const seenDates = new Set<string>();
    const dedupedBars: PriceBar[] = [];
    rawAssetBars.forEach(bar => {
      if (seenDates.has(bar.date)) {
        duplicateCount++;
        issues.push(`Duplicate bar removed for date ${bar.date}.`);
      } else {
        seenDates.add(bar.date);
        dedupedBars.push(bar);
      }
    });

    const dedupedMap = new Map<string, PriceBar>();
    dedupedBars.forEach(b => dedupedMap.set(b.date, b));

    // Align to the full date timeline
    let lastKnownBar: PriceBar | null = null;

    dates.forEach(date => {
      const dateObj = new Date(date);
      const isWeekend = dateObj.getDay() === 0 || dateObj.getDay() === 6;
      let bar = dedupedMap.get(date);

      if (!bar) {
        // Missing bar detected!
        missingCount++;
        const isEquity = asset.type === 'EQUITY';
        
        if (isEquity && isWeekend) {
          // Normal for equity on weekend, fill with zero volume and previous price
          const prevClose = lastKnownBar ? lastKnownBar.close : 0;
          bar = {
            assetId: asset.id,
            timestamp: dateObj.getTime(),
            date,
            open: prevClose,
            high: prevClose,
            low: prevClose,
            close: prevClose,
            volume: 0,
          };
        } else {
          // Unexpected gap! Fill and log
          issues.push(`Gap detected on ${date}. Imputed using forward-fill.`);
          const prevClose = lastKnownBar ? lastKnownBar.close : 100.0; // backup fallback
          bar = {
            assetId: asset.id,
            timestamp: dateObj.getTime(),
            date,
            open: prevClose,
            high: prevClose,
            low: prevClose,
            close: prevClose,
            volume: 0,
          };
        }
      } else {
        // Bar exists - inspect quality metrics!
        // 1. Negative volume
        if (bar.volume < 0) {
          negativeVolCount++;
          issues.push(`Negative volume of ${bar.volume} on ${date} corrected to absolute.`);
          bar = { ...bar, volume: Math.abs(bar.volume) };
        }

        // 2. Price spike detection (if price shifts by more than 3x vs last known bar close without a gap)
        if (lastKnownBar && lastKnownBar.close > 0) {
          const ratio = bar.close / lastKnownBar.close;
          if (ratio > 3.0 || ratio < 0.33) {
            priceSpikeCount++;
            issues.push(`Anomalous price spike detected on ${date} (Price: $${bar.close} vs previous close: $${lastKnownBar.close}). Reset to previous.`);
            bar = {
              ...bar,
              open: lastKnownBar.close,
              high: lastKnownBar.close,
              low: lastKnownBar.close,
              close: lastKnownBar.close,
            };
          }
        }
      }

      normalized.push(bar);
      lastKnownBar = bar;
    });

    // Create report
    let status: DataQualityReport['status'] = 'PRISTINE';
    if (duplicateCount + missingCount + negativeVolCount + priceSpikeCount > 0) {
      status = 'ADJUSTED';
    }
    if (priceSpikeCount > 0 || missingCount > 5) {
      status = 'WARNING';
    }

    qualityReports[asset.id] = {
      assetId: asset.id,
      totalBars: normalized.length,
      missingBarsCount: missingCount,
      duplicateBarsCount: duplicateCount,
      negativeVolumeCount: negativeVolCount,
      outliersCount: priceSpikeCount,
      status,
      issues,
    };

    normalizedGrouped[asset.id] = normalized;
  });

  return {
    rawMarketData: rawGrouped,
    normalizedMarketData: normalizedGrouped,
    qualityReports,
  };
}
