/**
 * Type definitions for DEX Scalping Bot
 * Defines all interfaces, types, and enums used throughout the application
 */

// Network and Chain Types
export enum ChainId {
  ETHEREUM_MAINNET = 1,
  ETHEREUM_GOERLI = 5,
  BSC_MAINNET = 56,
  BSC_TESTNET = 97,
  POLYGON_MAINNET = 137,
  POLYGON_MUMBAI = 80001,
  ARBITRUM = 42161,
  OPTIMISM = 10,
}

export enum DexProtocol {
  UNISWAP_V2 = 'uniswap_v2',
  UNISWAP_V3 = 'uniswap_v3',
  PANCAKESWAP = 'pancakeswap',
  SUSHISWAP = 'sushiswap',
  CURVE = 'curve',
  BALANCER = 'balancer',
}

// Token Types
export interface Token {
  address: string;
  symbol: string;
  name: string;
  decimals: number;
  chainId: ChainId;
  logoURI?: string;
}

export interface TokenPair {
  baseToken: Token;
  quoteToken: Token;
  pairAddress: string;
  dex: DexProtocol;
  chainId: ChainId;
}

// Price and Market Data Types
export interface PriceData {
  token: string;
  price: number;
  timestamp: number;
  source: string;
}

export interface OHLCV {
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  timestamp: number;
  interval: string;
}

export interface LiquidityData {
  reserve0: bigint;
  reserve1: bigint;
  totalSupply: bigint;
  token0: Token;
  token1: Token;
  lastUpdated: number;
}

export interface PoolInfo {
  address: string;
  dex: DexProtocol;
  token0: Token;
  token1: Token;
  fee: number;
  liquidity: bigint;
  volume24h: number;
  liquidityLocked: boolean;
  lockDuration?: number;
}

// Trading Types
export enum TradeDirection {
  LONG = 'LONG',
  SHORT = 'SHORT',
}

export enum TradeStatus {
  PENDING = 'PENDING',
  OPEN = 'OPEN',
  CLOSED = 'CLOSED',
  CANCELLED = 'CANCELLED',
  FAILED = 'FAILED',
}

export enum TradeReason {
  SCALPING = 'SCALPING',
  ARBITRAGE = 'ARBITRAGE',
  LIQUIDITY_SWEEP = 'LIQUIDITY_SWEEP',
  BREAKOUT = 'BREAKOUT',
  SUPPORT_RESISTANCE = 'SUPPORT_RESISTANCE',
  MOMENTUM = 'MOMENTUM',
  MANUAL = 'MANUAL',
}

export interface Trade {
  id: string;
  pair: TokenPair;
  direction: TradeDirection;
  entryPrice: number;
  exitPrice?: number;
  amount: number;
  entryTimestamp: number;
  exitTimestamp?: number;
  status: TradeStatus;
  reason: TradeReason;
  pnl?: number;
  pnlPercent?: number;
  fees: TradeFees;
  gasUsed?: bigint;
  txHash?: string;
}

export interface TradeFees {
  tradingFee: number;
  gasFee: number;
  total: number;
}

export interface TradeSignal {
  pair: TokenPair;
  direction: TradeDirection;
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  confidence: number;
  reason: TradeReason;
  timestamp: number;
  metadata?: Record<string, unknown>;
}

// Strategy Types
export interface StrategyConfig {
  name: string;
  enabled: boolean;
  parameters: StrategyParameters;
}

export interface StrategyParameters {
  profitTarget: number; // Percentage
  stopLoss: number; // Percentage
  trailingStop: boolean;
  trailingStopDistance: number; // Percentage
  maxSlippage: number; // Percentage
  minConfidence: number; // 0-100
  timeframe: string;
  indicators: string[];
}

export interface StrategyResult {
  signal: TradeSignal | null;
  indicators: IndicatorValues;
  analysis: StrategyAnalysis;
}

export interface StrategyAnalysis {
  trend: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  momentum: number;
  volatility: number;
  support: number;
  resistance: number;
  volumeSpike: boolean;
  liquiditySweep: boolean;
}

export interface IndicatorValues {
  rsi: number;
  macd: MACDValue;
  ema: EMAValues;
  bollingerBands: BollingerBands;
  vwap?: number;
  adx?: number;
}

export interface MACDValue {
  macd: number;
  signal: number;
  histogram: number;
}

export interface EMAValues {
  ema20: number;
  ema50: number;
  ema200: number;
}

export interface BollingerBands {
  upper: number;
  middle: number;
  lower: number;
}

// Order Types
export interface Order {
  id: string;
  pair: TokenPair;
  type: OrderType;
  side: TradeDirection;
  amount: number;
  price?: number;
  stopPrice?: number;
  status: OrderStatus;
  createdAt: number;
  filledAt?: number;
  txHash?: string;
}

export enum OrderType {
  MARKET = 'MARKET',
  LIMIT = 'LIMIT',
  STOP_LOSS = 'STOP_LOSS',
  TAKE_PROFIT = 'TAKE_PROFIT',
}

export enum OrderStatus {
  PENDING = 'PENDING',
  OPEN = 'OPEN',
  FILLED = 'FILLED',
  CANCELLED = 'CANCELLED',
  EXPIRED = 'EXPIRED',
}

// Web3 Types
export interface BlockData {
  number: number;
  hash: string;
  timestamp: number;
  gasLimit: bigint;
  gasUsed: bigint;
}

export interface GasPrice {
  slow: bigint;
  standard: bigint;
  fast: bigint;
  instant: bigint;
}

