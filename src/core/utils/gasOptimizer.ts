/**
 * Gas optimizer module
 */

import { ethers } from 'ethers';
import { GasPrice, ChainId } from '../../types';
import { Web3Provider } from '../web3/provider';
import { Logger } from '../utils/logger';

export interface GasConfig {
  maxGasPrice: bigint;
  gasPriceBuffer: number;
  maxPriorityFeePerGas: bigint;
  targetConfirmationBlocks: number;
}

export class GasOptimizer {
  private provider: Web3Provider;
  private logger: Logger;
  private config: GasConfig;
  private gasHistory: { gasPrice: bigint; timestamp: number }[] = [];
  private maxHistoryLength = 100;

  constructor(
    provider: Web3Provider,
    logger: Logger,
    config?: Partial<GasConfig>
  ) {
    this.provider = provider;
    this.logger = logger;
    this.config = {
      maxGasPrice: config?.maxGasPrice || BigInt(200e9), // 200 gwei
      gasPriceBuffer: config?.gasPriceBuffer || 1.1, // 10% buffer
      maxPriorityFeePerGas: config?.maxPriorityFeePerGas || BigInt(2e9), // 2 gwei
      targetConfirmationBlocks: config?.targetConfirmationBlocks || 1,
    };
  }

  async getOptimalGasPrice(speed: 'slow' | 'standard' | 'fast' | 'instant' = 'standard'): Promise<{
    gasPrice: bigint;
    maxPriorityFeePerGas: bigint;
    maxFeePerGas: bigint;
  }> {
    const gasPrices = await this.provider.getGasPrice();

    let baseGasPrice: bigint;
    switch (speed) {
      case 'slow':
        baseGasPrice = gasPrices.slow;
        break;
      case 'standard':
        baseGasPrice = gasPrices.standard;
        break;
      case 'fast':
        baseGasPrice = gasPrices.fast;
        break;
      case 'instant':
        baseGasPrice = gasPrices.instant;
        break;
    }

    // Apply buffer
    const bufferedGasPrice = this.applyBuffer(baseGasPrice);

    // Check against max
    const finalGasPrice = this.applyMaxLimit(bufferedGasPrice);

    // Calculate priority fee
    const priorityFee = this.calculatePriorityFee(speed);

    // Calculate max fee (base + priority)
    const maxFee = finalGasPrice + priorityFee;

    return {
      gasPrice: finalGasPrice,
      maxPriorityFeePerGas: priorityFee,
      maxFeePerGas: maxFee,
    };
  }

  private applyBuffer(gasPrice: bigint): bigint {
    const buffer = BigInt(Math.floor(this.config.gasPriceBuffer * 1000));
    return (gasPrice * buffer) / BigInt(1000);
  }

  private applyMaxLimit(gasPrice: bigint): bigint {
    if (gasPrice > this.config.maxGasPrice) {
      this.logger.warn('Gas price exceeds maximum, using max limit', {
        requested: gasPrice.toString(),
        max: this.config.maxGasPrice.toString(),
      });
      return this.config.maxGasPrice;
    }
    return gasPrice;
  }

  private calculatePriorityFee(speed: 'slow' | 'standard' | 'fast' | 'instant'): bigint {
    const basePriorityFee = BigInt(1e9); // 1 gwei

    switch (speed) {
      case 'slow':
        return basePriorityFee;
      case 'standard':
        return basePriorityFee * BigInt(2);
      case 'fast':
        return basePriorityFee * BigInt(5);
      case 'instant':
        return this.config.maxPriorityFeePerGas;
    }
  }

  async estimateGas(tx: ethers.TransactionRequest): Promise<bigint> {
    try {
      return await this.provider.estimateGas(tx);
    } catch (error) {
      this.logger.error('Gas estimation failed', { error });
      // Return default gas estimate
      return BigInt(250000);
    }
  }

  async calculateSwapGas(
    tokenInIsETH: boolean,
    tokenOutIsETH: boolean
  ): Promise<bigint> {
    // Estimated gas for different swap types
    if (tokenInIsETH || tokenOutIsETH) {
      return BigInt(150000); // ETH swaps
    }
    return BigInt(200000); // Token to token
  }

