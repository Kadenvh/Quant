import { Strategy, Signal, SignalType } from '../domain/types';
import { CalculatedFeatures } from '../features/engine';

export const STRATEGIES: Strategy[] = [
  {
    id: 'momentum_rotation',
    name: 'Momentum Rotation',
    description: 'Ranks assets in the active universe by their momentum score over a lookback window, holding the top N momentum performers. Includes a volatility gate to protect against regime breakdowns.',
    activeVersion: '1.0.0',
    versions: {
      '1.0.0': {
        version: '1.0.0',
        createdAt: '2024-07-01T00:00:00Z',
        parameters: {
          lookback: 20,
          nAssets: 2,
          rebalanceFreq: 5, // 5 trading days (weekly)
          volFilterOn: 1, // 1 = true, 0 = false
          volThreshold: 0.40, // 40% annualized vol limit
          maxWeight: 0.5,
        }
      }
    },
    parameters: {
      lookback: 20,
      nAssets: 2,
      rebalanceFreq: 5,
      volFilterOn: 1,
      volThreshold: 0.40,
      maxWeight: 0.5,
    }
  },
  {
    id: 'mean_reversion_basket',
    name: 'Mean Reversion Basket',
    description: 'Scans the universe for assets trading below their rolling moving average by a critical entry threshold. Dynamically exits the trade once prices mean-revert to the target threshold or a max holding period is exceeded.',
    activeVersion: '1.0.0',
    versions: {
      '1.0.0': {
        version: '1.0.0',
        createdAt: '2024-07-01T00:00:00Z',
        parameters: {
          maWindow: 20,
          entryThreshold: -0.04, // 4% below SMA
          exitThreshold: 0.01,  // 1% above SMA
          maxHoldingPeriod: 15, // 15 days
          maxWeight: 0.4,
        }
      }
    },
    parameters: {
      maWindow: 20,
      entryThreshold: -0.04,
      exitThreshold: 0.01,
      maxHoldingPeriod: 15,
      maxWeight: 0.4,
    }
  },
  {
    id: 'volatility_target',
    name: 'Volatility Target Strategy',
    description: 'Constructs an inverse-volatility weighted portfolio to balance risk across assets, then scales overall leverage dynamically to match a specified target annualized portfolio volatility.',
    activeVersion: '1.0.0',
    versions: {
      '1.0.0': {
        version: '1.0.0',
        createdAt: '2024-07-01T00:00:00Z',
        parameters: {
          volLookback: 20,
          targetVol: 0.12, // 12% target annualized volatility
          rebalanceFreq: 5, // weekly rebalance
          maxLeverage: 1.2, // maximum 1.2x leverage
          maxWeight: 0.5,
        }
      }
    },
    parameters: {
      volLookback: 20,
      targetVol: 0.12,
      rebalanceFreq: 5,
      maxLeverage: 1.2,
      maxWeight: 0.5,
    }
  }
];

export interface StrategySignalGenerationInput {
  assetId: string;
  date: string;
  features: CalculatedFeatures[];
  currentWeights: Record<string, number>;
  daysHeld: Record<string, number>;
}

// Compute the target signal & weight for a single asset or across the active universe on a rebalance day
export function generateSignalsForMomentumRotation(
  universeAssetIds: string[],
  date: string,
  allAssetFeatures: Record<string, CalculatedFeatures[]>,
  parameters: Record<string, number | boolean | string>
): Signal[] {
  const lookback = Number(parameters.lookback) || 20;
  const nAssets = Number(parameters.nAssets) || 2;
  const volFilterOn = parameters.volFilterOn === 1 || parameters.volFilterOn === true;
  const volThreshold = Number(parameters.volThreshold) || 0.40;
  const maxWeight = Number(parameters.maxWeight) || 0.5;

  // Retrieve momentum score & volatility for each asset on this specific date
  const assetPerformances: { assetId: string; momentum: number; vol: number; isEligible: boolean }[] = [];

  universeAssetIds.forEach(assetId => {
    const list = allAssetFeatures[assetId] || [];
    const idx = list.findIndex(f => f.date === date);
    if (idx === -1) return;

    const currentFeat = list[idx];
    const momentum = currentFeat.momentum20;
    const vol = currentFeat.volatility20;

    let isEligible = true;
    if (volFilterOn && vol > volThreshold) {
      isEligible = false;
    }

    assetPerformances.push({
      assetId,
      momentum,
      vol,
      isEligible,
    });
  });

  // Sort eligible assets by momentum descending
  const eligibleSorted = assetPerformances
    .filter(a => a.isEligible)
    .sort((a, b) => b.momentum - a.momentum);

  const selectedAssetIds = eligibleSorted.slice(0, nAssets).map(a => a.assetId);

  // Construct target signals
  const targetSignals: Signal[] = universeAssetIds.map(assetId => {
    const isSelected = selectedAssetIds.includes(assetId);
    let targetWeight = 0;

    if (isSelected) {
      // Allocate equally among selected top performers, constrained by maxWeight
      const rawWeight = 1.0 / selectedAssetIds.length;
      targetWeight = Math.min(rawWeight, maxWeight);
    }

    const perf = assetPerformances.find(a => a.assetId === assetId);
    const confidence = perf ? Math.max(0, Math.min(1.0, (perf.momentum + 0.2) / 0.4)) : 0.5;

    return {
      assetId,
      timestamp: new Date(date).getTime(),
      type: targetWeight > 0 ? 'LONG' : 'FLAT',
      confidence,
      targetWeight,
    };
  });

  return targetSignals;
}

