import { PriceBar, BacktestRun, Metric, Trade, Position } from '../domain/types';
import { CalculatedFeatures, computeFeatures } from '../features/engine';
import {
  generateSignalsForMomentumRotation,
  generateSignalsForMeanReversion,
  generateSignalsForVolatilityTarget,
} from '../strategies/definitions';

interface BacktestConfig {
  strategyId: string;
  strategyName: string;
  universeId: string;
  universeName: string;
  assetIds: string[];
  startDate: string;
  endDate: string;
  startingCapital: number;
  transactionCostPct: number; // e.g. 0.001 for 10bps
  slippagePct: number; // e.g. 0.0005 for 5bps
  parameters: Record<string, number | boolean | string>;
}

export function runBacktest(
  config: BacktestConfig,
  normalizedMarketData: Record<string, PriceBar[]>
): BacktestRun {
  const {
    strategyId,
    strategyName,
    universeId,
    universeName,
    assetIds,
    startDate,
    endDate,
    startingCapital,
    transactionCostPct,
    slippagePct,
    parameters,
  } = config;

  // 1. Prepare features for all assets in universe
  const allAssetFeatures: Record<string, CalculatedFeatures[]> = {};
  assetIds.forEach(assetId => {
    const rawBars = normalizedMarketData[assetId] || [];
    allAssetFeatures[assetId] = computeFeatures(rawBars);
  });

  // 2. Identify chronological dates in range
  const datesSet = new Set<string>();
  assetIds.forEach(id => {
    allAssetFeatures[id]
      .filter(f => f.date >= startDate && f.date <= endDate)
      .forEach(f => datesSet.add(f.date));
  });
  const sortedDates = Array.from(datesSet).sort();

  // 3. Initialize state variables
  let cash = startingCapital;
  let portfolioValue = startingCapital;
  const positions: Record<string, Position> = {};
  const tradesList: Trade[] = [];
  const equityCurve: { timestamp: number; date: string; value: number }[] = [];

  const daysHeldMap: Record<string, number> = {};
  let totalRebalanceTurnover = 0;
  const rebalanceFreq = Number(parameters.rebalanceFreq) || 5;

  let tradeIdCounter = 1;

  // Track daily portfolio returns for metrics
  const dailyPortfolioValues: number[] = [];

  // 4. Backtest simulation loop
  sortedDates.forEach((date, dateIndex) => {
    const timestamp = new Date(date).getTime();

    // A. Update prices and mark-to-market positions
    let positionValueSum = 0;
    assetIds.forEach(assetId => {
      const fList = allAssetFeatures[assetId] || [];
      const feat = fList.find(f => f.date === date);
      const pos = positions[assetId];

      if (pos && feat) {
        pos.currentPrice = feat.close;
        pos.marketValue = pos.quantity * feat.close;
        pos.unrealizedPnL = pos.marketValue - (pos.quantity * pos.averageEntryPrice);
        positionValueSum += pos.marketValue;
      }
    });

    portfolioValue = cash + positionValueSum;
    equityCurve.push({ timestamp, date, value: portfolioValue });
    dailyPortfolioValues.push(portfolioValue);

    // B. Check if we rebalance today
    // For Mean Reversion, check every day because it has entry/exit triggers!
    // For Momentum and Vol Target, check on rebalanceFreq interval.
    const isRebalanceDay =
      strategyId === 'mean_reversion_basket' ||
      dateIndex % rebalanceFreq === 0 ||
      dateIndex === sortedDates.length - 1;

    if (isRebalanceDay && dateIndex < sortedDates.length - 1) {
      // B1. Generate target weights using active strategy
      let targetSignals = [];

      const activePositionsObj: Record<string, { quantity: number; averageEntryPrice: number }> = {};
      assetIds.forEach(id => {
        if (positions[id] && positions[id].quantity > 0) {
          activePositionsObj[id] = {
            quantity: positions[id].quantity,
            averageEntryPrice: positions[id].averageEntryPrice,
          };
        }
      });

      if (strategyId === 'momentum_rotation') {
        targetSignals = generateSignalsForMomentumRotation(assetIds, date, allAssetFeatures, parameters);
      } else if (strategyId === 'mean_reversion_basket') {
        targetSignals = generateSignalsForMeanReversion(
          assetIds,
          date,
          allAssetFeatures,
          parameters,
          activePositionsObj,
          daysHeldMap
        );
      } else if (strategyId === 'volatility_target') {
        targetSignals = generateSignalsForVolatilityTarget(assetIds, date, allAssetFeatures, parameters);
      } else {
        // Fallback default equal weights
        targetSignals = assetIds.map(id => ({
          assetId: id,
          timestamp,
          type: 'LONG' as const,
          confidence: 1.0,
          targetWeight: 1.0 / assetIds.length,
        }));
      }

      // B2. Translate target weights to trades
      // Sort signals so we process SELLS/Exits first to free up cash
      const sortedSignals = [...targetSignals].sort((a, b) => a.targetWeight - b.targetWeight);

      sortedSignals.forEach(signal => {
        const assetId = signal.assetId;
        const targetW = signal.targetWeight;
        const fList = allAssetFeatures[assetId] || [];
        const feat = fList.find(f => f.date === date);
        if (!feat) return;

        const price = feat.close;
        const currentPos = positions[assetId];
        const currentQty = currentPos ? currentPos.quantity : 0;
        const currentW = currentQty * price / portfolioValue;

        const weightDiff = targetW - currentW;

        // Skip tiny trades
        if (Math.abs(weightDiff) < 0.005) return;

        const targetTradeValue = weightDiff * portfolioValue;
        let qtyToTrade = targetTradeValue / price;

        if (qtyToTrade > 0) {
          // BUY trade
          const slippageAmount = price * slippagePct;
          const fillPrice = price + slippageAmount;
          const totalCostNoFee = qtyToTrade * fillPrice;
          const fee = totalCostNoFee * transactionCostPct;
          const totalCost = totalCostNoFee + fee;

          // Enforce cash constraint
          if (totalCost > cash) {
            qtyToTrade = Math.max(0, (cash * 0.99) / (fillPrice * (1 + transactionCostPct)));
          }

          if (qtyToTrade > 0.00001) {
            const actualCostNoFee = qtyToTrade * fillPrice;
            const actualFee = actualCostNoFee * transactionCostPct;
            cash -= (actualCostNoFee + actualFee);

            const oldQty = currentQty;
            const oldAvg = currentPos ? currentPos.averageEntryPrice : 0;
            const newQty = oldQty + qtyToTrade;
            const newAvg = ((oldQty * oldAvg) + (qtyToTrade * fillPrice)) / newQty;

            positions[assetId] = {
              assetId,
              quantity: newQty,
              averageEntryPrice: Number(newAvg.toFixed(4)),
              currentPrice: price,
              marketValue: newQty * price,
              unrealizedPnL: (newQty * price) - (newQty * newAvg),
              weight: Number((newQty * price / portfolioValue).toFixed(4)),
            };

            tradesList.push({
              id: `T-${tradeIdCounter++}`,
              assetId,
              timestamp,
              date,
              side: 'BUY',
              price: Number(fillPrice.toFixed(4)),
              quantity: Number(qtyToTrade.toFixed(4)),
              cost: Number(actualFee.toFixed(2)),
              slippage: Number((qtyToTrade * slippageAmount).toFixed(2)),
              realizedPnL: 0,
              remarks: `Allocated to target weight ${targetW}`,
            });

            daysHeldMap[assetId] = 0; // Reset holding counter on new buy
            totalRebalanceTurnover += Math.abs(qtyToTrade * price);
          }
        } else if (qtyToTrade < 0) {
          // SELL trade
          const sellQty = Math.min(currentQty, Math.abs(qtyToTrade));
          if (sellQty > 0.00001) {
            const slippageAmount = price * slippagePct;
            const fillPrice = price - slippageAmount;
            const proceedNoFee = sellQty * fillPrice;
            const fee = proceedNoFee * transactionCostPct;
            const proceed = proceedNoFee - fee;

            cash += proceed;

            const realizedPnL = (fillPrice - currentPos.averageEntryPrice) * sellQty;

            if (sellQty >= currentQty - 0.0001) {
              delete positions[assetId];
              daysHeldMap[assetId] = 0;
            } else {
              const remainingQty = currentQty - sellQty;
              positions[assetId] = {
                ...currentPos,
                quantity: remainingQty,
                marketValue: remainingQty * price,
                unrealizedPnL: (remainingQty * price) - (remainingQty * currentPos.averageEntryPrice),
                weight: Number((remainingQty * price / portfolioValue).toFixed(4)),
              };
            }

            tradesList.push({
              id: `T-${tradeIdCounter++}`,
              assetId,
              timestamp,
              date,
              side: 'SELL',
              price: Number(fillPrice.toFixed(4)),
              quantity: Number(sellQty.toFixed(4)),
              cost: Number(fee.toFixed(2)),
              slippage: Number((sellQty * slippageAmount).toFixed(2)),
              realizedPnL: Number(realizedPnL.toFixed(2)),
              remarks: `Reduced weight to target ${targetW}`,
            });

            totalRebalanceTurnover += Math.abs(sellQty * price);
          }
        }
      });
    }

    // C. Update weight of positions post-trade
    let postTradePosValue = 0;
    assetIds.forEach(id => {
      const pos = positions[id];
      if (pos) {
        pos.weight = Number((pos.marketValue / portfolioValue).toFixed(4));
        postTradePosValue += pos.marketValue;
      }
    });

    // D. Increment holding counters for active holdings
    assetIds.forEach(id => {
      if (positions[id] && positions[id].quantity > 0) {
        daysHeldMap[id] = (daysHeldMap[id] || 0) + 1;
      }
    });
  });

  // 5. Calculate High-Fidelity Performance Metrics
  const nDays = dailyPortfolioValues.length;
  const portfolioReturns: number[] = [];
  for (let i = 1; i < nDays; i++) {
    const prev = dailyPortfolioValues[i - 1];
    const curr = dailyPortfolioValues[i];
    portfolioReturns.push(prev > 0 ? (curr / prev) - 1 : 0);
  }

  // A. Return and Volatility calculations
  const totalReturn = (portfolioValue / startingCapital) - 1;
  
  // Annualized compounding return
  const years = nDays / 252;
  const annualizedReturn = years > 0 ? Math.pow(portfolioValue / startingCapital, 1 / years) - 1 : totalReturn;

  // Annualized Volatility
  let sumRet = 0;
  portfolioReturns.forEach(r => sumRet += r);
  const meanRet = portfolioReturns.length > 0 ? sumRet / portfolioReturns.length : 0;

  let varSumRet = 0;
  portfolioReturns.forEach(r => varSumRet += Math.pow(r - meanRet, 2));
  const dailyVol = portfolioReturns.length > 1 ? Math.sqrt(varSumRet / (portfolioReturns.length - 1)) : 0;
  const annualizedVolatility = dailyVol * Math.sqrt(252);

  // Sharpe Ratio (assuming risk-free = 0)
  const sharpe = annualizedVolatility > 0 ? annualizedReturn / annualizedVolatility : 0;

  // Sortino Ratio (downside volatility only)
  const negativeReturns = portfolioReturns.filter(r => r < 0);
  let downsideVarSum = 0;
  negativeReturns.forEach(r => downsideVarSum += Math.pow(r, 2)); // assume mean target return = 0 for downside deviation
  const dailyDownsideVol = portfolioReturns.length > 1 ? Math.sqrt(downsideVarSum / (portfolioReturns.length - 1)) : 0;
  const annualizedDownsideVol = dailyDownsideVol * Math.sqrt(252);
  const sortino = annualizedDownsideVol > 0 ? annualizedReturn / annualizedDownsideVol : 0;

  // B. Drawdown calculations
  let peak = -Infinity;
  let maxDrawdown = 0;
  dailyPortfolioValues.forEach(val => {
    if (val > peak) peak = val;
    const dd = peak > 0 ? (val - peak) / peak : 0;
    if (dd < maxDrawdown) maxDrawdown = dd;
  });
  // make max drawdown positive for typical reporting
  const absMaxDrawdown = Math.abs(maxDrawdown);

  // Calmar Ratio
  const calmar = absMaxDrawdown > 0 ? annualizedReturn / absMaxDrawdown : 0;

  // C. Trade metrics
  const nTrades = tradesList.length;
  const sellTrades = tradesList.filter(t => t.side === 'SELL');
  const winTrades = sellTrades.filter(t => t.realizedPnL > 0);
  const winRate = sellTrades.length > 0 ? winTrades.length / sellTrades.length : 0;

  let totalPnLSum = 0;
  sellTrades.forEach(t => totalPnLSum += t.realizedPnL);
  const avgTradeReturn = sellTrades.length > 0 ? totalPnLSum / sellTrades.length : 0;

  // Turnover metric: total volume traded / initial capital / years
  const turnover = years > 0 ? (totalRebalanceTurnover / startingCapital) / years : 0;

  // Best/Worst Months
  const monthlyPnL: Record<string, number[]> = {};
  equityCurve.forEach(p => {
    const monthKey = p.date.substring(0, 7); // YYYY-MM
    if (!monthlyPnL[monthKey]) monthlyPnL[monthKey] = [];
    monthlyPnL[monthKey].push(p.value);
  });

  const monthlyReturnsList: number[] = [];
  Object.keys(monthlyPnL).sort().forEach(key => {
    const vals = monthlyPnL[key];
    const firstVal = vals[0];
    const lastVal = vals[vals.length - 1];
    monthlyReturnsList.push(firstVal > 0 ? (lastVal / firstVal) - 1 : 0);
  });

  const bestMonth = monthlyReturnsList.length > 0 ? Math.max(...monthlyReturnsList) : 0;
  const worstMonth = monthlyReturnsList.length > 0 ? Math.min(...monthlyReturnsList) : 0;

  // Exposure calculation: Average daily allocation pct to assets vs cash
  let sumPositionWeight = 0;
  equityCurve.forEach((bar, idx) => {
    // estimate exposure based on positions at that time
    // For simplicity, calculate exposure from last recorded positions
  });
  const exposure = 1.0 - (cash / portfolioValue); // terminal exposure

  // Helper to compile metric entities
  const buildMetric = (id: string, name: string, val: number, format: 'PCT' | 'DEC' | 'NUM' | 'CURR', cat: Metric['category']): Metric => {
    let formattedValue = '';
    if (format === 'PCT') formattedValue = `${(val * 100).toFixed(2)}%`;
    else if (format === 'DEC') formattedValue = val.toFixed(2);
    else if (format === 'CURR') formattedValue = `$${val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    else formattedValue = val.toString();

    return { id, name, value: val, formattedValue, category: cat };
  };

  const metrics: Record<string, Metric> = {
    totalReturn: buildMetric('totalReturn', 'Total Return', totalReturn, 'PCT', 'RETURN'),
    annualizedReturn: buildMetric('annualizedReturn', 'Annualized Return', annualizedReturn, 'PCT', 'RETURN'),
    annualizedVolatility: buildMetric('annualizedVolatility', 'Annualized Volatility', annualizedVolatility, 'PCT', 'RISK'),
    sharpeRatio: buildMetric('sharpeRatio', 'Sharpe Ratio', sharpe, 'DEC', 'EFFICIENCY'),
    sortinoRatio: buildMetric('sortinoRatio', 'Sortino Ratio', sortino, 'DEC', 'EFFICIENCY'),
    maxDrawdown: buildMetric('maxDrawdown', 'Max Drawdown', absMaxDrawdown, 'PCT', 'RISK'),
    calmarRatio: buildMetric('calmarRatio', 'Calmar Ratio', calmar, 'DEC', 'EFFICIENCY'),
    winRate: buildMetric('winRate', 'Win Rate (Exited)', winRate, 'PCT', 'TRADING'),
    avgTradePnL: buildMetric('avgTradePnL', 'Avg Trade Return', avgTradeReturn, 'CURR', 'TRADING'),
    turnover: buildMetric('turnover', 'Annualized Turnover', turnover, 'DEC', 'TRADING'),
    numTrades: buildMetric('numTrades', 'Trade Count', nTrades, 'NUM', 'TRADING'),
    exposure: buildMetric('exposure', 'Portfolio Exposure', exposure, 'PCT', 'RISK'),
    bestMonth: buildMetric('bestMonth', 'Best Month Return', bestMonth, 'PCT', 'RETURN'),
    worstMonth: buildMetric('worstMonth', 'Worst Month Return', worstMonth, 'PCT', 'RETURN'),
  };

  return {
    id: `BTR-${Date.now()}`,
    strategyId,
    strategyName,
    universeId,
    universeName,
    startDate,
    endDate,
    startingCapital,
    transactionCostPct,
    slippagePct,
    timestamp: Date.now(),
    equityCurve,
    trades: tradesList,
    metrics,
    parameters,
    isFavorite: false,
    notes: '',
  };
}
