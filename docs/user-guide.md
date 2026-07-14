# QuantLayer User Guide

Welcome to the **QuantLayer** research operating cockpit. This guide will walk you through designing alpha factors, running historical backtests, examining portfolio risk, and getting AI analyst feedback.

## Step-by-Step Research Workflow

### Step 1: Examine Data Integrity (Data Lab)
1. Select the **Data Lab** tab in the sidebar.
2. Select any asset (e.g., SPY, QQQ, BTC-USD).
3. Review the **Data Cleanliness Status** block which tracks automatically corrected gaps, duplicate bars, and capped extreme walk outliers.
4. Observe raw vs corrected lines on the chart.

### Step 2: Formulate Universes (Universe Builder)
1. Head to **Universe Builder** to see the configured asset indexes.
2. Note the **Timeline Coverage**, **Average Volatility**, and constituent listings.

### Step 3: Analyze Alpha Factors (Feature Lab)
1. Open the **Feature Lab** to observe calculated z-score standardized trend values.
2. Overlay SMA, EMA, RSI, or Rolling Volatility on any asset.

### Step 4: Configure & Simulate Strategies (Strategy Studio & Backtest Lab)
1. Open **Strategy Studio**.
2. Select an Alpha Strategy:
   - *Momentum Rotation*: Select top performant assets.
   - *Mean Reversion Basket*: Trade dips below standard thresholds.
   - *Volatility Sizing Target*: Size leverage inversely to rolling variance.
3. Configure starting capital, transaction costs (bps), and dates, then click **Launch Simulation Run**.
4. You will automatically land on the **Backtest Lab** tab where you can review Sharpe, Sortino, drawdowns, and complete historical trades.

### Step 5: Request AI Analyst Reports
1. In **Backtest Lab**, scroll to the bottom.
2. Click **Generate Intelligence Analysis**.
3. Gemini will parse your backtest metrics and parameters to output a formal, structured risk audit.

### Step 6: Verify Risk Metrics (Risk Center)
1. Open **Risk Center** to view Value at Risk (VaR), Conditional VaR (CVaR), and macro stress test scenarios.
2. Analyze the cross-correlation matrix to minimize asset overlap.
