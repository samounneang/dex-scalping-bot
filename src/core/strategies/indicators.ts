/**
 * Technical indicators module for trading strategies
 */

import { OHLCV, IndicatorValues, MACDValue, EMAValues, BollingerBands, StrategyAnalysis } from '../../types';
import { Logger } from '../utils/logger';

export class TechnicalIndicators {
  private logger: Logger;

  constructor(logger: Logger) {
    this.logger = logger;
  }

  /**
   * Calculate Simple Moving Average
   */
  calculateSMA(data: number[], period: number): number {
    if (data.length < period) return 0;
    const sum = data.slice(-period).reduce((a, b) => a + b, 0);
    return sum / period;
  }

  /**
   * Calculate Exponential Moving Average
   */
  calculateEMA(data: number[], period: number): number {
    if (data.length < period) return 0;

    const multiplier = 2 / (period + 1);
    let ema = this.calculateSMA(data.slice(0, period), period);

    for (let i = period; i < data.length; i++) {
      ema = (data[i] - ema) * multiplier + ema;
    }

    return ema;
  }

  /**
   * Calculate RSI (Relative Strength Index)
   */
  calculateRSI(prices: number[], period: number = 14): number {
    if (prices.length < period + 1) return 50;

    let gains = 0;
    let losses = 0;

    for (let i = prices.length - period; i < prices.length; i++) {
      const change = prices[i] - prices[i - 1];
      if (change > 0) {
        gains += change;
      } else {
        losses += Math.abs(change);
      }
    }

    const avgGain = gains / period;
    const avgLoss = losses / period;

    if (avgLoss === 0) return 100;

    const rs = avgGain / avgLoss;
    return 100 - (100 / (1 + rs));
  }

  /**
   * Calculate MACD (Moving Average Convergence Divergence)
   */
  calculateMACD(
    prices: number[],
    fastPeriod: number = 12,
    slowPeriod: number = 26,
    signalPeriod: number = 9
  ): MACDValue {
    if (prices.length < slowPeriod + signalPeriod) {
      return { macd: 0, signal: 0, histogram: 0 };
    }

    const fastEMA = this.calculateEMA(prices, fastPeriod);
    const slowEMA = this.calculateEMA(prices, slowPeriod);
    const macd = fastEMA - slowEMA;

    // Calculate signal line (EMA of MACD)
    const macdLine: number[] = [];
    for (let i = slowPeriod; i <= prices.length; i++) {
      const fast = this.calculateEMA(prices.slice(0, i), fastPeriod);
      const slow = this.calculateEMA(prices.slice(0, i), slowPeriod);
      macdLine.push(fast - slow);
    }

    const signal = this.calculateEMA(macdLine, signalPeriod);
    const histogram = macd - signal;

    return { macd, signal, histogram };
  }

  /**
   * Calculate Bollinger Bands
   */
  calculateBollingerBands(prices: number[], period: number = 20, stdDev: number = 2): BollingerBands {
    if (prices.length < period) {
      return { upper: 0, middle: 0, lower: 0 };
    }

    const middle = this.calculateSMA(prices, period);
    const recentPrices = prices.slice(-period);

    const squaredDiffs = recentPrices.map(price => Math.pow(price - middle, 2));
    const variance = squaredDiffs.reduce((a, b) => a + b, 0) / period;
    const std = Math.sqrt(variance);

    return {
      upper: middle + stdDev * std,
      middle,
      lower: middle - stdDev * std,
    };
  }

  /**
   * Calculate VWAP (Volume Weighted Average Price)
   */
  calculateVWAP(candles: OHLCV[]): number {
    if (candles.length === 0) return 0;

    let cumulativeTPV = 0;
    let cumulativeVolume = 0;

    for (const candle of candles) {
      const typicalPrice = (candle.high + candle.low + candle.close) / 3;
      cumulativeTPV += typicalPrice * candle.volume;
      cumulativeVolume += candle.volume;
    }

    return cumulativeVolume === 0 ? 0 : cumulativeTPV / cumulativeVolume;
  }

