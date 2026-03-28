import { v4 as uuidv4 } from 'uuid';
import type { Request, Response, NextFunction } from 'express';
import type { AuthToken, Permission, RoleDefinition } from '../types/index.js';
import { AuthenticationError, AuthorizationError } from '../errors/index.js';

export class AuthService {
  private tokens: Map<string, AuthToken> = new Map();
  private roles: Map<string, RoleDefinition> = new Map();
  private revokedTokens: Set<string> = new Set();

  issueToken(
    subject: string,
    roleNames: string[],
    expiresInMs: number = 3600000
  ): AuthToken {
    const now = new Date();
    const permissions: Permission[] = [];

    for (const roleName of roleNames) {
      const role = this.roles.get(roleName);
      if (role) {
        permissions.push(...role.permissions);
      }
    }

    const token: AuthToken = {
      tokenId: uuidv4(),
      subject,
      roles: roleNames,
      permissions,
      issuedAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + expiresInMs).toISOString(),
      revoked: false,
    };

    this.tokens.set(token.tokenId, token);
    return token;
  }

  validateToken(tokenId: string): AuthToken {
    const token = this.tokens.get(tokenId);
    if (!token) {
      throw new AuthenticationError('Token not found');
    }
    if (token.revoked || this.revokedTokens.has(tokenId)) {
      throw new AuthenticationError('Token has been revoked');
    }
    if (new Date(token.expiresAt) <= new Date()) {
      throw new AuthenticationError('Token has expired');
    }
    return token;
  }

  revokeToken(tokenId: string): void {
    this.revokedTokens.add(tokenId);
    const token = this.tokens.get(tokenId);
    if (token) {
      token.revoked = true;
      this.tokens.set(tokenId, token);
    }
  }

  checkPermission(token: AuthToken, resource: string, action: string): boolean {
    for (const perm of token.permissions) {
      if (this.matchResource(perm.resource, resource) && perm.actions.includes(action)) {
        return true;
      }
    }
    return false;
  }

  private matchResource(pattern: string, resource: string): boolean {
    if (pattern === '*') return true;
    if (pattern.endsWith(':*')) {
      const prefix = pattern.slice(0, -1);
      return resource.startsWith(prefix) || resource === pattern.slice(0, -2);
    }
    return pattern === resource;
  }

  createRole(name: string, permissions: Permission[]): RoleDefinition {
    const role: RoleDefinition = {
      id: uuidv4(),
      name,
      permissions,
      updatedAt: new Date().toISOString(),
    };
    this.roles.set(name, role);
    return role;
  }

  getRole(name: string): RoleDefinition | undefined {
    return this.roles.get(name);
  }

  authMiddleware() {
    return (req: Request, _res: Response, next: NextFunction): void => {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return next(new AuthenticationError('Missing or invalid authorization header'));
      }
      const tokenId = authHeader.slice(7);
      try {
        const token = this.validateToken(tokenId);
        (req as any).authToken = token;
        (req as any).subject = token.subject;
        next();
      } catch (err) {
        next(err);
      }
    };
  }

  requirePermission(resource: string, action: string) {
    return (req: Request, _res: Response, next: NextFunction): void => {
      const token = (req as any).authToken as AuthToken | undefined;
      if (!token) {
        return next(new AuthenticationError('No auth token'));
      }
      if (!this.checkPermission(token, resource, action)) {
        return next(new AuthorizationError(`Permission denied: ${action} on ${resource}`));
      }
      next();
    };
  }
}

export const authService = new AuthService();
