/**
 * DEX Router interface for interacting with various DEX platforms
 */

import { ethers, Contract, BigNumber } from 'ethers';
import { Token, TokenPair, PoolInfo, SwapParams, DexProtocol, ChainId } from '../../types';
import { Web3Provider } from '../web3/provider';
import {
  UNISWAP_V2_ROUTER_ABI,
  UNISWAP_V3_ROUTER_ABI,
  PANCAKESWAP_ROUTER_ABI,
  DEX_ROUTER_ADDRESSES,
  ERC20_ABI,
  UNISWAP_V2_PAIR_ABI,
  UNISWAP_V2_FACTORY_ABI,
} from './abi';
import { Logger } from '../utils/logger';
import Decimal from 'decimal.js';

export interface SwapQuote {
  amountOut: bigint;
  amountIn: bigint;
  priceImpact: number;
  path: string[];
  routerAddress: string;
}

export interface SwapResult {
  txHash: string;
  amountOut: bigint;
  gasUsed: bigint;
  effectivePrice: number;
}

export class DexRouter {
  private contract: Contract;
  private dex: DexProtocol;
  private chainId: ChainId;
  private routerAddress: string;
  private provider: Web3Provider;
  private logger: Logger;
  private wethAddress: string;

  constructor(
    dex: DexProtocol,
    chainId: ChainId,
    provider: Web3Provider,
    logger: Logger
  ) {
    this.dex = dex;
    this.chainId = chainId;
    this.provider = provider;
    this.logger = logger;

    this.routerAddress = this.getRouterAddress();
    this.contract = this.createContract();
    this.wethAddress = this.getWethAddress();
  }

  private getRouterAddress(): string {
    const addresses = DEX_ROUTER_ADDRESSES[this.dex];
    if (!addresses || !addresses[this.chainId]) {
      throw new Error(`Router address not found for ${this.dex} on chain ${this.chainId}`);
    }
    return addresses[this.chainId];
  }

  private getWethAddress(): string {
    const wethMap: Record<number, string> = {
      1: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
      56: '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c',
      137: '0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270',
      42161: '0x82aF49447D8a07e3bd95BD0d56f35241523fBab1',
      10: '0x4200000000000000000000000000000000000006',
    };
    return wethMap[this.chainId] || '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2';
  }

  private createContract(): Contract {
    const abi = this.getAbi();
    return new Contract(this.routerAddress, abi, this.provider.getProvider());
  }

  private getAbi(): string[] {
    switch (this.dex) {
      case DexProtocol.UNISWAP_V2:
        return UNISWAP_V2_ROUTER_ABI;
      case DexProtocol.UNISWAP_V3:
        return UNISWAP_V3_ROUTER_ABI;
      case DexProtocol.PANCAKESWAP:
        return PANCAKESWAP_ROUTER_ABI;
      default:
        return UNISWAP_V2_ROUTER_ABI;
    }
  }

  getRouterAddress(): string {
    return this.routerAddress;
  }

  getWETH(): string {
    return this.wethAddress;
  }

  async getAmountOut(
    amountIn: bigint,
    path: string[]
  ): Promise<SwapQuote> {
    try {
      if (this.dex === DexProtocol.UNISWAP_V3) {
        throw new Error('Use getAmountOutV3 for Uniswap V3');
      }

      const amounts = await this.contract.getAmountsOut(amountIn, path);
      const amountOut = amounts[amounts.length - 1];
      const amountInFormatted = new Decimal(amountIn.toString());
      const amountOutFormatted = new Decimal(amountOut.toString());

      const priceImpact = amountInFormatted.eq(0)
        ? 0
        : amountInFormatted.minus(amountOutFormatted).div(amountInFormatted).toNumber() * 100;

      return {
        amountOut: amountOut as bigint,
        amountIn,
        priceImpact,
        path,
        routerAddress: this.routerAddress,
      };
    } catch (error) {
      this.logger.error('Failed to get amount out', { error, path });
      throw error;
    }
  }

