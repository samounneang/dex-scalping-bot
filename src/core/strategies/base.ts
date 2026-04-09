/**
 * Base strategy class and factory
 */

import { TokenPair, TradeSignal, TradeDirection, TradeReason, OHLCV } from '../../types';
import { TechnicalIndicators } from './indicators';
import { Logger } from '../utils/logger';

export interface StrategyConfig {
  name: string;
  enabled: boolean;
  minConfidence: number;
  parameters: Record<string, any>;
}

export abstract class BaseStrategy {
  protected name: string;
  protected config: StrategyConfig;
  protected indicators: TechnicalIndicators;
  protected logger: Logger;

  constructor(config: StrategyConfig, logger: Logger) {
    this.name = config.name;
    this.config = config;
    this.indicators = new TechnicalIndicators(logger);
    this.logger = logger;
  }

  abstract analyze(
    pair: TokenPair,
    candles: OHLCV[],
    currentPrice: number
  ): Promise<TradeSignal | null>;

  protected createSignal(
    pair: TokenPair,
    direction: TradeDirection,
    entryPrice: number,
    stopLoss: number,
    takeProfit: number,
    confidence: number,
    reason: TradeReason
  ): TradeSignal {
    return {
      pair,
      direction,
      entryPrice,
      stopLoss,
      takeProfit,
      confidence,
      reason,
      timestamp: Date.now(),
    };
  }

  getName(): string {
    return this.name;
  }

  isEnabled(): boolean {
    return this.config.enabled;
  }

  getConfig(): StrategyConfig {
    return { ...this.config };
  }

  updateConfig(config: Partial<StrategyConfig>): void {
    this.config = { ...this.config, ...config };
  }
}

export class StrategyFactory {
  private strategies: Map<string, BaseStrategy> = new Map();
  private logger: Logger;

  constructor(logger: Logger) {
    this.logger = logger;
  }

  registerStrategy(strategy: BaseStrategy): void {
    this.strategies.set(strategy.getName(), strategy);
    this.logger.info(`Registered strategy: ${strategy.getName()}`);
  }

  getStrategy(name: string): BaseStrategy | undefined {
    return this.strategies.get(name);
  }

  getAllStrategies(): BaseStrategy[] {
    return Array.from(this.strategies.values());
  }

  getEnabledStrategies(): BaseStrategy[] {
    return this.getAllStrategies().filter(s => s.isEnabled());
  }

  async analyzeWithAllStrategies(
    pair: TokenPair,
    candles: OHLCV[],
    currentPrice: number
  ): Promise<TradeSignal[]> {
    const signals: TradeSignal[] = [];

    for (const strategy of this.getEnabledStrategies()) {
      try {
        const signal = await strategy.analyze(pair, candles, currentPrice);
        if (signal) {
          signals.push(signal);
        }
      } catch (error) {
        this.logger.error(`Strategy ${strategy.getName()} failed`, { error });
      }
    }

    return signals;
  }

  async findBestSignal(
    pair: TokenPair,
    candles: OHLCV[],
    currentPrice: number
  ): Promise<TradeSignal | null> {
    const signals = await this.analyzeWithAllStrategies(pair, candles, currentPrice);

    if (signals.length === 0) return null;

    // Sort by confidence and select the best
    signals.sort((a, b) => b.confidence - a.confidence);

    return signals[0];
  }
}
