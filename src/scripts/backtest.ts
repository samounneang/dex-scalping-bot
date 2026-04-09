/**
 * Backtesting script
 */

import { BacktestEngine } from '../core/backtest';
import { Logger } from '../core/utils/logger';
import { BacktestConfig, OHLCV } from '../types';
import fs from 'fs';

async function runBacktest() {
  const logger = new Logger('info');
  const engine = new BacktestEngine(logger);

  console.log('Starting backtest...\n');

  // Generate sample data for demonstration
  const sampleData = generateSampleData();

  const config: BacktestConfig = {
    startDate: Date.now() - 30 * 24 * 60 * 60 * 1000, // 30 days ago
    endDate: Date.now(),
    initialCapital: 10000,
    tokens: ['WETH/USDC'],
    strategies: ['scalping', 'breakout'],
    timeframes: ['1m', '5m'],
  };

  console.log('Config:', config);

  const results = await engine.runBacktest(
    config,
    sampleData,
    'scalping',
    config.initialCapital
  );

  console.log('\n=== Backtest Results ===\n');
  console.log('Metrics:');
  console.log(`  Total Trades: ${results.metrics.totalTrades}`);
  console.log(`  Win Rate: ${results.metrics.winRate.toFixed(2)}%`);
  console.log(`  Total P&L: ${results.metrics.totalPnl.toFixed(4)}`);
  console.log(`  Total P&L %: ${results.metrics.totalPnlPercent.toFixed(2)}%`);
  console.log(`  Profit Factor: ${results.metrics.profitFactor.toFixed(2)}`);
  console.log(`  Max Drawdown: ${results.metrics.maxDrawdown.toFixed(2)}%`);
  console.log(`  Average Win: ${results.metrics.averageWin.toFixed(4)}`);
  console.log(`  Average Loss: ${results.metrics.averageLoss.toFixed(4)}`);
  console.log(`  Winning Trades: ${results.metrics.winningTrades}`);
  console.log(`  Losing Trades: ${results.metrics.losingTrades}`);

  console.log('\nRecent Trades:');
  results.trades.slice(-5).forEach((trade, i) => {
    console.log(`  ${i + 1}. Entry: ${trade.entryPrice.toFixed(2)}, Exit: ${trade.exitPrice.toFixed(2)}, P&L: ${trade.pnl.toFixed(4)}`);
  });

  // Save results
  const outputPath = 'backtest_results.json';
  await engine.saveResults(results, outputPath);
  console.log(`\nResults saved to ${outputPath}`);
}

function generateSampleData(): Map<string, OHLCV[]> {
  const data = new Map<string, OHLCV[]>();
  const candles: OHLCV[] = [];

  let price = 2000;
  const timestamp = Date.now() - 30 * 24 * 60 * 60 * 1000;

  for (let i = 0; i < 5000; i++) {
    const change = (Math.random() - 0.5) * 40;
    const open = price;
    const close = price + change;
    const high = Math.max(open, close) + Math.random() * 10;
    const low = Math.min(open, close) - Math.random() * 10;
    const volume = Math.random() * 5000;

    candles.push({
      open,
      high,
      low,
      close,
      volume,
      timestamp: timestamp + i * 60000,
      interval: '1m',
    });

    price = close;
  }

  data.set('WETH/USDC', candles);
  return data;
}

// Run if executed directly
runBacktest().catch(console.error);
