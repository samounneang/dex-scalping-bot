/**
 * Contract ABI definitions for DEX operations
 */

// ERC20 Token ABI
export const ERC20_ABI = [
  'function name() view returns (string)',
  'function symbol() view returns (string)',
  'function decimals() view returns (uint8)',
  'function totalSupply() view returns (uint256)',
  'function balanceOf(address owner) view returns (uint256)',
  'function transfer(address to, uint256 amount) returns (bool)',
  'function allowance(address owner, address spender) view returns (uint256)',
  'function approve(address spender, uint256 amount) returns (bool)',
  'function transferFrom(address from, address to, uint256 amount) returns (bool)',
  'event Transfer(address indexed from, address indexed to, uint256 value)',
  'event Approval(address indexed owner, address indexed spender, uint256 value)',
];

// Uniswap V2 Router ABI
export const UNISWAP_V2_ROUTER_ABI = [
  'function WETH() view returns (address)',
  'function factory() view returns (address)',
  'function getAmountOut(uint256 amountIn, uint256 reserveIn, uint256 reserveOut) view returns (uint256 amountOut)',
  'function getAmountIn(uint256 amountOut, uint256 reserveIn, uint256 reserveOut) view returns (uint256 amountIn)',
  'function getAmountsOut(uint256 amountIn, address[] memory path) view returns (uint256[] memory amounts)',
  'function getAmountsIn(uint256 amountOut, address[] memory path) view returns (uint256[] memory amounts)',
  'function swapExactTokensForTokens(uint256 amountIn, uint256 amountOutMin, address[] calldata path, address to, uint256 deadline) returns (uint256[] memory amounts)',
  'function swapTokensForExactTokens(uint256 amountOut, uint256 amountInMax, address[] calldata path, address to, uint256 deadline) returns (uint256[] memory amounts)',
  'function swapExactETHForTokens(uint256 amountOutMin, address[] calldata path, address to, uint256 deadline) payable returns (uint256[] memory amounts)',
  'function swapTokensForExactETH(uint256 amountOut, uint256 amountInMax, address[] calldata path, address to, uint256 deadline) returns (uint256[] memory amounts)',
  'function swapExactTokensForETH(uint256 amountIn, uint256 amountOutMin, address[] calldata path, address to, uint256 deadline) returns (uint256[] memory amounts)',
  'function swapETHForExactTokens(uint256 amountOut, address[] calldata path, address to, uint256 deadline) payable returns (uint256[] memory amounts)',
];

// Uniswap V2 Factory ABI
export const UNISWAP_V2_FACTORY_ABI = [
  'function getPair(address tokenA, address tokenB) view returns (address pair)',
  'function allPairs(uint256 index) view returns (address pair)',
  'function allPairsLength() view returns (uint256)',
];

// Uniswap V2 Pair ABI
export const UNISWAP_V2_PAIR_ABI = [
  'function getReserves() view returns (uint112 reserve0, uint112 reserve1, uint32 blockTimestampLast)',
  'function price0CumulativeLast() view returns (uint256)',
  'function price1CumulativeLast() view returns (uint256)',
  'function kLast() view returns (uint256)',
  'function factory() view returns (address)',
  'function token0() view returns (address)',
  'function token1() view returns (address)',
  'function getReserves() view returns (uint112 reserve0, uint112 reserve1, uint32 blockTimestampLast)',
  'function sync()',
  'function skim(address to)',
  'function initialize(address token0, address token1)',
  'event Mint(address indexed sender, uint256 amount0, uint256 amount1)',
  'event Burn(address indexed sender, uint256 amount0, uint256 amount1, address indexed to)',
  'event Swap(address indexed sender, uint256 amount0Out, uint256 amount1Out, uint256 amount0In, uint256 amount1In, address indexed to)',
  'event Transfer(address indexed from, address indexed to, uint256 value)',
  'event Approval(address indexed owner, address indexed spender, uint256 value)',
];

// Uniswap V3 Router ABI
export const UNISWAP_V3_ROUTER_ABI = [
  'function exactInputSingle((address tokenIn, address tokenOut, uint24 fee, address recipient, uint256 deadline, uint256 amountIn, uint256 amountOutMinimum, uint160 sqrtPriceLimitX96)) external payable returns (uint256 amountOut)',
  'function exactInput((bytes path, address recipient, uint256 deadline, uint256 amountIn, uint256 amountOutMinimum)) external payable returns (uint256 amountOut)',
  'function exactOutputSingle((address tokenIn, address tokenOut, uint24 fee, address recipient, uint256 deadline, uint256 amountOut, uint256 amountInMaximum, uint160 sqrtPriceLimitX96)) external payable returns (uint256 amountIn)',
  'function exactOutput((bytes path, address recipient, uint256 deadline, uint256 amountOut, uint256 amountInMaximum)) external payable returns (uint256 amountIn)',
  'function quoteExactInputSingle(address tokenIn, address tokenOut, uint24 fee, uint256 amountIn) view returns (uint256 amountOut)',
  'function quoteExactInput(bytes path, uint256 amountIn) view returns (uint256 amountOut)',
  'function quoteExactOutputSingle(address tokenIn, address tokenOut, uint24 fee, uint256 amountOut) view returns (uint256 amountIn)',
  'function quoteExactOutput(bytes path, uint256 amountOut) view returns (uint256 amountIn)',
  'functionuniswapV3SwapCallback(int256 amount0Delta, int256 amount1Delta, bytes calldata data)',
  'function refundETH() external payable',
  'function unwrapWETH9(uint256 amountMinimum, address recipient) external payable',
];

