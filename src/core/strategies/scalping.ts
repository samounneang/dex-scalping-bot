/**
 * Scalping strategy implementation
 */

import { TokenPair, TradeSignal, TradeDirection, TradeReason, OHLCV } from '../../types';
import { BaseStrategy, StrategyConfig } from './base';
import { Logger } from '../utils/logger';

export class ScalpingStrategy extends BaseStrategy {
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

    const analysis = this.indicators.analyze(candles);
    const indicators = this.indicators.calculateAllIndicators(candles);

    // Entry conditions for scalping
    const entryConditions = this.checkEntryConditions(
      analysis,
      indicators,
      currentPrice
    );

    if (!entryConditions.shouldEnter) {
      return null;
    }

    // Calculate entry, stop loss, and take profit
    const spread = this.config.parameters.spread || 0.1; // 0.1% spread
    const profitTarget = this.config.parameters.profitTarget || 1.0; // 1% profit target
    const stopLoss = this.config.parameters.stopLoss || 0.3; // 0.3% stop loss

    const entryPrice = currentPrice * (1 + spread / 100);
    const slDistance = entryPrice * (stopLoss / 100);
    const tpDistance = entryPrice * (profitTarget / 100);

    const stopLossPrice = entryConditions.direction === TradeDirection.LONG
      ? entryPrice - slDistance
      : entryPrice + slDistance;

    const takeProfitPrice = entryConditions.direction === TradeDirection.LONG
      ? entryPrice + tpDistance
      : entryPrice - tpDistance;

    return this.createSignal(
      pair,
      entryConditions.direction,
      entryPrice,
      stopLossPrice,
      takeProfitPrice,
      entryConditions.confidence,
      TradeReason.SCALPING
    );
  }

  private checkEntryConditions(
    analysis: ReturnType<typeof this.indicators.analyze>,
    indicators: ReturnType<typeof this.indicators.calculateAllIndicators>,
    currentPrice: number
  ): { shouldEnter: boolean; direction: TradeDirection; confidence: number } {
    let confidence = 0;
    let direction: TradeDirection | null = null;

    // Multi-timeframe confirmation check
    const emaAlignment = this.checkEMAAlignment(
      currentPrice,
      indicators.ema.ema20,
      indicators.ema.ema50
    );

    if (emaAlignment !== 'NEUTRAL') {
      confidence += 25;
      direction = emaAlignment === 'BULLISH' ? TradeDirection.LONG : TradeDirection.SHORT;
    }

    // RSI confirmation
    const rsiSignal = this.checkRSISignal(indicators.rsi, direction);
    if (rsiSignal !== 'NEUTRAL') {
      confidence += 15;
      if (rsiSignal !== direction && direction) {
        // Conflicting RSI signal, reduce confidence
        confidence -= 10;
      }
    }

    // MACD histogram momentum
    const macdSignal = this.checkMACDMomentum(indicators.macd);
    if (macdSignal !== 'NEUTRAL') {
      confidence += 20;
      if (macdSignal === direction || !direction) {
        direction = macdSignal === 'BULLISH' ? TradeDirection.LONG : TradeDirection.SHORT;
      }
    }

    // Volume confirmation
    if (analysis.volumeSpike) {
      confidence += 20;
    }

    // Bollinger Band squeeze
    const bbSignal = this.checkBollingerSqueeze(
      currentPrice,
      indicators.bollingerBands
    );
    if (bbSignal !== 'NEUTRAL') {
      confidence += 10;
      if (bbSignal !== direction && direction) {
        confidence -= 5;
      }
    }

    // Liquidity sweep confirmation (counter-trend)
    if (analysis.liquiditySweep && direction) {
      confidence += 10;
      // Reversal after liquidity sweep is a strong signal
      direction = direction === TradeDirection.LONG
        ? TradeDirection.SHORT
        : TradeDirection.LONG;
    }

    const minConfidence = this.config.minConfidence || 50;
    const shouldEnter = confidence >= minConfidence && direction !== null;

    return {
      shouldEnter,
      direction: direction || TradeDirection.LONG,
      confidence: Math.min(confidence, 100),
    };
  }

  private checkEMAAlignment(
    currentPrice: number,
    ema20: number,
    ema50: number
  ): 'BULLISH' | 'BEARISH' | 'NEUTRAL' {
    if (currentPrice > ema20 && ema20 > ema50) {
      return 'BULLISH';
    } else if (currentPrice < ema20 && ema20 < ema50) {
      return 'BEARISH';
    }
    return 'NEUTRAL';
  }

  private checkRSISignal(
    rsi: number,
    currentDirection: TradeDirection | null
  ): 'BULLISH' | 'BEARISH' | 'NEUTRAL' {
    // Oversold - potential long
    if (rsi < 30 && (!currentDirection || currentDirection === TradeDirection.LONG)) {
      return 'BULLISH';
    }
    // Overbought - potential short
    if (rsi > 70 && (!currentDirection || currentDirection === TradeDirection.SHORT)) {
      return 'BEARISH';
    }
    // Neutral zone - trend following
    if (rsi >= 50 && rsi <= 50) {
      return currentDirection || 'NEUTRAL';
    }
    return 'NEUTRAL';
  }

  private checkMACDMomentum(macd: { macd: number; signal: number; histogram: number }): 'BULLISH' | 'BEARISH' | 'NEUTRAL' {
    if (macd.histogram > 0 && macd.macd > macd.signal) {
      return 'BULLISH';
    } else if (macd.histogram < 0 && macd.macd < macd.signal) {
      return 'BEARISH';
    }
    return 'NEUTRAL';
  }

  private checkBollingerSqueeze(
    currentPrice: number,
    bb: { upper: number; middle: number; lower: number }
  ): 'BULLISH' | 'BEARISH' | 'NEUTRAL' {
    const bandWidth = bb.upper - bb.lower;
    const position = (currentPrice - bb.lower) / bandWidth;

    // Price at upper band - potential reversal down
    if (position > 0.95) {
      return 'BEARISH';
    }
    // Price at lower band - potential reversal up
    if (position < 0.05) {
      return 'BULLISH';
    }
    return 'NEUTRAL';
  }
}
