import { v4 as uuidv4 } from 'uuid';
import type { Request, Response, NextFunction } from 'express';

export interface LogEntry {
  timestamp: string;
  level: 'debug' | 'info' | 'warn' | 'error';
  message: string;
  correlationId: string;
  service: string;
  metadata?: Record<string, unknown>;
}

export class Logger {
  private service: string;
  public entries: LogEntry[] = [];

  constructor(service: string) {
    this.service = service;
  }

  log(level: LogEntry['level'], message: string, correlationId: string, metadata?: Record<string, unknown>): LogEntry {
    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      message,
      correlationId,
      service: this.service,
      metadata,
    };
    this.entries.push(entry);
    return entry;
  }

  info(message: string, correlationId: string, metadata?: Record<string, unknown>): LogEntry {
    return this.log('info', message, correlationId, metadata);
  }

  warn(message: string, correlationId: string, metadata?: Record<string, unknown>): LogEntry {
    return this.log('warn', message, correlationId, metadata);
  }

  error(message: string, correlationId: string, metadata?: Record<string, unknown>): LogEntry {
    return this.log('error', message, correlationId, metadata);
  }

  debug(message: string, correlationId: string, metadata?: Record<string, unknown>): LogEntry {
    return this.log('debug', message, correlationId, metadata);
  }

  getEntries(correlationId?: string): LogEntry[] {
    if (correlationId) {
      return this.entries.filter(e => e.correlationId === correlationId);
    }
    return [...this.entries];
  }

  clear(): void {
    this.entries = [];
  }
}

export function correlationMiddleware() {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const correlationId = (req.headers['x-correlation-id'] as string) || uuidv4();
    (req as any).correlationId = correlationId;
    next();
  };
}
