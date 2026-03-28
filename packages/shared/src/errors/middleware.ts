import type { Request, Response, NextFunction } from 'express';
import { PlatformError } from './index.js';

export function errorHandler(
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof PlatformError) {
    res.status(err.statusCode).json(err.toErrorResponse());
    return;
  }

  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred',
      details: [],
      correlationId: '',
      timestamp: new Date().toISOString(),
    },
  });
}
