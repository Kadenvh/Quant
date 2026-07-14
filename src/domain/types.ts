export interface Asset {
  id: string; // e.g. "SPY"
  name: string; // e.g. "SPDR S&P 500 ETF Trust"
  type: 'EQUITY' | 'CRYPTO';
  exchange: string;
  currency: string;
  tickSize: number;
}

export interface Universe {
  id: string;
  name: string;
  description: string;
  assetIds: string[];
  isCustom: boolean;
  createdAt: string;
}

export interface PriceBar {
  assetId: string;
  timestamp: number; // UNIX epoch timestamp (ms)
  date: string; // YYYY-MM-DD
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface CorporateAction {
  id: string;
  assetId: string;
  timestamp: number;
  type: 'SPLIT' | 'DIVIDEND';
  value: number; // ratio for split, amount for dividend
}

export type DataSource = 'SYNTHETIC_GENERATOR' | 'YAHOO_FINANCE' | 'BINANCE';

export interface DataQualityReport {
  assetId: string;
  totalBars: number;
  missingBarsCount: number;
  duplicateBarsCount: number;
  negativeVolumeCount: number;
  outliersCount: number;
  status: 'PRISTINE' | 'ADJUSTED' | 'WARNING' | 'FAILED';
  issues: string[];
}

export interface Feature {
  id: string; // e.g. "SMA_20", "RSI_14"
  name: string;
  assetId: string;
  timestamp: number;
  value: number;
}

export interface Factor {
  id: string; // e.g. "MOMENTUM_FACTOR"
  name: string;
  description: string;
  scores: Record<string, number>; // assetId -> standard score
  timestamp: number;
}

export type SignalType = 'LONG' | 'SHORT' | 'FLAT';

export interface Signal {
  assetId: string;
  timestamp: number;
  type: SignalType;
  confidence: number; // 0.0 to 1.0
  targetWeight: number; // -1.0 to 1.0
}

export interface StrategyVersion {
  version: string;
  createdAt: string;
  parameters: Record<string, number | boolean | string>;
}

export interface Strategy {
  id: string;
  name: string;
  description: string;
  activeVersion: string;
  versions: Record<string, StrategyVersion>;
  parameters: Record<string, number | boolean | string>;
}

export interface Trade {
  id: string;
  assetId: string;
  timestamp: number;
  date: string;
  side: 'BUY' | 'SELL';
  price: number;
  quantity: number;
  cost: number;
  slippage: number;
  realizedPnL: number;
  remarks?: string;
}

export interface Position {
  assetId: string;
  quantity: number;
  averageEntryPrice: number;
  currentPrice: number;
  marketValue: number;
  unrealizedPnL: number;
  weight: number;
}

export interface Portfolio {
  timestamp: number;
  date: string;
  cash: number;
  totalValue: number;
  positions: Record<string, Position>;
}

export interface Metric {
  id: string;
  name: string;
  value: number;
  formattedValue: string;
  category: 'RETURN' | 'RISK' | 'TRADING' | 'EFFICIENCY';
}

export interface BacktestRun {
  id: string;
  strategyId: string;
  strategyName: string;
  universeId: string;
  universeName: string;
  startDate: string;
  endDate: string;
  startingCapital: number;
  transactionCostPct: number;
  slippagePct: number;
  timestamp: number;
  equityCurve: { timestamp: number; date: string; value: number }[];
  trades: Trade[];
  metrics: Record<string, Metric>;
  parameters: Record<string, number | boolean | string>;
  isFavorite: boolean;
  notes: string;
}

export interface Order {
  id: string;
  assetId: string;
  timestamp: number;
  date: string;
  type: 'MARKET' | 'LIMIT' | 'STOP' | 'TARGET_WEIGHT';
  side: 'BUY' | 'SELL';
  quantity: number;
  limitPrice?: number;
  stopPrice?: number;
  targetWeight?: number;
  status: 'PENDING' | 'FILLED' | 'REJECTED' | 'CANCELLED';
}

export interface ExecutionFill {
  orderId: string;
  timestamp: number;
  price: number;
  quantity: number;
  slippage: number;
  commission: number;
}

export interface Scenario {
  id: string;
  name: string;
  description: string;
  assetReturns: Record<string, number>; // assetId -> return
}

export interface RiskReport {
  id: string;
  timestamp: number;
  portfolioValue: number;
  valueAtRisk: number; // 95% 1-day VaR
  conditionalValueAtRisk: number; // 95% 1-day CVaR
  volatility: number;
  maxDrawdown: number;
  concentrationRisk: { assetId: string; weight: number; contribution: number }[];
  correlations: Record<string, Record<string, number>>; // assetId -> assetId -> corr
  betaVsBenchmark: number;
  stressTestResults: { scenarioId: string; name: string; expectedLossPct: number; estimatedLossValue: number }[];
}

export interface Experiment {
  id: string;
  backtestId: string;
  name: string;
  notes: string;
  isFavorite: boolean;
  createdAt: string;
}

export interface AuditEvent {
  id: string;
  timestamp: number;
  dateString: string;
  category: 'DATA' | 'UNIVERSE' | 'STRATEGY' | 'BACKTEST' | 'RISK' | 'EXECUTION' | 'SYSTEM';
  action: string; // e.g. "Backtest executed"
  user: string;
  payload: Record<string, any>;
}
