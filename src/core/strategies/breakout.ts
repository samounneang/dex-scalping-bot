/**
 * Breakout and momentum strategy
 */

import { TokenPair, TradeSignal, TradeDirection, TradeReason, OHLCV } from '../../types';
import { BaseStrategy, StrategyConfig } from './base';
import { Logger } from '../utils/logger';

export class BreakoutStrategy extends BaseStrategy {
  constructor(config: StrategyConfig, logger: Logger) {
    super(config, logger);
  }

  async analyze(
    pair: TokenPair,
    candles: OHLCV[],
    currentPrice: number
  ): Promise<TradeSignal | null> {
    if (candles.length < 50) {
      return null;
    }

    const breakout = this.detectBreakout(candles, currentPrice);

    if (!breakout.isBreakout) {
      return null;
    }

    // Validate breakout with volume
    if (!breakout.confirmedByVolume) {
      return null;
    }

    // Check for retest
    const retest = this.checkRetest(candles, breakout.level, breakout.direction);

    const entryPrice = currentPrice;
    const profitTarget = this.calculateProfitTarget(
      breakout.direction,
      breakout.level,
      currentPrice
    );
    const stopLoss = this.calculateStopLoss(
      breakout.direction,
      breakout.level,
      currentPrice
    );

    return this.createSignal(
      pair,
      breakout.direction,
      entryPrice,
      stopLoss,
      profitTarget,
      breakout.confidence,
      TradeReason.BREAKOUT
    );
  }

  private detectBreakout(
    candles: OHLCV[],
    currentPrice: number
  ): {
    isBreakout: boolean;
    direction: TradeDirection;
    level: number;
    confidence: number;
    confirmedByVolume: boolean;
  } {
    const lookbackPeriod = this.config.parameters.lookbackPeriod || 20;
    const recentCandles = candles.slice(-lookbackPeriod - 1, -1);

    // Calculate key levels
    const highestHigh = Math.max(...recentCandles.map(c => c.high));
    const lowestLow = Math.min(...recentCandles.map(c => c.low));
    const consolidationRange = highestHigh - lowestLow;

    // Current candle analysis
    const currentCandle = candles[candles.length - 1];
    const prevCandle = candles[candles.length - 2];

    // Breakout threshold
    const threshold = this.config.parameters.threshold || 0.5; // 0.5% above/below

    // Detect upward breakout
    if (currentCandle.close > highestHigh * (1 + threshold / 100)) {
      const volumeConfirmed = this.checkVolumeConfirmation(candles, 'up');
      return {
        isBreakout: true,
        direction: TradeDirection.LONG,
        level: highestHigh,
        confidence: this.calculateBreakoutConfidence(
          currentCandle.close,
          highestHigh,
          consolidationRange,
          volumeConfirmed
        ),
        confirmedByVolume: volumeConfirmed,
      };
    }

    // Detect downward breakout
    if (currentCandle.close < lowestLow * (1 - threshold / 100)) {
      const volumeConfirmed = this.checkVolumeConfirmation(candles, 'down');
      return {
        isBreakout: true,
        direction: TradeDirection.SHORT,
        level: lowestLow,
        confidence: this.calculateBreakoutConfidence(
          lowestLow,
          currentCandle.close,
          consolidationRange,
          volumeConfirmed
        ),
        confirmedByVolume: volumeConfirmed,
      };
    }

    return {
      isBreakout: false,
      direction: TradeDirection.LONG,
      level: 0,
      confidence: 0,
      confirmedByVolume: false,
    };
  }

  private checkVolumeConfirmation(candles: OHLCV[], direction: 'up' | 'down'): boolean {
    if (candles.length < 20) return false;

    const recentVolumes = candles.slice(-20, -1).map(c => c.volume);
    const avgVolume = recentVolumes.reduce((a, b) => a + b, 0) / 19;
    const currentVolume = candles[candles.length - 1].volume;

    // Volume should be above average for confirmation
    return currentVolume > avgVolume * 1.5;
  }

  private calculateBreakoutConfidence(
    breakoutPrice: number,
    levelPrice: number,
    consolidationRange: number,
    volumeConfirmed: boolean
  ): number {
    let confidence = 50;

    // Distance from level (larger = more significant)
    const distancePercent = Math.abs(breakoutPrice - levelPrice) / levelPrice * 100;
    confidence += Math.min(distancePercent * 10, 25);

    // Tight consolidation (smaller range = stronger breakout)
    if (consolidationRange < levelPrice * 0.02) {
      confidence += 15;
    }

    // Volume confirmation
    if (volumeConfirmed) {
      confidence += 10;
    }

    return Math.min(confidence, 100);
  }

