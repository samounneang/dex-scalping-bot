/**
 * DEX Pair module - Handles pair data and price tracking
 */

import { Contract, ethers } from 'ethers';
import { Token, TokenPair, PoolInfo, DexProtocol, ChainId, OHLCV } from '../../types';
import { Web3Provider } from '../web3/provider';
import { UNISWAP_V2_PAIR_ABI, ERC20_ABI, DEX_FACTORY_ADDRESSES } from './abi';
import { Logger } from '../utils/logger';
import NodeCache from 'node-cache';

export class DexPair {
  private contract: Contract;
  private token0: Token | null = null;
  private token1: Token | null = null;
  private cache: NodeCache;
  private logger: Logger;

  constructor(
    private pairAddress: string,
    private chainId: ChainId,
    private dex: DexProtocol,
    provider: Web3Provider,
    logger: Logger
  ) {
    this.cache = new NodeCache({ stdTTL: 30 }); // 30 second cache
    this.logger = logger;
    this.contract = new Contract(pairAddress, UNISWAP_V2_PAIR_ABI, provider.getProvider());
  }

  async getToken0(): Promise<Token | null> {
    if (this.token0) return this.token0;

    try {
      const address = await this.contract.token0();
      this.token0 = await this.getTokenInfo(address);
      return this.token0;
    } catch (error) {
      this.logger.error('Failed to get token0', { error, pairAddress: this.pairAddress });
      return null;
    }
  }

  async getToken1(): Promise<Token | null> {
    if (this.token1) return this.token1;

    try {
      const address = await this.contract.token1();
      this.token1 = await this.getTokenInfo(address);
      return this.token1;
    } catch (error) {
      this.logger.error('Failed to get token1', { error, pairAddress: this.pairAddress });
      return null;
    }
  }

  private async getTokenInfo(address: string): Promise<Token | null> {
    const cacheKey = `token_${address}`;
    const cached = this.cache.get<Token>(cacheKey);
    if (cached) return cached;

    try {
      const contract = new Contract(address, ERC20_ABI, this.contract);
      const [name, symbol, decimals] = await Promise.all([
        contract.name(),
        contract.symbol(),
        contract.decimals(),
      ]);

      const token: Token = {
        address: address.toLowerCase(),
        name,
        symbol,
        decimals: Number(decimals),
        chainId: this.chainId,
      };

      this.cache.set(cacheKey, token);
      return token;
    } catch (error) {
      this.logger.error('Failed to get token info', { error, address });
      return null;
    }
  }

  async getReserves(): Promise<{ reserve0: bigint; reserve1: bigint; blockTimestampLast: number }> {
    try {
      const reserves = await this.contract.getReserves();
      return {
        reserve0: reserves[0] as bigint,
        reserve1: reserves[1] as bigint,
        blockTimestampLast: reserves[2] as number,
      };
    } catch (error) {
      this.logger.error('Failed to get reserves', { error, pairAddress: this.pairAddress });
      return { reserve0: BigInt(0), reserve1: BigInt(0), blockTimestampLast: 0 };
    }
  }

  async getSpotPrice(tokenIn: Token, tokenOut: Token): Promise<number> {
    try {
      const reserves = await this.getReserves();
      const token0 = await this.getToken0();
      const token1 = await this.getToken1();

      if (!token0 || !token1) return 0;

      const isInverted = tokenIn.address.toLowerCase() === token1.address.toLowerCase();
      const reserveIn = isInverted ? reserves.reserve1 : reserves.reserve0;
      const reserveOut = isInverted ? reserves.reserve0 : reserves.reserve1;

      if (reserveIn === BigInt(0)) return 0;

      const price = Number(reserveOut) / Number(reserveIn);
      const decimalDiff = tokenOut.decimals - tokenIn.decimals;

      return price * Math.pow(10, decimalDiff);
    } catch (error) {
      this.logger.error('Failed to get spot price', { error });
      return 0;
    }
  }

  async getPriceImpact(amountIn: bigint, tokenIn: Token, tokenOut: Token): Promise<number> {
    try {
      const spotPrice = await this.getSpotPrice(tokenIn, tokenOut);
      const reserves = await this.getReserves();
      const token0 = await this.getToken0();

      if (!token0 || spotPrice === 0) return 0;

      const isInverted = tokenIn.address.toLowerCase() === token0.address.toLowerCase();
      const reserveIn = isInverted ? reserves.reserve1 : reserves.reserve0;
      const reserveOut = isInverted ? reserves.reserve0 : reserves.reserve1;

      // Calculate expected output using constant product formula
      const amountInWithFee = amountIn * BigInt(997);
      const numerator = amountInWithFee * reserveOut;
      const denominator = reserveIn * BigInt(1000) + amountInWithFee;
      const amountOut = numerator / denominator;

      const expectedOut = (Number(amountIn) / Number(reserveIn)) * Number(reserveOut);
      const actualOut = Number(amountOut);

      if (expectedOut === 0) return 0;
      return ((expectedOut - actualOut) / expectedOut) * 100;
    } catch (error) {
      this.logger.error('Failed to calculate price impact', { error });
      return 0;
    }
  }