  /**
   * Calculate ADX (Average Directional Index)
   */
  calculateADX(highs: number[], lows: number[], closes: number[], period: number = 14): number {
    if (highs.length < period + 1) return 0;

    const plusDM: number[] = [];
    const minusDM: number[] = [];
    const tr: number[] = [];

    for (let i = 1; i < highs.length; i++) {
      const highDiff = highs[i] - highs[i - 1];
      const lowDiff = lows[i - 1] - lows[i];

      plusDM.push(highDiff > lowDiff && highDiff > 0 ? highDiff : 0);
      minusDM.push(lowDiff > highDiff && lowDiff > 0 ? lowDiff : 0);

      const trValue = Math.max(
        highs[i] - lows[i],
        Math.abs(highs[i] - closes[i - 1]),
        Math.abs(lows[i] - closes[i - 1])
      );
      tr.push(trValue);
    }

    const smoothedPlusDM = this.smoothValues(plusDM, period);
    const smoothedMinusDM = this.smoothValues(minusDM, period);
    const smoothedTR = this.smoothValues(tr, period);

    const plusDI = smoothedTR === 0 ? 0 : (smoothedPlusDM / smoothedTR) * 100;
    const minusDI = smoothedTR === 0 ? 0 : (smoothedMinusDM / smoothedTR) * 100;

    const diDiff = Math.abs(plusDI - minusDI);
    const diSum = plusDI + minusDI;
    const dx = diSum === 0 ? 0 : (diDiff / diSum) * 100;

    return this.calculateEMA(
      [dx], // Simplified - in production would use proper smoothing
      period
    );
  }

  private smoothValues(values: number[], period: number): number {
    if (values.length < period) return 0;

    let sum = 0;
    for (let i = 0; i < period; i++) {
      sum += values[values.length - period + i];
    }
    return sum / period;
  }

  /**
   * Calculate ATR (Average True Range)
   */
  calculateATR(highs: number[], lows: number[], closes: number[], period: number = 14): number {
    if (highs.length < period + 1) return 0;

    const tr: number[] = [];
    for (let i = 1; i < highs.length; i++) {
      const trValue = Math.max(
        highs[i] - lows[i],
        Math.abs(highs[i] - closes[i - 1]),
        Math.abs(lows[i] - closes[i - 1])
      );
      tr.push(trValue);
    }

    return this.calculateSMA(tr, period);
  }

  /**
   * Calculate Volume Profile
   */
  calculateVolumeProfile(candles: OHLCV[], bins: number = 20): Map<number, number> {
    if (candles.length === 0) return new Map();

    const prices = candles.map(c => c.close);
    const minPrice = Math.min(...prices);
    const maxPrice = Math.max(...prices);
    const step = (maxPrice - minPrice) / bins;

    const profile = new Map<number, number>();

    for (const candle of candles) {
      const binIndex = Math.floor((candle.close - minPrice) / step);
      const binPrice = minPrice + (binIndex + 0.5) * step;
      const current = profile.get(binPrice) || 0;
      profile.set(binPrice, current + candle.volume);
    }

    return profile;
  }

  /**
   * Detect volume spike
   */
  detectVolumeSpike(candles: OHLCV[], threshold: number = 2): boolean {
    if (candles.length < 20) return false;

    const recentVolumes = candles.slice(-20).map(c => c.volume);
    const avgVolume = recentVolumes.slice(0, -1).reduce((a, b) => a + b, 0) / 19;
    const currentVolume = candles[candles.length - 1].volume;

    return currentVolume > avgVolume * threshold;
  }

  /**
   * Calculate all indicators for a given dataset
   */
  calculateAllIndicators(candles: OHLCV[]): IndicatorValues {
    const closes = candles.map(c => c.close);
    const highs = candles.map(c => c.high);
    const lows = candles.map(c => c.low);

    return {
      rsi: this.calculateRSI(closes),
      macd: this.calculateMACD(closes),
      ema: {
        ema20: this.calculateEMA(closes, 20),
        ema50: this.calculateEMA(closes, 50),
        ema200: this.calculateEMA(closes, 200),
      },
      bollingerBands: this.calculateBollingerBands(closes),
      vwap: this.calculateVWAP(candles),
      adx: this.calculateADX(highs, lows, closes),
    };
  }

