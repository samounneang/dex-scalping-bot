/**
 * Monitoring and alerting module
 */

import { Trade, Alert, AlertType, PerformanceMetrics, TradeLog } from '../../types';
import { Logger } from '../utils/logger';

// Telegram Bot Integration
export class TelegramAlerts {
  private botToken?: string;
  private chatId?: string;
  private enabled: boolean = false;
  private logger: Logger;

  constructor(logger: Logger, botToken?: string, chatId?: string) {
    this.logger = logger;
    this.botToken = botToken;
    this.chatId = chatId;
    this.enabled = !!botToken && !!chatId;
  }

  async sendMessage(message: string): Promise<void> {
    if (!this.enabled) {
      this.logger.debug('Telegram alerts disabled');
      return;
    }

    try {
      const response = await fetch(
        `https://api.telegram.org/bot${this.botToken}/sendMessage`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: this.chatId,
            text: message,
            parse_mode: 'Markdown',
          }),
        }
      );

      if (!response.ok) {
        throw new Error(`Telegram API error: ${response.status}`);
      }
    } catch (error) {
      this.logger.error('Failed to send Telegram message', { error });
    }
  }

  async sendAlert(alert: Alert): Promise<void> {
    const severityEmoji = {
      INFO: 'ℹ️',
      WARNING: '⚠️',
      ERROR: '❌',
      CRITICAL: '🚨',
    };

    const message = `
${severityEmoji[alert.severity]} *${alert.type}*

${alert.message}

Time: ${new Date(alert.timestamp).toISOString()}
${alert.metadata ? `\`\`\`${JSON.stringify(alert.metadata, null, 2)}\`\`\`` : ''}
    `.trim();

    await this.sendMessage(message);
  }

  async sendTradeUpdate(trade: Trade): Promise<void> {
    const emoji = trade.status === 'OPEN' ? '📍' : trade.pnl && trade.pnl >= 0 ? '✅' : '❌';

    const message = `
${emoji} *Trade ${trade.status}*

Pair: ${trade.pair.baseToken.symbol}/${trade.pair.quoteToken.symbol}
Direction: ${trade.direction}
Entry: ${trade.entryPrice}
${trade.exitPrice ? `Exit: ${trade.exitPrice}` : ''}
${trade.pnl ? `P&L: ${trade.pnl.toFixed(4)} (${(trade.pnlPercent || 0).toFixed(2)}%)` : ''}
Reason: ${trade.reason}
    `.trim();

    await this.sendMessage(message);
  }

  async sendDailySummary(metrics: PerformanceMetrics): Promise<void> {
    const message = `
📊 *Daily Performance Summary*

Total Trades: ${metrics.totalTrades}
Win Rate: ${metrics.winRate.toFixed(1)}%
Total P&L: ${metrics.totalPnl.toFixed(4)}
Profit Factor: ${metrics.profitFactor.toFixed(2)}
Max Drawdown: ${metrics.maxDrawdown.toFixed(2)}%
    `.trim();

    await this.sendMessage(message);
  }

  async sendError(error: Error, context: string): Promise<void> {
    const message = `
🚨 *Error Alert*

