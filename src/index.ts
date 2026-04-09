/**
 * Main trading bot entry point
 */

import { ethers, Wallet } from 'ethers';
import { Trade, TradeStatus, TradeDirection, TradeSignal, Token, TokenPair, ChainId, DexProtocol } from '../types';
import { Web3Manager } from './web3/provider';
import { DexIndex } from './dex/index';
import { DexManager } from './dex/router';
import { PairManager } from './dex/pair';
import { StrategyFactory } from './strategies/base';
import { ScalpingStrategy } from './strategies/scalping';
import { ArbitrageStrategy } from './strategies/arbitrage';
import { BreakoutStrategy } from './strategies/breakout';
import { RiskManager } from './risk/manager';
import { SecurityScanner, AntiRugPull } from './security/scanner';
import { GasOptimizer } from './utils/gasOptimizer';
import { Logger } from './utils/logger';
import { AlertManager, PerformanceTracker, DashboardProvider } from './monitoring/alerts';
import { TelegramAlerts, DiscordAlerts } from './monitoring/alerts';
import { ConfigManager } from '../config/manager';
import NodeCache from 'node-cache';

export class DexScalpingBot {
  private web3Manager: Web3Manager;
  private dexIndex: DexIndex;
  private strategyFactory: StrategyFactory;
  private riskManager: RiskManager;
  private securityScanner: SecurityScanner;
  private gasOptimizer: GasOptimizer;
  private alertManager: AlertManager;
  private performanceTracker: PerformanceTracker;
  private dashboardProvider: DashboardProvider;
  private logger: Logger;
  private config: ConfigManager;
  private wallet: Wallet | null = null;
  private isRunning: boolean = false;
  private tradingCache: NodeCache;
  private priceCache: NodeCache;
  private tradeIdCounter: number = 0;

  constructor(config: ConfigManager, logger: Logger) {
    this.config = config;
    this.logger = logger;
    this.tradingCache = new NodeCache({ stdTTL: 60 });
    this.priceCache = new NodeCache({ stdTTL: 10 });

    // Initialize Web3
    const web3Config = config.getConfig().network;
    this.web3Manager = new Web3Manager(web3Config.chainId, logger);

    if (web3Config.wsUrl) {
      this.web3Manager.addProvider(web3Config.chainId, web3Config.rpcUrl, web3Config.wsUrl);
    } else {
      this.web3Manager.addProvider(web3Config.chainId, web3Config.rpcUrl);
    }

    // Initialize DEX
    const provider = this.web3Manager.getDefaultProvider();
    this.dexIndex = new DexIndex(web3Config.chainId, provider, logger);

    // Initialize Risk Manager
    const riskConfig = config.getConfig().risk;
    this.riskManager = new RiskManager(riskConfig, logger);

    // Initialize Security Scanner
    this.securityScanner = new SecurityScanner(provider, logger);

    // Initialize Gas Optimizer
    this.gasOptimizer = new GasOptimizer(provider, logger, {
      maxGasPrice: riskConfig.maxGasPrice,
    });

    // Initialize Strategy Factory
    this.strategyFactory = new StrategyFactory(logger);
    this.initializeStrategies();

    // Initialize Monitoring
    const monitoringConfig = config.getConfig().monitoring;
    const telegramAlerts = monitoringConfig.telegramEnabled
      ? new TelegramAlerts(logger, monitoringConfig.telegramBotToken, monitoringConfig.telegramChatId)
      : undefined;
    const discordAlerts = monitoringConfig.discordEnabled
      ? new DiscordAlerts(logger, monitoringConfig.discordWebhookUrl)
      : undefined;

    this.performanceTracker = new PerformanceTracker(10000, logger);
    this.alertManager = new AlertManager(logger, telegramAlerts, discordAlerts);
    this.dashboardProvider = new DashboardProvider(
      this.performanceTracker,
      telegramAlerts,
      discordAlerts
    );
  }

