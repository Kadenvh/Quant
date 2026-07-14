import { PriceBar } from '../domain/types';

export interface CalculatedFeatures {
  date: string;
  timestamp: number;
  close: number;
  dailyReturn: number;
  logReturn: number;
  sma20: number;
  ema20: number;
  volatility20: number; // annualized (daily * sqrt(252))
  momentum20: number;
  rsi14: number;
  drawdown: number;
  volumeZScore20: number;
  distanceFromSma20: number;
}

// Compute all required features for a series of price bars of an asset
export function computeFeatures(bars: PriceBar[]): CalculatedFeatures[] {
  if (bars.length === 0) return [];

  // Sort bars chronologically
  const sortedBars = [...bars].sort((a, b) => a.timestamp - b.timestamp);
  const n = sortedBars.length;
  const features: CalculatedFeatures[] = [];

  // Intermediate helper arrays
  const returns: number[] = [0]; // returns[0] = 0
  const logReturns: number[] = [0];

  for (let i = 1; i < n; i++) {
    const prev = sortedBars[i - 1].close;
    const curr = sortedBars[i].close;
    const r = prev !== 0 ? (curr / prev) - 1 : 0;
    const lr = prev !== 0 && curr > 0 && prev > 0 ? Math.log(curr / prev) : 0;
    returns.push(r);
    logReturns.push(lr);
  }

  // Pre-calculate running highs for Drawdown
  let runningPeak = -Infinity;

  for (let i = 0; i < n; i++) {
    const close = sortedBars[i].close;
    const vol = sortedBars[i].volume;
    const date = sortedBars[i].date;
    const timestamp = sortedBars[i].timestamp;

    // Drawdown
    if (close > runningPeak) {
      runningPeak = close;
    }
    const drawdown = runningPeak > 0 ? (close - runningPeak) / runningPeak : 0;

    // SMA 20
    let sma20 = close;
    if (i >= 19) {
      let sum = 0;
      for (let j = 0; j < 20; j++) {
        sum += sortedBars[i - j].close;
      }
      sma20 = sum / 20;
    } else if (i > 0) {
      let sum = 0;
      for (let j = 0; j <= i; j++) {
        sum += sortedBars[j].close;
      }
      sma20 = sum / (i + 1);
    }

    // EMA 20
    let ema20 = close;
    if (i > 0) {
      const prevEma = features[i - 1]?.ema20 ?? sortedBars[0].close;
      const k = 2 / (20 + 1);
      ema20 = close * k + prevEma * (1 - k);
    }

    // Volatility 20 (Annualized)
    let volatility20 = 0;
    if (i >= 19) {
      let sum = 0;
      for (let j = 0; j < 20; j++) {
        sum += returns[i - j];
      }
      const mean = sum / 20;
      let varianceSum = 0;
      for (let j = 0; j < 20; j++) {
        varianceSum += Math.pow(returns[i - j] - mean, 2);
      }
      const stdDev = Math.sqrt(varianceSum / 19); // sample standard deviation
      volatility20 = stdDev * Math.sqrt(252);
    } else if (i > 2) {
      let sum = 0;
      for (let j = 0; j <= i; j++) {
        sum += returns[j];
      }
      const mean = sum / (i + 1);
      let varianceSum = 0;
      for (let j = 0; j <= i; j++) {
        varianceSum += Math.pow(returns[j] - mean, 2);
      }
      const stdDev = Math.sqrt(varianceSum / i);
      volatility20 = stdDev * Math.sqrt(252);
    }

    // Momentum over 20 periods
    let momentum20 = 0;
    if (i >= 20) {
      const prevClose = sortedBars[i - 20].close;
      momentum20 = prevClose !== 0 ? (close / prevClose) - 1 : 0;
    } else if (i > 0) {
      const prevClose = sortedBars[0].close;
      momentum20 = prevClose !== 0 ? (close / prevClose) - 1 : 0;
    }

    // Volume Z-Score 20
    let volumeZScore20 = 0;
    if (i >= 19) {
      let sumVol = 0;
      for (let j = 0; j < 20; j++) {
        sumVol += sortedBars[i - j].volume;
      }
      const meanVol = sumVol / 20;
      let varSumVol = 0;
      for (let j = 0; j < 20; j++) {
        varSumVol += Math.pow(sortedBars[i - j].volume - meanVol, 2);
      }
      const stdDevVol = Math.sqrt(varSumVol / 19) || 1;
      volumeZScore20 = (vol - meanVol) / stdDevVol;
    }

    // RSI 14
    let rsi14 = 50;
    if (i >= 14) {
      let gains = 0;
      let losses = 0;
      for (let j = 0; j < 14; j++) {
        const diff = sortedBars[i - 13 + j].close - sortedBars[i - 14 + j].close;
        if (diff > 0) gains += diff;
        else losses -= diff;
      }
      let avgGain = gains / 14;
      let avgLoss = losses / 14;

      if (avgLoss === 0) {
        rsi14 = 100;
      } else {
        const rs = avgGain / avgLoss;
        rsi14 = 100 - 100 / (1 + rs);
      }
    }

    // Distance from SMA 20
    const distanceFromSma20 = sma20 !== 0 ? (close / sma20) - 1 : 0;

    features.push({
      date,
      timestamp,
      close,
      dailyReturn: returns[i],
      logReturn: logReturns[i],
      sma20,
      ema20,
      volatility20,
      momentum20,
      rsi14,
      drawdown,
      volumeZScore20,
      distanceFromSma20,
    });
  }

  return features;
}