Context: ${context}
Error: ${error.message}
Time: ${new Date().toISOString()}
    `.trim();

    await this.sendMessage(message);
  }
}

// Discord Webhook Integration
export class DiscordAlerts {
  private webhookUrl?: string;
  private enabled: boolean = false;
  private logger: Logger;

  constructor(logger: Logger, webhookUrl?: string) {
    this.logger = logger;
    this.webhookUrl = webhookUrl;
    this.enabled = !!webhookUrl;
  }

  async sendMessage(embed: DiscordEmbed): Promise<void> {
    if (!this.enabled) {
      this.logger.debug('Discord alerts disabled');
      return;
    }

    try {
      const response = await fetch(this.webhookUrl!, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ embeds: [embed] }),
      });

      if (!response.ok) {
        throw new Error(`Discord webhook error: ${response.status}`);
      }
    } catch (error) {
      this.logger.error('Failed to send Discord message', { error });
    }
  }

  async sendAlert(alert: Alert): Promise<void> {
    const color = {
      INFO: 3447003,
      WARNING: 16776960,
      ERROR: 15158332,
      CRITICAL: 10038562,
    }[alert.severity];

    const embed: DiscordEmbed = {
      title: alert.type,
      description: alert.message,
      color,
      timestamp: new Date(alert.timestamp).toISOString(),
      fields: alert.metadata ? Object.entries(alert.metadata).map(([key, value]) => ({
        name: key,
        value: String(value),
        inline: true,
      })) : [],
    };

    await this.sendMessage(embed);
  }

  async sendTradeUpdate(trade: Trade): Promise<void> {
    const color = trade.pnl !== undefined
      ? (trade.pnl >= 0 ? 3066993 : 15158332)
      : 3447003;

    const embed: DiscordEmbed = {
      title: `Trade ${trade.status}`,
      color,
      fields: [
        { name: 'Pair', value: `${trade.pair.baseToken.symbol}/${trade.pair.quoteToken.symbol}`, inline: true },
        { name: 'Direction', value: trade.direction, inline: true },
        { name: 'Entry', value: trade.entryPrice.toString(), inline: true },
        { name: 'Exit', value: trade.exitPrice?.toString() || 'N/A', inline: true },
        { name: 'P&L', value: trade.pnl?.toFixed(4) || 'N/A', inline: true },
        { name: 'Reason', value: trade.reason, inline: true },
      ],
      timestamp: new Date().toISOString(),
    };

    await this.sendMessage(embed);
  }
}

interface DiscordEmbed {
  title: string;
  description?: string;
  color: number;
  timestamp?: string;
  fields?: { name: string; value: string; inline?: boolean }[];
}

// Performance Tracker
export class PerformanceTracker {
  private trades: Trade[] = [];
  private logger: Logger;
  private equityCurve: number[] = [];
  private initialCapital: number;

  constructor(initialCapital: number, logger: Logger) {
    this.initialCapital = initialCapital;
    this.logger = logger;
    this.equityCurve = [initialCapital];
  }

  recordTrade(trade: Trade): void {
    this.trades.push(trade);
    this.updateEquityCurve();
  }

  private updateEquityCurve(): void {
    const closedTrades = this.trades.filter(t => t.status === 'CLOSED');
    const totalPnl = closedTrades.reduce((sum, t) => sum + (t.pnl || 0), 0);
    const currentEquity = this.initialCapital + totalPnl;
    this.equityCurve.push(currentEquity);
  }

  getMetrics(): PerformanceMetrics {
    const closedTrades = this.trades.filter(t => t.status === 'CLOSED');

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

    const winningTrades = closedTrades.filter(t => (t.pnl || 0) > 0);
    const losingTrades = closedTrades.filter(t => (t.pnl || 0) < 0);

    const totalPnl = closedTrades.reduce((sum, t) => sum + (t.pnl || 0), 0);
    const totalWin = winningTrades.reduce((sum, t) => sum + (t.pnl || 0), 0);
    const totalLoss = Math.abs(losingTrades.reduce((sum, t) => sum + (t.pnl || 0), 0));

    const avgWin = winningTrades.length > 0 ? totalWin / winningTrades.length : 0;
    const avgLoss = losingTrades.length > 0 ? totalLoss / losingTrades.length : 0;

    const profitFactor = totalLoss > 0 ? totalWin / totalLoss : totalWin > 0 ? Infinity : 0;
    const maxDrawdown = this.calculateMaxDrawdown();

    return {
      totalTrades: closedTrades.length,
      winningTrades: winningTrades.length,
      losingTrades: losingTrades.length,
      winRate: (winningTrades.length / closedTrades.length) * 100,
      totalPnl,
      totalPnlPercent: (totalPnl / this.initialCapital) * 100,
      averageWin: avgWin,
      averageLoss: avgLoss,
      profitFactor,
      maxDrawdown,
    };
  }

  private calculateMaxDrawdown(): number {
    if (this.equityCurve.length < 2) return 0;

    let peak = this.equityCurve[0];
    let maxDrawdown = 0;

    for (const equity of this.equityCurve) {
      if (equity > peak) {
        peak = equity;
      }
      const drawdown = ((peak - equity) / peak) * 100;
      maxDrawdown = Math.max(maxDrawdown, drawdown);
    }

    return maxDrawdown;
  }

  getEquityCurve(): number[] {
    return [...this.equityCurve];
  }

  getRecentTrades(count: number = 10): Trade[] {
    return this.trades
      .filter(t => t.status === 'CLOSED')
      .slice(-count)
      .reverse();
  }
}

// Dashboard Data Provider
export class DashboardProvider {
  private performanceTracker: PerformanceTracker;
  private telegramAlerts?: TelegramAlerts;
  private discordAlerts?: DiscordAlerts;
  private alerts: Alert[] = [];

  constructor(
    performanceTracker: PerformanceTracker,
    telegramAlerts?: TelegramAlerts,
    discordAlerts?: DiscordAlerts
  ) {
    this.performanceTracker = performanceTracker;
    this.telegramAlerts = telegramAlerts;
    this.discordAlerts = discordAlerts;
  }

  async sendAlert(alert: Alert): Promise<void> {
    this.alerts.push(alert);

    // Keep only last 100 alerts
    if (this.alerts.length > 100) {
      this.alerts.shift();
    }

    // Send to enabled channels
    await Promise.all([
      this.telegramAlerts?.sendAlert(alert),
      this.discordAlerts?.sendAlert(alert),
    ]);
  }

  getAlerts(severity?: Alert['severity']): Alert[] {
    if (severity) {
      return this.alerts.filter(a => a.severity === severity);
    }
    return [...this.alerts];
  }

  getDashboardData(): DashboardData {
    const metrics = this.performanceTracker.getMetrics();

    return {
      metrics,
      recentTrades: this.performanceTracker.getRecentTrades(10),
      equityCurve: this.performanceTracker.getEquityCurve(),
      alerts: this.alerts.slice(-20),
    };
  }
}

export interface DashboardData {
  metrics: PerformanceMetrics;
  recentTrades: Trade[];
  equityCurve: number[];
  alerts: Alert[];
}

// Alert Manager
export class AlertManager {
  private telegramAlerts?: TelegramAlerts;
  private discordAlerts?: DiscordAlerts;
  private logger: Logger;

  constructor(
    logger: Logger,
    telegramAlerts?: TelegramAlerts,
    discordAlerts?: DiscordAlerts
  ) {
    this.logger = logger;
    this.telegramAlerts = telegramAlerts;
    this.discordAlerts = discordAlerts;
  }

  async sendAlert(type: AlertType, message: string, severity: Alert['severity'], metadata?: Record<string, unknown>): Promise<void> {
    const alert: Alert = {
      type,
      message,
      severity,
      timestamp: Date.now(),
      metadata,
    };

    await Promise.all([
      this.telegramAlerts?.sendAlert(alert),
      this.discordAlerts?.sendAlert(alert),
    ]);

    this.logger.info(`Alert: ${type}`, { message, severity });
  }

  async notifyTradeEntry(trade: Trade): Promise<void> {
    await this.sendAlert(
      AlertType.TRADE_ENTRY,
      `Trade opened: ${trade.direction} ${trade.pair.baseToken.symbol}/${trade.pair.quoteToken.symbol}`,
      'INFO',
      { entryPrice: trade.entryPrice, amount: trade.amount }
    );
  }

  async notifyTradeExit(trade: Trade): Promise<void> {
    const severity = (trade.pnl || 0) >= 0 ? 'INFO' : 'WARNING';
    await this.sendAlert(
      AlertType.TRADE_EXIT,
      `Trade closed: P&L ${(trade.pnl || 0).toFixed(4)}`,
      severity,
      { exitPrice: trade.exitPrice, pnl: trade.pnl }
    );
  }

  async notifyStopLoss(trade: Trade): Promise<void> {
    await this.sendAlert(
      AlertType.STOP_LOSS,
      `Stop loss triggered for ${trade.pair.baseToken.symbol}`,
      'WARNING',
      { entryPrice: trade.entryPrice }
    );
  }

  async notifyDailyLossLimit(): Promise<void> {
    await this.sendAlert(
      AlertType.DAILY_LOSS_LIMIT,
      'Daily loss limit reached! Trading paused.',
      'CRITICAL'
    );
  }

  async notifyHighGas(gasPrice: bigint): Promise<void> {
    await this.sendAlert(
      AlertType.HIGH_GAS,
      `High gas price: ${(Number(gasPrice) / 1e9).toFixed(1)} gwei`,
      'WARNING'
    );
  }

  async notifySystemError(error: Error, context: string): Promise<void> {
    await this.sendAlert(
      AlertType.SYSTEM_ERROR,
      `System error in ${context}: ${error.message}`,
      'ERROR',
      { stack: error.stack }
    );
  }
}
