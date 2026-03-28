import { v4 as uuidv4 } from 'uuid';
import type { SchemaRegistryEntry } from '../types/index.js';
import { ValidationError, ConflictError, NotFoundError } from '../errors/index.js';

type CompatibilityMode = 'backward' | 'forward' | 'full' | 'none';

export class SchemaRegistry {
  private schemas: Map<string, SchemaRegistryEntry[]> = new Map();

  register(
    namespace: string,
    definition: Record<string, unknown>,
    compatibility: CompatibilityMode = 'backward',
    format: 'json-schema' | 'avro' = 'json-schema'
  ): SchemaRegistryEntry {
    const existing = this.schemas.get(namespace) || [];
    const nextVersion = existing.length + 1;

    if (existing.length > 0 && compatibility !== 'none') {
      const latest = existing[existing.length - 1];
      const compatible = this.checkCompatibility(latest.definition, definition, compatibility);
      if (!compatible) {
        throw new ValidationError(
          `Schema is not ${compatibility}-compatible with version ${latest.version}`
        );
      }
    }

    const entry: SchemaRegistryEntry = {
      schemaId: uuidv4(),
      namespace,
      version: nextVersion,
      format,
      definition,
      compatibility,
      registeredAt: new Date().toISOString(),
    };

    existing.push(entry);
    this.schemas.set(namespace, existing);
    return entry;
  }

  get(namespace: string, version?: number): SchemaRegistryEntry {
    const entries = this.schemas.get(namespace);
    if (!entries || entries.length === 0) {
      throw new NotFoundError(`No schemas found for namespace: ${namespace}`);
    }
    if (version !== undefined) {
      const entry = entries.find(e => e.version === version);
      if (!entry) {
        throw new NotFoundError(`Schema version ${version} not found for namespace: ${namespace}`);
      }
      return entry;
    }
    return entries[entries.length - 1];
  }

  getAll(namespace: string): SchemaRegistryEntry[] {
    return this.schemas.get(namespace) || [];
  }

  getLatestVersion(namespace: string): number {
    const entries = this.schemas.get(namespace) || [];
    return entries.length;
  }

  checkCompatibility(
    oldSchema: Record<string, unknown>,
    newSchema: Record<string, unknown>,
    mode: CompatibilityMode
  ): boolean {
    if (mode === 'none') return true;

    const oldProps = (oldSchema as any).properties || {};
    const newProps = (newSchema as any).properties || {};
    const oldRequired: string[] = (oldSchema as any).required || [];
    const newRequired: string[] = (newSchema as any).required || [];

    if (mode === 'backward' || mode === 'full') {
      // New schema must be able to read old data
      // Can't add new required fields that didn't exist before
      for (const req of newRequired) {
        if (!oldRequired.includes(req) && !(req in oldProps)) {
          return false;
        }
      }
      // Can't change field types for existing fields
      for (const [key, val] of Object.entries(oldProps)) {
        if (key in newProps) {
          const oldType = (val as any)?.type;
          const newType = (newProps[key] as any)?.type;
          if (oldType && newType && oldType !== newType) return false;
        }
      }
    }

    if (mode === 'forward' || mode === 'full') {
      // Old schema must be able to read new data
      // Can't remove required fields
      for (const req of oldRequired) {
        if (!(req in newProps)) return false;
      }
    }

    return true;
  }

  clear(): void {
    this.schemas.clear();
  }
}

export const schemaRegistry = new SchemaRegistry();
