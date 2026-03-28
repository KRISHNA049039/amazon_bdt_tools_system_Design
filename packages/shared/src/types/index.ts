import { z } from 'zod';

// ============ Common Types ============

export const DataSourceConfigSchema = z.object({
  type: z.string().min(1),
  location: z.string().min(1),
  format: z.enum(['json', 'avro', 'parquet', 'csv']).optional(),
  options: z.record(z.string()).optional(),
});
export type DataSourceConfig = z.infer<typeof DataSourceConfigSchema>;

export const DataDestinationConfigSchema = z.object({
  type: z.string().min(1),
  location: z.string().min(1),
  format: z.enum(['json', 'avro', 'parquet', 'csv']).optional(),
  options: z.record(z.string()).optional(),
});
export type DataDestinationConfig = z.infer<typeof DataDestinationConfigSchema>;

export const TransformRuleSchema = z.object({
  field: z.string().min(1),
  operation: z.string().min(1),
  params: z.record(z.unknown()).optional(),
});
export type TransformRule = z.infer<typeof TransformRuleSchema>;

// ============ DataNet Types ============

export const RetryPolicySchema = z.object({
  maxRetries: z.number().int().min(0),
  backoffStrategy: z.enum(['fixed', 'exponential', 'linear']),
  baseDelayMs: z.number().int().min(0),
  maxDelayMs: z.number().int().min(0),
  retryableErrors: z.array(z.string()),
});
export type RetryPolicy = z.infer<typeof RetryPolicySchema>;

export const JobDefinitionSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().min(1),
  version: z.number().int().min(1).optional(),
  type: z.enum(['batch', 'streaming', 'transform']),
  source: DataSourceConfigSchema,
  destination: DataDestinationConfigSchema,
  transformationRules: z.array(TransformRuleSchema),
  retryPolicy: RetryPolicySchema,
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
  createdBy: z.string().min(1).optional(),
});
export type JobDefinition = z.infer<typeof JobDefinitionSchema>;

export const CreateJobDefinitionSchema = z.object({
  name: z.string().min(1),
  type: z.enum(['batch', 'streaming', 'transform']),
  source: DataSourceConfigSchema,
  destination: DataDestinationConfigSchema,
  transformationRules: z.array(TransformRuleSchema),
  retryPolicy: RetryPolicySchema,
});
export type CreateJobDefinition = z.infer<typeof CreateJobDefinitionSchema>;

export const ExecutionMetricsSchema = z.object({
  recordsProcessed: z.number().int().min(0),
  recordsFailed: z.number().int().min(0),
  bytesRead: z.number().int().min(0),
  bytesWritten: z.number().int().min(0),
  estimatedCompletionTime: z.string().nullable().optional(),
});
export type ExecutionMetrics = z.infer<typeof ExecutionMetricsSchema>;

export const CheckpointSchema = z.object({
  offset: z.string(),
  partition: z.string().nullable().optional(),
  timestamp: z.string(),
  metadata: z.record(z.string()),
});
export type Checkpoint = z.infer<typeof CheckpointSchema>;

export const ExecutionErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
  stackTrace: z.string().optional(),
});
export type ExecutionError = z.infer<typeof ExecutionErrorSchema>;

export const ExecutionRecordSchema = z.object({
  runId: z.string().uuid(),
  jobId: z.string().uuid(),
  jobVersion: z.number().int().min(1),
  status: z.enum(['pending', 'running', 'succeeded', 'failed', 'retrying']),
  startedAt: z.string(),
  completedAt: z.string().nullable(),
  checkpoint: CheckpointSchema.nullable(),
  metrics: ExecutionMetricsSchema,
  error: ExecutionErrorSchema.nullable(),
  retryCount: z.number().int().min(0),
  correlationId: z.string().uuid().optional(),
});
export type ExecutionRecord = z.infer<typeof ExecutionRecordSchema>;

// ============ DJS Types ============

export const CronTriggerSchema = z.object({
  type: z.literal('cron'),
  expression: z.string().min(1),
  timezone: z.string().min(1),
});
export type CronTrigger = z.infer<typeof CronTriggerSchema>;

