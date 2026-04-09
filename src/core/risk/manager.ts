/**
 * Risk management module
 */

import { Trade, TradeDirection, TradeStatus, RiskConfig, RiskState, Token, TokenPair } from '../../types';
import { Logger } from '../utils/logger';
import Decimal from 'decimal.js';

export class RiskManager {
  private config: RiskConfig;
  private state: RiskState;
  private openTrades: Map<string, Trade> = new Map();
  private logger: Logger;
  private dailyLossResetTime: number;
  private lastTradeTime: number = 0;
  private minTradeInterval: number = 30000; // 30 seconds minimum between trades

  constructor(config: RiskConfig, logger: Logger) {
    this.config = config;
    this.logger = logger;
    this.state = {
      dailyPnl: 0,
      dailyLoss: 0,
      openTrades: 0,
      totalExposure: 0,
      lastResetDate: new Date().toISOString().split('T')[0],
    };
    this.dailyLossResetTime = this.getNextResetTime();
  }

  private getNextResetTime(): number {
    const now = new Date();
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(0, 0, 0, 0);
    return tomorrow.getTime();
  }

  canOpenTrade(walletBalance: number): { allowed: boolean; reason?: string } {
    // Check daily loss limit
    if (this.state.dailyLoss >= this.config.dailyLossLimit) {
      const resetTime = new Date(this.dailyLossResetTime);
      return {
        allowed: false,
        reason: `Daily loss limit reached. Resets at ${resetTime.toISOString()}`,
      };
    }

    // Check max open trades
    if (this.state.openTrades >= this.config.maxOpenTrades) {
      return {
        allowed: false,
        reason: `Max open trades (${this.config.maxOpenTrades}) reached`,
      };
    }

    // Check trade interval
    if (Date.now() - this.lastTradeTime < this.minTradeInterval) {
      const waitTime = Math.ceil((this.minTradeInterval - (Date.now() - this.lastTradeTime)) / 1000);
      return {
        allowed: false,
        reason: `Trade cooldown active. Wait ${waitTime}s`,
      };
    }

    // Check position size
    const positionValue = this.state.totalExposure + (walletBalance * this.config.maxPositionSize / 100);
    if (positionValue > walletBalance * (this.config.maxPositionSize / 100)) {
      return {
        allowed: false,
        reason: `Max position size (${this.config.maxPositionSize}%) exceeded`,
      };
    }

    return { allowed: true };
  }

  calculatePositionSize(
    entryPrice: number,
    stopLoss: number,
    walletBalance: number
  ): number {
    // Calculate position size based on risk
    const riskAmount = walletBalance * (this.config.maxRiskPerTrade / 100);
    const priceDiff = Math.abs(entryPrice - stopLoss);

    if (priceDiff === 0) return 0;

    const positionSize = riskAmount / priceDiff;
    return Math.floor(positionSize * 100) / 100; // Round to 2 decimals
  }

  calculateStopLoss(
    entryPrice: number,
    direction: TradeDirection,
    maxLossPercent: number = 0.3
  ): number {
    const lossAmount = entryPrice * (maxLossPercent / 100);

    if (direction === TradeDirection.LONG) {
      return entryPrice - lossAmount;
    } else {
      return entryPrice + lossAmount;
    }
  }

  calculateTakeProfit(
    entryPrice: number,
    direction: TradeDirection,
    profitPercent: number = 1.0
  ): number {
    const profitAmount = entryPrice * (profitPercent / 100);

    if (direction === TradeDirection.LONG) {
      return entryPrice + profitAmount;
    } else {
      return entryPrice - profitAmount;
    }
  }

  validateEntry(
    token: Token,
    entryPrice: number,
    liquidity: bigint,
    volume24h: number
  ): { valid: boolean; reason?: string } {
    // Check liquidity
    if (Number(liquidity) < this.config.minLiquidity) {
      return {
        valid: false,
        reason: `Insufficient liquidity: ${Number(liquidity)} < ${this.config.minLiquidity}`,
      };
    }

    // Check 24h volume
    if (volume24h < this.config.minVolume24h) {
      return {
        valid: false,
        reason: `Insufficient volume: ${volume24h} < ${this.config.minVolume24h}`,
      };
    }

    return { valid: true };
  }

