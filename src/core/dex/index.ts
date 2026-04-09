/**
 * DEX Index - Manages all DEX integrations
 */

import { ChainId, DexProtocol, Token, PoolInfo } from '../../types';
import { Web3Provider } from '../web3/provider';
import { DexRouter, DexManager } from './router';
import { PairManager, DexPair } from './pair';
import { Logger } from '../utils/logger';

export class DexIndex {
  private dexManager: DexManager;
  private pairManager: PairManager;
  private logger: Logger;
  private chainId: ChainId;
  private provider: Web3Provider;
  private supportedDexs: DexProtocol[] = [];

  constructor(
    chainId: ChainId,
    provider: Web3Provider,
    logger: Logger
  ) {
    this.chainId = chainId;
    this.provider = provider;
    this.logger = logger;
    this.dexManager = new DexManager(logger);
    this.pairManager = new PairManager(chainId, provider, logger);

    this.initializeDexs();
  }

  private initializeDexs(): void {
    // Initialize based on chain
    switch (this.chainId) {
      case ChainId.ETHEREUM_MAINNET:
      case ChainId.ETHEREUM_GOERLI:
        this.supportedDexs = [
          DexProtocol.UNISWAP_V2,
          DexProtocol.UNISWAP_V3,
          DexProtocol.SUSHISWAP,
        ];
        break;
      case ChainId.BSC_MAINNET:
      case ChainId.BSC_TESTNET:
        this.supportedDexs = [DexProtocol.PANCAKESWAP];
        break;
      case ChainId.POLYGON_MAINNET:
        this.supportedDexs = [DexProtocol.UNISWAP_V2, DexProtocol.QUICKSWAP];
        break;
      case ChainId.ARBITRUM:
      case ChainId.OPTIMISM:
        this.supportedDexs = [DexProtocol.UNISWAP_V3];
        break;
      default:
        this.supportedDexs = [DexProtocol.UNISWAP_V2];
    }

    // Add all DEX routers
    for (const dex of this.supportedDexs) {
      try {
        this.dexManager.addRouter(dex, this.chainId, this.provider);
      } catch (error) {
        this.logger.warn(`Failed to add router for ${dex}`, { error });
      }
    }

    this.logger.info('Initialized DEX index', {
      chainId: this.chainId,
      supportedDexs: this.supportedDexs,
    });
  }

  getRouter(dex: DexProtocol): DexRouter | undefined {
    return this.dexManager.getRouter(dex);
  }

  getPairManager(): PairManager {
    return this.pairManager;
  }

  getSupportedDexs(): DexProtocol[] {
    return [...this.supportedDexs];
  }

  async findBestExchange(
    tokenIn: Token,
    tokenOut: Token,
    amountIn: bigint
  ): Promise<{ dex: DexProtocol; router: DexRouter; quote: any } | null> {
    const result = await this.dexManager.findBestRouter(tokenIn, tokenOut, amountIn);
    if (!result) return null;

    return {
      dex: Array.from(this.supportedDexs).find(d => this.dexManager.getRouter(d)?.getRouterAddress() === result.router.getRouterAddress()) || this.supportedDexs[0],
      router: result.router,
      quote: result.quote,
    };
  }

  async getAllPoolInfo(tokenA: string, tokenB: string): Promise<Map<DexProtocol, PoolInfo | null>> {
    const results = new Map<DexProtocol, PoolInfo | null>();

    for (const dex of this.supportedDexs) {
      try {
        const pair = await this.pairManager.getPair(tokenA, tokenB, dex);
        if (pair) {
          const info = await pair.getPoolInfo();
          results.set(dex, info);
        } else {
          results.set(dex, null);
        }
      } catch (error) {
        this.logger.debug(`Failed to get pool info for ${dex}`, { error });
        results.set(dex, null);
      }
    }

    return results;
  }

  async getCrossDexPrices(
    tokenIn: Token,
    tokenOut: Token,
    amountIn: bigint
  ): Promise<Map<DexProtocol, bigint>> {
    const results = new Map<DexProtocol, bigint>();

    for (const dex of this.supportedDexs) {
      try {
        const router = this.dexManager.getRouter(dex);
        if (router) {
          const quote = await router.getAmountOut(amountIn, [tokenIn.address, tokenOut.address]);
          results.set(dex, quote.amountOut);
        }
      } catch (error) {
        this.logger.debug(`Failed to get quote from ${dex}`, { error });
      }
    }

    return results;
  }

  async findArbitrageOpportunity(
    tokenA: Token,
    tokenB: Token,
    amountIn: bigint
  ): Promise<{ buyDex: DexProtocol; sellDex: DexProtocol; profitPercent: number } | null> {
    const quotes = await this.getCrossDexPrices(tokenA, tokenB, amountIn);
    if (quotes.size < 2) return null;

    let bestBuy: DexProtocol | null = null;
    let bestSell: DexProtocol | null = null;
    let maxDiff = 0;

    const dexList = Array.from(quotes.keys());

    for (let i = 0; i < dexList.length; i++) {
      for (let j = i + 1; j < dexList.length; j++) {
        const dexA = dexList[i];
        const dexB = dexList[j];
        const amountA = quotes.get(dexA) || BigInt(0);
        const amountB = quotes.get(dexB) || BigInt(0);

        const diff = Number(amountB - amountA) / Number(amountIn) * 100;
        if (diff > maxDiff) {
          maxDiff = diff;
          bestBuy = amountA > amountB ? dexB : dexA;
          bestSell = amountA > amountB ? dexA : dexB;
        }
      }
    }

    if (bestBuy && bestSell && maxDiff > 0) {
      return {
        buyDex: bestBuy,
        sellDex: bestSell,
        profitPercent: maxDiff,
      };
    }

    return null;
  }

  destroy(): void {
    this.pairManager.clearAll();
  }
}

export enum DexFeatures {
  SWAP = 'swap',
  LIQUIDITY = 'liquidity',
  STAKING = 'staking',
  BRIDGE = 'bridge',
}

export const DEX_FEATURES: Record<DexProtocol, DexFeatures[]> = {
  [DexProtocol.UNISWAP_V2]: [DexFeatures.SWAP, DexFeatures.LIQUIDITY],
  [DexProtocol.UNISWAP_V3]: [DexFeatures.SWAP, DexFeatures.LIQUIDITY],
  [DexProtocol.PANCAKESWAP]: [DexFeatures.SWAP, DexFeatures.LIQUIDITY, DexFeatures.STAKING],
  [DexProtocol.SUSHISWAP]: [DexFeatures.SWAP, DexFeatures.LIQUIDITY, DexFeatures.STAKING],
  [DexProtocol.CURVE]: [DexFeatures.SWAP, DexFeatures.LIQUIDITY],
  [DexProtocol.BALANCER]: [DexFeatures.SWAP, DexFeatures.LIQUIDITY],
};