  /**
   * Perform comprehensive analysis
   */
  analyze(candles: OHLCV[]): StrategyAnalysis {
    if (candles.length < 50) {
      return {
        trend: 'NEUTRAL',
        momentum: 0,
        volatility: 0,
        support: 0,
        resistance: 0,
        volumeSpike: false,
        liquiditySweep: false,
      };
    }

    const closes = candles.map(c => c.close);
    const highs = candles.map(c => c.high);
    const lows = candles.map(c => c.low);
    const volumes = candles.map(c => c.volume);

    // Trend detection using EMAs
    const ema20 = this.calculateEMA(closes, 20);
    const ema50 = this.calculateEMA(closes, 50);
    const currentPrice = closes[closes.length - 1];

    let trend: 'BULLISH' | 'BEARISH' | 'NEUTRAL' = 'NEUTRAL';
    if (currentPrice > ema20 && ema20 > ema50) {
      trend = 'BULLISH';
    } else if (currentPrice < ema20 && ema20 < ema50) {
      trend = 'BEARISH';
    }

    // Momentum calculation
    const momentum = this.calculateMomentum(closes, 10);

    // Volatility calculation
    const volatility = this.calculateVolatility(closes, 20);

    // Support and resistance zones
    const supportResistance = this.identifySupportResistance(highs, lows, closes);

    // Volume spike detection
    const volumeSpike = this.detectVolumeSpike(candles);

    // Liquidity sweep detection
    const liquiditySweep = this.detectLiquiditySweep(highs, lows, closes);

    return {
      trend,
      momentum,
      volatility,
      support: supportResistance.support,
      resistance: supportResistance.resistance,
      volumeSpike,
      liquiditySweep,
    };
  }

  private calculateMomentum(prices: number[], period: number): number {
    if (prices.length < period + 1) return 0;
    return ((prices[prices.length - 1] - prices[prices.length - period - 1]) / prices[prices.length - period - 1]) * 100;
  }

  private calculateVolatility(prices: number[], period: number): number {
    if (prices.length < period) return 0;

    const recentPrices = prices.slice(-period);
    const returns: number[] = [];

    for (let i = 1; i < recentPrices.length; i++) {
      returns.push((recentPrices[i] - recentPrices[i - 1]) / recentPrices[i - 1]);
    }

    const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
    const squaredDiffs = returns.map(r => Math.pow(r - mean, 2));
    const variance = squaredDiffs.reduce((a, b) => a + b, 0) / returns.length;

    return Math.sqrt(variance) * Math.sqrt(252) * 100; // Annualized
  }

  private identifySupportResistance(
    highs: number[],
    lows: number[],
    closes: number[]
  ): { support: number; resistance: number } {
    const lookback = 50;
    const recentHighs = highs.slice(-lookback);
    const recentLows = lows.slice(-lookback);

    // Find local maxima and minima
    const resistance = Math.max(...recentHighs);
    const support = Math.min(...recentLows);

    return { support, resistance };
  }

  private detectLiquiditySweep(
    highs: number[],
    lows: number[],
    closes: number[]
  ): boolean {
    if (highs.length < 5) return false;

    const recentHighs = highs.slice(-5);
    const recentCloses = closes.slice(-5);

    // Check if price swept above recent high but closed below
    const maxHigh = Math.max(...recentHighs.slice(0, -1));
    const lastClose = recentCloses[recentCloses.length - 1];
    const lastHigh = recentHighs[recentHighs.length - 1];

    if (lastHigh > maxHigh && lastClose < maxHigh) {
      return true;
    }

    // Check if price swept below recent low but closed above
    const recentLows = lows.slice(-5);
    const minLow = Math.min(...recentLows.slice(0, -1));
    const lastLow = recentLows[recentLows.length - 1];

    if (lastLow < minLow && lastClose > minLow) {
      return true;
    }

    return false;
  }

  /**
   * Generate OHLCV data from price history
   */
  generateOHLCV(prices: number[], volumes: number[], intervalMs: number): OHLCV[] {
    const candles: OHLCV[] = [];
    let currentCandle: OHLCV | null = null;
    let startTime = Date.now();

    for (let i = 0; i < prices.length; i++) {
      const timestamp = startTime + i * intervalMs;
      const price = prices[i];
      const volume = volumes[i] || 0;

      if (!currentCandle || timestamp - currentCandle.timestamp >= intervalMs) {
        if (currentCandle) {
          candles.push(currentCandle);
        }
        currentCandle = {
          open: price,
          high: price,
          low: price,
          close: price,
          volume,
          timestamp,
          interval: `${intervalMs}ms`,
        };
      } else {
        currentCandle.high = Math.max(currentCandle.high, price);
        currentCandle.low = Math.min(currentCandle.low, price);
        currentCandle.close = price;
        currentCandle.volume += volume;
      }
    }

    if (currentCandle) {
      candles.push(currentCandle);
    }

    return candles;
  }
}
