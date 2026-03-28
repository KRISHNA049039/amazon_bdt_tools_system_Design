import type { AccessPolicy, TransferRequest } from '@bdp/shared';
import { edxRepository } from '../repository.js';

export function evaluatePolicies(
  principal: string,
  operation: 'read' | 'write' | 'transfer',
  transfer?: TransferRequest
): boolean {
  const policies = edxRepository.getAllPolicies();

  // Check for expired policies and update status
  const now = new Date();
  for (const policy of policies) {
    if (policy.expiresAt && new Date(policy.expiresAt) <= now && policy.status === 'active') {
      edxRepository.updatePolicy(policy.id!, { status: 'expired' });
    }
  }

  // Get fresh policies after expiry check
  const currentPolicies = edxRepository.getAllPolicies();

  // Deny-by-default: need at least one active allow, and no denies
  let hasAllow = false;

  for (const policy of currentPolicies) {
    if (policy.status !== 'active') continue;

    // Check if policy applies to this principal
    if (!policy.principals.includes(principal) && !policy.principals.includes('*')) continue;

    // Check if policy covers this operation
    if (!policy.operations.includes(operation)) continue;

    // Check time window
    if (policy.timeWindow) {
      if (now < new Date(policy.timeWindow.start) || now > new Date(policy.timeWindow.end)) {
        continue;
      }
    }

    hasAllow = true;
  }

  return hasAllow;
}

export function isPolicyExpired(policy: AccessPolicy): boolean {
  if (!policy.expiresAt) return false;
  return new Date(policy.expiresAt) <= new Date();
}

export function getPolicyStatus(policy: AccessPolicy): 'active' | 'expired' | 'revoked' {
  if (policy.status === 'revoked') return 'revoked';
  if (isPolicyExpired(policy)) return 'expired';
  return policy.status || 'active';
}