  private initializeStrategies(): void {
    const strategiesConfig = this.config.getConfig().strategies;

    for (const strategyConfig of strategiesConfig) {
      switch (strategyConfig.name) {
        case 'scalping':
          this.strategyFactory.registerStrategy(
            new ScalpingStrategy(strategyConfig, this.logger)
          );
          break;
        case 'arbitrage':
          this.strategyFactory.registerStrategy(
            new ArbitrageStrategy(
              strategyConfig,
              this.dexIndex.getPairManager().constructor.prototype &&
                new DexManager(this.logger),
              this.logger
            )
          );
          break;
        case 'breakout':
          this.strategyFactory.registerStrategy(
            new BreakoutStrategy(strategyConfig, this.logger)
          );
          break;
      }
    }
  }

  async initialize(walletPrivateKey: string): Promise<void> {
    try {
      const walletConfig = this.config.getConfig().wallet;

      if (!walletPrivateKey && !walletConfig.privateKey) {
        throw new Error('Wallet private key is required');
      }

      this.wallet = await this.web3Manager.getWallet(
        walletPrivateKey || walletConfig.privateKey
      );

      this.logger.info('Bot initialized', {
        address: this.wallet.address,
        chainId: this.web3Manager.getDefaultProvider().getChainId(),
      });

      // Check balance
      const balance = await this.web3Manager.getDefaultProvider().getBalance(this.wallet.address);
      this.logger.info('Wallet balance', {
        balance: ethers.formatEther(balance),
      });
    } catch (error) {
      this.logger.error('Failed to initialize bot', { error });
      throw error;
    }
  }

  async start(): Promise<void> {
    if (this.isRunning) {
      this.logger.warn('Bot is already running');
      return;
    }

    this.isRunning = true;
    this.logger.info('Starting DEX Scalping Bot...');

    // Start main trading loop
    this.runTradingLoop();
  }

  async stop(): Promise<void> {
    this.isRunning = false;
    this.logger.info('Stopping DEX Scalping Bot...');

    // Close all positions
    await this.closeAllPositions();

    // Cleanup
    this.dexIndex.destroy();
    await this.web3Manager.destroy();
    await this.logger.close();
  }

  private async runTradingLoop(): Promise<void> {
    const loopInterval = 5000; // 5 seconds between iterations

    while (this.isRunning) {
      try {
        // Update risk state
        this.riskManager.updateState();

        // Check for daily loss limit
        const state = this.riskManager.getState();
        if (state.dailyLoss >= this.config.getConfig().risk.dailyLossLimit) {
          await this.alertManager.notifyDailyLossLimit();
          await this.delay(60000); // Wait 1 minute
          continue;
        }

        // Get trading pairs
        const pairs = this.getTradingPairs();

        // Analyze each pair
        for (const pair of pairs) {
          await this.analyzeAndTrade(pair);
        }

        // Monitor open trades
        await this.monitorOpenTrades();

      } catch (error) {
        this.logger.error('Trading loop error', { error });
        await this.alertManager.notifySystemError(error as Error, 'TradingLoop');
      }

      await this.delay(loopInterval);
    }
  }

  private getTradingPairs(): { baseToken: string; quoteToken: string }[] {
    // Default trading pairs
    return [
      { baseToken: 'WETH', quoteToken: 'USDC' },
      { baseToken: 'WETH', quoteToken: 'USDT' },
    ];
  }

  private async analyzeAndTrade(pair: { baseToken: string; quoteToken: string }): Promise<void> {
    try {
      // Get price data
      const candles = await this.getPriceData(pair.baseToken, pair.quoteToken);
      if (candles.length < 50) return;

      const currentPrice = candles[candles.length - 1].close;

      // Create token pair object
      const tokenPair: TokenPair = {
        baseToken: {
          address: pair.baseToken,
          symbol: pair.baseToken,
          name: pair.baseToken,
          decimals: 18,
          chainId: this.config.getConfig().network.chainId,
        },
        quoteToken: {
          address: pair.quoteToken,
          symbol: pair.quoteToken,
          name: pair.quoteToken,
          decimals: 18,
          chainId: this.config.getConfig().network.chainId,
        },
        pairAddress: '',
        dex: DexProtocol.UNISWAP_V2,
        chainId: this.config.getConfig().network.chainId,
      };

      // Get best signal from strategies
      const signal = await this.strategyFactory.findBestSignal(tokenPair, candles, currentPrice);

      if (signal && signal.confidence >= (this.config.getConfig().strategies[0]?.minConfidence || 50)) {
        // Check if we can trade
        const balance = await this.getWalletBalance();
        const canTrade = this.riskManager.canOpenTrade(balance);

        if (canTrade.allowed) {
          await this.executeTrade(signal);
        } else {
          this.logger.debug('Cannot trade', { reason: canTrade.reason });
        }
      }
    } catch (error) {
      this.logger.error('Analysis error', { error, pair });
    }
  }