export const IntervalTriggerSchema = z.object({
  type: z.literal('interval'),
  intervalMs: z.number().int().positive(),
  startTime: z.string(),
});
export type IntervalTrigger = z.infer<typeof IntervalTriggerSchema>;

export const EventTriggerSchema = z.object({
  type: z.literal('event'),
  eventType: z.string().min(1),
  filter: z.record(z.string()),
});
export type EventTrigger = z.infer<typeof EventTriggerSchema>;

export const TriggerSchema = z.discriminatedUnion('type', [
  CronTriggerSchema,
  IntervalTriggerSchema,
  EventTriggerSchema,
]);
export type Trigger = z.infer<typeof TriggerSchema>;

export const ScheduleSchema = z.object({
  id: z.string().uuid().optional(),
  jobId: z.string().uuid(),
  trigger: TriggerSchema,
  overlapPolicy: z.enum(['skip', 'queue', 'allow_parallel']),
  timeTolerance: z.number().int().min(0).optional(),
  status: z.enum(['active', 'paused', 'disabled']).optional(),
  nextFireTime: z.string().nullable().optional(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});
export type Schedule = z.infer<typeof ScheduleSchema>;

export const TriggerRecordSchema = z.object({
  id: z.string().uuid(),
  scheduleId: z.string().uuid(),
  firedAt: z.string(),
  outcome: z.enum(['executed', 'skipped', 'queued']),
  executionRunId: z.string().uuid().nullable(),
  reason: z.string().nullable(),
});
export type TriggerRecord = z.infer<typeof TriggerRecordSchema>;

// ============ Andes Types ============

export const RetentionPolicySchema = z.object({
  namespaceId: z.string().uuid(),
  retentionDays: z.number().int().positive(),
  action: z.enum(['archive', 'delete']),
  legalHold: z.boolean(),
  appliedAt: z.string().optional(),
  modifiedAt: z.string().optional(),
});
export type RetentionPolicy = z.infer<typeof RetentionPolicySchema>;

export const NamespaceSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().min(1),
  description: z.string(),
  currentSchemaVersion: z.number().int().min(0).optional(),
  retentionPolicy: RetentionPolicySchema.nullable().optional(),
  createdAt: z.string().optional(),
  owner: z.string().min(1),
});
export type Namespace = z.infer<typeof NamespaceSchema>;

export const SchemaVersionSchema = z.object({
  namespaceId: z.string().uuid(),
  version: z.number().int().min(1),
  schema: z.record(z.unknown()),
  compatibilityMode: z.enum(['backward', 'forward', 'full', 'none']),
  createdAt: z.string().optional(),
  createdBy: z.string().min(1),
});
export type SchemaVersion = z.infer<typeof SchemaVersionSchema>;

export const ValidationErrorSchema = z.object({
  field: z.string(),
  constraint: z.string(),
  message: z.string(),
  value: z.unknown(),
});
export type ValidationError = z.infer<typeof ValidationErrorSchema>;

export const DeadLetterEntrySchema = z.object({
  id: z.string().uuid(),
  batchId: z.string().uuid(),
  record: z.record(z.unknown()),
  validationErrors: z.array(ValidationErrorSchema),
  receivedAt: z.string(),
});
export type DeadLetterEntry = z.infer<typeof DeadLetterEntrySchema>;

export const IngestionResultSchema = z.object({
  batchId: z.string().uuid(),
  totalRecords: z.number().int().min(0),
  acceptedRecords: z.number().int().min(0),
  rejectedRecords: z.number().int().min(0),
  deadLetterCount: z.number().int().min(0),
  deduplicatedCount: z.number().int().min(0),
});
export type IngestionResult = z.infer<typeof IngestionResultSchema>;

// ============ DataCentral Types ============

export const AuditEntrySchema = z.object({
  timestamp: z.string(),
  actor: z.string().min(1),
  action: z.string().min(1),
  previousValue: z.record(z.unknown()).nullable(),
  newValue: z.record(z.unknown()).nullable(),
});
export type AuditEntry = z.infer<typeof AuditEntrySchema>;