// Uniswap V3 Pool ABI
export const UNISWAP_V3_POOL_ABI = [
  'function token0() view returns (address)',
  'function token1() view returns (address)',
  'function fee() view returns (uint24)',
  'function liquidity() view returns (uint128)',
  'function slot0() view returns (uint160 sqrtPriceX96, int24 tick, uint16 observationIndex, uint16 observationCardinality, uint16 observationCardinalityNext, uint8 feeProtocol, bool unlocked)',
  'function observe(uint32[] secondsAgos) view returns (int56[] tickCumulatives, int56[] volatilityCumulatives)',
  'function liquidityNetLiquidity(int24 tick) view returns (int128)',
  'function burn(int24 tick, uint128 amount, bytes data)',
  'function mint(address recipient, int24 tick, int128 amount, bytes data)',
  'event Burn(address indexed sender, uint256 amount0, uint256 amount1, uint256 indexed tick)',
  'event Swap(address indexed sender, address indexed recipient, int256 amount0, int256 amount1, uint256 sqrtPriceX96, uint128 liquidity, int24 tick)',
];

// PancakeSwap-specific ABI
export const PANCAKESWAP_ROUTER_ABI = UNISWAP_V2_ROUTER_ABI;
export const PANCAKESWAP_FACTORY_ABI = UNISWAP_V2_FACTORY_ABI;
export const PANCAKESWAP_PAIR_ABI = UNISWAP_V2_PAIR_ABI;

// MasterChef ABI for staking rewards
export const MASTERCHEF_ABI = [
  'function poolInfo(uint256 pid) view returns (address lpToken, uint256 allocPoint, uint256 lastRewardBlock, uint256 accSushiPerShare)',
  'function poolLength() view returns (uint256)',
  'function userInfo(uint256 pid, address user) view returns (uint256 amount, uint256 rewardDebt)',
  'function pendingSushi(uint256 pid, address user) view returns (uint256)',
  'function deposit(uint256 pid, uint256 amount)',
  'function withdraw(uint256 pid, uint256 amount)',
  'function harvest(uint256 pid)',
];

// Multicall ABI
export const MULTICALL_ABI = [
  'function aggregate((address target, bytes callData)[]) returns (uint256 blockNumber, bytes[] memory returnData)',
  'function aggregate3((address target, bool allowFailure, bytes callData)[]) returns (bool[] memory successes, bytes[] memory returnData)',
  'function aggregate3Value((address target, bool allowFailure, uint256 value, bytes callData)[]) returns (bool[] memory successes, bytes[] memory returnData)',
];

// Common DEX Router Addresses
export const DEX_ROUTER_ADDRESSES: Record<string, Record<number, string>> = {
  uniswap_v2: {
    1: '0x7a250d5630B4cF539739dF2C5dAcb04c88523E5d',
    5: '0x7a250d5630B4cF539739dF2C5dAcb04c88523E5d',
  },
  uniswap_v3: {
    1: '0xE592427A0AEce92De3Edee1F18f0155568FBd0e',
    5: '0xE592427A0AEce92De3Edee1F18f0155568FBd0e',
  },
  pancakeswap: {
    56: '0x10ED43C718714eb63d5aA57B78B54788E40F005A',
    97: '0xD99D1c33F9fC344687f27dF76DAbFa6f10E5F6ac',
  },
  sushiswap: {
    1: '0xd9e1cE17f2641f24aE8363bdAB3250D2bB98A311',
    56: '0x1b02dA8Cb0d097eB8D57A175F88C3DD7783E4Fb8',
  },
};

// Common DEX Factory Addresses
export const DEX_FACTORY_ADDRESSES: Record<string, Record<number, string>> = {
  uniswap_v2: {
    1: '0x5C69bEe701ef814a2B6a3EDD4B1652CB9cc5aA6f',
    5: '0x5C69bEe701ef814a2B6a3EDD4B1652CB9cc5aA6f',
  },
  uniswap_v3: {
    1: '0x1F98431c8aD98523631AE4a59f267346ea31F984',
    5: '0x1F98431c8aD98523631AE4a59f267346ea31F984',
  },
  pancakeswap: {
    56: '0xcA143Ce32Fe78f1f7019d7d551a6402fC5350c73',
    97: '0x6725F104b6488a1E96B239FB50e7fD2d9C35B3D4',
  },
  sushiswap: {
    1: '0xC0AEe478e3658e2610c5F601759D639Bd5aDd3cA',
    56: '0x6BD193d6ab0354E2d6fB85fED4Bdb1BB1aB6AbE4',
  },
};

// Common Token Addresses
export const COMMON_TOKENS: Record<number, Record<string, string>> = {
  1: {
    // Ethereum Mainnet
    WETH: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
    USDC: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
    USDT: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
    DAI: '0x6B175474E89094C44Da98b954EescdeCB5BE3830',
    WBTC: '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599',
  },
  56: {
    // BSC Mainnet
    WBNB: '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c',
    BUSD: '0xe9e7CEA3DedcA5984780Bafc599bD69AD07909D7',
    USDT: '0x55d398326f99059fF775485246999027B3197955',
    USDC: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd5803',
    WBTC: '0x7130d2A12B9BCBFAe4f2634d864A1DBa6B633952',
  },
  137: {
    // Polygon Mainnet
    WMATIC: '0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270',
    USDC: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174',
    USDT: '0xc2132D05D7bbd86B4b3F68080EF12050f4bF0858',
    DAI: '0x8f3Cf7ad23Cd3CaDbD97A105DFAa629c2201CfA0',
    WETH: '0x7ceB23fD6bC0adD59E62ac25578270cFf1b9f619',
  },
};