  async shouldTrade(): Promise<{
    shouldTrade: boolean;
    reason?: string;
  }> {
    const gasPrices = await this.provider.getGasPrice();
    const avgGasPrice = Number(gasPrices.standard);

    // Calculate average of recent gas prices
    const recentGasPrices = this.gasHistory.slice(-10);
    if (recentGasPrices.length >= 5) {
      const avgRecent = recentGasPrices.reduce((sum, g) => sum + Number(g.gasPrice), 0) /
        recentGasPrices.length;

      // If current gas is more than 50% above recent average, consider waiting
      if (avgGasPrice > avgRecent * 1.5) {
        return {
          shouldTrade: false,
          reason: `Gas price spike: ${avgGasPrice} vs avg ${avgRecent.toFixed(0)}`,
        };
      }
    }

    // Check absolute threshold (e.g., 100 gwei)
    if (avgGasPrice > 100e9) {
      return {
        shouldTrade: false,
        reason: `High gas: ${(avgGasPrice / 1e9).toFixed(1)} gwei`,
      };
    }

    return { shouldTrade: true };
  }

  recordGasPrice(gasPrice: bigint): void {
    this.gasHistory.push({
      gasPrice,
      timestamp: Date.now(),
    });

    if (this.gasHistory.length > this.maxHistoryLength) {
      this.gasHistory.shift();
    }
  }

  async getHistoricalAverage(blockCount: number = 10): Promise<bigint> {
    const currentBlock = await this.provider.getCurrentBlock();
    let totalGasPrice = BigInt(0);
    let count = 0;

    for (let i = 0; i < blockCount; i++) {
      try {
        const block = await this.provider.getProvider().getBlock(currentBlock.number - i);
        if (block && block.baseFeePerGas) {
          totalGasPrice += block.baseFeePerGas;
          count++;
        }
      } catch {
        continue;
      }
    }

    return count > 0 ? totalGasPrice / BigInt(count) : BigInt(30e9);
  }

  getRecommendations(): {
    slow: bigint;
    standard: bigint;
    fast: bigint;
    instant: bigint;
    networkCongestion: 'LOW' | 'MEDIUM' | 'HIGH';
  } {
    const recentPrices = this.gasHistory.slice(-20);
    let avgRecent = BigInt(0);

    if (recentPrices.length > 0) {
      const total = recentPrices.reduce((sum, g) => sum + g.gasPrice, BigInt(0));
      avgRecent = total / BigInt(recentPrices.length);
    }

    let congestion: 'LOW' | 'MEDIUM' | 'HIGH' = 'LOW';
    const currentPrice = recentPrices[recentPrices.length - 1]?.gasPrice || BigInt(0);

    if (recentPrices.length >= 5) {
      const avg = Number(avgRecent);
      const current = Number(currentPrice);

      if (current > avg * 1.3) {
        congestion = 'HIGH';
      } else if (current > avg * 1.1) {
        congestion = 'MEDIUM';
      }
    }

    return {
      slow: this.applyMaxLimit(this.applyBuffer(BigInt(20e9))),
      standard: this.applyMaxLimit(this.applyBuffer(BigInt(30e9))),
      fast: this.applyMaxLimit(this.applyBuffer(BigInt(50e9))),
      instant: this.applyMaxLimit(this.applyBuffer(BigInt(100e9))),
      networkCongestion: congestion,
    };
  }
}

export class TransactionBuilder {
  private gasOptimizer: GasOptimizer;
  private logger: Logger;

  constructor(gasOptimizer: GasOptimizer, logger: Logger) {
    this.gasOptimizer = gasOptimizer;
    this.logger = logger;
  }

  async buildTransaction(params: {
    to: string;
    data: string;
    value?: bigint;
    speed?: 'slow' | 'standard' | 'fast' | 'instant';
  }): Promise<ethers.TransactionRequest> {
    const gas = await this.gasOptimizer.getOptimalGasPrice(params.speed || 'standard');

    return {
      to: params.to,
      data: params.data,
      value: params.value || BigInt(0),
      gasPrice: gas.gasPrice,
      maxPriorityFeePerGas: gas.maxPriorityFeePerGas,
      maxFeePerGas: gas.maxFeePerGas,
    };
  }
}