export const DatasetRegistrationSchema = z.object({
  id: z.string().uuid().optional(),
  namespace: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  owner: z.string().min(1),
  schema: z.record(z.unknown()),
  tags: z.array(z.string()),
  classification: z.enum(['public', 'internal', 'confidential', 'restricted']),
  status: z.enum(['active', 'deprecated']).optional(),
  freshnessIndicator: z.string().optional(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
  auditTrail: z.array(AuditEntrySchema).optional(),
});
export type DatasetRegistration = z.infer<typeof DatasetRegistrationSchema>;

export const SearchQuerySchema = z.object({
  query: z.string(),
  filters: z.object({
    classification: z.array(z.string()).optional(),
    owner: z.array(z.string()).optional(),
    tags: z.array(z.string()).optional(),
    freshnessMinDays: z.number().int().min(0).optional(),
  }).optional(),
  page: z.number().int().min(1).optional(),
  pageSize: z.number().int().min(1).max(100).optional(),
});
export type SearchQuery = z.infer<typeof SearchQuerySchema>;

export const DatasetSummarySchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  description: z.string(),
  owner: z.string(),
  classification: z.string(),
  freshnessIndicator: z.string(),
  relevanceScore: z.number(),
});
export type DatasetSummary = z.infer<typeof DatasetSummarySchema>;

export const SearchResultSchema = z.object({
  datasets: z.array(DatasetSummarySchema),
  totalCount: z.number().int().min(0),
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1),
});
export type SearchResult = z.infer<typeof SearchResultSchema>;

export const LineageNodeSchema = z.object({
  id: z.string().uuid(),
  type: z.enum(['dataset', 'job']),
  name: z.string(),
  metadata: z.record(z.string()),
});
export type LineageNode = z.infer<typeof LineageNodeSchema>;

export const LineageEdgeSchema = z.object({
  source: z.string().uuid(),
  target: z.string().uuid(),
  jobRunId: z.string().uuid().nullable(),
  timestamp: z.string(),
});
export type LineageEdge = z.infer<typeof LineageEdgeSchema>;

export const LineageGraphSchema = z.object({
  datasetId: z.string().uuid(),
  nodes: z.array(LineageNodeSchema),
  edges: z.array(LineageEdgeSchema),
});
export type LineageGraph = z.infer<typeof LineageGraphSchema>;

// ============ EDX Types ============

export const TransferEndpointSchema = z.object({
  type: z.enum(['internal', 'external']),
  system: z.string().min(1),
  location: z.string().min(1),
  credentials: z.string(),
});
export type TransferEndpoint = z.infer<typeof TransferEndpointSchema>;

export const EncryptionConfigSchema = z.object({
  algorithm: z.enum(['AES-256-GCM', 'ChaCha20-Poly1305']),
  keyReference: z.string().min(1),
});
export type EncryptionConfig = z.infer<typeof EncryptionConfigSchema>;

export const TransferMetadataSchema = z.object({
  sizeBytes: z.number().int().min(0),
  durationMs: z.number().int().min(0),
  recordCount: z.number().int().min(0),
  checksum: z.string(),
  chunksTransferred: z.number().int().min(0),
});
export type TransferMetadata = z.infer<typeof TransferMetadataSchema>;

export const TransferRequestSchema = z.object({
  id: z.string().uuid().optional(),
  source: TransferEndpointSchema,
  destination: TransferEndpointSchema,
  format: z.enum(['json', 'avro', 'parquet', 'csv']),
  encryption: EncryptionConfigSchema,
  status: z.enum(['pending', 'in_progress', 'completed', 'failed', 'paused']).optional(),
  resumable: z.boolean().optional(),
  lastConfirmedChunk: z.number().int().nullable().optional(),
  checksum: z.string().nullable().optional(),
  metadata: TransferMetadataSchema.nullable().optional(),
  createdAt: z.string().optional(),
  createdBy: z.string().min(1).optional(),
  correlationId: z.string().uuid().optional(),
});
export type TransferRequest = z.infer<typeof TransferRequestSchema>;