// Compute cross-sectional factors across all assets for a given point in time
// Generates Standardized Scores (Z-scores) for each required factor
export interface FactorReport {
  timestamp: number;
  date: string;
  factors: {
    assetId: string;
    momentum: number;      // based on 20d momentum
    meanReversion: number; // based on inverse of distance from SMA_20 (high negative distance = strong reversion buy)
    volatility: number;    // inverse of 20d rolling vol (lower vol = higher factor score)
    trendStrength: number; // based on EMA_20 distance + RSI index
    liquidity: number;     // based on volume Z-Score or dollar volume
  }[];
}

export function computeCrossSectionalFactors(
  allAssetFeatures: Record<string, CalculatedFeatures[]>
): FactorReport[] {
  // Extract all unique dates
  const datesSet = new Set<string>();
  const assetIds = Object.keys(allAssetFeatures);

  assetIds.forEach(id => {
    allAssetFeatures[id].forEach(f => datesSet.add(f.date));
  });

  const sortedDates = Array.from(datesSet).sort();
  const reports: FactorReport[] = [];

  sortedDates.forEach(date => {
    const rawScores: {
      assetId: string;
      mom: number;
      rev: number;
      vol: number;
      trend: number;
      liq: number;
    }[] = [];

    let timestamp = 0;

    assetIds.forEach(id => {
      const fList = allAssetFeatures[id];
      const feat = fList.find(f => f.date === date);

      if (feat) {
        timestamp = feat.timestamp;
        rawScores.push({
          assetId: id,
          mom: feat.momentum20,
          rev: -feat.distanceFromSma20, // Negative distance means below average, positive signal for reversion
          vol: feat.volatility20 > 0 ? 1 / feat.volatility20 : 0, // Lower vol = higher score
          trend: feat.close > feat.sma20 ? (feat.close - feat.sma20) / feat.sma20 : -0.05, // simple trend strength
          liq: feat.volumeZScore20,
        });
      }
    });

    if (rawScores.length === 0) return;

    // Helper to standardise (Z-score) values
    const standardize = (vals: number[]): number[] => {
      const n = vals.length;
      if (n <= 1) return vals.map(() => 0);
      const sum = vals.reduce((a, b) => a + b, 0);
      const mean = sum / n;
      const varSum = vals.reduce((a, b) => a + Math.pow(b - mean, 2), 0);
      const std = Math.sqrt(varSum / (n - 1)) || 1.0;
      return vals.map(v => (v - mean) / std);
    };

    const assetIdsList = rawScores.map(r => r.assetId);
    const momZs = standardize(rawScores.map(r => r.mom));
    const revZs = standardize(rawScores.map(r => r.rev));
    const volZs = standardize(rawScores.map(r => r.vol));
    const trendZs = standardize(rawScores.map(r => r.trend));
    const liqZs = standardize(rawScores.map(r => r.liq));

    const factorScores = assetIdsList.map((id, index) => ({
      assetId: id,
      momentum: Number(momZs[index].toFixed(2)),
      meanReversion: Number(revZs[index].toFixed(2)),
      volatility: Number(volZs[index].toFixed(2)),
      trendStrength: Number(trendZs[index].toFixed(2)),
      liquidity: Number(liqZs[index].toFixed(2)),
    }));

    reports.push({
      timestamp,
      date,
      factors: factorScores,
    });
  });

  return reports;
}
