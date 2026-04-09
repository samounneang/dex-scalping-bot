# DEX Scalping Bot

A high-frequency scalping bot for decentralized exchanges (DEX) with advanced trading strategies, real-time market analysis, and robust risk management.

## Features

### Multi-DEX Support
- Uniswap V2/V3
- PancakeSwap
- SushiSwap
- Dynamic router switching for best price execution

### Trading Strategies
- **Scalping Strategy**: High-frequency micro trades with tight spreads
- **Breakout Strategy**: Identifies and trades key breakouts with volume confirmation
- **Arbitrage Strategy**: Cross-DEX price difference exploitation
- **Momentum Strategy**: Trend-following based on volume and price action

### Technical Analysis
- RSI (Relative Strength Index)
- MACD (Moving Average Convergence Divergence)
- Bollinger Bands
- EMA (Exponential Moving Average) multiple timeframes
- VWAP (Volume Weighted Average Price)
- Volume spike detection
- Liquidity sweep detection

### Risk Management
- Max risk per trade (configurable %)
- Daily loss limit with auto-pause
- Max open trades limit
- Trailing stop loss
- Position size calculator

### Security Features
- Honeypot token detection
- Anti-rug pull checks
- Contract verification
- Liquidity lock detection
- Sandwich attack detection

### Monitoring & Alerts
- Telegram notifications
- Discord webhooks
- Real-time trade logging
- Performance tracking dashboard
- Equity curve monitoring

## Prerequisites

- Node.js 18.0 or higher
- npm or yarn
- RPC endpoint (Infura, Alchemy, or custom node)
- Wallet with funds for trading

## Installation

```bash
# Clone the repository
git clone <repository-url>
cd dex-scalping-bot

# Install dependencies
npm install

# Copy and configure environment variables
cp .env.example .env
```

## Configuration

Edit the `.env` file with your settings:

```env
# Network Configuration
CHAIN_ID=1
RPC_URL=https://mainnet.infura.io/v3/YOUR_PROJECT_ID
WS_URL=wss://mainnet.infura.io/ws/v3/YOUR_PROJECT_ID
CHAIN_NAME=Ethereum Mainnet

# Wallet Configuration
WALLET_ADDRESS=0xYourWalletAddress
PRIVATE_KEY=your_private_key_here

# Trading Configuration
TRADE_SIZE_ETH=0.1
SLIPPAGE_TOLERANCE=0.5
MAX_GAS_PRICE=100
MIN_LIQUIDITY=10000
PREFERRED_DEX=uniswap_v2

# Risk Management
MAX_RISK_PER_TRADE=2
DAILY_LOSS_LIMIT=10
MAX_OPEN_TRADES=3
MAX_POSITION_SIZE=10

# Strategy Configuration
SCALPING_PROFIT_TARGET=1.0
STOP_LOSS_PERCENT=0.3
TRAILING_STOP_ENABLED=true
TRAILING_STOP_DISTANCE=0.5

# Monitoring
LOG_LEVEL=info
TELEGRAM_ENABLED=true
TELEGRAM_BOT_TOKEN=your_bot_token
TELEGRAM_CHAT_ID=your_chat_id
DISCORD_ENABLED=false
DISCORD_WEBHOOK_URL=your_webhook_url
```

## Building

```bash
npm run build
```

## Running

### Production
```bash
npm start
```

### Development
```bash
npm run dev
```

### Backtesting
```bash
npm run backtest
```

## Project Structure

```
dex-scalping-bot/
├── src/
│   ├── core/
│   │   ├── dex/           # DEX integrations (router, pair, index)
│   │   ├── strategies/    # Trading strategies
│   │   ├── risk/          # Risk management
│   │   ├── security/      # Security scanner
│   │   ├── monitoring/     # Alerts and tracking
│   │   ├── web3/          # Web3 provider
│   │   └── utils/         # Utilities (logger, gas optimizer)
│   ├── config/
│   │   └── manager.ts     # Configuration management
│   ├── types/
│   │   └── index.ts       # TypeScript types
│   ├── scripts/
│   │   └── backtest.ts    # Backtesting script
│   └── index.ts           # Main entry point
├── tests/
├── docs/
├── .env.example
├── package.json
├── tsconfig.json
└── README.md
```

## API Reference

### Configuration

```typescript
interface BotConfig {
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
  monitoring: MonitoringConfig;
}
```

### Bot Methods

```typescript
// Initialize the bot
await bot.initialize(privateKey);

// Start trading
await bot.start();

// Stop trading
await bot.stop();

// Get performance metrics
const metrics = bot.getPerformanceMetrics();

// Get open trades
const trades = bot.getOpenTrades();

// Get dashboard data
const dashboard = bot.getDashboardData();
```

## Trading Strategies

### Scalping Strategy
- Entry: Confirmed trend + momentum + volume
- Stop Loss: 0.3% (configurable)
- Take Profit: 1.0% (configurable)
- Trailing Stop: 0.5% (configurable)

### Breakout Strategy
- Entry: Price breaks above/below key level
- Confirmation: Volume spike
- Stop Loss: Below/above breakout level
- Take Profit: 2x ATR

### Arbitrage Strategy
- Monitors price differences across DEXs
- Executes when profit exceeds gas + fees
- Triangle arbitrage support

## Risk Management

### Position Sizing
The bot calculates position size based on:
- Wallet balance
- Max risk per trade percentage
- Distance to stop loss

### Daily Loss Limit
When daily loss reaches the configured limit:
1. All open positions are closed
2. Trading is paused until the next day
3. Alert is sent via Telegram/Discord

### Trailing Stop
After reaching a configurable profit threshold, a trailing stop is activated to lock in gains.

## Supported Networks

| Network | Chain ID | Status |
|---------|----------|--------|
| Ethereum Mainnet | 1 | ✅ Supported |
| Goerli Testnet | 5 | ✅ Supported |
| BSC Mainnet | 56 | ✅ Supported |
| Polygon Mainnet | 137 | ✅ Supported |
| Arbitrum | 42161 | ✅ Supported |
| Optimism | 10 | ✅ Supported |

## Security Best Practices

1. **Never expose private keys** - Use environment variables only
2. **Start with testnet** - Verify functionality before mainnet
3. **Use a dedicated wallet** - Separate from main holdings
4. **Set reasonable limits** - Don't risk more than you can afford
5. **Monitor logs** - Watch for unusual activity
6. **Keep gas limits reasonable** - Prevent excessive gas spending

## Troubleshooting

### Common Issues

**RPC Connection Failed**
- Check RPC URL is correct
- Verify network connectivity
- Try alternative RPC provider

**Transaction Failed**
- Check gas price settings
- Verify wallet balance
- Ensure token approvals are set

**Strategy Not Generating Signals**
- Verify price data is loading
- Check strategy parameters
- Review log files

### Logs

Logs are stored in the `logs/` directory:
- `error.log` - Error messages
- `combined.log` - All log levels
- `trades.log` - Trade-specific logs

## License

MIT License - see LICENSE file for details.

## Disclaimer

This software is provided for educational purposes only. Trading cryptocurrencies involves substantial risk of loss. The developers are not responsible for any financial losses incurred while using this bot. Always conduct your own research and never trade more than you can afford to lose.
