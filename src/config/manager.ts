/**
 * Configuration manager
 */

import * as dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { BotConfig, ChainId, DexProtocol, RiskConfig, StrategyConfig } from '../types';

dotenv.config();

export class ConfigManager {
  private config: BotConfig;
  private configPath: string;

  constructor(configPath?: string) {
    this.configPath = configPath || '.env';
    this.config = this.loadConfig();
  }

  private loadConfig(): BotConfig {
    const envVars = this.parseEnvFile();

    return {
      network: {
        chainId: this.getNumber(envVars, 'CHAIN_ID', 1) as ChainId,
        rpcUrl: this.getString(envVars, 'RPC_URL', 'https://mainnet.infura.io/v3/'),
        wsUrl: this.getString(envVars, 'WS_URL'),
        chainName: this.getString(envVars, 'CHAIN_NAME', 'Ethereum Mainnet'),
      },
      wallet: {
        address: this.getString(envVars, 'WALLET_ADDRESS', ''),
        privateKey: this.getString(envVars, 'PRIVATE_KEY', ''),
      },
      trading: {
        tradeSize: this.getNumber(envVars, 'TRADE_SIZE_ETH', 0.1),
        slippageTolerance: this.getNumber(envVars, 'SLIPPAGE_TOLERANCE', 0.5),
        maxGasPrice: BigInt(this.getNumber(envVars, 'MAX_GAS_PRICE', 100) * 1e9),
        minLiquidity: this.getNumber(envVars, 'MIN_LIQUIDITY', 10000),
        dexPriority: this.getDexList(envVars),
      },
      risk: this.loadRiskConfig(envVars),
      strategies: this.loadStrategiesConfig(envVars),
      monitoring: {
        logLevel: this.getString(envVars, 'LOG_LEVEL', 'info'),
        telegramEnabled: this.getBoolean(envVars, 'TELEGRAM_ENABLED', false),
        telegramBotToken: this.getString(envVars, 'TELEGRAM_BOT_TOKEN'),
        telegramChatId: this.getString(envVars, 'TELEGRAM_CHAT_ID'),
        discordEnabled: this.getBoolean(envVars, 'DISCORD_ENABLED', false),
        discordWebhookUrl: this.getString(envVars, 'DISCORD_WEBHOOK_URL'),
      },
    };
  }

  private parseEnvFile(): Record<string, string> {
    const result: Record<string, string> = {};

    // Read from process.env first (dotenv loaded)
    for (const [key, value] of Object.entries(process.env)) {
      if (value !== undefined) {
        result[key] = value;
      }
    }

    // Also try to read from config file
    if (fs.existsSync(this.configPath)) {
      const content = fs.readFileSync(this.configPath, 'utf-8');
      content.split('\n').forEach(line => {
        const trimmed = line.trim();
        if (trimmed && !trimmed.startsWith('#')) {
          const [key, ...valueParts] = trimmed.split('=');
          if (key && valueParts.length > 0) {
            result[key.trim()] = valueParts.join('=').trim();
          }
        }
      });
    }

    return result;
  }

  private getString(env: Record<string, string>, key: string, defaultValue?: string): string | undefined {
    const value = env[key];
    if (value === undefined) return defaultValue;
    return value;
  }

  private getNumber(env: Record<string, string>, key: string, defaultValue?: number): number | undefined {
    const value = env[key];
    if (value === undefined) return defaultValue;
    const parsed = parseFloat(value);
    return isNaN(parsed) ? defaultValue : parsed;
  }

  private getBoolean(env: Record<string, string>, key: string, defaultValue?: boolean): boolean {
    const value = env[key];
    if (value === undefined) return defaultValue || false;
    return value.toLowerCase() === 'true';
  }

  private getDexList(env: Record<string, string>): DexProtocol[] {
    const value = env['PREFERRED_DEX'];
    if (!value) return [DexProtocol.UNISWAP_V2];

    const dexMap: Record<string, DexProtocol> = {
      'uniswap': DexProtocol.UNISWAP_V2,
      'uniswap_v2': DexProtocol.UNISWAP_V2,
      'uniswap_v3': DexProtocol.UNISWAP_V3,
      'pancakeswap': DexProtocol.PANCAKESWAP,
      'sushiswap': DexProtocol.SUSHISWAP,
    };

    return value.split(',').map(d => dexMap[d.trim()] || DexProtocol.UNISWAP_V2);
  }

  private loadRiskConfig(env: Record<string, string>): RiskConfig {
    return {
      maxRiskPerTrade: this.getNumber(env, 'MAX_RISK_PER_TRADE', 2),
      dailyLossLimit: this.getNumber(env, 'DAILY_LOSS_LIMIT', 10),
      maxOpenTrades: this.getNumber(env, 'MAX_OPEN_TRADES', 3),
      maxPositionSize: this.getNumber(env, 'MAX_POSITION_SIZE', 10),
      minLiquidity: this.getNumber(env, 'MIN_LIQUIDITY', 10000),
      minVolume24h: this.getNumber(env, 'MIN_VOLUME_24H', 100000),
      maxGasPrice: BigInt(this.getNumber(env, 'MAX_GAS_PRICE', 100) * 1e9),
    };
  }

