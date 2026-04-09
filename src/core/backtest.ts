/**
 * Backtesting engine
 */

import { Trade, TradeDirection, TradeStatus, TradeReason, OHLCV, PerformanceMetrics, BacktestConfig } from '../types';
import { TechnicalIndicators } from './strategies/indicators';
import { Logger } from './utils/logger';
import fs from 'fs';

interface BacktestTrade {
  id: string;
  entryPrice: number;
  exitPrice: number;
  entryTime: number;
  exitTime: number;
  direction: TradeDirection;
  pnl: number;
  fees: number;
}

interface BacktestState {
  balance: number;
  trades: BacktestTrade[];
  equityCurve: number[];
  maxEquity: number;
  drawdownCurve: number[];
}

export class BacktestEngine {
  private logger: Logger;
  private indicators: TechnicalIndicators;

  constructor(logger: Logger) {
    this.logger = logger;
    this.indicators = new TechnicalIndicators(logger);
  }

  async runBacktest(
    config: BacktestConfig,
    priceData: Map<string, OHLCV[]>,
    strategy: 'scalping' | 'breakout' | 'arbitrage',
    initialCapital: number = 10000
  ): Promise<{
    metrics: PerformanceMetrics;
    equityCurve: number[];
    trades: BacktestTrade[];
  }> {
    this.logger.info('Starting backtest', { config, strategy });

    const state: BacktestState = {
      balance: initialCapital,
      trades: [],
      equityCurve: [initialCapital],
      maxEquity: initialCapital,
      drawdownCurve: [0],
    };

    // Process each token pair
    for (const [tokenPair, candles] of priceData) {
      if (candles.length < 50) continue;

      const pairTrades = this.simulateTrading(
        candles,
        strategy,
        initialCapital,
        config.strategies.includes('trailingStop')
      );

      state.trades.push(...pairTrades);
    }

    // Calculate final metrics
    const metrics = this.calculateMetrics(state, initialCapital);

    this.logger.info('Backtest complete', {
      totalTrades: metrics.totalTrades,
      winRate: metrics.winRate.toFixed(2) + '%',
      totalPnl: metrics.totalPnl.toFixed(4),
      profitFactor: metrics.profitFactor.toFixed(2),
      maxDrawdown: metrics.maxDrawdown.toFixed(2) + '%',
    });

    return {
      metrics,
      equityCurve: state.equityCurve,
      trades: state.trades,
    };
  }

  private simulateTrading(
    candles: OHLCV[],
    strategy: 'scalping' | 'breakout' | 'arbitrage',
    initialCapital: number,
    enableTrailingStop: boolean
  ): BacktestTrade[] {
    const trades: BacktestTrade[] = [];
    let tradeOpen = false;
    let currentTrade: {
      entryPrice: number;
      entryTime: number;
      direction: TradeDirection;
      stopLoss: number;
      takeProfit: number;
      trailingStop: number;
      highSinceEntry: number;
      lowSinceEntry: number;
    } | null = null;

    for (let i = 50; i < candles.length; i++) {
      const currentCandle = candles[i];
      const previousCandles = candles.slice(Math.max(0, i - 50), i);
      const currentPrice = currentCandle.close;

      if (tradeOpen && currentTrade) {
        // Update high/low for trailing stop
        if (currentTrade.direction === TradeDirection.LONG) {
          currentTrade.highSinceEntry = Math.max(currentTrade.highSinceEntry, currentPrice);
        } else {
          currentTrade.lowSinceEntry = Math.min(currentTrade.lowSinceEntry, currentPrice);
        }

        // Check exit conditions
        const exit = this.checkExitConditions(
          currentPrice,
          currentTrade,
          enableTrailingStop
        );

        if (exit.shouldExit) {
          const pnl = this.calculatePnL(
            currentTrade.entryPrice,
            currentPrice,
            currentTrade.direction,
            0.001 // 0.1% per trade in fees
          );

          trades.push({
            id: `backtest_${trades.length}`,
            entryPrice: currentTrade.entryPrice,
            exitPrice: currentPrice,
            entryTime: currentTrade.entryTime,
            exitTime: currentCandle.timestamp,
            direction: currentTrade.direction,
            pnl,
            fees: currentTrade.entryPrice * 0.003,
          });

          tradeOpen = false;
          currentTrade = null;
        }
      }

      // Check entry conditions
      if (!tradeOpen) {
        const entrySignal = this.checkEntryConditions(
          previousCandles,
          currentCandle,
          strategy
        );

        if (entrySignal) {
          tradeOpen = true;
          const profitTarget = entrySignal.direction === TradeDirection.LONG
            ? currentPrice * 1.01 // 1% profit
            : currentPrice * 0.99;
          const stopLoss = entrySignal.direction === TradeDirection.LONG
            ? currentPrice * 0.997 // 0.3% stop
            : currentPrice * 1.003;

          currentTrade = {
            entryPrice: currentPrice,
            entryTime: currentCandle.timestamp,
            direction: entrySignal.direction,
            stopLoss,
            takeProfit: profitTarget,
            trailingStop: currentPrice,
            highSinceEntry: currentPrice,
            lowSinceEntry: currentPrice,
          };
        }
      }
    }

    return trades;
  }

