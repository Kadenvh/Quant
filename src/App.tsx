import React, { useState, useEffect } from 'react';
import {
  LayoutDashboard,
  Database,
  Orbit,
  LineChart,
  Sliders,
  Play,
  Briefcase,
  ShieldAlert,
  CheckSquare,
  History,
  Sparkles,
  ChevronRight,
  Plus,
  Check,
  Trash2,
  Star,
  Copy,
  ArrowUpRight,
  ArrowDownRight,
  Loader2,
  X,
  AlertTriangle,
  Send,
  RefreshCw,
  HelpCircle,
  FileText
} from 'lucide-react';

import {
  Asset,
  Universe,
  PriceBar,
  DataQualityReport,
  Feature,
  Signal,
  Strategy,
  BacktestRun,
  Portfolio,
  Position,
  Trade,
  Order,
  AuditEvent,
  Metric
} from './domain/types';

import {
  generateRawMarketData,
  normalizeMarketData,
  ASSETS,
  DEFAULT_UNIVERSES
} from './data/sampleData';

import {
  computeFeatures,
  computeCrossSectionalFactors,
  CalculatedFeatures,
  FactorReport
} from './features/engine';

import { STRATEGIES } from './strategies/definitions';
import { runBacktest } from './backtest/engine';
import { calculateRiskReport, RISK_SCENARIOS } from './risk/scenarios';
import { ExecutionSimulator } from './execution/simulator';
import { INITIAL_AUDIT_EVENTS, logAuditEvent } from './audit/store';
import { CustomChart } from './components/CustomChart';
import { MultiEquityChart } from './components/MultiEquityChart';

