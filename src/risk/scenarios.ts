import { Position, RiskReport, Scenario, Asset } from '../domain/types';
import { CalculatedFeatures, computeFeatures } from '../features/engine';
import { PriceBar } from '../domain/types';

export const RISK_SCENARIOS: Scenario[] = [
  {
    id: 'equity_crash',
    name: 'Black Monday Redux (Equity Crash)',
    description: 'A systemic liquidity crisis triggering a -20% drop in S&P 500 (SPY), -25% in QQQ, mega-cap tech drop, and a flight-to-safety crypto liquidation of -30%.',
    assetReturns: {
      'SPY': -0.20,
      'QQQ': -0.25,
      'AAPL': -0.22,
      'MSFT': -0.18,
      'NVDA': -0.35,
      'BTC-USD': -0.30,
      'ETH-USD': -0.38,
    }
  },
  {
    id: 'crypto_meltdown',
    name: 'Crypto Winters Freeze (Crypto Meltdown)',
    description: 'Systemic stablecoin failure or regulatory ban. Bitcoin crashes -50%, Ethereum drops -60%, with marginal spillover to equities (QQQ -5%, SPY -3%).',
    assetReturns: {
      'SPY': -0.03,
      'QQQ': -0.05,
      'AAPL': -0.04,
      'MSFT': -0.03,
      'NVDA': -0.08,
      'BTC-USD': -0.50,
      'ETH-USD': -0.60,
    }
  },
  {
    id: 'vol_spike',
    name: 'VIX Volatility Super-Spike',
    description: 'Volatility doubles across all risk asset classes. Equities drop -8%, cryptocurrencies contract -15% as high-leverage portfolios are unwound.',
    assetReturns: {
      'SPY': -0.08,
      'QQQ': -0.10,
      'AAPL': -0.09,
      'MSFT': -0.07,
      'NVDA': -0.15,
      'BTC-USD': -0.15,
      'ETH-USD': -0.22,
    }
  },
  {
    id: 'liquidity_shock',
    name: 'Global Liquidity Evaporation',
    description: 'A sudden widening of trading spreads and drying up of credit. All liquid equities sink -12%, cryptocurrencies drop -20%, cash is the only refuge.',
    assetReturns: {
      'SPY': -0.12,
      'QQQ': -0.15,
      'AAPL': -0.12,
      'MSFT': -0.10,
      'NVDA': -0.20,
      'BTC-USD': -0.20,
      'ETH-USD': -0.28,
    }
  },
  {
    id: 'rate_shock',
    name: 'Hawk-Surprise Interest Rate Spike',
    description: 'Federal Reserve announces unexpected 100bps rate hike. Long-duration high-beta tech suffers heavily: NVDA -18%, MSFT/AAPL -10%, SPY -5%, Crypto -12%.',
    assetReturns: {
      'SPY': -0.05,
      'QQQ': -0.09,
      'AAPL': -0.10,
      'MSFT': -0.11,
      'NVDA': -0.18,
      'BTC-USD': -0.12,
      'ETH-USD': -0.15,
    }
  },
  {
    id: 'single_asset_gap',
    name: 'Mega-Cap Earnings Collapse',
    description: 'A major structural accounting or product failure in the biggest holding, gapping it down -25% overnight, with mild industry contagion.',
    assetReturns: {
      'SPY': -0.02,
      'QQQ': -0.04,
      'AAPL': -0.25, // Assuming Apple/NVIDIA is a top holding
      'MSFT': -0.05,
      'NVDA': -0.10,
      'BTC-USD': 0.0,
      'ETH-USD': 0.0,
    }
  },
  {
    id: 'corr_breakdown',
    name: 'Systemic Correlation Breakdown',
    description: 'Historical hedges fail as traditional correlations flip. Equities sink -15% while crypto jumps +10% as alternative storage of value, or vice-versa.',
    assetReturns: {
      'SPY': -0.15,
      'QQQ': -0.18,
      'AAPL': -0.14,
      'MSFT': -0.12,
      'NVDA': -0.22,
      'BTC-USD': 0.15,
      'ETH-USD': 0.12,
    }
  }
];