export function generateSignalsForMeanReversion(
  universeAssetIds: string[],
  date: string,
  allAssetFeatures: Record<string, CalculatedFeatures[]>,
  parameters: Record<string, number | boolean | string>,
  activePositions: Record<string, { quantity: number; averageEntryPrice: number }>,
  daysHeldMap: Record<string, number>
): Signal[] {
  const entryThreshold = Number(parameters.entryThreshold) || -0.04;
  const exitThreshold = Number(parameters.exitThreshold) || 0.01;
  const maxHoldingPeriod = Number(parameters.maxHoldingPeriod) || 15;
  const maxWeight = Number(parameters.maxWeight) || 0.4;

  const targetSignals: Signal[] = universeAssetIds.map(assetId => {
    const list = allAssetFeatures[assetId] || [];
    const idx = list.findIndex(f => f.date === date);
    if (idx === -1) {
      return { assetId, timestamp: new Date(date).getTime(), type: 'FLAT', confidence: 0, targetWeight: 0 };
    }

    const currentFeat = list[idx];
    const dist = currentFeat.distanceFromSma20; // current close / SMA_20 - 1
    const isHolding = activePositions[assetId] && activePositions[assetId].quantity > 0;
    const daysHeld = daysHeldMap[assetId] || 0;

    let type: SignalType = 'FLAT';
    let targetWeight = 0;
    let confidence = Math.max(0, Math.min(1.0, -dist / 0.10)); // Higher signal the lower the price below moving average

    if (isHolding) {
      // Exit conditions: Price mean-reverts above target threshold OR max holding period reached
      const shouldExit = dist >= exitThreshold || daysHeld >= maxHoldingPeriod;
      if (shouldExit) {
        type = 'FLAT';
        targetWeight = 0;
        confidence = 0;
      } else {
        // Keep holding current weight
        type = 'LONG';
        targetWeight = maxWeight;
      }
    } else {
      // Entry condition: price drops below SMA by threshold
      const shouldEnter = dist <= entryThreshold;
      if (shouldEnter) {
        type = 'LONG';
        targetWeight = maxWeight;
      } else {
        type = 'FLAT';
        targetWeight = 0;
        confidence = 0;
      }
    }

    return {
      assetId,
      timestamp: currentFeat.timestamp,
      type,
      confidence,
      targetWeight,
    };
  });

  return targetSignals;
}

export function generateSignalsForVolatilityTarget(
  universeAssetIds: string[],
  date: string,
  allAssetFeatures: Record<string, CalculatedFeatures[]>,
  parameters: Record<string, number | boolean | string>
): Signal[] {
  const targetVol = Number(parameters.targetVol) || 0.12;
  const maxLeverage = Number(parameters.maxLeverage) || 1.2;
  const maxWeight = Number(parameters.maxWeight) || 0.5;

  const vols: Record<string, number> = {};
  let inverseVolSum = 0;

  universeAssetIds.forEach(assetId => {
    const list = allAssetFeatures[assetId] || [];
    const idx = list.findIndex(f => f.date === date);
    if (idx === -1) return;

    const currentFeat = list[idx];
    const vol = Math.max(0.02, currentFeat.volatility20); // enforce min vol to prevent division by zero
    vols[assetId] = vol;
    inverseVolSum += 1.0 / vol;
  });

  // Calculate inverse volatility weights
  const rawWeights: Record<string, number> = {};
  universeAssetIds.forEach(assetId => {
    const vol = vols[assetId];
    if (vol && inverseVolSum > 0) {
      rawWeights[assetId] = (1.0 / vol) / inverseVolSum;
    } else {
      rawWeights[assetId] = 0;
    }
  });

  // Volatility scaling: Estimate portfolio volatility (simplified as weighted average vol * correlation factor)
  // Standard correlation diversification factor approx 0.70
  let portfolioVolEstimate = 0;
  universeAssetIds.forEach(assetId => {
    const w = rawWeights[assetId] || 0;
    const vol = vols[assetId] || 0.20;
    portfolioVolEstimate += w * vol;
  });
  portfolioVolEstimate = portfolioVolEstimate * 0.70; // assume historical correlation reduction

  // Calculate leverage to hit target volatility
  const volLeverage = portfolioVolEstimate > 0 ? targetVol / portfolioVolEstimate : 1.0;
  const appliedLeverage = Math.min(volLeverage, maxLeverage);

  // Distribute weights scaled by leverage, and capped by maxWeight
  const targetSignals: Signal[] = universeAssetIds.map(assetId => {
    const rawW = rawWeights[assetId] || 0;
    let targetWeight = rawW * appliedLeverage;
    targetWeight = Math.min(targetWeight, maxWeight);

    return {
      assetId,
      timestamp: new Date(date).getTime(),
      type: targetWeight > 0.02 ? 'LONG' : 'FLAT',
      confidence: 0.8,
      targetWeight: Number(targetWeight.toFixed(4)),
    };
  });

  return targetSignals;
}