  private checkEntryConditions(
    candles: OHLCV[],
    currentCandle: OHLCV,
    strategy: 'scalping' | 'breakout' | 'arbitrage'
  ): { direction: TradeDirection } | null {
    const analysis = this.indicators.analyze(candles);
    const indicators = this.indicators.calculateAllIndicators(candles);

    switch (strategy) {
      case 'scalping':
        return this.checkScalpingEntry(analysis, indicators, currentCandle.close);
      case 'breakout':
        return this.checkBreakoutEntry(candles, currentCandle);
      default:
        return null;
    }
  }

  private checkScalpingEntry(
    analysis: ReturnType<typeof this.indicators.analyze>,
    indicators: ReturnType<typeof this.indicators.calculateAllIndicators>,
    currentPrice: number
  ): { direction: TradeDirection } | null {
    // Simple scalping entry: trend + momentum + volume
    let score = 0;

    // Trend alignment
    if (analysis.trend === 'BULLISH') score += 3;
    if (analysis.trend === 'BEARISH') score -= 3;

    // RSI confirmation
    if (indicators.rsi < 35) score += 2;
    if (indicators.rsi > 65) score -= 2;

    // MACD confirmation
    if (indicators.macd.histogram > 0) score += 2;
    if (indicators.macd.histogram < 0) score -= 2;

    // Volume confirmation
    if (analysis.volumeSpike) score += 2;

    if (score >= 5) {
      return { direction: TradeDirection.LONG };
    } else if (score <= -5) {
      return { direction: TradeDirection.SHORT };
    }

    return null;
  }

  private checkBreakoutEntry(
    candles: OHLCV[],
    currentCandle: OHLCV
  ): { direction: TradeDirection } | null {
    if (candles.length < 20) return null;

    const recentCandles = candles.slice(-20);
    const highestHigh = Math.max(...recentCandles.map(c => c.high));
    const lowestLow = Math.min(...recentCandles.map(c => c.low));

    // Check for breakout
    if (currentCandle.close > highestHigh) {
      return { direction: TradeDirection.LONG };
    } else if (currentCandle.close < lowestLow) {
      return { direction: TradeDirection.SHORT };
    }

    return null;
  }