export interface TransactionData {
  to: string;
  value: bigint;
  data: string;
  gasLimit: bigint;
  gasPrice: bigint;
  nonce?: number;
}

export interface SwapParams {
  tokenIn: Token;
  tokenOut: Token;
  amountIn: bigint;
  amountOutMin: bigint;
  path: string[];
  recipient: string;
  deadline: number;
}

// Risk Management Types
export interface RiskConfig {
  maxRiskPerTrade: number; // Percentage of wallet
  dailyLossLimit: number; // Percentage of wallet
  maxOpenTrades: number;
  maxPositionSize: number; // Percentage of wallet
  minLiquidity: number;
  minVolume24h: number;
  maxGasPrice: bigint;
}

export interface RiskState {
  dailyPnl: number;
  dailyLoss: number;
  openTrades: number;
  totalExposure: number;
  lastResetDate: string;
}

export interface Position {
  token: Token;
  amount: number;
  entryPrice: number;
  currentPrice: number;
  unrealizedPnl: number;
  unrealizedPnlPercent: number;
}

// Security Types
export interface TokenSafety {
  isHoneypot: boolean;
  isVerified: boolean;
  ownerRenounced: boolean;
  liquidityLocked: boolean;
  lockedAmount?: number;
  lockDuration?: number;
  honeypotScore?: number;
  buyTax: number;
  sellTax: number;
}

export interface ContractAudit {
  isAudited: boolean;
  auditFirms: string[];
  auditReportUrl?: string;
  verifiedSourceCode: boolean;
}

// Configuration Types
export interface BotConfig {
  network: {
    chainId: ChainId;
    rpcUrl: string;
    wsUrl?: string;
    chainName: string;
  };
  wallet: {
    address: string;
    privateKey: string;
  };
  trading: {
    tradeSize: number;
    slippageTolerance: number;
    maxGasPrice: bigint;
    minLiquidity: number;
    dexPriority: DexProtocol[];
  };
  risk: RiskConfig;
  strategies: StrategyConfig[];
  monitoring: {
    logLevel: string;
    telegramEnabled: boolean;
    telegramBotToken?: string;
    telegramChatId?: string;
    discordEnabled: boolean;
    discordWebhookUrl?: string;
  };
}

// Monitoring Types
export interface TradeLog {
  id: string;
  type: 'ENTRY' | 'EXIT' | 'CANCEL';
  trade: Trade;
  timestamp: number;
  message: string;
  metadata?: Record<string, unknown>;
}

export interface PerformanceMetrics {
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  winRate: number;
  totalPnl: number;
  totalPnlPercent: number;
  averageWin: number;
  averageLoss: number;
  profitFactor: number;
  maxDrawdown: number;
  sharpeRatio?: number;
}

export interface Alert {
  type: AlertType;
  message: string;
  severity: 'INFO' | 'WARNING' | 'ERROR' | 'CRITICAL';
  timestamp: number;
  metadata?: Record<string, unknown>;
}

export enum AlertType {
  TRADE_ENTRY = 'TRADE_ENTRY',
  TRADE_EXIT = 'TRADE_EXIT',
  STOP_LOSS = 'STOP_LOSS',
  DAILY_LOSS_LIMIT = 'DAILY_LOSS_LIMIT',
  HIGH_GAS = 'HIGH_GAS',
  CONTRACT_WARNING = 'CONTRACT_WARNING',
  SYSTEM_ERROR = 'SYSTEM_ERROR',
}

// Mempool Types
export interface PendingTransaction {
  hash: string;
  from: string;
  to: string;
  value: bigint;
  gasPrice: bigint;
  input: string;
  timestamp: number;
}

export interface MEVOpportunity {
  type: 'ARB' | 'FRONTRUN' | 'SANDWICH';
  targetToken: Token;
  profitEstimate: number;
  txHash: string;
  gasPrice: bigint;
}

// Backtesting Types
export interface BacktestConfig {
  startDate: number;
  endDate: number;
  initialCapital: number;
  tokens: string[];
  strategies: string[];
  timeframes: string[];
}

export interface BacktestResult {
  trades: Trade[];
  metrics: PerformanceMetrics;
  equityCurve: number[];
  drawdownCurve: number[];
  monthlyReturns: Map<string, number>;
}

// Utility Types
export type DecimalString = string;
export type Address = string;
export type HexString = string;

export interface Logger {
  info(message: string, metadata?: Record<string, unknown>): void;
  warn(message: string, metadata?: Record<string, unknown>): void;
  error(message: string, metadata?: Record<string, unknown>): void;
  debug(message: string, metadata?: Record<string, unknown>): void;
}

// Event Types
export interface BotEvents {
  onTradeEntry: (trade: Trade) => void;
  onTradeExit: (trade: Trade) => void;
  onSignal: (signal: TradeSignal) => void;
  onError: (error: Error) => void;
  onAlert: (alert: Alert) => void;
  onPerformanceUpdate: (metrics: PerformanceMetrics) => void;
}

// Utility function types
export type DelayFunction = (ms: number) => Promise<void>;
export type RetryFunction<T> = (fn: () => Promise<T>, options: RetryOptions) => Promise<T>;

export interface RetryOptions {
  maxAttempts: number;
  delayMs: number;
  backoffMultiplier?: number;
  retryCondition?: (error: Error) => boolean;
}

export interface RateLimiterConfig {
  maxRequests: number;
  timeWindowMs: number;
}