  openTrade(trade: Trade): void {
    this.openTrades.set(trade.id, trade);
    this.state.openTrades++;
    this.state.totalExposure += trade.amount * trade.entryPrice;
    this.lastTradeTime = Date.now();

    this.logger.info(`Trade opened: ${trade.id}`, {
      pair: `${trade.pair.baseToken.symbol}/${trade.pair.quoteToken.symbol}`,
      direction: trade.direction,
      amount: trade.amount,
      entryPrice: trade.entryPrice,
    });
  }

  closeTrade(tradeId: string, exitPrice: number, pnl: number, fees: number): void {
    const trade = this.openTrades.get(tradeId);
    if (!trade) {
      this.logger.warn(`Attempted to close non-existent trade: ${tradeId}`);
      return;
    }

    this.openTrades.delete(tradeId);
    this.state.openTrades--;
    this.state.totalExposure -= trade.amount * trade.entryPrice;

    // Update P&L
    const netPnl = pnl - fees;
    this.state.dailyPnl += netPnl;

    if (netPnl < 0) {
      this.state.dailyLoss += Math.abs(netPnl);
    }

    this.logger.logTrade({
      type: 'EXIT',
      pair: `${trade.pair.baseToken.symbol}/${trade.pair.quoteToken.symbol}`,
      direction: trade.direction,
      entryPrice: trade.entryPrice,
      exitPrice,
      pnl: netPnl,
      message: `Trade closed with P&L: ${netPnl.toFixed(4)}`,
    });

    // Check for daily loss limit
    if (this.state.dailyLoss >= this.config.dailyLossLimit) {
      this.logger.warn('Daily loss limit reached! Trading paused until reset.');
    }
  }

  updateState(): void {
    // Check for daily reset
    const now = new Date();
    const currentDate = now.toISOString().split('T')[0];

    if (currentDate !== this.state.lastResetDate) {
      this.logger.info('Resetting daily statistics');
      this.state.dailyPnl = 0;
      this.state.dailyLoss = 0;
      this.state.lastResetDate = currentDate;
      this.dailyLossResetTime = this.getNextResetTime();
    }
  }

  getState(): RiskState {
    this.updateState();
    return { ...this.state };
  }

  getOpenTrades(): Trade[] {
    return Array.from(this.openTrades.values());
  }

  shouldTrailingStop(currentPrice: number, entryPrice: number, direction: TradeDirection): {
    shouldActivate: boolean;
    newStop: number;
  } {
    const trailingDistance = 0.5; // 0.5% trailing distance
    const activationProfit = 1.0; // Activate after 1% profit

    const profitPercent = direction === TradeDirection.LONG
      ? (currentPrice - entryPrice) / entryPrice * 100
      : (entryPrice - currentPrice) / entryPrice * 100;

    if (profitPercent < activationProfit) {
      return { shouldActivate: false, newStop: currentPrice };
    }

    // Calculate new stop
    const trailingAmount = currentPrice * (trailingDistance / 100);
    const newStop = direction === TradeDirection.LONG
      ? currentPrice - trailingAmount
      : currentPrice + trailingAmount;

    return { shouldActivate: true, newStop };
  }

  checkStopLoss(currentPrice: number, trade: Trade): boolean {
    const stopPrice = trade.stopLoss || 0;
    if (!stopPrice) return false;

    if (trade.direction === TradeDirection.LONG) {
      return currentPrice <= stopPrice;
    } else {
      return currentPrice >= stopPrice;
    }
  }

  checkTakeProfit(currentPrice: number, trade: Trade): boolean {
    const tpPrice = trade.takeProfit || 0;
    if (!tpPrice) return false;

    if (trade.direction === TradeDirection.LONG) {
      return currentPrice >= tpPrice;
    } else {
      return currentPrice <= tpPrice;
    }
  }

  getMaxDrawdown(equityCurve: number[]): number {
    if (equityCurve.length < 2) return 0;

    let peak = equityCurve[0];
    let maxDrawdown = 0;

    for (const value of equityCurve) {
      if (value > peak) {
        peak = value;
      }
      const drawdown = (peak - value) / peak * 100;
      maxDrawdown = Math.max(maxDrawdown, drawdown);
    }

    return maxDrawdown;
  }

  setConfig(config: Partial<RiskConfig>): void {
    this.config = { ...this.config, ...config };
  }
}