  private loadStrategiesConfig(env: Record<string, string>): StrategyConfig[] {
    return [
      {
        name: 'scalping',
        enabled: this.getBoolean(env, 'SCALPING_ENABLED', true),
        minConfidence: this.getNumber(env, 'SCALPING_MIN_CONFIDENCE', 60),
        parameters: {
          profitTarget: this.getNumber(env, 'SCALPING_PROFIT_TARGET', 1.0),
          stopLoss: this.getNumber(env, 'STOP_LOSS_PERCENT', 0.3),
          trailingStop: this.getBoolean(env, 'TRAILING_STOP_ENABLED', true),
          trailingStopDistance: this.getNumber(env, 'TRAILING_STOP_DISTANCE', 0.5),
          spread: this.getNumber(env, 'SCALPING_SPREAD', 0.1),
        },
      },
      {
        name: 'arbitrage',
        enabled: this.getBoolean(env, 'ARBITRAGE_ENABLED', true),
        minConfidence: this.getNumber(env, 'ARBITRAGE_MIN_CONFIDENCE', 70),
        parameters: {
          minProfitThreshold: this.getNumber(env, 'ARBITRAGE_MIN_PROFIT', 0.5),
        },
      },
      {
        name: 'breakout',
        enabled: this.getBoolean(env, 'BREAKOUT_ENABLED', true),
        minConfidence: this.getNumber(env, 'BREAKOUT_MIN_CONFIDENCE', 65),
        parameters: {
          lookbackPeriod: this.getNumber(env, 'BREAKOUT_LOOKBACK', 20),
          threshold: this.getNumber(env, 'BREAKOUT_THRESHOLD', 0.5),
          profitTarget: this.getNumber(env, 'BREAKOUT_PROFIT_TARGET', 2.0),
        },
      },
    ];
  }

  getConfig(): BotConfig {
    return { ...this.config };
  }

  updateConfig(updates: Partial<BotConfig>): void {
    this.config = {
      ...this.config,
      ...updates,
      network: { ...this.config.network, ...updates.network },
      wallet: { ...this.config.wallet, ...updates.wallet },
      trading: { ...this.config.trading, ...updates.trading },
      risk: { ...this.config.risk, ...updates.risk },
      strategies: updates.strategies || this.config.strategies,
      monitoring: { ...this.config.monitoring, ...updates.monitoring },
    };
  }

  validate(): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    if (!this.config.wallet.address) {
      errors.push('Wallet address is required');
    }

    if (!this.config.wallet.privateKey) {
      errors.push('Private key is required');
    }

    if (!this.config.network.rpcUrl) {
      errors.push('RPC URL is required');
    }

    if (this.config.trading.slippageTolerance > 5) {
      errors.push('Slippage tolerance should be less than 5%');
    }

    if (this.config.risk.maxRiskPerTrade > 5) {
      errors.push('Max risk per trade should be less than 5%');
    }

    return {
      valid: errors.length === 0,
      errors,
    };
  }

  toEnvString(): string {
    return `# Network Configuration
CHAIN_ID=${this.config.network.chainId}
RPC_URL=${this.config.network.rpcUrl}
WS_URL=${this.config.network.wsUrl || ''}
CHAIN_NAME=${this.config.network.chainName}

# Wallet Configuration
WALLET_ADDRESS=${this.config.wallet.address}
# PRIVATE_KEY is set in .env file

# Trading Configuration
TRADE_SIZE_ETH=${this.config.trading.tradeSize}
SLIPPAGE_TOLERANCE=${this.config.trading.slippagelTolerance}
MAX_GAS_PRICE=${Number(this.config.trading.maxGasPrice) / 1e9}
MIN_LIQUIDITY=${this.config.trading.minLiquidity}

# Risk Management
MAX_RISK_PER_TRADE=${this.config.risk.maxRiskPerTrade}
DAILY_LOSS_LIMIT=${this.config.risk.dailyLossLimit}
MAX_OPEN_TRADES=${this.config.risk.maxOpenTrades}

# Monitoring
LOG_LEVEL=${this.config.monitoring.logLevel}
`;
  }
}

// Token pair configuration
export interface TokenPairConfig {
  baseToken: string;
  quoteToken: string;
  addresses?: {
    baseToken?: string;
    quoteToken?: string;
  };
  minLiquidity: number;
  maxTradeSize: number;
  strategies: string[];
}

export class TradingPairsConfig {
  private pairs: Map<string, TokenPairConfig> = new Map();

  constructor(pairs?: TokenPairConfig[]) {
    if (pairs) {
      for (const pair of pairs) {
        this.addPair(pair);
      }
    }
  }

  addPair(config: TokenPairConfig): void {
    const key = `${config.baseToken}/${config.quoteToken}`;
    this.pairs.set(key, config);
  }

  getPair(baseToken: string, quoteToken: string): TokenPairConfig | undefined {
    return this.pairs.get(`${baseToken}/${quoteToken}`);
  }

  getAllPairs(): TokenPairConfig[] {
    return Array.from(this.pairs.values());
  }

  getActivePairs(): TokenPairConfig[] {
    return this.getAllPairs().filter(p => p.strategies.length > 0);
  }
}