  private async getPriceData(baseToken: string, quoteToken: string): Promise<any[]> {
    // Simplified - in production would fetch real on-chain data
    // Using cached/generated data for demonstration
    const cacheKey = `price_${baseToken}_${quoteToken}`;
    const cached = this.priceCache.get<any[]>(cacheKey);

    if (cached) return cached;

    // Generate sample data
    const candles = this.generateSampleCandles(100);
    this.priceCache.set(cacheKey, candles);

    return candles;
  }

  private generateSampleCandles(count: number): any[] {
    const candles = [];
    let price = 2000; // Starting price
    let timestamp = Date.now() - count * 60000;

    for (let i = 0; i < count; i++) {
      const change = (Math.random() - 0.5) * 20;
      const open = price;
      const close = price + change;
      const high = Math.max(open, close) + Math.random() * 5;
      const low = Math.min(open, close) - Math.random() * 5;
      const volume = Math.random() * 1000;

      candles.push({
        open,
        high,
        low,
        close,
        volume,
        timestamp,
      });

      price = close;
      timestamp += 60000;
    }

    return candles;
  }

  private async executeTrade(signal: TradeSignal): Promise<void> {
    const tradeId = `trade_${++this.tradeIdCounter}_${Date.now()}`;

    const trade: Trade = {
      id: tradeId,
      pair: signal.pair,
      direction: signal.direction,
      entryPrice: signal.entryPrice,
      stopLoss: signal.stopLoss,
      takeProfit: signal.takeProfit,
      amount: this.config.getConfig().trading.tradeSize,
      entryTimestamp: Date.now(),
      status: TradeStatus.OPEN,
      reason: signal.reason,
      fees: {
        tradingFee: 0,
        gasFee: 0,
        total: 0,
      },
    };

    // Open position
    this.riskManager.openTrade(trade);
    this.performanceTracker.recordTrade(trade);

    // Log and alert
    this.logger.logTrade({
      type: 'ENTRY',
      pair: `${signal.pair.baseToken.symbol}/${signal.pair.quoteToken.symbol}`,
      direction: signal.direction,
      entryPrice: signal.entryPrice,
      pnl: 0,
      message: `Trade opened: ${signal.reason} strategy`,
    });

    await this.alertManager.notifyTradeEntry(trade);
    this.tradingCache.set(tradeId, trade);
  }

  private async monitorOpenTrades(): Promise<void> {
    const openTrades = this.riskManager.getOpenTrades();
    const currentPrices = await this.getCurrentPrices();

    for (const trade of openTrades) {
      const currentPrice = currentPrices.get(`${trade.pair.baseToken.symbol}/${trade.pair.quoteToken.symbol}`);

      if (!currentPrice) continue;

      // Check stop loss
      if (this.riskManager.checkStopLoss(currentPrice, trade)) {
        await this.closeTrade(trade.id, currentPrice, 'stop_loss');
        continue;
      }

      // Check take profit
      if (this.riskManager.checkTakeProfit(currentPrice, trade)) {
        await this.closeTrade(trade.id, currentPrice, 'take_profit');
        continue;
      }

      // Check trailing stop
      if (this.config.getConfig().strategies[0]?.parameters.trailingStop) {
        const trailing = this.riskManager.shouldTrailingStop(
          currentPrice,
          trade.entryPrice,
          trade.direction
        );

        if (trailing.shouldActivate) {
          trade.stopLoss = trailing.newStop;
          this.logger.debug('Trailing stop activated', {
            tradeId: trade.id,
            newStop: trailing.newStop,
          });
        }
      }
    }
  }