  private checkRetest(
    candles: OHLCV[],
    level: number,
    direction: TradeDirection
  ): boolean {
    if (candles.length < 10) return false;

    // Check if price is retesting the breakout level
    const recentCandles = candles.slice(-10, -1);

    for (const candle of recentCandles) {
      const distanceFromLevel = direction === TradeDirection.LONG
        ? (candle.low - level) / level * 100
        : (level - candle.high) / level * 100;

      // If price came within 0.5% of the level
      if (Math.abs(distanceFromLevel) < 0.5) {
        return true;
      }
    }

    return false;
  }

  private calculateProfitTarget(
    direction: TradeDirection,
    level: number,
    currentPrice: number
  ): number {
    const targetPercent = this.config.parameters.profitTarget || 2.0;
    const targetDistance = level * (targetPercent / 100);

    return direction === TradeDirection.LONG
      ? currentPrice + targetDistance
      : currentPrice - targetDistance;
  }

  private calculateStopLoss(
    direction: TradeDirection,
    level: number,
    currentPrice: number
  ): number {
    const stopPercent = this.config.parameters.stopLoss || 1.0;
    const stopDistance = level * (stopPercent / 100);

    return direction === TradeDirection.LONG
      ? level - stopDistance
      : level + stopDistance;
  }
}

/**
 * Momentum strategy based on price action and volume
 */
export class MomentumStrategy extends BaseStrategy {
  constructor(config: StrategyConfig, logger: Logger) {
    super(config, logger);
  }

  async analyze(
    pair: TokenPair,
    candles: OHLCV[],
    currentPrice: number
  ): Promise<TradeSignal | null> {
    if (candles.length < 30) {
      return null;
    }

    const momentum = this.calculateMomentum(candles);
    const trend = this.determineTrend(candles);

    // Only trade in the direction of the trend
    if (momentum.strength < this.config.parameters.minMomentum || trend === 'NEUTRAL') {
      return null;
    }

    const direction = momentum.direction;
    const entryPrice = currentPrice;

    // ATR-based stops and targets
    const atr = this.calculateATR(candles);
    const profitTarget = entryPrice + (direction === 'up' ? 2 * atr : -2 * atr);
    const stopLoss = entryPrice + (direction === 'up' ? -1 * atr : 1 * atr);

    return this.createSignal(
      pair,
      direction === 'up' ? TradeDirection.LONG : TradeDirection.SHORT,
      entryPrice,
      stopLoss,
      profitTarget,
      momentum.strength,
      TradeReason.MOMENTUM
    );
  }

  private calculateMomentum(candles: OHLCV[]): { direction: 'up' | 'down'; strength: number } {
    if (candles.length < 20) {
      return { direction: 'up', strength: 0 };
    }

    // Calculate rate of change
    const recentPrices = candles.slice(-20).map(c => c.close);
    const oldestPrice = recentPrices[0];
    const currentPrice = recentPrices[recentPrices.length - 1];
    const roc = ((currentPrice - oldestPrice) / oldestPrice) * 100;

    // Calculate momentum strength based on consecutive candles
    let consecutiveDirection = 0;
    let maxConsecutive = 0;

    for (let i = 1; i < recentPrices.length; i++) {
      if ((recentPrices[i] > recentPrices[i - 1]) === (consecutiveDirection >= 0)) {
        consecutiveDirection++;
      } else {
        consecutiveDirection = recentPrices[i] > recentPrices[i - 1] ? 1 : -1;
      }
      maxConsecutive = Math.max(maxConsecutive, Math.abs(consecutiveDirection));
    }

    // Normalize strength to 0-100
    const strength = Math.min(roc * 10 + maxConsecutive * 2, 100);
    const direction = roc >= 0 ? 'up' : 'down';

    return { direction, strength: Math.max(0, strength) };
  }

  private determineTrend(candles: OHLCV[]): 'up' | 'down' | 'NEUTRAL' {
    if (candles.length < 50) return 'NEUTRAL';

    const closes = candles.map(c => c.close);
    const sma20 = this.indicators.calculateSMA(closes, 20);
    const sma50 = this.indicators.calculateSMA(closes, 50);
    const currentPrice = closes[closes.length - 1];

    if (currentPrice > sma20 && sma20 > sma50) {
      return 'up';
    } else if (currentPrice < sma20 && sma20 < sma50) {
      return 'down';
    }

    return 'NEUTRAL';
  }

  private calculateATR(candles: OHLCV[]): number {
    return this.indicators.calculateATR(
      candles.map(c => c.high),
      candles.map(c => c.low),
      candles.map(c => c.close)
    );
  }
}