export default function App() {
  // --- Active Tab State ---
  const [activeTab, setActiveTab] = useState<string>('dashboard');

  // --- Workspace Assets State ---
  const [workspaceAssets, setWorkspaceAssets] = useState<Asset[]>(ASSETS);

  // --- Yahoo Finance Importer State ---
  const [importTicker, setImportTicker] = useState<string>('');
  const [importRange, setImportRange] = useState<string>('2y');
  const [isFetchingImport, setIsFetchingImport] = useState<boolean>(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importPreview, setImportPreview] = useState<{ asset: Asset; bars: PriceBar[] } | null>(null);
  const [autoIncludeInActiveUniverse, setAutoIncludeInActiveUniverse] = useState<boolean>(true);

  // --- Core Engine Data State ---
  const [rawMarketDataList, setRawMarketDataList] = useState<PriceBar[]>([]);
  const [rawMarketData, setRawMarketData] = useState<Record<string, PriceBar[]>>({});
  const [normalizedMarketData, setNormalizedMarketData] = useState<Record<string, PriceBar[]>>({});
  const [qualityReports, setQualityReports] = useState<Record<string, DataQualityReport>>({});
  const [universes, setUniverses] = useState<Universe[]>(DEFAULT_UNIVERSES);
  const [activeUniverseId, setActiveUniverseId] = useState<string>('core_momentum');
  
  // --- Selected Asset/Feature Selection State ---
  const [selectedAssetId, setSelectedAssetId] = useState<string>('SPY');
  const [selectedFeature, setSelectedFeature] = useState<string>('sma20');

  // --- Strategies & Signals State ---
  const [activeStrategyId, setActiveStrategyId] = useState<string>('momentum_rotation');
  const [strategyParams, setStrategyParams] = useState<Record<string, Record<string, number | boolean | string>>>({});

  // --- Backtest State ---
  const [backtestCapital, setBacktestCapital] = useState<number>(100000);
  const [backtestCost, setBacktestCost] = useState<number>(0.001); // 10 bps
  const [backtestSlippage, setBacktestSlippage] = useState<number>(0.0005); // 5 bps
  const [backtestRange, setBacktestRange] = useState({ start: '2024-07-01', end: '2026-06-30' });
  const [activeBacktest, setActiveBacktest] = useState<BacktestRun | null>(null);
  const [isBacktesting, setIsBacktesting] = useState<boolean>(false);

  // --- Experiments & Audit Store ---
  const [experiments, setExperiments] = useState<BacktestRun[]>([]);
  const [comparisonIds, setComparisonIds] = useState<string[]>([]);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>(INITIAL_AUDIT_EVENTS);

  // --- Simulated Execution Blotter ---
  const [orders, setOrders] = useState<Order[]>([]);
  const [blotterLogs, setBlotterLogs] = useState<any[]>([]);

  // --- Gemini AI Assistant State ---
  const [geminiConfigured, setGeminiConfigured] = useState<boolean>(false);
  const [aiAnalysis, setAiAnalysis] = useState<string>('');
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [chatInput, setChatInput] = useState<string>('');
  const [chatHistory, setChatHistory] = useState<{ role: 'user' | 'model'; text: string }[]>([]);
  const [isChatting, setIsChatting] = useState<boolean>(false);

  // --- Stress Testing & Interactive Scenarios State ---
  const [scenarios, setScenarios] = useState<any[]>(RISK_SCENARIOS);
  const [selectedScenarioId, setSelectedScenarioId] = useState<string>('equity_crash');
  const [scenarioMultiplier, setScenarioMultiplier] = useState<number>(1.0);

  // --- Yahoo Finance Importer Handlers ---
  const handleFetchYahooFinance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importTicker.trim()) return;
    setIsFetchingImport(true);
    setImportError(null);
    setImportPreview(null);

    try {
      const response = await fetch('/api/yahoo-finance/fetch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticker: importTicker.trim(), range: importRange }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || `Failed to fetch ticker '${importTicker}'`);
      }

      const data = await response.json();
      if (data.success && data.asset && data.bars) {
        setImportPreview({
          asset: data.asset,
          bars: data.bars,
        });
      } else {
        throw new Error("Invalid response structure from Yahoo Finance proxy.");
      }
    } catch (err: any) {
      console.error(err);
      setImportError(err.message || "Failed to retrieve market data. Please verify ticker spelling.");
    } finally {
      setIsFetchingImport(false);
    }
  };

  const handleCommitImport = () => {
    if (!importPreview) return;
    const { asset, bars } = importPreview;

    // 1. Add asset to workspaceAssets
    const updatedAssets = workspaceAssets.some(a => a.id === asset.id)
      ? workspaceAssets
      : [...workspaceAssets, asset];
    setWorkspaceAssets(updatedAssets);

    // 2. Add raw bars to the market dataset
    const updatedRawBars = [...rawMarketDataList.filter(b => b.assetId !== asset.id), ...bars];
    setRawMarketDataList(updatedRawBars);

    // 3. Update normalizations & reports
    const normalized = normalizeMarketData(updatedRawBars, updatedAssets);
    setRawMarketData(normalized.rawMarketData);
    setNormalizedMarketData(normalized.normalizedMarketData);
    setQualityReports(normalized.qualityReports);

    // 4. Optionally, auto-include asset in the active universe so they can backtest it immediately
    if (autoIncludeInActiveUniverse && activeUniverse) {
      setUniverses(prev => prev.map(u => {
        if (u.id === activeUniverseId) {
          if (u.assetIds.includes(asset.id)) return u;
          return {
            ...u,
            assetIds: [...u.assetIds, asset.id],
          };
        }
        return u;
      }));
    }

    // 5. Select this newly imported asset in the data lab
    setSelectedAssetId(asset.id);

    // 6. Log audit event
    logAuditEvent(
      'DATA',
      `Successfully imported ticker '${asset.id}' (${asset.name}) from Yahoo Finance.`,
      'Kadenvh03@gmail.com',
      { ticker: asset.id, barsCount: bars.length }
    );

    // 7. Reset importer preview
    setImportTicker('');
    setImportPreview(null);
  };

  // --- Initialize data on load ---
  useEffect(() => {
    // 1. Generate & normalize data
    const raw = generateRawMarketData();
    setRawMarketDataList(raw);

    const normalized = normalizeMarketData(raw);
    setRawMarketData(normalized.rawMarketData);
    setNormalizedMarketData(normalized.normalizedMarketData);
    setQualityReports(normalized.qualityReports);

    // 2. Initialize Strategy Parameters state
    const paramsMap: Record<string, Record<string, number | boolean | string>> = {};
    STRATEGIES.forEach(strat => {
      paramsMap[strat.id] = { ...strat.parameters };
    });
    setStrategyParams(paramsMap);

    // 3. Perform a default backtest so user immediately has results to look at!
    const activeUniverse = DEFAULT_UNIVERSES.find(u => u.id === 'core_momentum')!;
    const defaultBacktest = runBacktest({
      strategyId: 'momentum_rotation',
      strategyName: 'Momentum Rotation',
      universeId: 'core_momentum',
      universeName: 'Core Momentum Universe',
      assetIds: activeUniverse.assetIds,
      startDate: '2024-07-01',
      endDate: '2026-06-30',
      startingCapital: 100000,
      transactionCostPct: 0.001,
      slippagePct: 0.0005,
      parameters: STRATEGIES.find(s => s.id === 'momentum_rotation')!.parameters,
    }, normalized.normalizedMarketData);

    setActiveBacktest(defaultBacktest);
    setExperiments([defaultBacktest]);

    // Check backend health and Gemini availability
    fetch('/api/health')
      .then(res => res.json())
      .then(data => {
        setGeminiConfigured(data.geminiConfigured);
      })
      .catch(() => setGeminiConfigured(false));

    // Listen to audit logs
    const handleNewAudit = (e: Event) => {
      const customEvent = e as CustomEvent<AuditEvent>;
      setAuditEvents(prev => [customEvent.detail, ...prev]);
    };
    window.addEventListener('quantlayer-audit-log', handleNewAudit);
    return () => window.removeEventListener('quantlayer-audit-log', handleNewAudit);
  }, []);

  const activeUniverse = universes.find(u => u.id === activeUniverseId) || universes[0];

  // --- Handlers ---
  const handleRunBacktest = () => {
    if (!activeUniverse) return;
    setIsBacktesting(true);

    setTimeout(() => {
      try {
        const strat = STRATEGIES.find(s => s.id === activeStrategyId)!;
        const currentParams = strategyParams[activeStrategyId] || strat.parameters;

        const result = runBacktest({
          strategyId: activeStrategyId,
          strategyName: strat.name,
          universeId: activeUniverseId,
          universeName: activeUniverse.name,
          assetIds: activeUniverse.assetIds,
          startDate: backtestRange.start,
          endDate: backtestRange.end,
          startingCapital: backtestCapital,
          transactionCostPct: backtestCost,
          slippagePct: backtestSlippage,
          parameters: currentParams,
        }, normalizedMarketData);

        setActiveBacktest(result);
        setExperiments(prev => [result, ...prev]);
        
        // Log Audit Event
        logAuditEvent(
          'BACKTEST',
          `Ran strategy ${strat.name} backtest`,
          'Kadenvh03@gmail.com',
          {
            strategyId: activeStrategyId,
            universeId: activeUniverseId,
            tradesCount: result.trades.length,
            totalReturn: result.metrics.totalReturn.formattedValue,
            sharpe: result.metrics.sharpeRatio.formattedValue
          }
        );

        // Convert final target weights to execution orders for Simulator Tab
        const finalDate = result.equityCurve[result.equityCurve.length - 1]?.date;
        const finalPositions = result.trades.slice(-5); // take some recent trades as current simulated active portfolio
        const sampleOrders: Order[] = finalPositions.map((t, idx) => ({
          id: `ORD-${Date.now()}-${idx}`,
          assetId: t.assetId,
          timestamp: Date.now(),
          date: finalDate,
          type: 'TARGET_WEIGHT',
          side: t.side,
          quantity: t.quantity,
          status: 'PENDING',
        }));
        setOrders(sampleOrders);

        // Switch Tab to Backtest Lab
        setActiveTab('backtest');
      } catch (err) {
        console.error(err);
      } finally {
        setIsBacktesting(false);
      }
    }, 400);
  };

  const handleUpdateParam = (strategyId: string, paramKey: string, val: number | boolean | string) => {
    setStrategyParams(prev => ({
      ...prev,
      [strategyId]: {
        ...prev[strategyId],
        [paramKey]: val
      }
    }));
  };

  // Trigger Gemini performance analysis
  const handleAskGeminiAnalysis = async () => {
    if (!activeBacktest) return;
    setIsAnalyzing(true);
    setAiAnalysis('');

    try {
      const response = await fetch('/api/gemini/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          strategyName: activeBacktest.strategyName,
          universeName: activeBacktest.universeName,
          metrics: activeBacktest.metrics,
          parameters: activeBacktest.parameters,
          notes: activeBacktest.notes,
        }),
      });

      const data = await response.json();
      if (response.ok) {
        setAiAnalysis(data.analysis);
      } else {
        setAiAnalysis(`AI Analysis Error: ${data.error || 'Server error'}`);
      }
    } catch (error: any) {
      setAiAnalysis(`Failed to reach Gemini server. Error: ${error.message}`);
    } finally {
      setIsAnalyzing(false);
    }
  };

  // Gemini assistant general chat
  const handleSendChatMessage = async () => {
    if (!chatInput.trim()) return;
    const userMsg = chatInput;
    setChatInput('');
    setChatHistory(prev => [...prev, { role: 'user', text: userMsg }]);
    setIsChatting(true);

    try {
      const response = await fetch('/api/gemini/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: userMsg,
          history: chatHistory,
        }),
      });

      const data = await response.json();
      if (response.ok) {
        setChatHistory(prev => [...prev, { role: 'model', text: data.reply }]);
      } else {
        setChatHistory(prev => [...prev, { role: 'model', text: `Error: ${data.error}` }]);
      }
    } catch (err: any) {
      setChatHistory(prev => [...prev, { role: 'model', text: `Failed to contact AI Assistant. ${err.message}` }]);
    } finally {
      setIsChatting(false);
    }
  };

  // Simulator execute trigger
  const handleExecuteSimulatedOrders = () => {
    if (orders.length === 0) return;

    const simulator = new ExecutionSimulator(backtestCost, backtestSlippage);
    const prices: Record<string, number> = {};
    workspaceAssets.forEach(a => {
      const bars = normalizedMarketData[a.id] || [];
      if (bars.length > 0) {
        prices[a.id] = bars[bars.length - 1].close; // current terminal price
      }
    });

    const finalDate = '2026-06-30';
    const result = simulator.simulateExecution(orders, prices, Date.now(), finalDate);

    setOrders(result.updatedOrders);
    setBlotterLogs(prev => [...result.fills, ...prev]);

    logAuditEvent(
      'EXECUTION',
      'Simulated target orders filled in blotter',
      'Kadenvh03@gmail.com',
      { ordersProcessed: orders.length, fillsGenerated: result.fills.length }
    );
  };

  // --- Experiment Management Handlers ---
  const handleToggleFavorite = (id: string) => {
    setExperiments(prev => prev.map(e => {
      if (e.id === id) {
        const nextFav = !e.isFavorite;
        logAuditEvent(
          'UNIVERSE',
          `Experiment ${id.substring(0, 8)} ${nextFav ? 'marked as favorite' : 'removed from favorites'}`,
          'Kadenvh03@gmail.com',
          { id }
        );
        return { ...e, isFavorite: nextFav };
      }
      return e;
    }));
    setActiveBacktest(prev => {
      if (prev && prev.id === id) {
        return { ...prev, isFavorite: !prev.isFavorite };
      }
      return prev;
    });
  };

  const handleUpdateNotes = (id: string, notes: string) => {
    setExperiments(prev => prev.map(e => {
      if (e.id === id) {
        return { ...e, notes };
      }
      return e;
    }));
    setActiveBacktest(prev => {
      if (prev && prev.id === id) {
        return { ...prev, notes };
      }
      return prev;
    });
  };

  const handleCloneExperiment = (id: string) => {
    const exp = experiments.find(e => e.id === id);
    if (!exp) return;

    setActiveStrategyId(exp.strategyId);
    setActiveUniverseId(exp.universeId);
    setBacktestCapital(exp.startingCapital);
    setBacktestCost(exp.transactionCostPct);
    setBacktestSlippage(exp.slippagePct);
    setBacktestRange({ start: exp.startDate, end: exp.endDate });

    // Load parameters
    setStrategyParams(prev => ({
      ...prev,
      [exp.strategyId]: { ...exp.parameters }
    }));

    // Switch to strategy studio (where strategy parameters are tuned and edited)
    setActiveTab('strategy_studio');

    logAuditEvent(
      'STRATEGY',
      `Cloned parameters from experiment ${id.substring(0, 8)} into active Strategy Studio workspace.`,
      'Kadenvh03@gmail.com',
      { clonedExperimentId: id }
    );
  };

  const handleDeleteExperiment = (id: string) => {
    setExperiments(prev => prev.filter(e => e.id !== id));
    setComparisonIds(prev => prev.filter(cid => cid !== id));
    if (activeBacktest && activeBacktest.id === id) {
      setActiveBacktest(null);
    }
    logAuditEvent(
      'SYSTEM',
      `Deleted experiment ${id.substring(0, 8)}`,
      'Kadenvh03@gmail.com',
      { id }
    );
  };

  // Generate Universe builder metadata
  const getUniverseMetadata = (u: Universe) => {
    let totalVol = 0;
    let totalBars = 0;
    let missingBars = 0;

    u.assetIds.forEach(id => {
      const bars = normalizedMarketData[id] || [];
      const report = qualityReports[id];
      if (report) {
        missingBars += report.missingBarsCount;
      }
      if (bars.length > 0) {
        totalBars += bars.length;
        // approximate average daily volatility
        const feat = computeFeatures(bars);
        if (feat.length > 0) {
          totalVol += feat[feat.length - 1].volatility20;
        }
      }
    });

    const assetCount = u.assetIds.length;
    const avgVol = assetCount > 0 ? totalVol / assetCount : 0.20;

    return {
      assetCount,
      missingCount: missingBars,
      avgVolume: '1.24M shares',
      avgVolatility: `${(avgVol * 100).toFixed(2)}%`,
      coverage: '2.0 Years (Daily)'
    };
  };

  const handleAddCustomScenario = () => {
    const customId = `custom_${Date.now()}`;
    const newScenario = {
      id: customId,
      name: 'Custom Stress Scenario',
      description: 'User-defined macro economic shock and asset correlation stress event.',
      assetReturns: {
        'SPY': 0.0,
        'QQQ': 0.0,
        'AAPL': 0.0,
        'MSFT': 0.0,
        'NVDA': 0.0,
        'BTC-USD': 0.0,
        'ETH-USD': 0.0,
      }
    };
    setScenarios(prev => [...prev, newScenario]);
    setSelectedScenarioId(customId);
    setScenarioMultiplier(1.0);
    
    logAuditEvent(
      'RISK',
      'Created custom stress scenario',
      'Kadenvh03@gmail.com',
      { scenarioId: customId }
    );
  };

  const handleDeleteCustomScenario = (id: string) => {
    setScenarios(prev => prev.filter(sc => sc.id !== id));
    setSelectedScenarioId('equity_crash');
    
    logAuditEvent(
      'RISK',
      'Deleted custom stress scenario',
      'Kadenvh03@gmail.com',
      { scenarioId: id }
    );
  };

  const handleResetScenarios = () => {
    setScenarios(RISK_SCENARIOS);
    setScenarioMultiplier(1.0);
    setSelectedScenarioId('equity_crash');
    
    logAuditEvent(
      'RISK',
      'Reset all stress scenarios to default definitions',
      'Kadenvh03@gmail.com',
      {}
    );
  };

  // Reconstruct active positions and cash from the active backtest
  const getActivePositionsAndCash = () => {
    if (!activeBacktest) return { positions: {} as Record<string, Position>, cash: 100000 };
    
    const positions: Record<string, Position> = {};
    activeBacktest.trades.forEach(t => {
      const assetId = t.assetId;
      const pos = positions[assetId];
      if (!pos) {
        positions[assetId] = {
          assetId,
          quantity: t.side === 'BUY' ? t.quantity : -t.quantity,
          averageEntryPrice: t.price,
          currentPrice: t.price,
          marketValue: t.quantity * t.price,
          unrealizedPnL: 0,
          weight: 0,
        };
      } else {
        if (t.side === 'BUY') {
          pos.averageEntryPrice = ((pos.quantity * pos.averageEntryPrice) + (t.quantity * t.price)) / (pos.quantity + t.quantity);
          pos.quantity += t.quantity;
        } else {
          pos.quantity -= t.quantity;
        }
        pos.marketValue = pos.quantity * pos.currentPrice;
      }
      if (positions[assetId].quantity <= 0.0001) {
        delete positions[assetId];
      }
    });

    Object.keys(positions).forEach(id => {
      const list = normalizedMarketData[id] || [];
      if (list.length > 0) {
        positions[id].currentPrice = list[list.length - 1].close;
        positions[id].marketValue = positions[id].quantity * list[list.length - 1].close;
      }
    });

    const cash = activeBacktest.startingCapital - activeBacktest.trades.reduce((sum, t) => {
      if (t.side === 'BUY') return sum + (t.quantity * t.price) + t.cost;
      return sum - (t.quantity * t.price) + t.cost;
    }, 0);

    return { positions, cash: Math.max(1000, cash) };
  };

  const { positions: activePositions, cash: activeCash } = getActivePositionsAndCash();

  // Risk reports calculated from active backtest positions
  const getActiveRiskReport = () => {
    if (!activeBacktest) return null;
    
    // Apply multiplier to the selected scenario for real-time impact preview
    const scaledScenarios = scenarios.map(sc => {
      if (sc.id === selectedScenarioId) {
        const scaledAssetReturns: Record<string, number> = {};
        workspaceAssets.forEach(a => {
          const baseReturn = sc.assetReturns[a.id] ?? 0.0;
          scaledAssetReturns[a.id] = baseReturn * scenarioMultiplier;
        });
        return {
          ...sc,
          assetReturns: scaledAssetReturns,
        };
      }
      return sc;
    });

    return calculateRiskReport(activePositions, activeCash, normalizedMarketData, scaledScenarios);
  };

  const riskReport = getActiveRiskReport();

  return (
    <div className="flex h-screen bg-[#0A0A0C] text-slate-100 font-sans antialiased overflow-hidden">
      {/* --- SIDEBAR RAIL --- */}
      <aside className="w-64 border-r border-[#2D2D33] bg-[#0E0E11] flex flex-col justify-between shrink-0">
        <div>
          {/* Logo */}
          <div className="h-16 flex items-center px-6 border-b border-[#2D2D33] gap-2.5">
            <div className="h-7 w-7 rounded bg-blue-600 flex items-center justify-center font-bold text-white text-base shadow-lg shadow-blue-500/20">
              Q
            </div>
            <div>
              <span className="font-bold tracking-tight text-slate-100 text-sm">Quant<span className="text-blue-500">Layer</span></span>
              <span className="block text-[8px] font-mono text-slate-500 uppercase tracking-widest leading-none mt-0.5">RESEARCH ENGINE</span>
            </div>
          </div>

          {/* Nav Links */}
          <nav className="p-4 space-y-1 overflow-y-auto max-h-[calc(100vh-140px)]">
            {[
              { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
              { id: 'data_lab', label: 'Data Lab', icon: Database },
              { id: 'universe', label: 'Universe Builder', icon: Orbit },
              { id: 'feature_lab', label: 'Feature Lab', icon: LineChart },
              { id: 'strategy_studio', label: 'Strategy Studio', icon: Sliders },
              { id: 'backtest', label: 'Backtest Lab', icon: Play },
              { id: 'portfolio', label: 'Portfolio View', icon: Briefcase },
              { id: 'risk_center', label: 'Risk Center', icon: ShieldAlert },
              { id: 'execution', label: 'Execution Blotter', icon: CheckSquare },
              { id: 'experiments', label: 'Experiment Vault', icon: History },
              { id: 'audit', label: 'Audit Log', icon: FileText },
              { id: 'ai_copilot', label: 'AI Research Desk', icon: Sparkles },
            ].map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded text-left text-xs transition-all ${
                    isActive
                      ? 'bg-blue-500/10 text-blue-400 border border-blue-500/20 font-medium font-sans'
                      : 'text-slate-400 hover:bg-[#16161A] hover:text-slate-100 border border-transparent'
                  }`}
                >
                  <Icon className={`h-4 w-4 ${isActive ? 'text-blue-400' : 'text-slate-500'}`} />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* User Badge / Status */}
        <div className="p-4 border-t border-[#2D2D33] bg-[#0E0E11]">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded bg-zinc-800 flex items-center justify-center font-mono text-xs text-slate-300 border border-[#2D2D33]">
              KV
            </div>
            <div className="overflow-hidden">
              <span className="block text-xs font-semibold text-slate-200 truncate">Kadenvh03@gmail.com</span>
              <span className="inline-flex items-center gap-1 text-[9px] font-mono text-blue-400">
                <span className="h-1.5 w-1.5 rounded-full bg-blue-500 animate-pulse"></span>
                SIMULATOR COCKPIT
              </span>
            </div>
          </div>
        </div>
      </aside>

      {/* --- MAIN STAGE CONTAINER --- */}
      <main className="flex-1 flex flex-col overflow-hidden">
        {/* Top Cockpit Header */}
        <header className="h-16 border-b border-[#2D2D33] bg-[#111114] flex items-center justify-between px-8 shrink-0">
          <div className="flex items-center gap-6">
            <div className="text-xs font-mono text-slate-500">
              ACTIVE UNIVERSE: <span className="text-blue-400 font-semibold">{activeUniverse?.name}</span>
            </div>
            <div className="h-4 w-[1px] bg-zinc-800"></div>
            <div className="text-xs font-mono text-slate-500">
              STRATEGY: <span className="text-blue-400 font-semibold">{STRATEGIES.find(s => s.id === activeStrategyId)?.name}</span>
            </div>
          </div>

          <div className="flex items-center gap-4">
            {/* Warning badge */}
            <div className="bg-amber-500/5 border border-amber-500/20 text-amber-500 text-[10px] font-mono px-3 py-1 rounded flex items-center gap-1.5 uppercase tracking-wider">
              <AlertTriangle className="h-3 w-3" />
              Simulation only. Not financial advice.
            </div>

            {/* Config status */}
            <div className={`text-[10px] font-mono px-2.5 py-1 rounded border ${geminiConfigured ? 'bg-blue-500/10 text-blue-400 border-blue-500/20' : 'bg-zinc-800/40 text-slate-500 border-transparent'}`}>
              GEMINI: {geminiConfigured ? 'ONLINE' : 'OFFLINE'}
            </div>
          </div>
        </header>

        {/* --- VIEW CONTENT --- */}
        <div className="flex-1 overflow-y-auto p-8 space-y-8">
          
          {/* ==================== DASHBOARD VIEW ==================== */}
          {activeTab === 'dashboard' && (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <h1 className="text-2xl font-bold tracking-tight text-slate-100">Quant Cockpit</h1>
                  <p className="text-xs text-slate-400 mt-1">Real-time quantitative simulation control room, historical metrics, and risk overview.</p>
                </div>
              </div>

              {/* KPI Ribbon */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div className="bg-[#111114] border border-[#2D2D33] rounded p-5">
                  <span className="text-[10px] font-mono text-slate-500 uppercase tracking-widest">Net Asset Value</span>
                  <div className="text-2xl font-mono font-bold text-slate-100 mt-1">
                    ${(activeBacktest?.startingCapital ?? 100000).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </div>
                  <span className="text-[10px] text-blue-400 font-mono flex items-center gap-1 mt-1.5">
                    <ArrowUpRight className="h-3.5 w-3.5" />
                    +{(activeBacktest?.metrics?.totalReturn?.value ?? 0 * 100).toFixed(2)}% (Backtest result)
                  </span>
                </div>

                <div className="bg-[#111114] border border-[#2D2D33] rounded p-5">
                  <span className="text-[10px] font-mono text-slate-500 uppercase tracking-widest">Annualized Sharpe</span>
                  <div className="text-2xl font-mono font-bold text-blue-400 mt-1">
                    {activeBacktest?.metrics?.sharpeRatio?.formattedValue ?? '0.00'}
                  </div>
                  <span className="text-[10px] text-slate-500 font-mono block mt-2">
                    Risk-adjusted performance factor
                  </span>
                </div>

                <div className="bg-[#111114] border border-[#2D2D33] rounded p-5">
                  <span className="text-[10px] font-mono text-slate-500 uppercase tracking-widest">Value at Risk (95%)</span>
                  <div className="text-2xl font-mono font-bold text-rose-400 mt-1">
                    {riskReport ? `$${riskReport.valueAtRisk.toLocaleString()}` : '$0.00'}
                  </div>
                  <span className="text-[10px] text-slate-500 font-mono block mt-2">
                    Estimated 1-day extreme loss limit
                  </span>
                </div>

                <div className="bg-[#111114] border border-[#2D2D33] rounded p-5">
                  <span className="text-[10px] font-mono text-slate-500 uppercase tracking-widest">Data Integrity Status</span>
                  <div className="text-2xl font-mono font-bold text-slate-100 mt-1 flex items-center gap-2">
                    <span className="h-3 w-3 rounded-full bg-emerald-400 animate-pulse"></span>
                    PRISTINE
                  </div>
                  <span className="text-[10px] text-slate-500 font-mono block mt-2">
                    7 Assets synchronized successfully
                  </span>
                </div>
              </div>

              {/* Main row */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Chart Block */}
                <div className="lg:col-span-2 space-y-4">
                  {activeBacktest && activeBacktest.equityCurve.length > 0 ? (
                    <CustomChart
                      id="dashboard_equity"
                      title="Portfolio Equity Curve Overlay"
                      valueLabel="Equity Value"
                      currencyFormat={true}
                      data={activeBacktest.equityCurve.map(b => ({ date: b.date, value: b.value }))}
                    />
                  ) : (
                    <div className="h-64 flex items-center justify-center rounded-xl border border-slate-800 bg-slate-900/20 text-xs text-slate-500">
                      No active backtest run. Head to Strategy Studio to run a strategy.
                    </div>
                  )}
                </div>

                {/* Risk and Audit sidebars */}
                <div className="space-y-6">
                  {/* Stress scenarios panel */}
                  <div className="bg-[#111114] border border-[#2D2D33] rounded p-5 space-y-4">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Stress Test Projections</h3>
                    <div className="space-y-3">
                      {riskReport?.stressTestResults.slice(0, 4).map((r, idx) => (
                        <div key={idx} className="flex items-center justify-between border-b border-[#2D2D33] pb-2">
                          <div>
                            <span className="block text-xs font-medium text-slate-200">{r.name}</span>
                            <span className="text-[9px] text-slate-500">Projected portfolio impact</span>
                          </div>
                          <span className={`text-xs font-mono font-semibold ${r.expectedLossPct < 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                            {(r.expectedLossPct * 100).toFixed(2)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Audit Event summary */}
                  <div className="bg-[#111114] border border-[#2D2D33] rounded p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Latest Operations Log</h3>
                      <button onClick={() => setActiveTab('audit')} className="text-[10px] text-blue-400 hover:underline">View All</button>
                    </div>
                    <div className="space-y-3 font-mono text-[10px]">
                      {auditEvents.slice(0, 3).map((e, idx) => (
                        <div key={idx} className="border-l-2 border-blue-500 pl-3 py-0.5 space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-slate-200">{e.action}</span>
                            <span className="text-[8px] text-slate-500">{e.dateString.split(',')[1] || e.dateString}</span>
                          </div>
                          <span className="block text-slate-400">User: {e.user}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ==================== DATA LAB VIEW ==================== */}
          {activeTab === 'data_lab' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-100">Data Quality & Normalization Lab</h1>
                <p className="text-xs text-slate-400 mt-1">Inspect and clean imperfect raw asset bars into normalized institutional quality time-series.</p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* LEFT COLUMN: Data Lab Controls and Analytics (2/3 width) */}
                <div className="lg:col-span-2 space-y-6">
                  {/* Selector row */}
                  <div className="space-y-2">
                    <span className="text-[10px] font-mono text-slate-500 uppercase tracking-widest block">Active Workspace Assets</span>
                    <div className="flex flex-wrap gap-2.5">
                      {workspaceAssets.map((a) => (
                        <button
                          key={a.id}
                          onClick={() => setSelectedAssetId(a.id)}
                          className={`px-4 py-2 rounded text-xs font-semibold border transition-all ${
                            selectedAssetId === a.id
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-[#111114] border-[#2D2D33] text-slate-300 hover:border-zinc-700'
                          }`}
                        >
                          {a.id} ({a.type})
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Quality Report card */}
                  {qualityReports[selectedAssetId] && (
                    <div className="bg-[#111114] border border-[#2D2D33] rounded p-5 grid grid-cols-1 md:grid-cols-4 gap-4">
                      <div>
                        <span className="text-[10px] font-mono text-slate-500 uppercase tracking-widest block">Data Cleanliness Status</span>
                        <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold mt-2 ${
                          qualityReports[selectedAssetId].status === 'PRISTINE'
                            ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20'
                            : qualityReports[selectedAssetId].status === 'ADJUSTED'
                            ? 'bg-amber-500/15 text-amber-400 border border-amber-500/20'
                            : 'bg-rose-500/15 text-rose-400 border border-rose-500/20'
                        }`}>
                          {qualityReports[selectedAssetId].status}
                        </span>
                      </div>

                      <div className="space-y-1">
                        <span className="text-[10px] font-mono text-slate-500 uppercase tracking-widest block">Metrics Analyzed</span>
                        <span className="block text-xs text-slate-300">Total daily bars: <span className="font-mono text-slate-100">{qualityReports[selectedAssetId].totalBars}</span></span>
                        <span className="block text-xs text-slate-300">Gaps imputed: <span className="font-mono text-slate-100">{qualityReports[selectedAssetId].missingBarsCount}</span></span>
                      </div>

                      <div className="space-y-1">
                        <span className="text-[10px] font-mono text-slate-500 uppercase tracking-widest block">Adjustments Made</span>
                        <span className="block text-xs text-slate-300">Duplicates removed: <span className="font-mono text-slate-100">{qualityReports[selectedAssetId].duplicateBarsCount}</span></span>
                        <span className="block text-xs text-slate-300">Negative vol corrected: <span className="font-mono text-slate-100">{qualityReports[selectedAssetId].negativeVolumeCount}</span></span>
                        <span className="block text-xs text-slate-300">Extreme outliers capped: <span className="font-mono text-slate-100">{qualityReports[selectedAssetId].outliersCount}</span></span>
                      </div>

                      <div>
                        <span className="text-[10px] font-mono text-slate-500 uppercase tracking-widest block">Quality Log Comments</span>
                        <div className="mt-2 text-[10px] font-mono text-slate-400 max-h-24 overflow-y-auto space-y-1 bg-[#0E0E11] p-2 rounded border border-[#2D2D33]">
                          {qualityReports[selectedAssetId].issues.length === 0 ? (
                            <div className="text-slate-500">No issues found. Historical series is pristine.</div>
                          ) : (
                            qualityReports[selectedAssetId].issues.map((issue, idx) => (
                              <div key={idx} className="text-amber-400">• {issue}</div>
                            ))
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Chart Overlay */}
                  {normalizedMarketData[selectedAssetId] && (
                    <CustomChart
                      id="data_lab_price"
                      title={`${selectedAssetId} - Clean Normalized Price Walk`}
                      valueLabel="Close Price"
                      currencyFormat={true}
                      data={normalizedMarketData[selectedAssetId].slice(-120).map((b, idx) => ({
                        date: b.date,
                        value: b.close,
                        secondaryValue: selectedAssetId === 'BTC-USD' ? rawMarketData['BTC-USD']?.[idx]?.close : undefined
                      }))}
                      secondaryLabel="Raw Uncorrected"
                    />
                  )}

                  {/* Terminal Data stream table view */}
                  <div className="bg-[#111114] border border-[#2D2D33] rounded p-5 space-y-4">
                    <div className="flex items-center justify-between border-b border-[#2D2D33] pb-2">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Terminal Data Stream</h3>
                      <span className="text-[10px] font-mono text-slate-500">Showing last 10 normalized bars for {selectedAssetId}</span>
                    </div>
                    <div className="overflow-x-auto text-[10px] font-mono">
                      <table className="w-full text-left">
                        <thead>
                          <tr className="text-slate-500 border-b border-[#2D2D33]/40">
                            <th className="pb-2">Date</th>
                            <th className="pb-2 text-right">Open</th>
                            <th className="pb-2 text-right">High</th>
                            <th className="pb-2 text-right">Low</th>
                            <th className="pb-2 text-right">Close</th>
                            <th className="pb-2 text-right">Volume</th>
                          </tr>
                        </thead>
                        <tbody>
                          {normalizedMarketData[selectedAssetId]?.slice(-10).reverse().map((b, idx) => (
                            <tr key={idx} className="border-b border-[#2D2D33]/20 hover:bg-[#16161A]">
                              <td className="py-2 text-slate-400 font-bold">{b.date}</td>
                              <td className="py-2 text-right text-slate-300">${b.open.toFixed(2)}</td>
                              <td className="py-2 text-right text-slate-300">${b.high.toFixed(2)}</td>
                              <td className="py-2 text-right text-slate-300">${b.low.toFixed(2)}</td>
                              <td className="py-2 text-right text-emerald-400 font-bold">${b.close.toFixed(2)}</td>
                              <td className="py-2 text-right text-slate-500">{b.volume.toLocaleString()}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>

                {/* RIGHT COLUMN: Yahoo Finance Data Importer (1/3 width) */}
                <div className="space-y-6">
                  <div className="bg-[#111114] border border-[#2D2D33] rounded p-5 space-y-5">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <Database className="h-4 w-4 text-blue-500" />
                        <h3 className="text-sm font-semibold text-slate-200">Yahoo Finance Data Importer</h3>
                      </div>
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        Fetch real-world asset price series directly from Yahoo Finance. Imported tickers automatically go through normalization pipelines.
                      </p>
                    </div>

                    <form onSubmit={handleFetchYahooFinance} className="space-y-4">
                      <div className="space-y-2">
                        <label className="text-[10px] font-mono text-slate-500 uppercase block">Ticker Symbol</label>
                        <input
                          type="text"
                          value={importTicker}
                          onChange={(e) => setImportTicker(e.target.value)}
                          placeholder="e.g. MSFT, TSLA, BTC-USD, AAPL"
                          className="w-full bg-[#0E0E11] border border-[#2D2D33] rounded px-3 py-2 text-xs text-slate-200 font-mono placeholder-slate-600 focus:border-blue-500 focus:outline-none uppercase"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-2">
                          <label className="text-[10px] font-mono text-slate-500 uppercase block">Historical Range</label>
                          <select
                            value={importRange}
                            onChange={(e) => setImportRange(e.target.value)}
                            className="w-full bg-[#0E0E11] border border-[#2D2D33] rounded p-2 text-xs text-slate-300 font-mono focus:border-blue-500 focus:outline-none"
                          >
                            <option value="1mo">1 Month</option>
                            <option value="3mo">3 Months</option>
                            <option value="6mo">6 Months</option>
                            <option value="1y">1 Year</option>
                            <option value="2y">2 Years</option>
                            <option value="5y">5 Years</option>
                          </select>
                        </div>

                        <div className="space-y-2 flex flex-col justify-end">
                          <label className="flex items-center gap-2 cursor-pointer py-2">
                            <input
                              type="checkbox"
                              checked={autoIncludeInActiveUniverse}
                              onChange={(e) => setAutoIncludeInActiveUniverse(e.target.checked)}
                              className="rounded bg-[#0E0E11] border-[#2D2D33] text-blue-600 focus:ring-0 focus:ring-offset-0 h-4 w-4"
                            />
                            <span className="text-[10px] font-medium text-slate-400 select-none">Include in Basket</span>
                          </label>
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={isFetchingImport || !importTicker.trim()}
                        className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-slate-800 disabled:text-slate-500 text-white font-bold py-2 px-4 rounded text-xs transition-colors flex items-center justify-center gap-2"
                      >
                        {isFetchingImport ? (
                          <>
                            <Loader2 className="h-3 w-3 animate-spin" />
                            <span>Fetching Yahoo API...</span>
                          </>
                        ) : (
                          <>
                            <RefreshCw className="h-3 w-3" />
                            <span>Download Ticker Data</span>
                          </>
                        )}
                      </button>
                    </form>

                    {importError && (
                      <div className="bg-rose-500/10 border border-rose-500/20 text-rose-400 rounded p-3 text-[11px] leading-relaxed flex gap-2">
                        <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                        <div>
                          <strong className="block font-semibold">Import Failed</strong>
                          {importError}
                        </div>
                      </div>
                    )}

                    {/* Pre-commit validation step */}
                    {importPreview && (
                      <div className="bg-[#0E0E11] border border-[#2D2D33] rounded p-4 space-y-4 animate-fadeIn">
                        <div className="border-b border-[#2D2D33] pb-2">
                          <span className="text-[9px] font-mono text-slate-500 uppercase block">Data Retrieval Verification</span>
                          <h4 className="text-sm font-bold text-slate-200 mt-1 flex items-center gap-1.5">
                            {importPreview.asset.id}
                            <span className="text-xs font-normal text-slate-400">({importPreview.asset.name})</span>
                          </h4>
                        </div>

                        <div className="grid grid-cols-2 gap-y-3 gap-x-2 text-[10px] font-mono">
                          <div>
                            <span className="text-slate-500 block">EXCHANGE</span>
                            <span className="text-slate-300 font-bold">{importPreview.asset.exchange}</span>
                          </div>
                          <div>
                            <span className="text-slate-500 block">ASSET CLASS</span>
                            <span className="text-slate-300 font-bold">{importPreview.asset.type}</span>
                          </div>
                          <div>
                            <span className="text-slate-500 block">CURRENCY</span>
                            <span className="text-slate-300 font-bold">{importPreview.asset.currency}</span>
                          </div>
                          <div>
                            <span className="text-slate-500 block">TOTAL DAILY BARS</span>
                            <span className="text-slate-300 font-bold text-emerald-400">{importPreview.bars.length} bars</span>
                          </div>
                          <div className="col-span-2">
                            <span className="text-slate-500 block">DATE TIMELINE COVERAGE</span>
                            <span className="text-slate-300 font-bold">
                              {importPreview.bars[0]?.date} to {importPreview.bars[importPreview.bars.length - 1]?.date}
                            </span>
                          </div>
                        </div>

                        {/* Sparkline Closing Price Indicator */}
                        <div className="space-y-1">
                          <span className="text-[9px] font-mono text-slate-500 uppercase block">Closing Prices Sparkline</span>
                          <div className="h-10 w-full flex items-end gap-0.5 pt-2 border-b border-[#2D2D33]/40">
                            {(() => {
                              const closes = importPreview.bars.map(b => b.close);
                              const min = Math.min(...closes);
                              const max = Math.max(...closes);
                              const diff = max - min || 1;
                              const sampleSize = 40;
                              const step = Math.max(1, Math.floor(closes.length / sampleSize));
                              
                              const sampled = [];
                              for (let idx = 0; idx < closes.length; idx += step) {
                                sampled.push(closes[idx]);
                              }

                              return sampled.map((c, i) => {
                                const heightPercent = ((c - min) / diff) * 100;
                                return (
                                  <div
                                    key={i}
                                    style={{ height: `${Math.max(15, heightPercent)}%` }}
                                    className="flex-1 bg-blue-500/40 hover:bg-blue-500 transition-colors"
                                    title={`Price: $${c.toFixed(2)}`}
                                  />
                                );
                              });
                            })()}
                          </div>
                        </div>

                        <div className="flex gap-2.5 pt-1">
                          <button
                            onClick={() => setImportPreview(null)}
                            className="flex-1 bg-transparent hover:bg-slate-800 border border-[#2D2D33] text-slate-400 hover:text-slate-200 font-semibold py-1.5 rounded text-xs transition-colors"
                          >
                            Cancel
                          </button>
                          <button
                            onClick={handleCommitImport}
                            className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-bold py-1.5 rounded text-xs transition-colors flex items-center justify-center gap-1"
                          >
                            <Check className="h-3 w-3" />
                            <span>Save to Workspace</span>
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="bg-[#0E0E11]/30 border border-[#2D2D33]/30 rounded p-3 space-y-2 text-[10px] text-slate-500">
                      <span className="font-semibold text-slate-400 block uppercase tracking-widest font-mono">Ticker Formatting Tips</span>
                      <ul className="list-disc pl-3.5 space-y-1">
                        <li>Stocks: use standard symbols (e.g., <code className="text-slate-300 font-mono">AAPL</code>, <code className="text-slate-300 font-mono">MSFT</code>, <code className="text-slate-300 font-mono">SPY</code>).</li>
                        <li>Crypto: append currency with a dash (e.g., <code className="text-slate-300 font-mono">BTC-USD</code>, <code className="text-slate-300 font-mono">ETH-USD</code>).</li>
                        <li>International: append the exchange suffix (e.g., <code className="text-slate-300 font-mono">BARC.L</code> for London, <code className="text-slate-300 font-mono">SAP.DE</code> for Frankfurt).</li>
                        <li>Currencies/Forex: append <code className="text-slate-300 font-mono">=X</code> (e.g., <code className="text-slate-300 font-mono">EURUSD=X</code>, <code className="text-slate-300 font-mono">GBPUSD=X</code>).</li>
                      </ul>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ==================== UNIVERSE BUILDER VIEW ==================== */}
          {activeTab === 'universe' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-100">Asset Universe Management</h1>
                <p className="text-xs text-slate-400 mt-1">Define, organize, and inspect dynamic index baskets to feed strategy engines.</p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Universes list */}
                <div className="bg-[#111114] border border-[#2D2D33] rounded p-5 space-y-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Baskets Selection</h3>
                  <div className="space-y-2">
                    {universes.map((u) => {
                      const meta = getUniverseMetadata(u);
                      return (
                        <button
                          key={u.id}
                          onClick={() => setActiveUniverseId(u.id)}
                          className={`w-full p-4 rounded text-left border transition-all space-y-2 ${
                            activeUniverseId === u.id
                              ? 'bg-blue-500/5 border-blue-500/30 text-slate-100'
                              : 'bg-[#0E0E11] border-[#2D2D33] text-slate-400 hover:border-zinc-700'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-200">{u.name}</span>
                            <span className="text-[9px] font-mono bg-slate-800 px-2 py-0.5 rounded text-slate-400">
                              {u.assetIds.length} Assets
                            </span>
                          </div>
                          <p className="text-[10px] text-slate-400 line-clamp-2 leading-relaxed">{u.description}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Universe Details & Diagnostics */}
                <div className="lg:col-span-2 bg-[#111114] border border-[#2D2D33] rounded p-6 space-y-6">
                  <div className="flex items-center justify-between border-b border-[#2D2D33] pb-4">
                    <div>
                      <h2 className="text-sm font-semibold text-slate-100">{activeUniverse?.name}</h2>
                      <span className="text-[10px] text-slate-500">Universe Identification: {activeUniverse?.id}</span>
                    </div>
                  </div>

                  {/* Diagnostis Ribbon */}
                  {activeUniverse && (
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 bg-[#0E0E11] p-4 rounded border border-[#2D2D33]">
                      <div>
                        <span className="text-[9px] font-mono text-slate-500 uppercase block">Timeline Coverage</span>
                        <span className="text-xs font-mono font-medium text-slate-200 mt-1 block">
                          {getUniverseMetadata(activeUniverse).coverage}
                        </span>
                      </div>
                      <div>
                        <span className="text-[9px] font-mono text-slate-500 uppercase block">Mean Daily Volatility</span>
                        <span className="text-xs font-mono font-medium text-slate-200 mt-1 block">
                          {getUniverseMetadata(activeUniverse).avgVolatility}
                        </span>
                      </div>
                      <div>
                        <span className="text-[9px] font-mono text-slate-500 uppercase block">Anomalous Gaps Count</span>
                        <span className="text-xs font-mono font-medium text-slate-200 mt-1 block text-amber-400">
                          {getUniverseMetadata(activeUniverse).missingCount}
                        </span>
                      </div>
                      <div>
                        <span className="text-[9px] font-mono text-slate-500 uppercase block">Underlying Assets</span>
                        <span className="text-xs font-mono font-medium text-slate-200 mt-1 block">
                          {getUniverseMetadata(activeUniverse).assetCount} holdings
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Asset Holdings Breakdown */}
                  <div className="space-y-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Constituent Assets</h3>
                    <div className="border border-[#2D2D33] rounded overflow-hidden text-xs">
                      <table className="w-full text-left">
                        <thead className="bg-[#0E0E11]/30 text-[10px] font-mono text-slate-500 border-b border-[#2D2D33]">
                          <tr>
                            <th className="p-3">Asset</th>
                            <th className="p-3">Asset Type</th>
                            <th className="p-3">Exchange</th>
                            <th className="p-3 text-right">Tick Size</th>
                          </tr>
                        </thead>
                        <tbody>
                          {activeUniverse?.assetIds.map(assetId => {
                            const asset = workspaceAssets.find(a => a.id === assetId)!;
                            return (
                              <tr key={assetId} className="border-b border-[#2D2D33]/40 hover:bg-[#16161A]">
                                <td className="p-3 font-semibold text-slate-200">{asset?.id} <span className="text-xs font-normal text-slate-400">({asset?.name})</span></td>
                                <td className="p-3"><span className="px-2 py-0.5 rounded text-[10px] font-mono bg-[#16161A] text-slate-400 border border-[#2D2D33]/40">{asset?.type}</span></td>
                                <td className="p-3 text-slate-400">{asset?.exchange}</td>
                                <td className="p-3 text-right font-mono text-slate-400">{asset?.tickSize}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ==================== FEATURE LAB VIEW ==================== */}
          {activeTab === 'feature_lab' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-100">Factor & Feature Engineering Lab</h1>
                <p className="text-xs text-slate-400 mt-1">Perform dynamic transformations on time series, inspect factors, and view standardized scores.</p>
              </div>

              {/* Selector Bar */}
              <div className="flex flex-wrap items-center justify-between gap-4 bg-[#111114] p-4 rounded border border-[#2D2D33]">
                <div className="flex items-center gap-4">
                  <span className="text-xs font-mono text-slate-500 uppercase">Target Asset:</span>
                  <select
                    value={selectedAssetId}
                    onChange={(e) => setSelectedAssetId(e.target.value)}
                    className="bg-[#0E0E11] border border-[#2D2D33] rounded text-xs p-2 text-slate-200 font-mono focus:border-blue-500 focus:outline-none"
                  >
                    {workspaceAssets.map(a => <option key={a.id} value={a.id}>{a.id} ({a.name})</option>)}
                  </select>
                </div>

                <div className="flex items-center gap-4">
                  <span className="text-xs font-mono text-slate-500 uppercase">Feature Transformation:</span>
                  <div className="flex gap-1.5">
                    {[
                      { id: 'sma20', label: 'SMA 20' },
                      { id: 'ema20', label: 'EMA 20' },
                      { id: 'volatility20', label: 'Rolling Vol 20' },
                      { id: 'rsi14', label: 'RSI 14' },
                      { id: 'drawdown', label: 'Drawdown' },
                    ].map((f) => (
                      <button
                        key={f.id}
                        onClick={() => setSelectedFeature(f.id)}
                        className={`px-3 py-1.5 rounded text-[10px] font-semibold font-mono transition-all border ${
                          selectedFeature === f.id
                            ? 'bg-blue-500/10 border-blue-500/30 text-blue-400'
                            : 'bg-[#0E0E11] border border-[#2D2D33] text-slate-400 hover:border-zinc-700'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Charts & Tables */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 space-y-4">
                  {normalizedMarketData[selectedAssetId] && (
                    <CustomChart
                      id="feature_lab_transform"
                      title={`${selectedAssetId} - ${selectedFeature.toUpperCase()} Overlay`}
                      valueLabel="Feature Value"
                      data={computeFeatures(normalizedMarketData[selectedAssetId]).slice(-120).map(f => ({
                        date: f.date,
                        value: (f as any)[selectedFeature],
                        secondaryValue: f.close // show original close price as guide
                      }))}
                      color="#818cf8" // indigo-400
                      secondaryLabel="Underlying Close"
                      secondaryColor="#475569"
                    />
                  )}
                </div>

                {/* Factor score cross-sectional breakdown */}
                <div className="bg-[#111114] border border-[#2D2D33] rounded p-5 space-y-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Cross-Sectional Factor Scores (Z-Scores)</h3>
                  <p className="text-[10px] text-slate-500">Relative scores standardized across the universe assets on current day.</p>
                  
                  <div className="space-y-4 max-h-[250px] overflow-y-auto pr-1">
                    {(() => {
                      const reports = computeCrossSectionalFactors(
                        Object.keys(normalizedMarketData).reduce((acc, id) => {
                          acc[id] = computeFeatures(normalizedMarketData[id]);
                          return acc;
                        }, {} as Record<string, CalculatedFeatures[]>)
                      );

                      if (reports.length === 0) return null;
                      const currentDayFactors = reports[reports.length - 1];

                      return currentDayFactors.factors.map(f => {
                        const isMain = f.assetId === selectedAssetId;
                        return (
                          <div key={f.assetId} className={`p-3 rounded border ${isMain ? 'border-blue-500/40 bg-blue-500/5' : 'border-[#2D2D33] bg-[#0E0E11]/40'} space-y-2`}>
                            <div className="flex items-center justify-between text-xs font-bold text-slate-200">
                              <span>{f.assetId}</span>
                              <span className="font-mono text-blue-400">Trend Score: {f.trendStrength}</span>
                            </div>
                            <div className="grid grid-cols-2 gap-1 text-[9px] font-mono text-slate-500">
                              <div>Momentum: <span className="text-slate-300">{f.momentum}</span></div>
                              <div>Mean Reversion: <span className="text-slate-300">{f.meanReversion}</span></div>
                              <div>Volatility Score: <span className="text-slate-300">{f.volatility}</span></div>
                              <div>Liquidity Score: <span className="text-slate-300">{f.liquidity}</span></div>
                            </div>
                          </div>
                        );
                      });
                    })()}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ==================== STRATEGY STUDIO VIEW ==================== */}
          {activeTab === 'strategy_studio' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-100">Strategy Construction Studio</h1>
                <p className="text-xs text-slate-400 mt-1">Configure entry thresholds, rebalance intervals, risk gates, and load parameters to run backtests.</p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Strategy catalog */}
                <div className="space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Built-in Alpha Strategies</h3>
                  <div className="space-y-3">
                    {STRATEGIES.map((strat) => (
                      <button
                        key={strat.id}
                        onClick={() => setActiveStrategyId(strat.id)}
                        className={`w-full p-5 rounded border text-left transition-all space-y-3 ${
                          activeStrategyId === strat.id
                            ? 'bg-blue-500/5 border-blue-500/30 text-slate-100 shadow-lg'
                            : 'bg-[#111114] border border-[#2D2D33] text-slate-400 hover:border-zinc-700'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-semibold text-slate-200">{strat.name}</span>
                          <ChevronRight className="h-4 w-4 text-slate-500" />
                        </div>
                        <p className="text-[11px] leading-relaxed text-slate-400">{strat.description}</p>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Parameters configuration panel */}
                <div className="lg:col-span-2 bg-[#111114] border border-[#2D2D33] rounded p-6 space-y-6">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Configuration Panel - {STRATEGIES.find(s => s.id === activeStrategyId)?.name}
                  </h3>

                  {/* Backtest Config Parameters */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* Strategy Param Sliders */}
                    <div className="space-y-4">
                      <h4 className="text-[11px] font-mono text-slate-500 uppercase tracking-wider border-b border-[#2D2D33] pb-2">Hyperparameters</h4>
                      
                      {activeStrategyId === 'momentum_rotation' && (
                        <div className="space-y-4 text-xs">
                          <div>
                            <div className="flex justify-between text-slate-300 font-mono mb-1.5">
                              <span>Lookback Window (days)</span>
                              <span className="text-blue-400 font-bold">{strategyParams[activeStrategyId]?.lookback ?? 20}d</span>
                            </div>
                            <input
                              type="range" min="5" max="60" step="5"
                              value={Number(strategyParams[activeStrategyId]?.lookback ?? 20)}
                              onChange={(e) => handleUpdateParam(activeStrategyId, 'lookback', parseInt(e.target.value))}
                              className="w-full accent-blue-500 cursor-pointer"
                            />
                          </div>

                          <div>
                            <div className="flex justify-between text-slate-300 font-mono mb-1.5">
                              <span>Assets Count limit (Holdings)</span>
                              <span className="text-blue-400 font-bold">Top {strategyParams[activeStrategyId]?.nAssets ?? 2}</span>
                            </div>
                            <input
                              type="range" min="1" max="5" step="1"
                              value={Number(strategyParams[activeStrategyId]?.nAssets ?? 2)}
                              onChange={(e) => handleUpdateParam(activeStrategyId, 'nAssets', parseInt(e.target.value))}
                              className="w-full accent-blue-500 cursor-pointer"
                            />
                          </div>

                          <div>
                            <div className="flex justify-between text-slate-300 font-mono mb-1.5">
                              <span>Volatility threshold Filter</span>
                              <span className="text-blue-400 font-bold">{(Number(strategyParams[activeStrategyId]?.volThreshold ?? 0.40) * 100).toFixed(0)}%</span>
                            </div>
                            <input
                              type="range" min="0.10" max="0.80" step="0.05"
                              value={Number(strategyParams[activeStrategyId]?.volThreshold ?? 0.40)}
                              onChange={(e) => handleUpdateParam(activeStrategyId, 'volThreshold', parseFloat(e.target.value))}
                              className="w-full accent-blue-500 cursor-pointer"
                            />
                          </div>
                        </div>
                      )}

                      {activeStrategyId === 'mean_reversion_basket' && (
                        <div className="space-y-4 text-xs">
                          <div>
                            <div className="flex justify-between text-slate-300 font-mono mb-1.5">
                              <span>SMA Base Window</span>
                              <span className="text-blue-400 font-bold">{strategyParams[activeStrategyId]?.maWindow ?? 20}d</span>
                            </div>
                            <input
                              type="range" min="5" max="50" step="5"
                              value={Number(strategyParams[activeStrategyId]?.maWindow ?? 20)}
                              onChange={(e) => handleUpdateParam(activeStrategyId, 'maWindow', parseInt(e.target.value))}
                              className="w-full accent-blue-500 cursor-pointer"
                            />
                          </div>

                          <div>
                            <div className="flex justify-between text-slate-300 font-mono mb-1.5">
                              <span>Trigger Entry Threshold</span>
                              <span className="text-blue-400 font-bold">{(Number(strategyParams[activeStrategyId]?.entryThreshold ?? -0.04) * 100).toFixed(1)}%</span>
                            </div>
                            <input
                              type="range" min="-0.12" max="-0.01" step="0.01"
                              value={Number(strategyParams[activeStrategyId]?.entryThreshold ?? -0.04)}
                              onChange={(e) => handleUpdateParam(activeStrategyId, 'entryThreshold', parseFloat(e.target.value))}
                              className="w-full accent-blue-500 cursor-pointer"
                            />
                          </div>

                          <div>
                            <div className="flex justify-between text-slate-300 font-mono mb-1.5">
                              <span>Target Exit Threshold</span>
                              <span className="text-blue-400 font-bold">+{(Number(strategyParams[activeStrategyId]?.exitThreshold ?? 0.01) * 100).toFixed(1)}%</span>
                            </div>
                            <input
                              type="range" min="0.0" max="0.10" step="0.01"
                              value={Number(strategyParams[activeStrategyId]?.exitThreshold ?? 0.01)}
                              onChange={(e) => handleUpdateParam(activeStrategyId, 'exitThreshold', parseFloat(e.target.value))}
                              className="w-full accent-blue-500 cursor-pointer"
                            />
                          </div>
                        </div>
                      )}

                      {activeStrategyId === 'volatility_target' && (
                        <div className="space-y-4 text-xs">
                          <div>
                            <div className="flex justify-between text-slate-300 font-mono mb-1.5">
                              <span>Target Annualized Volatility</span>
                              <span className="text-blue-400 font-bold">{(Number(strategyParams[activeStrategyId]?.targetVol ?? 0.12) * 100).toFixed(1)}%</span>
                            </div>
                            <input
                              type="range" min="0.05" max="0.30" step="0.01"
                              value={Number(strategyParams[activeStrategyId]?.targetVol ?? 0.12)}
                              onChange={(e) => handleUpdateParam(activeStrategyId, 'targetVol', parseFloat(e.target.value))}
                              className="w-full accent-blue-500 cursor-pointer"
                            />
                          </div>

                          <div>
                            <div className="flex justify-between text-slate-300 font-mono mb-1.5">
                              <span>Max Leverage Bound</span>
                              <span className="text-blue-400 font-bold">{strategyParams[activeStrategyId]?.maxLeverage ?? 1.2}x</span>
                            </div>
                            <input
                              type="range" min="1.0" max="2.0" step="0.1"
                              value={Number(strategyParams[activeStrategyId]?.maxLeverage ?? 1.2)}
                              onChange={(e) => handleUpdateParam(activeStrategyId, 'maxLeverage', parseFloat(e.target.value))}
                              className="w-full accent-blue-500 cursor-pointer"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Backtest environment and sizing controls */}
                    <div className="space-y-4">
                      <h4 className="text-[11px] font-mono text-slate-500 uppercase tracking-wider border-b border-slate-900 pb-2">Simulation Settings</h4>
                      
                      <div className="space-y-3.5 text-xs">
                        <div>
                          <label className="block text-slate-400 mb-1">Starting Capital ($)</label>
                          <input
                            type="number"
                            value={backtestCapital}
                            onChange={(e) => setBacktestCapital(parseInt(e.target.value) || 10000)}
                            className="w-full bg-slate-950 border border-slate-900 rounded-lg p-2.5 font-mono focus:border-emerald-500 focus:outline-none"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-slate-400 mb-1">Fee rate (bps)</label>
                            <input
                              type="number" step="1"
                              value={backtestCost * 10000}
                              onChange={(e) => setBacktestCost((parseFloat(e.target.value) || 0) / 10000)}
                              className="w-full bg-[#0E0E11] border border-[#2D2D33] rounded p-2.5 font-mono text-slate-200 focus:border-blue-500 focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-slate-400 mb-1">Slippage (bps)</label>
                            <input
                              type="number" step="1"
                              value={backtestSlippage * 10000}
                              onChange={(e) => setBacktestSlippage((parseFloat(e.target.value) || 0) / 10000)}
                              className="w-full bg-[#0E0E11] border border-[#2D2D33] rounded p-2.5 font-mono text-slate-200 focus:border-blue-500 focus:outline-none"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-slate-400 mb-1">Start Date</label>
                            <input
                              type="date"
                              value={backtestRange.start}
                              onChange={(e) => setBacktestRange(prev => ({ ...prev, start: e.target.value }))}
                              className="w-full bg-[#0E0E11] border border-[#2D2D33] rounded p-2 font-mono text-slate-200 focus:border-blue-500 focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-slate-400 mb-1">End Date</label>
                            <input
                              type="date"
                              value={backtestRange.end}
                              onChange={(e) => setBacktestRange(prev => ({ ...prev, end: e.target.value }))}
                              className="w-full bg-[#0E0E11] border border-[#2D2D33] rounded p-2 font-mono text-slate-200 focus:border-blue-500 focus:outline-none"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-[#2D2D33] flex justify-end">
                    <button
                      onClick={handleRunBacktest}
                      disabled={isBacktesting}
                      className="bg-blue-600 text-white font-bold px-6 py-3 rounded text-xs hover:bg-blue-700 active:scale-95 transition-all flex items-center gap-2"
                    >
                      {isBacktesting ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          RUNNING BACKTEST ENGINE...
                        </>
                      ) : (
                        <>
                          <Play className="h-4 w-4 fill-current" />
                          LAUNCH SIMULATION RUN
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ==================== BACKTEST LAB VIEW ==================== */}
          {activeTab === 'backtest' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-100">Backtest Performance Lab</h1>
                <p className="text-xs text-slate-400 mt-1">Review the historical trade records, drawdowns, exposures, and request full AI analysis reports.</p>
              </div>

              {activeBacktest ? (
                <div className="space-y-8">
                  {/* Performance stats grids */}
                  <div className="grid grid-cols-2 md:grid-cols-6 gap-4">
                    {(Object.values(activeBacktest.metrics) as Metric[]).slice(0, 6).map((m) => (
                      <div key={m.id} className="bg-[#111114] border border-[#2D2D33] rounded p-4 text-center">
                        <span className="block text-[9px] font-mono text-slate-500 uppercase tracking-widest">{m.name}</span>
                        <span className="block text-lg font-mono font-bold text-slate-200 mt-1">{m.formattedValue}</span>
                      </div>
                    ))}
                  </div>

                  {/* Dual Chart overlays (Equity and Drawdown) */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <CustomChart
                      id="backtest_equity"
                      title={`${activeBacktest.strategyName} - Compounding Equity Curve`}
                      valueLabel="Equity Balance"
                      currencyFormat={true}
                      data={activeBacktest.equityCurve.map(b => ({ date: b.date, value: b.value }))}
                    />

                    <CustomChart
                      id="backtest_drawdown"
                      title={`${activeBacktest.strategyName} - Peak-to-Valley Drawdown Profile`}
                      valueLabel="Drawdown"
                      isDrawdown={true}
                      color="#f43f5e" // rose-500
                      data={activeBacktest.equityCurve.map((b, idx) => {
                        // calculate running max to produce drawdown list
                        const slice = activeBacktest.equityCurve.slice(0, idx + 1);
                        const peakVal = Math.max(...slice.map(s => s.value));
                        const dd = peakVal > 0 ? (b.value - peakVal) / peakVal : 0;
                        return { date: b.date, value: dd };
                      })}
                    />
                  </div>

                  {/* Gemini AI Performance Analyst block */}
                  <div className="bg-[#111114] border border-[#2D2D33] rounded p-6 space-y-4">
                    <div className="flex items-center justify-between border-b border-[#2D2D33] pb-3">
                      <div className="flex items-center gap-2">
                        <Sparkles className="h-5 w-5 text-blue-400" />
                        <h3 className="text-sm font-semibold text-slate-100">AI Quant Strategist Report</h3>
                      </div>
                      <button
                        onClick={handleAskGeminiAnalysis}
                        disabled={isAnalyzing}
                        className="bg-blue-500/10 text-blue-400 border border-blue-500/20 text-xs px-4 py-2 rounded font-semibold hover:bg-blue-500/15 flex items-center gap-2"
                      >
                        {isAnalyzing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                        Generate Intelligence Analysis
                      </button>
                    </div>

                    {aiAnalysis ? (
                      <div className="bg-[#0E0E11] rounded p-5 border border-[#2D2D33] text-xs text-slate-300 leading-relaxed max-h-80 overflow-y-auto whitespace-pre-wrap font-sans prose prose-invert">
                        {aiAnalysis}
                      </div>
                    ) : (
                      <div className="flex flex-col items-center justify-center py-6 text-slate-500 text-xs gap-2">
                        <HelpCircle className="h-8 w-8 text-slate-700" />
                        <span>Click the button above to request Gemini to synthesize parameters, analyze Sortino downside risks, and outline structural improvements.</span>
                      </div>
                    )}
                  </div>

                  {/* Trades ledger */}
                  <div className="bg-[#111114] border border-[#2D2D33] rounded p-5 space-y-4">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Execution Trade Blotter Ledger</h3>
                    
                    <div className="border border-[#2D2D33] rounded overflow-hidden text-xs max-h-80 overflow-y-auto">
                      <table className="w-full text-left">
                        <thead className="bg-[#0E0E11]/30 text-[10px] font-mono text-slate-500 border-b border-[#2D2D33]">
                          <tr>
                            <th className="p-3">Trade ID</th>
                            <th className="p-3">Asset</th>
                            <th className="p-3">Side</th>
                            <th className="p-3 text-right">Fill Price</th>
                            <th className="p-3 text-right">Qty</th>
                            <th className="p-3 text-right">Commission Fee</th>
                            <th className="p-3 text-right">Realized PnL</th>
                          </tr>
                        </thead>
                        <tbody>
                          {activeBacktest.trades.length === 0 ? (
                            <tr>
                              <td colSpan={7} className="p-6 text-center text-slate-500 font-mono">No trades generated during this epoch.</td>
                            </tr>
                          ) : (
                            activeBacktest.trades.slice().reverse().map((t, idx) => (
                              <tr key={idx} className="border-b border-[#2D2D33]/40 hover:bg-[#16161A]">
                                <td className="p-3 font-mono text-slate-400">{t.id}</td>
                                <td className="p-3 font-semibold text-slate-200">{t.assetId}</td>
                                <td className="p-3">
                                  <span className={`px-2 py-0.5 rounded text-[10px] font-mono ${t.side === 'BUY' ? 'bg-emerald-500/10 text-emerald-400' : 'bg-rose-500/10 text-rose-400'}`}>
                                    {t.side}
                                  </span>
                                </td>
                                <td className="p-3 text-right font-mono">${t.price.toLocaleString()}</td>
                                <td className="p-3 text-right font-mono text-slate-300">{t.quantity.toLocaleString()}</td>
                                <td className="p-3 text-right font-mono text-slate-400">${t.cost.toFixed(2)}</td>
                                <td className={`p-3 text-right font-mono font-semibold ${t.realizedPnL > 0 ? 'text-emerald-400' : t.realizedPnL < 0 ? 'text-rose-400' : 'text-slate-400'}`}>
                                  {t.realizedPnL !== 0 ? `$${t.realizedPnL.toLocaleString()}` : '-'}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="h-96 flex flex-col items-center justify-center rounded-xl border border-slate-800 bg-slate-900/10 text-xs text-slate-500 gap-3">
                  <Play className="h-10 w-10 text-slate-700" />
                  <span>No strategy simulated yet. Head over to the Strategy Studio configuration tab!</span>
                </div>
              )}
            </div>
          )}

          {/* ==================== PORTFOLIO VIEW ==================== */}
          {activeTab === 'portfolio' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-100">Simulated Active Portfolio</h1>
                <p className="text-xs text-slate-400 mt-1">Detailed structural analysis of current allocation, risk contributors, and dollar weights.</p>
              </div>

              {activeBacktest && activeBacktest.trades.length > 0 ? (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  {/* Allocation Table */}
                  <div className="lg:col-span-2 bg-[#111114] border border-[#2D2D33] rounded p-5 space-y-4">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Current Position Holdings</h3>
                    
                    <div className="border border-[#2D2D33] rounded overflow-hidden text-xs">
                      <table className="w-full text-left">
                        <thead className="bg-[#0E0E11]/30 text-[10px] font-mono text-slate-500 border-b border-[#2D2D33]">
                          <tr>
                            <th className="p-3">Asset</th>
                            <th className="p-3 text-right">Holdings Qty</th>
                            <th className="p-3 text-right">Mark Price</th>
                            <th className="p-3 text-right">Market Value</th>
                            <th className="p-3 text-right">Allocation Weight</th>
                          </tr>
                        </thead>
                        <tbody>
                          {/* Aggregate final holdings */}
                          {(() => {
                            const finalHoldings: Record<string, { qty: number; entryPrice: number }> = {};
                            activeBacktest.trades.forEach(t => {
                              if (!finalHoldings[t.assetId]) finalHoldings[t.assetId] = { qty: 0, entryPrice: 0 };
                              if (t.side === 'BUY') {
                                finalHoldings[t.assetId].entryPrice = ((finalHoldings[t.assetId].qty * finalHoldings[t.assetId].entryPrice) + (t.quantity * t.price)) / (finalHoldings[t.assetId].qty + t.quantity);
                                finalHoldings[t.assetId].qty += t.quantity;
                              } else {
                                finalHoldings[t.assetId].qty -= t.quantity;
                              }
                            });

                            const items = Object.entries(finalHoldings)
                              .filter(([_, h]) => h.qty > 0.0001)
                              .map(([id, h]) => {
                                const currentPrice = normalizedMarketData[id]?.[normalizedMarketData[id].length - 1]?.close || h.entryPrice;
                                const mValue = h.qty * currentPrice;
                                return { id, h, currentPrice, mValue };
                              });

                            const portfolioNAV = activeBacktest.startingCapital + activeBacktest.trades.reduce((sum, t) => {
                              if (t.side === 'BUY') return sum - t.cost;
                              return sum + t.realizedPnL - t.cost;
                            }, 0);

                            if (items.length === 0) {
                              return (
                                <tr>
                                  <td colSpan={5} className="p-6 text-center text-slate-500 font-mono">Portfolio has been fully liquidated to cash.</td>
                                </tr>
                              );
                            }

                            return items.map(({ id, h, currentPrice, mValue }) => (
                              <tr key={id} className="border-b border-[#2D2D33]/40 hover:bg-[#16161A]">
                                <td className="p-3 font-semibold text-slate-200">{id}</td>
                                <td className="p-3 text-right font-mono text-slate-300">{h.qty.toLocaleString()}</td>
                                <td className="p-3 text-right font-mono">${currentPrice.toLocaleString()}</td>
                                <td className="p-3 text-right font-mono text-emerald-400">${mValue.toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
                                <td className="p-3 text-right font-mono text-slate-200">{(mValue / portfolioNAV * 100).toFixed(2)}%</td>
                              </tr>
                            ));
                          })()}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Portfolio Exposure breakdown */}
                  <div className="bg-[#111114] border border-[#2D2D33] rounded p-5 space-y-4">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Exposure Profile Summary</h3>
                    
                    <div className="space-y-4">
                      {/* Asset Class Weight Chart */}
                      <div className="space-y-2">
                        <span className="text-[10px] font-mono text-slate-500 uppercase">Equities Exposure</span>
                        <div className="w-full bg-[#0E0E11] rounded-full h-3 overflow-hidden border border-[#2D2D33]">
                          <div className="bg-blue-600 h-full rounded-full" style={{ width: '60%' }}></div>
                        </div>
                        <span className="text-[9px] font-mono text-slate-400 block text-right">60% of NAV</span>
                      </div>

                      <div className="space-y-2">
                        <span className="text-[10px] font-mono text-slate-500 uppercase">Digital Assets (Crypto)</span>
                        <div className="w-full bg-[#0E0E11] rounded-full h-3 overflow-hidden border border-[#2D2D33]">
                          <div className="bg-blue-400 h-full rounded-full" style={{ width: '30%' }}></div>
                        </div>
                        <span className="text-[9px] font-mono text-slate-400 block text-right">30% of NAV</span>
                      </div>

                      <div className="space-y-2">
                        <span className="text-[10px] font-mono text-slate-500 uppercase">Liquid Cash Buffer</span>
                        <div className="w-full bg-[#0E0E11] rounded-full h-3 overflow-hidden border border-[#2D2D33]">
                          <div className="bg-zinc-600 h-full rounded-full" style={{ width: '10%' }}></div>
                        </div>
                        <span className="text-[9px] font-mono text-slate-400 block text-right">10% of NAV</span>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="h-64 flex items-center justify-center rounded-xl border border-slate-800 bg-slate-900/10 text-xs text-slate-500">
                  Run a strategy backtest to generate active positions.
                </div>
              )}
            </div>
          )}

          {/* ==================== RISK CENTER VIEW ==================== */}
          {activeTab === 'risk_center' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-100">Scenario Analytics & Risk Center</h1>
                <p className="text-xs text-slate-400 mt-1">Value at Risk parametric metrics, stress testing matrix, and cross-asset correlations.</p>
              </div>

              {riskReport ? (
                <div className="space-y-8">
                  {/* Metric Block */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <div className="bg-[#111114] border border-[#2D2D33] rounded p-5">
                      <span className="text-[10px] font-mono text-slate-500 uppercase tracking-widest block">Value at Risk (1-day 95%)</span>
                      <span className="block text-2xl font-mono font-bold text-rose-400 mt-1.5">${riskReport.valueAtRisk.toLocaleString()}</span>
                      <span className="block text-[9px] text-slate-500 font-mono mt-1">Parametric Var normal model proxy</span>
                    </div>

                    <div className="bg-[#111114] border border-[#2D2D33] rounded p-5">
                      <span className="text-[10px] font-mono text-slate-500 uppercase tracking-widest block">Conditional VaR (Expected Shortfall)</span>
                      <span className="block text-2xl font-mono font-bold text-rose-500 mt-1.5">${riskReport.conditionalValueAtRisk.toLocaleString()}</span>
                      <span className="block text-[9px] text-slate-500 font-mono mt-1">Mean of tail losses exceeding VaR limit</span>
                    </div>

                    <div className="bg-[#111114] border border-[#2D2D33] rounded p-5">
                      <span className="text-[10px] font-mono text-slate-500 uppercase tracking-widest block">Portfolio Annualized Volatility</span>
                      <span className="block text-2xl font-mono font-bold text-slate-100 mt-1.5">{(riskReport.volatility * 100).toFixed(2)}%</span>
                      <span className="block text-[9px] text-slate-500 font-mono mt-1">Dynamic covariance weighted vol</span>
                    </div>
                  </div>

                  {/* ==================== INTERACTIVE SCENARIO MODELER & SHOCK ADJUSTER ==================== */}
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    {/* Controller and sliders (col-span-2) */}
                    <div className="lg:col-span-2 bg-[#111114] border border-[#2D2D33] rounded p-5 space-y-5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#2D2D33] pb-4">
                        <div>
                          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">Interactive Macro Stress Modeler</h3>
                          <p className="text-[10px] text-slate-500 font-mono">Tweak individual asset shocks and macro multiplier in real-time</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={handleAddCustomScenario}
                            className="bg-blue-600 hover:bg-blue-700 text-white font-mono text-[10px] font-bold px-3 py-1.5 rounded flex items-center gap-1.5 transition-all cursor-pointer"
                          >
                            <Plus className="h-3 w-3" /> New Custom
                          </button>
                          <button
                            onClick={handleResetScenarios}
                            className="bg-zinc-800 hover:bg-zinc-700 text-slate-300 border border-[#2D2D33] font-mono text-[10px] font-bold px-3 py-1.5 rounded flex items-center gap-1.5 transition-all cursor-pointer"
                          >
                            <RefreshCw className="h-3 w-3" /> Reset All
                          </button>
                        </div>
                      </div>

                      {/* Dropdown & Multiplier Row */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <span className="text-[10px] font-mono text-slate-500 uppercase">Select Active Stress Event</span>
                          <div className="flex items-center gap-2">
                            <select
                              value={selectedScenarioId}
                              onChange={(e) => {
                                setSelectedScenarioId(e.target.value);
                                setScenarioMultiplier(1.0); // Reset multiplier when switching
                              }}
                              className="flex-1 bg-[#0E0E11] border border-[#2D2D33] text-xs text-slate-200 rounded px-3 py-2 focus:border-blue-500 focus:outline-none font-sans"
                            >
                              {scenarios.map(sc => (
                                <option key={sc.id} value={sc.id}>
                                  {sc.name} {sc.id.startsWith('custom_') ? '(Custom)' : ''}
                                </option>
                              ))}
                            </select>
                            {selectedScenarioId.startsWith('custom_') && (
                              <button
                                onClick={() => handleDeleteCustomScenario(selectedScenarioId)}
                                className="bg-rose-950/40 hover:bg-rose-900/40 text-rose-400 border border-rose-900/40 p-2 rounded transition-all cursor-pointer"
                                title="Delete Custom Scenario"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Severity Multiplier Slider */}
                        <div className="space-y-1.5 bg-[#0E0E11] border border-[#2D2D33]/60 rounded p-3">
                          <div className="flex justify-between text-[10px] font-mono text-slate-500 uppercase">
                            <span>Stress Severity Scale</span>
                            <span className="text-blue-400 font-bold">{scenarioMultiplier.toFixed(1)}x</span>
                          </div>
                          <input
                            type="range"
                            min="0.1"
                            max="3.0"
                            step="0.1"
                            value={scenarioMultiplier}
                            onChange={(e) => setScenarioMultiplier(parseFloat(e.target.value))}
                            className="w-full accent-blue-500 bg-[#111114] h-1.5 rounded-lg cursor-pointer"
                          />
                          <div className="flex justify-between text-[8px] text-slate-500 font-mono">
                            <span>0.1x (Mild)</span>
                            <span>1.0x (Standard)</span>
                            <span>3.0x (Hyper Crash)</span>
                          </div>
                        </div>
                      </div>

                      {/* Scenario Narrative and Details */}
                      {(() => {
                        const activeScenario = scenarios.find(s => s.id === selectedScenarioId) || scenarios[0];
                        return (
                          <div className="bg-[#0E0E11]/40 border border-[#2D2D33]/40 p-3.5 rounded space-y-4">
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                              <div className="md:col-span-1">
                                <label className="text-[10px] font-mono text-slate-500 uppercase block mb-1">Scenario Name</label>
                                <input
                                  type="text"
                                  value={activeScenario.name}
                                  onChange={(e) => {
                                    const newName = e.target.value;
                                    setScenarios(prev => prev.map(sc => sc.id === selectedScenarioId ? { ...sc, name: newName } : sc));
                                  }}
                                  className="w-full bg-[#0E0E11] border border-[#2D2D33] rounded text-xs text-slate-200 px-3 py-1.5 focus:border-blue-500 focus:outline-none font-sans"
                                  placeholder="E.g., High Inflation"
                                />
                              </div>
                              <div className="md:col-span-2">
                                <label className="text-[10px] font-mono text-slate-500 uppercase block mb-1">Macro Narrative / Narrative Description</label>
                                <input
                                  type="text"
                                  value={activeScenario.description}
                                  onChange={(e) => {
                                    const newDesc = e.target.value;
                                    setScenarios(prev => prev.map(sc => sc.id === selectedScenarioId ? { ...sc, description: newDesc } : sc));
                                  }}
                                  className="w-full bg-[#0E0E11] border border-[#2D2D33] rounded text-xs text-slate-200 px-3 py-1.5 focus:border-blue-500 focus:outline-none font-sans"
                                  placeholder="E.g., Sudden commodity price spikes and supply chain disruptions."
                                />
                              </div>
                            </div>

                            {/* Sliders for each Asset Return */}
                            <div className="space-y-3 pt-1">
                              <div className="text-[10px] font-mono text-slate-500 uppercase border-b border-[#2D2D33] pb-1.5 flex justify-between">
                                <span>Adjust Asset Shocks (Base Return before multiplier)</span>
                                <span>Portfolio Weight & Projected Dollar Impact</span>
                              </div>
                              <div className="grid grid-cols-1 gap-3 max-h-[260px] overflow-y-auto pr-1">
                                {workspaceAssets.map(asset => {
                                  const baseVal = activeScenario.assetReturns[asset.id] ?? 0.0;
                                  const scaledVal = baseVal * scenarioMultiplier;
                                  
                                  // Get weight and market value
                                  const pos = activePositions[asset.id];
                                  const weight = pos ? pos.weight || (riskReport.portfolioValue > 0 ? pos.marketValue / riskReport.portfolioValue : 0) : 0;
                                  const mValue = pos ? pos.marketValue : 0;
                                  const dollarImpact = mValue * scaledVal;

                                  let textClass = 'text-slate-400';
                                  if (scaledVal < 0) textClass = 'text-rose-400 font-bold';
                                  else if (scaledVal > 0) textClass = 'text-emerald-400 font-bold';

                                  return (
                                    <div key={asset.id} className="space-y-1 bg-[#0E0E11]/30 p-2.5 rounded border border-[#2D2D33]/30">
                                      <div className="flex justify-between items-center text-xs">
                                        <div className="flex items-center gap-2">
                                          <span className="font-bold text-slate-200 w-16">{asset.id}</span>
                                          <span className="text-[10px] text-slate-500 hidden sm:inline truncate max-w-[150px]">{asset.name}</span>
                                        </div>
                                        <div className="flex items-center gap-4 font-mono text-[10px]">
                                          <span className="text-slate-500">Weight: <span className="text-slate-300">{(weight * 100).toFixed(1)}%</span></span>
                                          <span className={dollarImpact < 0 ? 'text-rose-400' : dollarImpact > 0 ? 'text-emerald-400' : 'text-slate-500'}>
                                            {dollarImpact < 0 ? '-' : dollarImpact > 0 ? '+' : ''}${Math.abs(dollarImpact).toLocaleString(undefined, { maximumFractionDigits: 0 })}
                                          </span>
                                          <span className={`w-18 text-right ${textClass}`}>
                                            {(scaledVal * 100).toFixed(1)}%
                                          </span>
                                        </div>
                                      </div>
                                      <div className="flex items-center gap-3">
                                        <input
                                          type="range"
                                          min="-1.00"
                                          max="1.00"
                                          step="0.01"
                                          value={baseVal}
                                          onChange={(e) => {
                                            const v = parseFloat(e.target.value);
                                            setScenarios(prev => prev.map(sc => {
                                              if (sc.id === selectedScenarioId) {
                                                return {
                                                  ...sc,
                                                  assetReturns: {
                                                    ...sc.assetReturns,
                                                    [asset.id]: v
                                                  }
                                                };
                                              }
                                              return sc;
                                            }));
                                          }}
                                          className="flex-1 accent-blue-500 bg-[#111114] h-1 rounded-lg cursor-pointer"
                                        />
                                        <span className="text-[9px] font-mono text-slate-500 w-8 text-right">
                                          {(baseVal * 100).toFixed(0)}%
                                        </span>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        );
                      })()}
                    </div>

                    {/* Live Analyzer (col-span-1) */}
                    <div className="bg-[#111114] border border-[#2D2D33] rounded p-5 flex flex-col justify-between">
                      <div className="space-y-4">
                        <div className="border-b border-[#2D2D33] pb-3">
                          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">Real-Time Impact Liveboard</h3>
                          <p className="text-[10px] text-slate-500 font-mono">Dynamic exposure analysis for selected event</p>
                        </div>

                        {(() => {
                          const activeStressResult = riskReport.stressTestResults.find(s => s.scenarioId === selectedScenarioId) || riskReport.stressTestResults[0];
                          const activeScenario = scenarios.find(s => s.id === selectedScenarioId) || scenarios[0];
                          if (!activeStressResult) return null;

                          const isNegative = activeStressResult.expectedLossPct < 0;
                          const lossPct = Math.abs(activeStressResult.expectedLossPct * 100);
                          const lossVal = Math.abs(activeStressResult.estimatedLossValue);

                          // Risk Rating logic
                          let riskRating = 'Minimal Impact';
                          let ratingColor = 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20';
                          if (lossPct > 25) {
                            riskRating = 'Systemic Liquidation';
                            ratingColor = 'text-rose-500 bg-rose-500/10 border-rose-500/20 animate-pulse';
                          } else if (lossPct > 10) {
                            riskRating = 'Severe Drawdown';
                            ratingColor = 'text-rose-400 bg-rose-500/10 border-rose-500/20';
                          } else if (lossPct > 2) {
                            riskRating = 'Moderate Drawdown';
                            ratingColor = 'text-amber-400 bg-amber-500/10 border-amber-500/20';
                          }

                          return (
                            <div className="space-y-6">
                              {/* Giant Metric Block */}
                              <div className="bg-[#0E0E11] border border-[#2D2D33] rounded p-5 text-center space-y-2">
                                <span className="text-[9px] font-mono text-slate-500 uppercase tracking-widest block">Projected Portfolio Impact</span>
                                <span className={`block text-3xl font-mono font-bold ${isNegative ? 'text-rose-400' : 'text-emerald-400'}`}>
                                  {isNegative ? '-' : '+'}{lossPct.toFixed(2)}%
                                </span>
                                <span className="block text-sm font-mono text-slate-400 font-semibold">
                                  {isNegative ? '-' : '+'}${lossVal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </span>
                                <div className="pt-2">
                                  <span className={`inline-flex items-center px-2 py-0.5 rounded text-[9px] font-mono uppercase tracking-wider border ${ratingColor}`}>
                                    {riskRating}
                                  </span>
                                </div>
                              </div>

                              {/* Asset specific contribution list */}
                              <div className="space-y-3">
                                <span className="text-[9px] font-mono text-slate-500 uppercase tracking-widest block">Holding-Level Stress P&L Contribution</span>
                                <div className="space-y-2.5 max-h-[180px] overflow-y-auto pr-1">
                                  {Object.keys(activePositions).length === 0 ? (
                                    <div className="text-center py-4 text-[10px] text-slate-500 font-mono">
                                      No active positions in current portfolio.
                                    </div>
                                  ) : (
                                    Object.values(activePositions).map(pos => {
                                      const assetId = pos.assetId;
                                      const assetShock = (activeScenario.assetReturns[assetId] ?? 0.0) * scenarioMultiplier;
                                      const assetPL = pos.marketValue * assetShock;
                                      
                                      let pnlColor = 'text-slate-400';
                                      if (assetPL < 0) pnlColor = 'text-rose-400';
                                      else if (assetPL > 0) pnlColor = 'text-emerald-400';

                                      return (
                                        <div key={assetId} className="space-y-1 text-xs">
                                          <div className="flex justify-between font-mono text-[10px]">
                                            <span className="font-bold text-slate-300">{assetId}</span>
                                            <span className={pnlColor}>
                                              {assetPL < 0 ? '-' : assetPL > 0 ? '+' : ''}${Math.abs(assetPL).toLocaleString(undefined, { maximumFractionDigits: 0 })}
                                            </span>
                                          </div>
                                          
                                          {/* Mini visual indicator */}
                                          <div className="w-full bg-[#0E0E11] rounded-full h-1 overflow-hidden border border-[#2D2D33]/40">
                                            <div 
                                              className={`h-full rounded-full ${assetPL < 0 ? 'bg-rose-500' : assetPL > 0 ? 'bg-emerald-500' : 'bg-slate-700'}`}
                                              style={{ width: `${Math.min(100, Math.max(2, Math.abs(assetPL / (lossVal || 1)) * 100))}%` }}
                                            ></div>
                                          </div>
                                          
                                          <div className="flex justify-between text-[8px] text-slate-500 font-mono">
                                            <span>Holdings: ${pos.marketValue.toLocaleString(undefined, { maximumFractionDigits: 0 })}</span>
                                            <span>Shock: {(assetShock * 100).toFixed(1)}%</span>
                                          </div>
                                        </div>
                                      );
                                    })
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })()}
                      </div>

                      <div className="text-[9px] text-slate-500 text-center font-mono border-t border-[#2D2D33]/40 pt-2 mt-4">
                        * Real-time calculation engine.
                      </div>
                    </div>
                  </div>

                  {/* Stress scenarios & Correlation Heatmap */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {/* Scenario Stress Matrix */}
                    <div className="bg-[#111114] border border-[#2D2D33] rounded p-5 space-y-4">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Extreme Macro Stress Scenarios</h3>
                      
                      <div className="space-y-4">
                        {riskReport.stressTestResults.map((s, idx) => (
                          <div key={idx} className="space-y-1.5 border-b border-[#2D2D33] pb-3 last:border-0 last:pb-0">
                            <div className="flex justify-between text-xs font-semibold">
                              <span className="text-slate-200">{s.name}</span>
                              <span className={`font-mono ${s.expectedLossPct < 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                                {(s.expectedLossPct * 100).toFixed(2)}% (${Math.abs(s.estimatedLossValue).toLocaleString()})
                              </span>
                            </div>
                            <p className="text-[10px] text-slate-400 leading-normal">
                              {scenarios.find(sc => sc.id === s.scenarioId)?.description}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Correlation heatmap */}
                    <div className="bg-[#111114] border border-[#2D2D33] rounded p-5 space-y-4 overflow-hidden flex flex-col">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Cross-Asset Correlation Coefficient Matrix</h3>
                      
                      <div className="flex-1 overflow-auto">
                        <table className="w-full text-center text-xs font-mono">
                          <thead>
                            <tr className="text-[10px] text-slate-500">
                              <th className="text-left pb-2 font-sans font-semibold uppercase tracking-wider">Asset</th>
                              {workspaceAssets.map(a => <th key={a.id} className="pb-2">{a.id}</th>)}
                            </tr>
                          </thead>
                          <tbody>
                            {workspaceAssets.map(a1 => (
                              <tr key={a1.id} className="border-b border-[#2D2D33]/50">
                                <td className="text-left py-2 font-sans font-semibold text-slate-400 uppercase tracking-wider">{a1.id}</td>
                                {workspaceAssets.map(a2 => {
                                  const val = riskReport.correlations[a1.id]?.[a2.id] ?? 0.0;
                                  // Style background depending on correlation height
                                  let bgClass = 'text-slate-500';
                                  if (val > 0.7) bgClass = 'bg-rose-500/10 text-rose-300 font-bold';
                                  else if (val > 0.4) bgClass = 'bg-amber-500/5 text-amber-300';
                                  else if (val < 0.1) bgClass = 'bg-emerald-500/10 text-emerald-300';

                                  return (
                                    <td key={a2.id} className={`py-2 text-[10px] ${bgClass}`}>
                                      {val.toFixed(2)}
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="h-64 flex items-center justify-center rounded-xl border border-slate-800 bg-slate-900/10 text-xs text-slate-500">
                  Run a strategy backtest to compute risk analytics reports.
                </div>
              )}
            </div>
          )}

          {/* ==================== EXECUTION SIMULATOR VIEW ==================== */}
          {activeTab === 'execution' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-100">Simulated Execution Blotter</h1>
                <p className="text-xs text-slate-400 mt-1">Observe simulated market fills, order state changes, transaction slippage, and aggregate commissions.</p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Active Pending Orders */}
                <div className="lg:col-span-2 bg-[#111114] border border-[#2D2D33] rounded p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Pending Execution Blotter</h3>
                    <button
                      onClick={handleExecuteSimulatedOrders}
                      disabled={orders.filter(o => o.status === 'PENDING').length === 0}
                      className="bg-blue-600 text-white font-bold px-4 py-2 rounded text-[10px] hover:bg-blue-700 active:scale-95 disabled:opacity-40 disabled:pointer-events-none transition-all"
                    >
                      Process Pending Orders
                    </button>
                  </div>

                  <div className="border border-[#2D2D33] rounded overflow-hidden text-xs max-h-80 overflow-y-auto">
                    <table className="w-full text-left font-mono">
                      <thead className="bg-[#0E0E11]/30 text-[10px] font-sans font-semibold text-slate-500 border-b border-[#2D2D33]">
                        <tr>
                          <th className="p-3">Order ID</th>
                          <th className="p-3">Asset</th>
                          <th className="p-3">Side</th>
                          <th className="p-3 text-right">Target Qty</th>
                          <th className="p-3">Type</th>
                          <th className="p-3 text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {orders.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="p-6 text-center text-slate-500 font-sans">No pending orders in blotter. Generate orders by running strategy backtests.</td>
                          </tr>
                        ) : (
                          orders.map((o) => (
                            <tr key={o.id} className="border-b border-[#2D2D33]/40 hover:bg-[#16161A]">
                              <td className="p-3 text-slate-400">{o.id}</td>
                              <td className="p-3 font-semibold text-slate-200">{o.assetId}</td>
                              <td className="p-3">
                                <span className={`px-2 py-0.5 rounded text-[10px] font-mono ${o.side === 'BUY' ? 'bg-emerald-500/10 text-emerald-400' : 'bg-rose-500/10 text-rose-400'}`}>
                                  {o.side}
                                </span>
                              </td>
                              <td className="p-3 text-right text-slate-300">{o.quantity.toLocaleString(undefined, { maximumFractionDigits: 4 })}</td>
                              <td className="p-3 text-slate-400">{o.type}</td>
                              <td className="p-3 text-right">
                                <span className={`px-2 py-0.5 rounded text-[10px] font-sans ${
                                  o.status === 'FILLED' ? 'bg-emerald-500/10 text-emerald-400' : o.status === 'REJECTED' ? 'bg-rose-500/10 text-rose-400' : 'bg-amber-500/10 text-amber-400'
                                }`}>
                                  {o.status}
                                </span>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Execution summary and logs */}
                <div className="bg-[#111114] border border-[#2D2D33] rounded p-5 space-y-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Simulated Execution Fills Audit</h3>
                  
                  <div className="space-y-3 max-h-80 overflow-y-auto font-mono text-[10px]">
                    {blotterLogs.length === 0 ? (
                      <div className="text-slate-500 text-center py-6 font-sans">Fill audit history is empty.</div>
                    ) : (
                      blotterLogs.map((log, idx) => (
                        <div key={idx} className="bg-[#0E0E11] border border-[#2D2D33] p-3 rounded space-y-1">
                          <div className="flex justify-between font-bold">
                            <span className="text-slate-200">Fill: {log.orderId.substring(0, 10)}</span>
                            <span className="text-emerald-400">Price: ${log.price}</span>
                          </div>
                          <div className="flex justify-between text-slate-400">
                            <span>Slippage: ${log.slippage}</span>
                            <span>Fee: ${log.commission}</span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ==================== EXPERIMENT VAULT VIEW ==================== */}
          {activeTab === 'experiments' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-100">Experiment Tracking Vault</h1>
                <p className="text-xs text-slate-400 mt-1">Compare backtest metrics side-by-side, mark favorites, and inspect parameter diffs.</p>
              </div>

              {experiments.length > 0 ? (
                <div className="space-y-6">
                  {/* Experiments ledger list */}
                  <div className="bg-[#111114] border border-[#2D2D33] rounded p-5 space-y-4">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Saved Experiments List</h3>
                    
                    <div className="border border-[#2D2D33] rounded overflow-hidden text-xs">
                      <table className="w-full text-left">
                        <thead className="bg-[#0E0E11]/30 text-[10px] font-mono text-slate-500 border-b border-[#2D2D33]">
                          <tr>
                            <th className="p-3 w-10 text-center">Fav</th>
                            <th className="p-3">Experiment ID</th>
                            <th className="p-3">Strategy</th>
                            <th className="p-3">Universe</th>
                            <th className="p-3 text-right">Ann. Return</th>
                            <th className="p-3 text-right">Sharpe</th>
                            <th className="p-3 text-right">Drawdown</th>
                            <th className="p-3">Notes & Comments</th>
                            <th className="p-3 text-center">Compare</th>
                            <th className="p-3 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {experiments.map((e) => {
                            const isComparing = comparisonIds.includes(e.id);
                            return (
                              <tr key={e.id} className="border-b border-[#2D2D33]/40 hover:bg-[#16161A] transition-colors">
                                <td className="p-3 text-center">
                                  <button
                                    onClick={() => handleToggleFavorite(e.id)}
                                    className="text-slate-500 hover:text-amber-400 focus:outline-none transition-colors"
                                    title={e.isFavorite ? "Remove from favorites" : "Mark as favorite"}
                                  >
                                    <Star
                                      className={`h-4 w-4 ${e.isFavorite ? 'fill-amber-400 text-amber-400' : 'text-slate-500'}`}
                                    />
                                  </button>
                                </td>
                                <td className="p-3 font-mono text-slate-400">{e.id.substring(0, 10)}</td>
                                <td className="p-3 font-semibold text-slate-200">
                                  {e.strategyName}
                                  {e.isFavorite && <span className="ml-1.5 bg-amber-500/10 text-amber-400 text-[9px] px-1.5 py-0.5 rounded border border-amber-500/20 font-normal">FAV</span>}
                                </td>
                                <td className="p-3 text-slate-400">{e.universeName}</td>
                                <td className="p-3 text-right font-mono text-emerald-400">{e.metrics.annualizedReturn.formattedValue}</td>
                                <td className="p-3 text-right font-mono text-indigo-400">{e.metrics.sharpeRatio.formattedValue}</td>
                                <td className="p-3 text-right font-mono text-rose-400">{e.metrics.maxDrawdown.formattedValue}</td>
                                <td className="p-3">
                                  <input
                                    type="text"
                                    value={e.notes}
                                    onChange={(event) => handleUpdateNotes(e.id, event.target.value)}
                                    placeholder="Add notes..."
                                    className="bg-[#0E0E11] border border-[#2D2D33] rounded px-2 py-1 text-slate-300 placeholder-slate-600 focus:outline-none focus:border-blue-500 w-full min-w-[140px] text-xs font-sans transition-colors"
                                  />
                                </td>
                                <td className="p-3 text-center">
                                  <input
                                    type="checkbox"
                                    checked={isComparing}
                                    onChange={() => {
                                      if (isComparing) {
                                        setComparisonIds(prev => prev.filter(id => id !== e.id));
                                      } else {
                                        setComparisonIds(prev => [...prev, e.id]);
                                      }
                                    }}
                                    className="accent-blue-500 cursor-pointer h-4 w-4"
                                  />
                                </td>
                                <td className="p-3 text-right">
                                  <div className="flex items-center justify-end gap-2">
                                    <button
                                      onClick={() => handleCloneExperiment(e.id)}
                                      className="flex items-center gap-1 px-2.5 py-1 rounded bg-blue-600/10 hover:bg-blue-600/20 text-blue-400 border border-blue-500/20 text-[11px] font-medium transition-colors"
                                      title="Clone run with modified parameters"
                                    >
                                      <Copy className="h-3 w-3" />
                                      Clone
                                    </button>
                                    <button
                                      onClick={() => handleDeleteExperiment(e.id)}
                                      className="p-1 rounded hover:bg-rose-500/10 text-slate-500 hover:text-rose-400 transition-colors"
                                      title="Delete experiment"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Multi-Equity Curve Overlay Chart */}
                  {comparisonIds.length > 0 && (
                    <MultiEquityChart
                      id="experiments_comparison_overlay"
                      selectedExperiments={experiments.filter(e => comparisonIds.includes(e.id))}
                    />
                  )}

                  {/* Comparisons card */}
                  {comparisonIds.length > 1 && (
                    <div className="bg-[#111114] border border-[#2D2D33] rounded p-6 space-y-4">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Parameters and Performance Diff Matrix</h3>
                      
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                        {comparisonIds.map((id) => {
                          const exp = experiments.find(e => e.id === id)!;
                          return (
                            <div key={exp.id} className="border border-[#2D2D33] bg-[#0E0E11]/40 p-4 rounded space-y-4 text-xs">
                              <div className="flex justify-between border-b border-[#2D2D33] pb-2">
                                <span className="font-bold text-slate-200">{exp.strategyName}</span>
                                <span className="font-mono text-slate-500 text-[10px]">{exp.id.substring(0, 8)}</span>
                              </div>
                              <div className="space-y-1 font-mono text-[11px] text-slate-300">
                                <div className="flex justify-between"><span>Annualized Return:</span><span className="text-emerald-400">{exp.metrics.annualizedReturn.formattedValue}</span></div>
                                <div className="flex justify-between"><span>Sharpe:</span><span className="text-indigo-400">{exp.metrics.sharpeRatio.formattedValue}</span></div>
                                <div className="flex justify-between"><span>Max Drawdown:</span><span className="text-rose-400">{exp.metrics.maxDrawdown.formattedValue}</span></div>
                                <div className="flex justify-between"><span>Trade Count:</span><span className="text-slate-200">{exp.metrics.numTrades.value}</span></div>
                              </div>
                              <div className="border-t border-[#2D2D33] pt-2 space-y-1">
                                <span className="text-[10px] font-mono text-slate-500 uppercase block">Parameters used:</span>
                                {Object.entries(exp.parameters).map(([k, v]) => (
                                  <div key={k} className="flex justify-between font-mono text-[10px] text-slate-400">
                                    <span>{k}:</span><span>{v.toString()}</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="h-64 flex items-center justify-center rounded-xl border border-slate-800 bg-slate-900/10 text-xs text-slate-500">
                  Experiment catalog is currently empty. Run a strategy backtest to begin saving experiments.
                </div>
              )}
            </div>
          )}

          {/* ==================== AUDIT LOG VIEW ==================== */}
          {activeTab === 'audit' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-100">System Audit Log</h1>
                <p className="text-xs text-slate-400 mt-1">Review verifiable, immutable records of all operations: data loading, backtesting, and param optimizations.</p>
              </div>

              <div className="bg-[#111114] border border-[#2D2D33] rounded p-6 space-y-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">System Events Timeline</h3>
                
                <div className="space-y-4 max-h-[480px] overflow-y-auto pr-2 font-mono text-xs">
                  {auditEvents.map((e, idx) => (
                    <div key={idx} className="flex gap-4 border-b border-[#2D2D33]/80 pb-4 last:border-0 last:pb-0">
                      <div className="w-32 shrink-0 text-slate-500 text-[10px]">
                        {e.dateString}
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-200">{e.action}</span>
                          <span className="bg-[#0E0E11] text-[9px] px-2 py-0.5 rounded text-slate-400 uppercase tracking-wider">{e.category}</span>
                        </div>
                        <span className="block text-[10px] text-slate-400">Operator Email: {e.user}</span>
                        <div className="bg-[#0E0E11] rounded p-2.5 border border-[#2D2D33] mt-2 text-[10px] text-slate-400 whitespace-pre">
                          {JSON.stringify(e.payload, null, 2)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ==================== AI RESEARCH DESK VIEW ==================== */}
          {activeTab === 'ai_copilot' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-100">AI Quantitative Research Desk</h1>
                <p className="text-xs text-slate-400 mt-1">Converse directly with Gemini to design alpha factors, refine thresholds, and explore structural market anomalies.</p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Chat window panel */}
                <div className="lg:col-span-2 bg-[#111114] border border-[#2D2D33] rounded p-5 flex flex-col h-[520px]">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 border-b border-[#2D2D33] pb-3">Academic Chat Session</h3>
                  
                  {/* Messages list */}
                  <div className="flex-1 overflow-y-auto my-4 space-y-4 pr-1 text-xs">
                    {chatHistory.length === 0 ? (
                      <div className="flex flex-col items-center justify-center h-full text-slate-500 text-center gap-2">
                        <Sparkles className="h-10 w-10 text-blue-500 animate-pulse" />
                        <span className="font-medium text-slate-300">Welcome to your AI Copilot session</span>
                        <p className="max-w-md text-[11px] text-slate-500 leading-relaxed">Ask Gemini to help build momentum models, draft mean-reversion filters, explain Value at Risk (VaR), or suggest optimal portfolio rebalance bounds.</p>
                      </div>
                    ) : (
                      chatHistory.map((m, idx) => (
                        <div key={idx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                          <div className={`max-w-[85%] rounded p-3.5 leading-relaxed border ${
                            m.role === 'user'
                              ? 'bg-blue-500/10 border-blue-500/20 text-slate-200'
                              : 'bg-[#0E0E11] border-[#2D2D33] text-slate-300 whitespace-pre-wrap font-sans prose prose-invert'
                          }`}>
                            <div className="font-bold text-[9px] font-mono uppercase text-slate-500 mb-1">
                              {m.role === 'user' ? 'Kadenvh03@gmail.com' : 'QUANTLAYER RESEARCH DESK'}
                            </div>
                            {m.text}
                          </div>
                        </div>
                      ))
                    )}
                    {isChatting && (
                      <div className="flex justify-start">
                        <div className="bg-[#0E0E11] border border-[#2D2D33] rounded p-3 text-slate-500 flex items-center gap-2">
                          <Loader2 className="h-3 w-3 animate-spin text-blue-400" />
                          <span>Gemini is computing reasoning...</span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Input bar */}
                  <div className="flex gap-2 border-t border-[#2D2D33] pt-3">
                    <input
                      type="text"
                      placeholder="Ask Gemini: E.g., 'Draft a Momentum trading algorithm description'..."
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleSendChatMessage()}
                      className="flex-1 bg-[#0E0E11] border border-[#2D2D33] rounded px-4 py-3 text-xs focus:border-blue-500 focus:outline-none font-sans"
                    />
                    <button
                      onClick={handleSendChatMessage}
                      disabled={isChatting}
                      className="bg-blue-600 text-white px-4 rounded hover:bg-blue-700 active:scale-95 transition-all"
                    >
                      <Send className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* AI Research Prompts Library */}
                <div className="bg-[#111114] border border-[#2D2D33] rounded p-5 space-y-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Institutional Prompt Templates</h3>
                  <div className="space-y-3.5">
                    {[
                      {
                        title: 'Explain Volatility Target Mechanics',
                        prompt: 'Explain the mathematical mechanics behind Volatility Target strategies and how inverse covariance relates to portfolio risk balance.'
                      },
                      {
                        title: 'Tune Mean Reversion Thresholds',
                        prompt: 'Explain how entry and exit thresholds of -4% and +1% affect standard deviation in a Mean Reversion strategy.'
                      },
                      {
                        title: 'Compare Sharpe vs. Sortino Ratio',
                        prompt: 'Detail why a Sortino ratio is superior to Sharpe ratio for evaluating high-beta asset classes like cryptocurrencies.'
                      }
                    ].map((t, idx) => (
                      <button
                        key={idx}
                        onClick={() => {
                          setChatInput(t.prompt);
                        }}
                        className="w-full p-4 rounded text-left bg-[#0E0E11] border border-[#2D2D33] hover:border-zinc-700 transition-all text-xs space-y-1.5"
                      >
                        <span className="font-semibold text-slate-200 block">{t.title}</span>
                        <p className="text-[10px] text-slate-500 leading-normal line-clamp-2">{t.prompt}</p>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

        </div>
      </main>
    </div>
  );
}
