/**
 * Web3 Provider Manager
 * Manages RPC connections and provider functionality
 */

import { ethers, JsonRpcProvider, WebSocketProvider, Wallet } from 'ethers';
import { ChainId, GasPrice, BlockData } from '../../types';
import { Logger } from '../utils/logger';

export class Web3Provider {
  private provider: JsonRpcProvider;
  private wsProvider?: WebSocketProvider;
  private chainId: ChainId;
  private logger: Logger;
  private gasCache: Map<string, GasPrice> = new Map();
  private cacheExpiry: number = 15000; // 15 seconds

  constructor(rpcUrl: string, chainId: ChainId, logger: Logger, wsUrl?: string) {
    this.chainId = chainId;
    this.logger = logger;
    this.provider = new JsonRpcProvider(rpcUrl, chainId);

    if (wsUrl) {
      this.wsProvider = new WebSocketProvider(wsUrl, chainId);
      this.setupWebSocketListeners();
    }
  }

  private setupWebSocketListeners(): void {
    if (!this.wsProvider) return;

    this.wsProvider.on('block', (blockNumber: number) => {
      this.logger.debug(`New block: ${blockNumber}`);
      this.invalidateGasCache();
    });

    this.wsProvider.on('error', (error: Error) => {
      this.logger.error('WebSocket error', { error: error.message });
    });
  }

  private invalidateGasCache(): void {
    this.gasCache.clear();
  }

  async getProvider(): Promise<JsonRpcProvider> {
    return this.provider;
  }

  async getWallet(privateKey: string): Promise<Wallet> {
    return new Wallet(privateKey, this.provider);
  }

  async getCurrentBlock(): Promise<BlockData> {
    const block = await this.provider.getBlock('latest');
    if (!block) {
      throw new Error('Failed to fetch current block');
    }

    return {
      number: block.number,
      hash: block.hash || '',
      timestamp: Number(block.timestamp),
      gasLimit: block.gasLimit,
      gasUsed: block.gasUsed,
    };
  }

  async getGasPrice(): Promise<GasPrice> {
    const cacheKey = `gas_${this.chainId}`;
    const cached = this.gasCache.get(cacheKey);

    if (cached) {
      const now = Date.now();
      if (now - (cached as any).timestamp < this.cacheExpiry) {
        return cached;
      }
    }

    try {
      const [slow, standard, fast, instant] = await Promise.all([
        this.provider.getFeeData({ priorityFee: 0 }),
        this.provider.getFeeData({ priorityFee: 2 }),
        this.provider.getFeeData({ priorityFee: 5 }),
        this.provider.getFeeData({ priorityFee: 10 }),
      ]);

      const gasPrice: GasPrice = {
        slow: slow.gasPrice || BigInt(0),
        standard: standard.gasPrice || BigInt(0),
        fast: fast.gasPrice || BigInt(0),
        instant: instant.gasPrice || BigInt(0),
      };

      (gasPrice as any).timestamp = Date.now();
      this.gasCache.set(cacheKey, gasPrice);

      return gasPrice;
    } catch (error) {
      this.logger.error('Failed to fetch gas price', { error });
      // Return default values on error
      return {
        slow: BigInt(0),
        standard: BigInt(0),
        fast: BigInt(0),
        instant: BigInt(0),
      };
    }
  }

  async getBalance(address: string): Promise<bigint> {
    return this.provider.getBalance(address);
  }

  async getNonce(address: string): Promise<number> {
    return this.provider.getTransactionCount(address, 'pending');
  }

  async estimateGas(tx: ethers.TransactionRequest): Promise<bigint> {
    return this.provider.estimateGas(tx);
  }

  async call(tx: ethers.TransactionRequest): Promise<string> {
    return this.provider.call(tx);
  }

  async getCode(address: string): Promise<string> {
    return this.provider.getCode(address);
  }

  async getLogs(filter: ethers.Filter): Promise<ethers.Log[]> {
    return this.provider.getLogs(filter);
  }

  async getTransactionReceipt(txHash: string): Promise<ethers.TransactionReceipt | null> {
    return this.provider.getTransactionReceipt(txHash);
  }

  async getTransaction(txHash: string): Promise<ethers.TransactionResponse | null> {
    return this.provider.getTransaction(txHash);
  }

  async watchBlocks(callback: (blockNumber: number) => void): Promise<void> {
    if (!this.wsProvider) {
      this.logger.warn('WebSocket provider not available, falling back to polling');
      setInterval(async () => {
        const block = await this.getCurrentBlock();
        callback(block.number);
      }, 12000); // ~12 seconds for new blocks
      return;
    }

    this.wsProvider.on('block', callback);
  }

  async watchEvent(
    contractAddress: string,
    eventName: string,
    callback: (log: ethers.Log) => void
  ): Promise<void> {
    if (!this.wsProvider) {
      this.logger.warn('WebSocket provider not available for event watching');
      return;
    }

    const filter = {
      address: contractAddress,
      topics: [ethers.id(eventName)],
    };

    this.wsProvider.on(filter, callback);
  }

  async multicall(calls: ethers.CallExceptionException[]): Promise<string[]> {
    const multicallAbi = [
      'function aggregate((address target, bytes callData)[]) returns (uint256 blockNumber, bytes[] returnData)'
    ];

    // Simplified multicall - actual implementation would use the Multicall contract
    const results: string[] = [];

    for (const call of calls) {
      try {
        const result = await this.call({
          to: call.to,
          data: call.data,
        });
        results.push(result);
      } catch (error) {
        results.push('0x');
      }
    }

    return results;
  }

  async getChainId(): Promise<number> {
    return (await this.provider.getNetwork()).chainId;
  }

  async isConnected(): Promise<boolean> {
    try {
      await this.provider.getBlockNumber();
      return true;
    } catch {
      return false;
    }
  }

  async getBlockTimestamp(blockNumber: number): Promise<number> {
    const block = await this.provider.getBlock(blockNumber);
    return block ? Number(block.timestamp) : 0;
  }

  getChainId(): ChainId {
    return this.chainId;
  }

  async destroy(): Promise<void> {
    if (this.wsProvider) {
      await this.wsProvider.destroy();
    }
    this.provider.removeListeners();
  }
}

export class Web3Manager {
  private providers: Map<ChainId, Web3Provider> = new Map();
  private defaultChainId: ChainId;
  private logger: Logger;

  constructor(defaultChainId: ChainId, logger: Logger) {
    this.defaultChainId = defaultChainId;
    this.logger = logger;
  }

  addProvider(chainId: ChainId, rpcUrl: string, wsUrl?: string): void {
    const provider = new Web3Provider(rpcUrl, chainId, this.logger, wsUrl);
    this.providers.set(chainId, provider);
    this.logger.info(`Added Web3 provider for chain ${chainId}`);
  }

  getProvider(chainId?: ChainId): Web3Provider {
    const id = chainId || this.defaultChainId;
    const provider = this.providers.get(id);

    if (!provider) {
      throw new Error(`No provider configured for chain ${id}`);
    }

    return provider;
  }

  getDefaultProvider(): Web3Provider {
    return this.getProvider(this.defaultChainId);
  }

  getWallet(privateKey: string, chainId?: ChainId): Promise<Wallet> {
    return this.getProvider(chainId).getWallet(privateKey);
  }

  getAllProviders(): Web3Provider[] {
    return Array.from(this.providers.values());
  }

  async destroy(): Promise<void> {
    for (const provider of this.providers.values()) {
      await provider.destroy();
    }
    this.providers.clear();
  }
}
