# QuantLayer System Architecture

QuantLayer is designed as a high-fidelity quantitative research and simulation platform built in a layered modular architecture. It supports the full research-to-simulation lifecycle entirely in a robust full-stack environment.

## System Topology & Data Flow

```
+--------------------------------------------------------+
|                      UI COCKPIT                        |
|  (Dashboard, Data Lab, Feature Lab, Backtest Lab, etc) |
+---------------------------+----------------------------+
                            | HTTP API & WS
                            v
+--------------------------------------------------------+
|                     EXPRESS SERVER                     |
|           (server.ts / Gemini API Proxy)               |
+---------------------------+----------------------------+
                            |
                            v
+--------------------------------------------------------+
|                  QUANT ENGINE STACK                    |
|                                                        |
|   +------------------------------------------------+   |
|   | LAYER 11: System Audit Log (audit/store.ts)    |   |
|   +------------------------------------------------+   |
|   | LAYER 10: Experiment Vault (App.tsx state)      |   |
|   +------------------------------------------------+   |
|   | LAYER 9:  Execution Blotter (execution/sim.ts) |   |
|   +------------------------------------------------+   |
|   | LAYER 8:  Risk & Stress Scenarios (risk/scen.ts)|   |
|   +------------------------------------------------+   |
|   | LAYER 7:  Backtest Loop Engine (backtest/eng.ts)|  |
|   +------------------------------------------------+   |
|   | LAYER 6:  Alpha Strategy (strategies/def.ts)   |   |
|   +------------------------------------------------+   |
|   | LAYER 5:  Features & Z-Scores (features/eng.ts) |  |
|   +------------------------------------------------+   |
|   | LAYER 1-4: Data Quality & Normalization (data/) |  |
|   +------------------------------------------------+   |
+--------------------------------------------------------+
```

## Layer-by-Layer Separation of Concerns

1. **Layers 1-4: Raw Market Data & Normalization** (`src/data/sampleData.ts`)
   - Fully reproducible pseudo-random price generation with SeededRandom.
   - Cleans duplicate bars, imputes structural market gaps, caps outlier walk anomalies.
2. **Layer 5: Feature & Factor Engineering** (`src/features/engine.ts`)
   - Computes SMA, EMA, RSI, Standard Deviation, Peak-to-Valley Drawdown.
   - Computes cross-sectional z-score factors standardized across the active universe.
3. **Layer 6: Alpha Strategies** (`src/strategies/definitions.ts`)
   - High-conviction strategy engines: Momentum Rotation, Mean Reversion Basket, Volatility Sizing Target.
4. **Layer 7: Backtest Loop Engine** (`src/backtest/engine.ts`)
   - Simulates compounding account capital, deducts transaction fees/slippage, maintains positions list, evaluates daily portfolio metrics (Sharpe, Sortino, Max Drawdown).
5. **Layer 8: Risk & Stress Scenarios** (`src/risk/scenarios.ts`)
   - Calculates Value at Risk (VaR), Conditional VaR (Expected Shortfall).
   - Projects portfolio losses across macro stress scenarios (GFC 2008, Crypto Winter, Tech Crash).
6. **Layer 9: Execution Blotter** (`src/execution/simulator.ts`)
   - Converts target weights into filled blotter items applying transaction cost penalty rules.
7. **Layer 10 & 11: Experiment & Audit log** (`src/audit/store.ts`, `src/App.tsx`)
   - Retains past backtests for parameter diff comparisons and logs system action logs.
8. **Layer 12: UI Cockpit & Gemini AI integration** (`src/App.tsx`, `server.ts`)
   - Professional dark slate theme, responsive canvas SVG charts, and automated Gemini analytical reports.
