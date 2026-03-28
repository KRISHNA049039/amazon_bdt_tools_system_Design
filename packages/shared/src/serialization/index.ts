import { ValidationError } from '../errors/index.js';
import { schemaRegistry } from '../schema-registry/index.js';

export interface SerializedPayload {
  format: 'json' | 'avro';
  schemaNamespace: string;
  schemaVersion: number;
  data: string;
}

export function serialize(
  data: Record<string, unknown>,
  schemaNamespace: string,
  schemaVersion?: number
): SerializedPayload {
  const entry = schemaRegistry.get(schemaNamespace, schemaVersion);
  validateAgainstSchema(data, entry.definition);

  return {
    format: 'json',
    schemaNamespace,
    schemaVersion: entry.version,
    data: JSON.stringify(data),
  };
}

export function deserialize(payload: SerializedPayload): Record<string, unknown> {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(payload.data);
  } catch {
    throw new ValidationError('Malformed payload: invalid JSON');
  }

  const entry = schemaRegistry.get(payload.schemaNamespace, payload.schemaVersion);
  validateAgainstSchema(parsed, entry.definition);
  return parsed;
}

export function deserializeWithVersion(
  payload: SerializedPayload,
  targetVersion: number
): Record<string, unknown> {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(payload.data);
  } catch {
    throw new ValidationError('Malformed payload: invalid JSON');
  }

  const sourceEntry = schemaRegistry.get(payload.schemaNamespace, payload.schemaVersion);
  const targetEntry = schemaRegistry.get(payload.schemaNamespace, targetVersion);

  // Check compatibility
  const compatible = schemaRegistry.checkCompatibility(
    sourceEntry.definition,
    targetEntry.definition,
    targetEntry.compatibility
  );

  if (!compatible) {
    throw new ValidationError(
      `Schema version ${payload.schemaVersion} is not compatible with version ${targetVersion}`
    );
  }

  // Apply transformation: add default values for new fields, keep existing
  const targetProps = (targetEntry.definition as any).properties || {};
  const result: Record<string, unknown> = { ...parsed };

  for (const [key, propDef] of Object.entries(targetProps)) {
    if (!(key in result)) {
      const def = propDef as any;
      if (def.default !== undefined) {
        result[key] = def.default;
      }
    }
  }

  return result;
}

export function validateAgainstSchema(
  data: Record<string, unknown>,
  schema: Record<string, unknown>
): void {
  const properties = (schema as any).properties || {};
  const required: string[] = (schema as any).required || [];

  for (const req of required) {
    if (!(req in data) || data[req] === undefined || data[req] === null) {
      throw new ValidationError(`Missing required field: ${req}`, '', [
        { field: req, constraint: 'required', message: `Field '${req}' is required` },
      ]);
    }
  }

  for (const [key, value] of Object.entries(data)) {
    if (key in properties) {
      const propSchema = properties[key] as any;
      if (propSchema.type && value !== null && value !== undefined) {
        const actualType = Array.isArray(value) ? 'array' : typeof value;
        if (propSchema.type === 'integer') {
          if (typeof value !== 'number' || !Number.isInteger(value)) {
            throw new ValidationError(`Field '${key}' must be an integer`, '', [
              { field: key, constraint: 'type', message: `Expected integer, got ${actualType}` },
            ]);
          }
        } else if (propSchema.type !== actualType) {
          throw new ValidationError(`Field '${key}' has wrong type`, '', [
            { field: key, constraint: 'type', message: `Expected ${propSchema.type}, got ${actualType}` },
          ]);
        }
      }
    }
  }
}