  async getAmountIn(
    amountOut: bigint,
    path: string[]
  ): Promise<SwapQuote> {
    try {
      if (this.dex === DexProtocol.UNISWAP_V3) {
        throw new Error('Use getAmountInV3 for Uniswap V3');
      }

      const amounts = await this.contract.getAmountsIn(amountOut, path);
      const amountIn = amounts[0];
      const amountOutFormatted = new Decimal(amountOut.toString());
      const amountInFormatted = new Decimal(amountIn.toString());

      const priceImpact = amountOutFormatted.eq(0)
        ? 0
        : amountInFormatted.minus(amountOutFormatted).div(amountInFormatted).toNumber() * 100;

      return {
        amountOut,
        amountIn: amountIn as bigint,
        priceImpact,
        path,
        routerAddress: this.routerAddress,
      };
    } catch (error) {
      this.logger.error('Failed to get amount in', { error, path });
      throw error;
    }
  }

  async getReserves(tokenA: string, tokenB: string): Promise<{ reserve0: bigint; reserve1: bigint }> {
    try {
      const factoryAddress = this.getFactoryAddress();
      const factory = new Contract(factoryAddress, UNISWAP_V2_FACTORY_ABI, this.provider.getProvider());
      const pairAddress = await factory.getPair(tokenA, tokenB);

      if (pairAddress === ethers.ZeroAddress) {
        return { reserve0: BigInt(0), reserve1: BigInt(0) };
      }

      const pair = new Contract(pairAddress, UNISWAP_V2_PAIR_ABI, this.provider.getProvider());
      const reserves = await pair.getReserves();

      return {
        reserve0: reserves[0] as bigint,
        reserve1: reserves[1] as bigint,
      };
    } catch (error) {
      this.logger.error('Failed to get reserves', { error, tokenA, tokenB });
      throw error;
    }
  }

  private getFactoryAddress(): string {
    const factoryMap: Record<string, Record<number, string>> = {
      uniswap_v2: { 1: '0x5C69bEe701ef814a2B6a3EDD4B1652CB9cc5aA6f' },
      pancakeswap: { 56: '0xcA143Ce32Fe78f1f7019d7d551a6402fC5350c73' },
    };
    return factoryMap[this.dex]?.[this.chainId] || '';
  }

  async executeSwap(
    wallet: ethers.Wallet,
    params: SwapParams,
    gasPrice: bigint,
    maxPriorityFeePerGas?: bigint
  ): Promise<SwapResult> {
    try {
      const signer = wallet.connect(this.provider.getProvider());

      let tx;
      const deadline = params.deadline || Math.floor(Date.now() / 1000) + 600;

      // Determine if this is a direct token pair or involves WETH
      const isETH = params.tokenIn.symbol === 'ETH' || params.tokenIn.address === this.wethAddress;
      const isToETH = params.tokenOut.symbol === 'ETH' || params.tokenOut.address === this.wethAddress;

      const swapParams = {
        path: params.path,
        recipient: params.recipient,
        deadline,
      };

      if (isETH) {
        // Swap ETH for tokens
        tx = await (this.contract as any).swapExactETHForTokens(
          params.amountOutMin,
          params.path,
          params.recipient,
          deadline,
          { value: params.amountIn, gasPrice, maxPriorityFeePerGas }
        );
      } else if (isToETH) {
        // Swap tokens for ETH
        tx = await (this.contract as any).swapExactTokensForETH(
          params.amountIn,
          params.amountOutMin,
          params.path,
          params.recipient,
          deadline,
          { gasPrice, maxPriorityFeePerGas }
        );
      } else {
        // Token to token swap
        tx = await this.contract.swapExactTokensForTokens(
          params.amountIn,
          params.amountOutMin,
          params.path,
          params.recipient,
          deadline,
          { gasPrice, maxPriorityFeePerGas }
        );
      }

      const receipt = await tx.wait();
      const gasUsed = receipt.gasUsed;

      // Calculate effective price
      const logIndex = receipt.logs.length - 1;
      const amountOut = params.amountOutMin; // Use min as approximation

      return {
        txHash: receipt.hash,
        amountOut,
        gasUsed,
        effectivePrice: Number(params.amountIn) / Number(amountOut),
      };
    } catch (error) {
      this.logger.error('Swap execution failed', { error, params });
      throw error;
    }
  }