  private async closeTrade(tradeId: string, currentPrice: number, reason: string): Promise<void> {
    const trade = this.tradingCache.get<Trade>(tradeId);
    if (!trade) return;

    const pnl = this.calculatePnL(trade, currentPrice);
    const fees = trade.entryPrice * 0.003;

    // Update trade
    trade.exitPrice = currentPrice;
    trade.exitTimestamp = Date.now();
    trade.status = TradeStatus.CLOSED;
    trade.pnl = pnl;
    trade.pnlPercent = (pnl / trade.entryPrice) * 100;
    trade.fees = {
      tradingFee: fees,
      gasFee: 0,
      total: fees,
    };

    // Close via risk manager
    this.riskManager.closeTrade(tradeId, currentPrice, pnl, fees);
    this.performanceTracker.recordTrade(trade);

    // Log
    this.logger.logTrade({
      type: 'EXIT',
      pair: `${trade.pair.baseToken.symbol}/${trade.pair.quoteToken.symbol}`,
      direction: trade.direction,
      entryPrice: trade.entryPrice,
      exitPrice: currentPrice,
      pnl,
      message: `Trade closed: ${reason} P&L: ${pnl.toFixed(4)}`,
    });

    await this.alertManager.notifyTradeExit(trade);
    this.tradingCache.del(tradeId);
  }

  private calculatePnL(trade: Trade, currentPrice: number): number {
    const direction = trade.direction === TradeDirection.LONG ? 1 : -1;
    return (currentPrice - trade.entryPrice) * direction * trade.amount;
  }

  private async closeAllPositions(): Promise<void> {
    const openTrades = this.riskManager.getOpenTrades();

    for (const trade of openTrades) {
      // Execute close via DEX
      // This would call the router to close the position
      this.logger.info(`Closing position ${trade.id}`);
    }
  }

  private async getWalletBalance(): Promise<number> {
    if (!this.wallet) return 0;

    try {
      const balance = await this.web3Manager.getDefaultProvider().getBalance(this.wallet.address);
      return Number(ethers.formatEther(balance));
    } catch {
      return 0;
    }
  }

  private async getCurrentPrices(): Promise<Map<string, number>> {
    const prices = new Map<string, number>();
    prices.set('WETH/USDC', 2000 + (Math.random() - 0.5) * 50);
    prices.set('WETH/USDT', 2000 + (Math.random() - 0.5) * 50);
    return prices;
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  // Public methods for monitoring
  getPerformanceMetrics() {
    return this.performanceTracker.getMetrics();
  }

  getDashboardData() {
    return this.dashboardProvider.getDashboardData();
  }

  getOpenTrades() {
    return this.riskManager.getOpenTrades();
  }

  getRiskState() {
    return this.riskManager.getState();
  }
}

// Main entry point
export async function main(): Promise<void> {
  const logger = new Logger(process.env.LOG_LEVEL || 'info');

  try {
    // Load configuration
    const config = new ConfigManager('.env');

    // Validate configuration
    const validation = config.validate();
    if (!validation.valid) {
      logger.error('Configuration validation failed', { errors: validation.errors });
      process.exit(1);
    }

    // Initialize bot
    const bot = new DexScalpingBot(config, logger);
    await bot.initialize(process.env.PRIVATE_KEY || '');

    // Handle shutdown
    process.on('SIGINT', async () => {
      logger.info('Received SIGINT, shutting down...');
      await bot.stop();
      process.exit(0);
    });

    process.on('SIGTERM', async () => {
      logger.info('Received SIGTERM, shutting down...');
      await bot.stop();
      process.exit(0);
    });

    // Start bot
    await bot.start();

  } catch (error) {
    logger.error('Bot initialization failed', { error });
    process.exit(1);
  }
}

// Export for testing
export { DexScalpingBot as Bot };