  private checkExitConditions(
    currentPrice: number,
    trade: {
      direction: TradeDirection;
      stopLoss: number;
      takeProfit: number;
      trailingStop: number;
      highSinceEntry: number;
      lowSinceEntry: number;
    },
    enableTrailingStop: boolean
  ): { shouldExit: boolean; reason: string } {
    // Stop loss check
    if (trade.direction === TradeDirection.LONG && currentPrice <= trade.stopLoss) {
      return { shouldExit: true, reason: 'stop_loss' };
    }
    if (trade.direction === TradeDirection.SHORT && currentPrice >= trade.stopLoss) {
      return { shouldExit: true, reason: 'stop_loss' };
    }

    // Take profit check
    if (trade.direction === TradeDirection.LONG && currentPrice >= trade.takeProfit) {
      return { shouldExit: true, reason: 'take_profit' };
    }
    if (trade.direction === TradeDirection.SHORT && currentPrice <= trade.takeProfit) {
      return { shouldExit: true, reason: 'take_profit' };
    }

    // Trailing stop
    if (enableTrailingStop) {
      const trailingActivation = 0.01; // 1% profit activates trailing
      const trailingDistance = 0.005; // 0.5% trailing distance

      if (trade.direction === TradeDirection.LONG) {
        const profitPercent = (trade.highSinceEntry - trade.trailingStop) / trade.trailingStop;
        if (profitPercent > trailingActivation) {
          const newTrailingStop = trade.highSinceEntry * (1 - trailingDistance);
          if (currentPrice < newTrailingStop) {
            return { shouldExit: true, reason: 'trailing_stop' };
          }
        }
      } else {
        const profitPercent = (trade.trailingStop - trade.lowSinceEntry) / trade.trailingStop;
        if (profitPercent > trailingActivation) {
          const newTrailingStop = trade.lowSinceEntry * (1 + trailingDistance);
          if (currentPrice > newTrailingStop) {
            return { shouldExit: true, reason: 'trailing_stop' };
          }
        }
      }
    }

    return { shouldExit: false, reason: '' };
  }

  private calculatePnL(
    entryPrice: number,
    exitPrice: number,
    direction: TradeDirection,
    feePercent: number
  ): number {
    const grossPnL = direction === TradeDirection.LONG
      ? exitPrice - entryPrice
      : entryPrice - exitPrice;

    const fees = (entryPrice + exitPrice) * feePercent;
    return grossPnL - fees;
  }

  private calculateMetrics(state: BacktestState, initialCapital: number): PerformanceMetrics {
    const trades = state.trades;
    const closedTrades = trades.filter(t => t.exitPrice > 0);

    if (closedTrades.length === 0) {
      return {
        totalTrades: 0,
        winningTrades: 0,
        losingTrades: 0,
        winRate: 0,
        totalPnl: 0,
        totalPnlPercent: 0,
        averageWin: 0,
        averageLoss: 0,
        profitFactor: 0,
        maxDrawdown: 0,
      };
    }

    const winningTrades = closedTrades.filter(t => t.pnl > 0);
    const losingTrades = closedTrades.filter(t => t.pnl < 0);

    const totalPnl = closedTrades.reduce((sum, t) => sum + t.pnl, 0);
    const totalWin = winningTrades.reduce((sum, t) => sum + t.pnl, 0);
    const totalLoss = Math.abs(losingTrades.reduce((sum, t) => sum + t.pnl, 0));

    const avgWin = winningTrades.length > 0 ? totalWin / winningTrades.length : 0;
    const avgLoss = losingTrades.length > 0 ? totalLoss / losingTrades.length : 0;

    const profitFactor = totalLoss > 0 ? totalWin / totalLoss : totalWin > 0 ? Infinity : 0;
    const maxDrawdown = this.calculateMaxDrawdown(state.equityCurve);

    return {
      totalTrades: closedTrades.length,
      winningTrades: winningTrades.length,
      losingTrades: losingTrades.length,
      winRate: (winningTrades.length / closedTrades.length) * 100,
      totalPnl,
      totalPnlPercent: (totalPnl / initialCapital) * 100,
      averageWin: avgWin,
      averageLoss: avgLoss,
      profitFactor,
      maxDrawdown,
    };
  }

  private calculateMaxDrawdown(equityCurve: number[]): number {
    if (equityCurve.length < 2) return 0;

    let peak = equityCurve[0];
    let maxDrawdown = 0;

    for (const equity of equityCurve) {
      if (equity > peak) {
        peak = equity;
      }
      const drawdown = ((peak - equity) / peak) * 100;
      maxDrawdown = Math.max(maxDrawdown, drawdown);
    }

    return maxDrawdown;
  }

  async loadHistoricalData(filePath: string): Promise<Map<string, OHLCV[]>> {
    const data = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    const result = new Map<string, OHLCV[]>();

    for (const [pair, candles] of Object.entries(data)) {
      result.set(pair, candles as OHLCV[]);
    }

    return result;
  }

  async saveResults(
    results: { metrics: PerformanceMetrics; equityCurve: number[]; trades: BacktestTrade[] },
    outputPath: string
  ): Promise<void> {
    fs.writeFileSync(outputPath, JSON.stringify(results, null, 2));
  }
}
