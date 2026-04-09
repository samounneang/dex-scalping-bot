/**
 * Logger utility module
 */

import winston from 'winston';
import path from 'path';
import fs from 'fs';

export class Logger {
  private logger: winston.Logger;
  private logDir: string = 'logs';

  constructor(logLevel: string = 'info') {
    // Ensure log directory exists
    if (!fs.existsSync(this.logDir)) {
      fs.mkdirSync(this.logDir, { recursive: true });
    }

    const logFormat = winston.format.combine(
      winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
      winston.format.errors({ stack: true }),
      winston.format.printf(({ level, message, timestamp, ...metadata }) => {
        let msg = `${timestamp} [${level.toUpperCase()}]: ${message}`;
        if (Object.keys(metadata).length > 0) {
          msg += ` ${JSON.stringify(metadata)}`;
        }
        return msg;
      })
    );

    this.logger = winston.createLogger({
      level: logLevel,
      format: logFormat,
      transports: [
        new winston.transports.Console({
          format: winston.format.combine(
            winston.format.colorize(),
            logFormat
          ),
        }),
        new winston.transports.File({
          filename: path.join(this.logDir, 'error.log'),
          level: 'error',
          maxsize: 5242880, // 5MB
          maxFiles: 5,
        }),
        new winston.transports.File({
          filename: path.join(this.logDir, 'combined.log'),
          maxsize: 5242880,
          maxFiles: 5,
        }),
        new winston.transports.File({
          filename: path.join(this.logDir, 'trades.log'),
          level: 'info',
          maxsize: 5242880,
          maxFiles: 10,
        }),
      ],
    });
  }

  info(message: string, metadata?: Record<string, unknown>): void {
    this.logger.info(message, metadata);
  }

  warn(message: string, metadata?: Record<string, unknown>): void {
    this.logger.warn(message, metadata);
  }

  error(message: string, metadata?: Record<string, unknown>): void {
    this.logger.error(message, metadata);
  }

  debug(message: string, metadata?: Record<string, unknown>): void {
    this.logger.debug(message, metadata);
  }

  logTrade(trade: {
    type: 'ENTRY' | 'EXIT' | 'UPDATE';
    pair: string;
    direction: string;
    entryPrice?: number;
    exitPrice?: number;
    pnl?: number;
    message: string;
  }): void {
    const logEntry = {
      timestamp: new Date().toISOString(),
      ...trade,
    };
    this.logger.info(`[TRADE] ${trade.message}`, logEntry);
  }

  logSignal(signal: {
    pair: string;
    direction: string;
    entryPrice: number;
    stopLoss: number;
    takeProfit: number;
    confidence: number;
    reason: string;
  }): void {
    this.logger.info(`[SIGNAL] ${signal.reason} signal for ${signal.pair}`, signal);
  }

  logError(context: string, error: Error, metadata?: Record<string, unknown>): void {
    this.logger.error(`[ERROR] ${context}`, {
      error: error.message,
      stack: error.stack,
      ...metadata,
    });
  }

  async close(): Promise<void> {
    return new Promise((resolve) => {
      this.logger.on('finish', resolve);
      this.logger.end();
    });
  }
}

export const createLogger = (logLevel?: string): Logger => {
  return new Logger(logLevel);
};