// Calculate full risk analytics for the current active positions and historical returns
export function calculateRiskReport(
  positions: Record<string, Position>,
  cash: number,
  normalizedMarketData: Record<string, PriceBar[]>,
  scenarios: Scenario[] = RISK_SCENARIOS
): RiskReport {
  const assetIds = Object.keys(normalizedMarketData);
  const portfolioValue = cash + Object.values(positions).reduce((sum, p) => sum + p.marketValue, 0);

  // 1. Calculate weights of each position
  const weights: Record<string, number> = {};
  Object.keys(positions).forEach(id => {
    weights[id] = portfolioValue > 0 ? positions[id].marketValue / portfolioValue : 0;
  });

  // Calculate cash weight
  const cashWeight = portfolioValue > 0 ? cash / portfolioValue : 1.0;

  // 2. Extract daily returns for all assets to compute correlations and covariance
  const dailyReturns: Record<string, number[]> = {};
  const datesSet = new Set<string>();

  assetIds.forEach(id => {
    const bars = normalizedMarketData[id] || [];
    const returns: number[] = [];
    for (let i = 1; i < bars.length; i++) {
      returns.push(bars[i - 1].close > 0 ? (bars[i].close / bars[i - 1].close) - 1 : 0);
    }
    dailyReturns[id] = returns;
  });

  // Align length of return series
  const minLength = Math.min(...Object.values(dailyReturns).map(r => r.length));
  const alignedReturns: Record<string, number[]> = {};
  assetIds.forEach(id => {
    alignedReturns[id] = (dailyReturns[id] || []).slice(0, minLength);
  });

  // 3. Compute correlation matrix and asset volatilities
  const correlations: Record<string, Record<string, number>> = {};
  const volatilities: Record<string, number> = {};

  assetIds.forEach(id1 => {
    correlations[id1] = {};
    const r1 = alignedReturns[id1] || [];
    const mean1 = r1.reduce((a, b) => a + b, 0) / minLength;
    const dev1 = r1.map(v => v - mean1);
    const var1 = dev1.reduce((a, b) => a + b * b, 0);
    const std1 = Math.sqrt(var1 / (minLength - 1));
    
    volatilities[id1] = std1; // daily vol

    assetIds.forEach(id2 => {
      const r2 = alignedReturns[id2] || [];
      const mean2 = r2.reduce((a, b) => a + b, 0) / minLength;
      const dev2 = r2.map(v => v - mean2);
      
      let cov = 0;
      for (let i = 0; i < minLength; i++) {
        cov += dev1[i] * dev2[i];
      }
      cov = cov / (minLength - 1);

      const std2 = Math.sqrt(dev2.reduce((a, b) => a + b * b, 0) / (minLength - 1));
      const corr = std1 * std2 > 0 ? cov / (std1 * std2) : 0;
      correlations[id1][id2] = Number(corr.toFixed(4));
    });
  });

  // 4. Compute portfolio volatility using weights and covariance
  let portfolioVariance = 0;
  const activeHoldingIds = Object.keys(positions);

  activeHoldingIds.forEach(id1 => {
    const w1 = weights[id1] || 0;
    const vol1 = volatilities[id1] || 0;

    activeHoldingIds.forEach(id2 => {
      const w2 = weights[id2] || 0;
      const vol2 = volatilities[id2] || 0;
      const corr = correlations[id1]?.[id2] ?? 0;
      
      portfolioVariance += w1 * w2 * vol1 * vol2 * corr;
    });
  });

  const portfolioDailyVol = Math.sqrt(portfolioVariance);
  const annualizedVol = portfolioDailyVol * Math.sqrt(252);

  // 5. Value at Risk (VaR) 95% 1-day parametric approximation
  // Under normality, 95% confidence level corresponds to Z = 1.645
  const valueAtRiskPct = portfolioDailyVol * 1.645;
  const valueAtRisk = portfolioValue * valueAtRiskPct;

  // 6. Conditional Value at Risk (CVaR) 95% approximation
  // For a normal distribution, CVaR can be approximated as:
  // CVaR_alpha = mean_return - dailyVol * (exp(-Z^2/2) / (sqrt(2*pi) * (1 - alpha)))
  const alpha = 0.95;
  const z = 1.645;
  const normalPDF = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
  const cVaRPct = portfolioDailyVol * (normalPDF / (1 - alpha));
  const conditionalValueAtRisk = portfolioValue * cVaRPct;

  // 7. Concentration and Risk Contribution
  // Marginal Risk Contribution (MRC) of asset i = (Covariance(i, Portfolio)) / portfolioDailyVol
  // Risk Contribution of asset i = Weight_i * MRC_i
  const concentrationRisk = activeHoldingIds.map(id => {
    const w = weights[id] || 0;
    
    // Covariance of asset i with portfolio
    let covWithPortfolio = 0;
    activeHoldingIds.forEach(idOther => {
      const wOther = weights[idOther] || 0;
      const volSelf = volatilities[id] || 0;
      const volOther = volatilities[idOther] || 0;
      const corr = correlations[id]?.[idOther] ?? 0;
      covWithPortfolio += wOther * volSelf * volOther * corr;
    });

    const marginalContribution = portfolioDailyVol > 0 ? covWithPortfolio / portfolioDailyVol : 0;
    const contributionValue = w * marginalContribution;
    const contributionPct = portfolioDailyVol > 0 ? contributionValue / portfolioDailyVol : 0;

    return {
      assetId: id,
      weight: w,
      contribution: Number(contributionPct.toFixed(4)),
    };
  });

  // 8. Beta vs Benchmark (SPY is our core index benchmark)
  let betaVsBenchmark = 0.0;
  if (positions['SPY'] !== undefined) {
    betaVsBenchmark = 1.0; // portfolio holds SPY only
  }
  // Compute true Beta vs SPY
  const benchmarkReturns = alignedReturns['SPY'] || [];
  if (benchmarkReturns.length > 0) {
    const spyMean = benchmarkReturns.reduce((a, b) => a + b, 0) / minLength;
    const spyVar = benchmarkReturns.reduce((sum, r) => sum + Math.pow(r - spyMean, 2), 0) / (minLength - 1);

    if (spyVar > 0) {
      // Portfolio daily returns
      const portfolioDailyReturns: number[] = [];
      for (let day = 0; day < minLength; day++) {
        let pReturn = 0;
        activeHoldingIds.forEach(id => {
          const w = weights[id] || 0;
          const rList = alignedReturns[id] || [];
          pReturn += w * (rList[day] || 0);
        });
        portfolioDailyReturns.push(pReturn);
      }

      const pMean = portfolioDailyReturns.reduce((a, b) => a + b, 0) / minLength;
      
      let covPSpy = 0;
      for (let day = 0; day < minLength; day++) {
        covPSpy += (portfolioDailyReturns[day] - pMean) * (benchmarkReturns[day] - spyMean);
      }
      covPSpy = covPSpy / (minLength - 1);

      betaVsBenchmark = covPSpy / spyVar;
    }
  }

  // 9. Stress Scenario Impacts
  const stressTestResults = scenarios.map(scenario => {
    let expectedLossPct = 0;

    activeHoldingIds.forEach(id => {
      const w = weights[id] || 0;
      const scReturn = scenario.assetReturns[id] ?? 0;
      expectedLossPct += w * scReturn;
    });

    const estimatedLossValue = portfolioValue * expectedLossPct;

    return {
      scenarioId: scenario.id,
      name: scenario.name,
      expectedLossPct: Number(expectedLossPct.toFixed(4)),
      estimatedLossValue: Number(estimatedLossValue.toFixed(2)),
    };
  });

  // Default Max Drawdown is calculated as rolling vol * 3 for current snapshot proxy
  const estimatedMaxDrawdown = annualizedVol * 1.5;

  return {
    id: `RR-${Date.now()}`,
    timestamp: Date.now(),
    portfolioValue,
    valueAtRisk: Number(valueAtRisk.toFixed(2)),
    conditionalValueAtRisk: Number(conditionalValueAtRisk.toFixed(2)),
    volatility: Number(annualizedVol.toFixed(4)),
    maxDrawdown: Number(estimatedMaxDrawdown.toFixed(4)),
    concentrationRisk,
    correlations,
    betaVsBenchmark: Number(betaVsBenchmark.toFixed(2)),
    stressTestResults,
  };
}
