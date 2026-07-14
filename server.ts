import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json());

// Initialize Gemini on the server side
const apiKey = process.env.GEMINI_API_KEY;
let ai: GoogleGenAI | null = null;

if (apiKey) {
  ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      }
    }
  });
}

// 1. API Route: Healthcheck
app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    timestamp: Date.now(),
    geminiConfigured: !!apiKey,
  });
});

// 2. API Route: Yahoo Finance Historical Price Fetcher Proxy
app.post("/api/yahoo-finance/fetch", async (req, res) => {
  const { ticker, range = "2y" } = req.body;

  if (!ticker || typeof ticker !== "string") {
    return res.status(400).json({ error: "Missing required 'ticker' parameter." });
  }

  try {
    const formattedTicker = ticker.trim().toUpperCase();
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(formattedTicker)}?interval=1d&range=${encodeURIComponent(range)}`;
    
    console.log(`[QuantLayer Yahoo Finance Proxy] Fetching ${formattedTicker} from Yahoo Finance (${range})...`);

    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/115.0.0.0 Safari/537.36',
        'Accept': 'application/json'
      }
    });

    if (!response.ok) {
      throw new Error(`Yahoo Finance responded with status: ${response.status}`);
    }

    const data: any = await response.json();
    const result = data?.chart?.result?.[0];
    if (!result) {
      throw new Error(`No market data found for ticker '${formattedTicker}'.`);
    }

    const timestamps = result.timestamp || [];
    const quote = result.indicators?.quote?.[0] || {};
    const adjcloses = result.indicators?.adjclose?.[0]?.adjclose || [];
    const opens = quote.open || [];
    const highs = quote.high || [];
    const lows = quote.low || [];
    const closes = quote.close || [];
    const volumes = quote.volume || [];

    const bars = [];
    for (let i = 0; i < timestamps.length; i++) {
      const t = timestamps[i] * 1000;
      const dateObj = new Date(t);
      const dateStr = dateObj.toISOString().split('T')[0];

      const open = opens[i];
      const high = highs[i];
      const low = lows[i];
      const close = adjcloses[i] !== undefined && adjcloses[i] !== null ? adjcloses[i] : closes[i];
      const volume = volumes[i] || 0;

      // Ensure open & close values are valid numbers before importing
      if (open !== null && open !== undefined && close !== null && close !== undefined && !isNaN(open) && !isNaN(close)) {
        bars.push({
          assetId: formattedTicker,
          timestamp: t,
          date: dateStr,
          open: Number(open),
          high: Number(high ?? open),
          low: Number(low ?? open),
          close: Number(close),
          volume: Number(volume),
        });
      }
    }

    if (bars.length === 0) {
      throw new Error(`Ticker '${formattedTicker}' parsed successfully but returned 0 price data bars.`);
    }

    const isCrypto = formattedTicker.includes('-') || result.meta?.instrumentType === 'CRYPTOCURRENCY' || formattedTicker.endsWith('=X');
    const assetType = isCrypto ? 'CRYPTO' : 'EQUITY';
    const assetName = result.meta?.longName || result.meta?.shortName || `${formattedTicker} Asset`;
    const exchange = result.meta?.exchangeName || 'NYSE';
    const currency = result.meta?.currency || 'USD';

    res.json({
      success: true,
      asset: {
        id: formattedTicker,
        name: assetName,
        type: assetType,
        exchange: exchange,
        currency: currency,
        tickSize: assetType === 'CRYPTO' ? 0.01 : 0.01,
      },
      bars,
    });
  } catch (error: any) {
    console.error(`Yahoo Finance fetch failed for ticker:`, error);
    res.status(500).json({ error: error.message || "Failed to retrieve Yahoo Finance data." });
  }
});

// 2. API Route: Gemini Strategy Performance Analysis
app.post("/api/gemini/analyze", async (req, res) => {
  if (!ai) {
    return res.status(503).json({
      error: "Gemini API key is not configured in the workspace settings. Please configure GEMINI_API_KEY in the Secrets panel."
    });
  }

  const { strategyName, universeName, metrics, parameters, notes } = req.body;

  if (!strategyName || !metrics) {
    return res.status(400).json({ error: "Missing required backtest metadata to analyze." });
  }

  try {
    const prompt = `
      You are an expert institutional Quantitative Analyst and Portfolio Risk Manager.
      Analyze the following backtest simulation results for the strategy: "${strategyName}" on universe: "${universeName}".

      Strategy Parameters:
      ${JSON.stringify(parameters, null, 2)}

      Performance & Risk Metrics:
      - Total Return: ${metrics.totalReturn?.formattedValue ?? 'N/A'}
      - Annualized Return: ${metrics.annualizedReturn?.formattedValue ?? 'N/A'}
      - Annualized Volatility: ${metrics.annualizedVolatility?.formattedValue ?? 'N/A'}
      - Sharpe Ratio: ${metrics.sharpeRatio?.formattedValue ?? 'N/A'}
      - Sortino Ratio: ${metrics.sortinoRatio?.formattedValue ?? 'N/A'}
      - Max Drawdown: ${metrics.maxDrawdown?.formattedValue ?? 'N/A'}
      - Calmar Ratio: ${metrics.calmarRatio?.formattedValue ?? 'N/A'}
      - Trade Count: ${metrics.numTrades?.formattedValue ?? 'N/A'}
      - Win Rate: ${metrics.winRate?.formattedValue ?? 'N/A'}
      - Turnover: ${metrics.turnover?.formattedValue ?? 'N/A'}
      - User Research Notes: "${notes || 'None'}"

      Provide a dense, highly professional, structured evaluation covering:
      1. **Performance Evaluation**: Assess the viability of the return profile relative to volatility and drawdown.
      2. **Risk and Tail Evaluation**: Evaluate downside characteristics (Sortino, Max Drawdown, Calmar).
      3. **Strategic Parameter Analysis**: Comment specifically on the chosen parameters (e.g. lookback window, volatility gate, thresholds) and how they may have influenced this performance. Suggest 2 specific tuning adjustments.
      4. **Execution and Turnover Efficiency**: Critique the turnover rate and win rate.

      Write in a confident, formal financial tone. Avoid sales-pitch words, emojis, and introductory fluff. Output clean markdown.
    `;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
    });

    res.json({ analysis: response.text });
  } catch (error: any) {
    console.error("Gemini analysis error:", error);
    res.status(500).json({ error: error.message || "Failed to generate AI analysis." });
  }
});

// 3. API Route: Gemini General Market & Strategy Research Chat
app.post("/api/gemini/chat", async (req, res) => {
  if (!ai) {
    return res.status(503).json({
      error: "Gemini API key is not configured. Please add it via Settings."
    });
  }

  const { message, history } = req.body;

  try {
    const chat = ai.chats.create({
      model: "gemini-3.5-flash",
      config: {
        systemInstruction: "You are the QuantLayer Built-in AI Research Assistant. You help institutional traders and researchers design alpha factors, optimize backtests, refine entry/exit thresholds, and stress-test portfolios. Keep responses concise, mathematically sound, and styled beautifully in markdown.",
      }
    });

    // Note: If history is provided, we can map it to simple messages. For simplicity, send general prompt.
    const response = await chat.sendMessage({ message });
    res.json({ reply: response.text });
  } catch (error: any) {
    console.error("Gemini chat error:", error);
    res.status(500).json({ error: error.message || "Failed to get AI assistant response." });
  }
});

// 4. Vite Server / Production Asset Pipeline
async function init() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[QuantLayer Server] Running on http://0.0.0.0:${PORT} in ${process.env.NODE_ENV || 'development'} mode`);
  });
}

init();