  async approveToken(
    wallet: ethers.Wallet,
    tokenAddress: string,
    amount: bigint = BigInt(2 ** 256 - 1)
  ): Promise<string> {
    try {
      const token = new Contract(tokenAddress, ERC20_ABI, wallet);
      const tx = await token.approve(this.routerAddress, amount);
      const receipt = await tx.wait();
      return receipt.hash;
    } catch (error) {
      this.logger.error('Token approval failed', { error, tokenAddress });
      throw error;
    }
  }

  async checkAllowance(
    tokenAddress: string,
    ownerAddress: string
  ): Promise<bigint> {
    try {
      const token = new Contract(tokenAddress, ERC20_ABI, this.provider.getProvider());
      return (await token.allowance(ownerAddress, this.routerAddress)) as bigint;
    } catch (error) {
      this.logger.error('Allowance check failed', { error, tokenAddress, ownerAddress });
      return BigInt(0);
    }
  }

  getPoolAddress(tokenA: string, tokenB: string): Promise<string> {
    const factoryAddress = this.getFactoryAddress();
    const factory = new Contract(factoryAddress, UNISWAP_V2_FACTORY_ABI, this.provider.getProvider());
    return factory.getPair(tokenA, tokenB) as Promise<string>;
  }
}

export class DexManager {
  private routers: Map<DexProtocol, DexRouter> = new Map();
  private logger: Logger;

  constructor(logger: Logger) {
    this.logger = logger;
  }

  addRouter(dex: DexProtocol, chainId: ChainId, provider: Web3Provider): DexRouter {
    const router = new DexRouter(dex, chainId, provider, this.logger);
    this.routers.set(dex, router);
    this.logger.info(`Added DEX router for ${dex}`);
    return router;
  }

  getRouter(dex: DexProtocol): DexRouter | undefined {
    return this.routers.get(dex);
  }

  async findBestRouter(
    tokenIn: Token,
    tokenOut: Token,
    amountIn: bigint
  ): Promise<{ router: DexRouter; quote: SwapQuote } | null> {
    const results: { router: DexRouter; quote: SwapQuote }[] = [];

    for (const [dex, router] of this.routers) {
      try {
        const path = [tokenIn.address, tokenOut.address];
        const quote = await router.getAmountOut(amountIn, path);
        results.push({ router, quote });
      } catch (error) {
        this.logger.debug(`Failed to get quote from ${dex}`, { error });
      }
    }

    if (results.length === 0) {
      return null;
    }

    // Sort by amount out (best price)
    results.sort((a, b) => {
      return Number(b.quote.amountOut - a.quote.amountOut);
    });

    return results[0];
  }

  async getAllQuotes(
    tokenIn: Token,
    tokenOut: Token,
    amountIn: bigint
  ): Promise<{ dex: DexProtocol; quote: SwapQuote }[]> {
    const results: { dex: DexProtocol; quote: SwapQuote }[] = [];

    for (const [dex, router] of this.routers) {
      try {
        const path = [tokenIn.address, tokenOut.address];
        const quote = await router.getAmountOut(amountIn, path);
        results.push({ dex, quote });
      } catch (error) {
        this.logger.debug(`Failed to get quote from ${dex}`, { error });
      }
    }

    return results.sort((a, b) => {
      return Number(b.quote.amountOut - a.quote.amountOut);
    });
  }
}
