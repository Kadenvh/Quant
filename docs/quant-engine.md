# QuantLayer Engine Mechanics

This document reviews the specific formulas and computational pipelines inside QuantLayer.

## 1. Seeded Determinism

To ensure identical backtest outputs across different client-server iterations, all synthetic price flows utilize the custom `SeededRandom` class with linear congruential progression:

$$\text{Seed}_{n+1} = (a \cdot \text{Seed}_n + c) \pmod m$$

This ensures data consistency without relying on external fluctuating live web services.

## 2. Feature Formulas

- **Relative Strength Index (RSI):**
  $$\text{RSI} = 100 - \left( \frac{100}{1 + \text{RS}} \right)$$
  where $\text{RS} = \frac{\text{Exponential Average Gain}}{\text{Exponential Average Loss}}$
- **Rolling Volatility:**
  $$\sigma = \sqrt{\frac{1}{N-1} \sum_{i=1}^N (R_i - \bar{R})^2} \cdot \sqrt{252}$$
- **Drawdown:**
  $$\text{Drawdown}_t = \frac{\text{Price}_t - \text{Peak}_t}{\text{Peak}_t}$$

## 3. Backtest Metrics

- **Sharpe Ratio (Annualized):**
  $$\text{Sharpe} = \sqrt{252} \cdot \frac{\text{Mean Daily Return} - R_f}{\sigma_{\text{daily}}}$$
- **Sortino Ratio (Annualized Downside Risk):**
  $$\text{Sortino} = \sqrt{252} \cdot \frac{\text{Mean Daily Return} - R_f}{\sigma_{\text{downside}}}$$
  where $\sigma_{\text{downside}}$ is calculated exclusively on negative returns.
- **Calmar Ratio:**
  $$\text{Calmar} = \frac{\text{Annualized Return}}{|\text{Max Drawdown}|}$$

## 4. Value at Risk (VaR) & CVaR

- **Parametric Value at Risk (95% Confidence):**
  $$\text{VaR}_{95} = \text{Portfolio NAV} \cdot (1.645 \cdot \sigma_{\text{portfolio}} - \mu_{\text{portfolio}})$$
- **Conditional Value at Risk (CVaR):**
  Matches the average expected tail loss under the worst 5% of trading day walks.