  async getPoolInfo(): Promise<PoolInfo | null> {
    try {
      const [token0, token1, reserves] = await Promise.all([
        this.getToken0(),
        this.getToken1(),
        this.getReserves(),
      ]);

      if (!token0 || !token1) return null;

      return {
        address: this.pairAddress,
        dex: this.dex,
        token0,
        token1,
        fee: this.getFee(),
        liquidity: reserves.reserve0 + reserves.reserve1,
        volume24h: 0, // Would need additional tracking
        liquidityLocked: true, // Would need oracle check
      };
    } catch (error) {
      this.logger.error('Failed to get pool info', { error });
      return null;
    }
  }

  private getFee(): number {
    const feeMap: Record<DexProtocol, number> = {
      [DexProtocol.UNISWAP_V2]: 0.3,
      [DexProtocol.UNISWAP_V3]: 0.05, // Variable, lowest tier
      [DexProtocol.PANCAKESWAP]: 0.25,
      [DexProtocol.SUSHISWAP]: 0.3,
      [DexProtocol.CURVE]: 0.04,
      [DexProtocol.BALANCER]: 0.1,
    };
    return feeMap[this.dex] || 0.3;
  }

  async getCumulativePrices(): Promise<{ price0Cumulative: bigint; price1Cumulative: bigint }> {
    try {
      const price0Cumulative = await this.contract.price0CumulativeLast();
      const price1Cumulative = await this.contract.price1CumulativeLast();
      return {
        price0Cumulative: price0Cumulative as bigint,
        price1Cumulative: price1Cumulative as bigint,
      };
    } catch (error) {
      this.logger.error('Failed to get cumulative prices', { error });
      return { price0Cumulative: BigInt(0), price1Cumulative: BigInt(0) };
    }
  }

  watchSyncEvents(callback: (reserve0: bigint, reserve1: bigint) => void): void {
    this.contract.on('Sync', callback);
  }

  watchSwapEvents(
    callback: (
      sender: string,
      amount0Out: bigint,
      amount1Out: bigint,
      amount0In: bigint,
      amount1In: bigint,
      to: string
    ) => void
  ): void {
    this.contract.on('Swap', callback);
  }

  removeAllListeners(): void {
    this.contract.removeAllListeners();
  }

  destroy(): void {
    this.removeAllListeners();
    this.cache.flushAll();
  }
}

export class PairManager {
  private pairs: Map<string, DexPair> = new Map();
  private logger: Logger;
  private provider: Web3Provider;
  private chainId: ChainId;

  constructor(chainId: ChainId, provider: Web3Provider, logger: Logger) {
    this.chainId = chainId;
    this.provider = provider;
    this.logger = logger;
  }

  async getPair(tokenA: string, tokenB: string, dex: DexProtocol): Promise<DexPair | null> {
    const key = this.getPairKey(tokenA, tokenB, dex);

    if (this.pairs.has(key)) {
      return this.pairs.get(key)!;
    }

    try {
      const factoryAddress = DEX_FACTORY_ADDRESSES[dex]?.[this.chainId];
      if (!factoryAddress) {
        this.logger.warn('Factory address not found', { dex, chainId: this.chainId });
        return null;
      }

      const factory = new ethers.Contract(
        factoryAddress,
        ['function getPair(address, address) view returns (address)'],
        this.provider.getProvider()
      );

      const pairAddress = await factory.getPair(tokenA, tokenB);

      if (pairAddress === ethers.ZeroAddress) {
        this.logger.warn('Pair does not exist', { tokenA, tokenB, dex });
        return null;
      }

      const pair = new DexPair(pairAddress, this.chainId, dex, this.provider, this.logger);
      this.pairs.set(key, pair);

      return pair;
    } catch (error) {
      this.logger.error('Failed to get pair', { error, tokenA, tokenB, dex });
      return null;
    }
  }

  async getOrCreatePair(pairAddress: string, dex: DexProtocol): Promise<DexPair | null> {
    const key = `${pairAddress.toLowerCase()}_${dex}`;

    if (this.pairs.has(key)) {
      return this.pairs.get(key)!;
    }

    try {
      const pair = new DexPair(pairAddress, this.chainId, dex, this.provider, this.logger);
      this.pairs.set(key, pair);
      return pair;
    } catch (error) {
      this.logger.error('Failed to create pair', { error, pairAddress });
      return null;
    }
  }

  private getPairKey(tokenA: string, tokenB: string, dex: DexProtocol): string {
    const sorted = [tokenA.toLowerCase(), tokenB.toLowerCase()].sort();
    return `${sorted[0]}_${sorted[1]}_${dex}`;
  }

  removePair(pairAddress: string): void {
    for (const [key, pair] of this.pairs) {
      if (key.startsWith(pairAddress.toLowerCase())) {
        pair.destroy();
        this.pairs.delete(key);
      }
    }
  }

  clearAll(): void {
    for (const pair of this.pairs.values()) {
      pair.destroy();
    }
    this.pairs.clear();
  }
}