export const DataScopeSchema = z.object({
  namespaces: z.array(z.string()),
  datasets: z.array(z.string()),
  classifications: z.array(z.string()),
});
export type DataScope = z.infer<typeof DataScopeSchema>;

export const TimeWindowSchema = z.object({
  start: z.string(),
  end: z.string(),
});
export type TimeWindow = z.infer<typeof TimeWindowSchema>;

export const AccessPolicySchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().min(1),
  principals: z.array(z.string().min(1)),
  operations: z.array(z.enum(['read', 'write', 'transfer'])),
  dataScope: DataScopeSchema,
  timeWindow: TimeWindowSchema.nullable().optional(),
  status: z.enum(['active', 'expired', 'revoked']).optional(),
  createdAt: z.string().optional(),
  expiresAt: z.string().nullable().optional(),
});
export type AccessPolicy = z.infer<typeof AccessPolicySchema>;

export const AuditLogEntrySchema = z.object({
  id: z.string().uuid().optional(),
  timestamp: z.string(),
  correlationId: z.string().uuid(),
  actor: z.string().min(1),
  action: z.string().min(1),
  source: z.string(),
  destination: z.string(),
  outcome: z.enum(['success', 'failure', 'denied']),
  details: z.record(z.unknown()),
  integrityHash: z.string(),
});
export type AuditLogEntry = z.infer<typeof AuditLogEntrySchema>;

export const ComplianceReportSchema = z.object({
  reportId: z.string().uuid(),
  generatedAt: z.string(),
  period: z.object({ start: z.string(), end: z.string() }),
  byPolicy: z.array(z.object({
    policyId: z.string(),
    policyName: z.string(),
    transferCount: z.number().int().min(0),
    deniedCount: z.number().int().min(0),
  })),
  byDataset: z.array(z.object({
    datasetId: z.string(),
    datasetName: z.string(),
    transferCount: z.number().int().min(0),
  })),
  totalTransfers: z.number().int().min(0),
  totalDenied: z.number().int().min(0),
  totalFailed: z.number().int().min(0),
});
export type ComplianceReport = z.infer<typeof ComplianceReportSchema>;

// ============ Auth Types ============

export const PermissionSchema = z.object({
  resource: z.string().min(1),
  actions: z.array(z.string().min(1)),
});
export type Permission = z.infer<typeof PermissionSchema>;

export const AuthTokenSchema = z.object({
  tokenId: z.string().uuid(),
  subject: z.string().min(1),
  roles: z.array(z.string()),
  permissions: z.array(PermissionSchema),
  issuedAt: z.string(),
  expiresAt: z.string(),
  revoked: z.boolean(),
});
export type AuthToken = z.infer<typeof AuthTokenSchema>;

export const RoleDefinitionSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().min(1),
  permissions: z.array(PermissionSchema),
  updatedAt: z.string().optional(),
});
export type RoleDefinition = z.infer<typeof RoleDefinitionSchema>;

// ============ Event Bus Types ============

export const PlatformEventSchema = z.object({
  eventId: z.string().uuid(),
  eventType: z.string().min(1),
  source: z.string().min(1),
  timestamp: z.string(),
  correlationId: z.string().uuid(),
  payload: z.record(z.unknown()),
});
export type PlatformEvent = z.infer<typeof PlatformEventSchema>;

// ============ Error Types ============

export const ErrorDetailSchema = z.object({
  field: z.string(),
  constraint: z.string(),
  message: z.string(),
});
export type ErrorDetail = z.infer<typeof ErrorDetailSchema>;

export const ErrorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.array(ErrorDetailSchema),
    correlationId: z.string(),
    timestamp: z.string(),
  }),
});
export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;

// ============ Schema Registry Types ============

export const SchemaRegistryEntrySchema = z.object({
  schemaId: z.string().uuid(),
  namespace: z.string(),
  version: z.number().int().min(1),
  format: z.enum(['json-schema', 'avro']),
  definition: z.record(z.unknown()),
  compatibility: z.enum(['backward', 'forward', 'full', 'none']),
  registeredAt: z.string(),
});
export type SchemaRegistryEntry = z.infer<typeof SchemaRegistryEntrySchema>;
