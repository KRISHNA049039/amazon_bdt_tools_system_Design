import type { ErrorResponse, ErrorDetail } from '../types/index.js';

export class PlatformError extends Error {
  public readonly code: string;
  public readonly statusCode: number;
  public readonly retryable: boolean;
  public readonly details: ErrorDetail[];
  public readonly correlationId: string;

  constructor(
    code: string,
    message: string,
    statusCode: number,
    retryable: boolean,
    correlationId: string = '',
    details: ErrorDetail[] = []
  ) {
    super(message);
    this.name = this.constructor.name;
    this.code = code;
    this.statusCode = statusCode;
    this.retryable = retryable;
    this.correlationId = correlationId;
    this.details = details;
  }

  toErrorResponse(): ErrorResponse {
    return {
      error: {
        code: this.code,
        message: this.message,
        details: this.details,
        correlationId: this.correlationId,
        timestamp: new Date().toISOString(),
      },
    };
  }
}

export class ValidationError extends PlatformError {
  constructor(message: string, correlationId = '', details: ErrorDetail[] = []) {
    super('VALIDATION_ERROR', message, 400, false, correlationId, details);
  }
}

export class AuthenticationError extends PlatformError {
  constructor(message: string, correlationId = '') {
    super('AUTHENTICATION_ERROR', message, 401, false, correlationId);
  }
}

export class AuthorizationError extends PlatformError {
  constructor(message: string, correlationId = '') {
    super('AUTHORIZATION_ERROR', message, 403, false, correlationId);
  }
}

export class NotFoundError extends PlatformError {
  constructor(message: string, correlationId = '') {
    super('NOT_FOUND', message, 404, false, correlationId);
  }
}

export class ConflictError extends PlatformError {
  constructor(message: string, correlationId = '') {
    super('CONFLICT', message, 409, false, correlationId);
  }
}

export class RateLimitedError extends PlatformError {
  constructor(message: string, correlationId = '') {
    super('RATE_LIMITED', message, 429, true, correlationId);
  }
}

export class InternalError extends PlatformError {
  constructor(message: string, correlationId = '') {
    super('INTERNAL_ERROR', message, 500, true, correlationId);
  }
}

export class DependencyError extends PlatformError {
  constructor(message: string, correlationId = '', statusCode = 502) {
    super('DEPENDENCY_ERROR', message, statusCode, true, correlationId);
  }
}
