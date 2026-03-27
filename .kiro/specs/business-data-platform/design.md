# Business Data Platform - Design

## Overview

The Business Data Platform is a modular, service-oriented system composed of five core services that together provide end-to-end data lifecycle management: job processing, scheduling, storage, cataloging, and data exchange. The platform is designed for enterprise data teams who need to build, schedule, store, discover, and securely share data across organizational boundaries.

### Core Services

| Service | Responsibility |
|---------|---------------|
| **DataNet** | Job definition, execution, monitoring, retry, and recovery |
| **DJS** (Data Job Scheduler) | Cron/interval/event-based scheduling with overlap management |
| **Andes** | Schema-enforced storage, retention policies, ingestion and validation |
| **DataCentral** | Metadata catalog, discovery/search, lineage tracking |
| **EDX** (Enterprise Data Exchange) | Secure data transfer, access policies, audit and compliance |

### Design Principles

- **Loose coupling**: Services communicate via well-defined APIs and asynchronous events
- **Schema-first**: All data exchange uses schema-validated serialization (JSON/Avro)
- **Audit-by-default**: Every mutation is logged with actor, timestamp, and correlation ID
- **Deny-by-default security**: RBAC with token-based auth across all services
- **Idempotent operations**: All write operations are designed to be safely retried

## Architecture

### High-Level System Architecture

```mermaid
graph TB
    subgraph "API Gateway"
        GW[Gateway / Auth]
    end

    subgraph "Core Services"
        DN[DataNet<br/>Job Engine]
        DJS[DJS<br/>Scheduler]
        AN[Andes<br/>Storage]
        DC[DataCentral<br/>Catalog]
        EDX[EDX<br/>Exchange]
    end

    subgraph "Shared Infrastructure"
        MQ[Message Bus<br/>Event Queue]
        SR[Schema Registry]
        AUTH[Auth Service<br/>Token + RBAC]
        OBS[Observability<br/>Metrics + Logs + Traces]
    end

    subgraph "Data Stores"
        PG[(PostgreSQL<br/>Metadata)]
        S3[(Object Store<br/>Data Lake)]
        ES[(Elasticsearch<br/>Search Index)]
        TS[(TimescaleDB<br/>Metrics)]
    end

    GW --> DN
    GW --> DJS
    GW --> AN
    GW --> DC
    GW --> EDX

    DN <--> MQ
    DJS --> MQ
    AN <--> MQ
    DC <--> MQ
    EDX <--> MQ

    DN --> SR
    AN --> SR
    EDX --> SR

    DN --> PG
    DJS --> PG
    AN --> S3
    AN --> PG
    DC --> PG
    DC --> ES
    EDX --> PG

    DN --> AUTH
    DJS --> AUTH
    AN --> AUTH
    DC --> AUTH
    EDX --> AUTH

    DN --> OBS
    DJS --> OBS
    AN --> OBS
    DC --> OBS
    EDX --> OBS
```

### Service Interaction Flow

```mermaid
sequenceDiagram
    participant DJS as DJS (Scheduler)
    participant DN as DataNet (Jobs)
    participant AN as Andes (Storage)
    participant DC as DataCentral (Catalog)
    participant EDX as EDX (Exchange)
    participant MQ as Message Bus

    DJS->>MQ: job.trigger event
    MQ->>DN: consume trigger
    DN->>AN: allocate storage namespace
    DN->>EDX: request input data transfer
    EDX-->>DN: transfer complete
    DN->>AN: write output data (schema-validated)
    DN->>MQ: job.completed event
    MQ->>DC: update catalog + lineage
    MQ->>EDX: trigger downstream transfers
```

### Communication Patterns

- **Synchronous (REST/gRPC)**: Service-to-service calls for queries, validation, and real-time operations
- **Asynchronous (Event Bus)**: Job lifecycle events, catalog updates, transfer notifications, alert triggers
- **Event Types**: `job.submitted`, `job.completed`, `job.failed`, `schedule.triggered`, `transfer.completed`, `schema.updated`, `dataset.registered`, `dataset.deprecated`

## Components and Interfaces

### 1. DataNet - Job Engine

#### API Endpoints

```
POST   /api/v1/jobs                    # Create job definition
GET    /api/v1/jobs/{jobId}             # Get job definition
PUT    /api/v1/jobs/{jobId}             # Update job definition (creates new version)
GET    /api/v1/jobs/{jobId}/versions    # List job versions
POST   /api/v1/jobs/{jobId}/execute     # Submit job for execution
GET    /api/v1/executions/{runId}       # Get execution status
GET    /api/v1/executions/{runId}/logs  # Get execution logs
POST   /api/v1/executions/{runId}/retry # Manually retry a failed execution
```

#### Core Interfaces

```typescript
interface JobDefinition {
  id: string;
  name: string;
  version: number;
  type: "batch" | "streaming" | "transform";
  source: DataSourceConfig;
  destination: DataDestinationConfig;
  transformationRules: TransformRule[];
  retryPolicy: RetryPolicy;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

interface RetryPolicy {
  maxRetries: number;
  backoffStrategy: "fixed" | "exponential" | "linear";
  baseDelayMs: number;
  maxDelayMs: number;
  retryableErrors: string[];
}

interface ExecutionRecord {
  runId: string;
  jobId: string;
  jobVersion: number;
  status: "pending" | "running" | "succeeded" | "failed" | "retrying";
  startedAt: string;
  completedAt: string | null;
  checkpoint: Checkpoint | null;
  metrics: ExecutionMetrics;
  error: ExecutionError | null;
  retryCount: number;
}

interface ExecutionMetrics {
  recordsProcessed: number;
  recordsFailed: number;
  bytesRead: number;
  bytesWritten: number;
  estimatedCompletionTime: string | null;
}

interface Checkpoint {
  offset: string;
  partition: string | null;
  timestamp: string;
  metadata: Record<string, string>;
}
```

### 2. DJS - Data Job Scheduler

#### API Endpoints

```
POST   /api/v1/schedules                  # Create schedule
GET    /api/v1/schedules/{scheduleId}      # Get schedule
PUT    /api/v1/schedules/{scheduleId}      # Update schedule
DELETE /api/v1/schedules/{scheduleId}      # Delete schedule
POST   /api/v1/schedules/{scheduleId}/pause   # Pause schedule
POST   /api/v1/schedules/{scheduleId}/resume  # Resume schedule
GET    /api/v1/schedules/{scheduleId}/history  # Get trigger history
```

#### Core Interfaces

```typescript
interface Schedule {
  id: string;
  jobId: string;
  trigger: CronTrigger | IntervalTrigger | EventTrigger;
  overlapPolicy: "skip" | "queue" | "allow_parallel";
  timeTolerance: number; // milliseconds
  status: "active" | "paused" | "disabled";
  nextFireTime: string | null;
  createdAt: string;
  updatedAt: string;
}

interface CronTrigger {
  type: "cron";
  expression: string;
  timezone: string;
}

interface IntervalTrigger {
  type: "interval";
  intervalMs: number;
  startTime: string;
}

interface EventTrigger {
  type: "event";
  eventType: string;
  filter: Record<string, string>;
}

interface TriggerRecord {
  id: string;
  scheduleId: string;
  firedAt: string;
  outcome: "executed" | "skipped" | "queued";
  executionRunId: string | null;
  reason: string | null;
}
```

### 3. Andes - Storage Layer

#### API Endpoints

```
POST   /api/v1/namespaces                          # Create namespace
GET    /api/v1/namespaces/{nsId}                    # Get namespace
POST   /api/v1/namespaces/{nsId}/schemas            # Register schema
GET    /api/v1/namespaces/{nsId}/schemas/{version}  # Get schema version
POST   /api/v1/namespaces/{nsId}/data               # Ingest data (batch)
POST   /api/v1/namespaces/{nsId}/stream             # Ingest data (streaming)
GET    /api/v1/namespaces/{nsId}/data                # Read data
PUT    /api/v1/namespaces/{nsId}/retention           # Set retention policy
GET    /api/v1/namespaces/{nsId}/dlq                 # Read dead-letter queue
```

#### Core Interfaces

```typescript
interface Namespace {
  id: string;
  name: string;
  description: string;
  currentSchemaVersion: number;
  retentionPolicy: RetentionPolicy | null;
  createdAt: string;
  owner: string;
}

interface SchemaVersion {
  namespaceId: string;
  version: number;
  schema: object; // JSON Schema or Avro schema
  compatibilityMode: "backward" | "forward" | "full" | "none";
  createdAt: string;
  createdBy: string;
}

interface RetentionPolicy {
  namespaceId: string;
  retentionDays: number;
  action: "archive" | "delete";
  legalHold: boolean;
  appliedAt: string;
  modifiedAt: string;
}

interface IngestionResult {
  batchId: string;
  totalRecords: number;
  acceptedRecords: number;
  rejectedRecords: number;
  deadLetterCount: number;
  deduplicatedCount: number;
}

interface DeadLetterEntry {
  id: string;
  batchId: string;
  record: object;
  validationErrors: ValidationError[];
  receivedAt: string;
}

interface ValidationError {
  field: string;
  constraint: string;
  message: string;
  value: unknown;
}
```

### 4. DataCentral - Catalog Service

#### API Endpoints

```
POST   /api/v1/datasets                       # Register dataset
GET    /api/v1/datasets/{datasetId}            # Get dataset details
PUT    /api/v1/datasets/{datasetId}            # Update dataset metadata
POST   /api/v1/datasets/{datasetId}/deprecate  # Deprecate dataset
GET    /api/v1/search                          # Search datasets
GET    /api/v1/lineage/{datasetId}             # Get lineage graph
GET    /api/v1/lineage/{datasetId}/upstream    # Get upstream lineage
GET    /api/v1/lineage/{datasetId}/downstream  # Get downstream lineage
```

#### Core Interfaces

```typescript
interface DatasetRegistration {
  id: string;
  namespace: string;
  name: string;
  description: string;
  owner: string;
  schema: object;
  tags: string[];
  classification: "public" | "internal" | "confidential" | "restricted";
  status: "active" | "deprecated";
  freshnessIndicator: string;
  createdAt: string;
  updatedAt: string;
  auditTrail: AuditEntry[];
}

interface AuditEntry {
  timestamp: string;
  actor: string;
  action: string;
  previousValue: object | null;
  newValue: object | null;
}

interface SearchQuery {
  query: string;
  filters: {
    classification?: string[];
    owner?: string[];
    tags?: string[];
    freshnessMinDays?: number;
  };
  page: number;
  pageSize: number;
}

interface SearchResult {
  datasets: DatasetSummary[];
  totalCount: number;
  page: number;
  pageSize: number;
}

interface DatasetSummary {
  id: string;
  name: string;
  description: string;
  owner: string;
  classification: string;
  freshnessIndicator: string;
  relevanceScore: number;
}

interface LineageGraph {
  datasetId: string;
  nodes: LineageNode[];
  edges: LineageEdge[];
}

interface LineageNode {
  id: string;
  type: "dataset" | "job";
  name: string;
  metadata: Record<string, string>;
}

interface LineageEdge {
  source: string;
  target: string;
  jobRunId: string | null;
  timestamp: string;
}
```

### 5. EDX - Enterprise Data Exchange

#### API Endpoints

```
POST   /api/v1/transfers                       # Initiate transfer
GET    /api/v1/transfers/{transferId}           # Get transfer status
POST   /api/v1/transfers/{transferId}/resume    # Resume failed transfer
GET    /api/v1/transfers/{transferId}/audit     # Get transfer audit log
POST   /api/v1/policies                        # Create access policy
GET    /api/v1/policies/{policyId}              # Get policy
PUT    /api/v1/policies/{policyId}              # Update policy
DELETE /api/v1/policies/{policyId}              # Delete policy
GET    /api/v1/audit                            # Query audit logs
POST   /api/v1/audit/export                     # Export audit logs
POST   /api/v1/compliance/report                # Generate compliance report
```

#### Core Interfaces

```typescript
interface TransferRequest {
  id: string;
  source: TransferEndpoint;
  destination: TransferEndpoint;
  format: "json" | "avro" | "parquet" | "csv";
  encryption: EncryptionConfig;
  status: "pending" | "in_progress" | "completed" | "failed" | "paused";
  resumable: boolean;
  lastConfirmedChunk: number | null;
  checksum: string | null;
  metadata: TransferMetadata | null;
  createdAt: string;
  createdBy: string;
}

interface TransferEndpoint {
  type: "internal" | "external";
  system: string;
  location: string;
  credentials: string; // reference to secret store
}

interface EncryptionConfig {
  algorithm: "AES-256-GCM" | "ChaCha20-Poly1305";
  keyReference: string;
}

interface TransferMetadata {
  sizeBytes: number;
  durationMs: number;
  recordCount: number;
  checksum: string;
  chunksTransferred: number;
}

interface AccessPolicy {
  id: string;
  name: string;
  principals: string[];
  operations: ("read" | "write" | "transfer")[];
  dataScope: DataScope;
  timeWindow: TimeWindow | null;
  status: "active" | "expired" | "revoked";
  createdAt: string;
  expiresAt: string | null;
}

interface DataScope {
  namespaces: string[];
  datasets: string[];
  classifications: string[];
}

interface TimeWindow {
  start: string;
  end: string;
}

interface AuditLogEntry {
  id: string;
  timestamp: string;
  correlationId: string;
  actor: string;
  action: string;
  source: string;
  destination: string;
  outcome: "success" | "failure" | "denied";
  details: Record<string, unknown>;
  integrityHash: string;
}

interface ComplianceReport {
  reportId: string;
  generatedAt: string;
  period: { start: string; end: string };
  byPolicy: PolicySummary[];
  byDataset: DatasetSummary[];
  totalTransfers: number;
  totalDenied: number;
  totalFailed: number;
}
```


### 6. Shared Infrastructure Components

#### Auth Service

```typescript
interface AuthToken {
  tokenId: string;
  subject: string; // user or service ID
  roles: string[];
  permissions: Permission[];
  issuedAt: string;
  expiresAt: string;
  revoked: boolean;
}

interface Permission {
  resource: string;  // e.g., "datasets:*", "jobs:job-123"
  actions: string[]; // e.g., ["read", "write", "execute"]
}

interface RoleDefinition {
  id: string;
  name: string;
  permissions: Permission[];
  updatedAt: string;
}
```

#### Schema Registry

```typescript
interface SchemaRegistryEntry {
  schemaId: string;
  namespace: string;
  version: number;
  format: "json-schema" | "avro";
  definition: object;
  compatibility: "backward" | "forward" | "full" | "none";
  registeredAt: string;
}
```

#### Event Bus Messages

```typescript
interface PlatformEvent {
  eventId: string;
  eventType: string;
  source: string;
  timestamp: string;
  correlationId: string;
  payload: Record<string, unknown>;
}

// Event types:
// job.submitted, job.completed, job.failed, job.retrying
// schedule.triggered, schedule.paused, schedule.resumed
// transfer.initiated, transfer.completed, transfer.failed
// schema.registered, schema.updated
// dataset.registered, dataset.deprecated, dataset.updated
// namespace.created
// policy.created, policy.expired, policy.violated
```

## Data Models

### Entity Relationship Diagram

```mermaid
erDiagram
    JOB_DEFINITION ||--o{ JOB_VERSION : "has versions"
    JOB_DEFINITION ||--o{ EXECUTION_RECORD : "has executions"
    JOB_DEFINITION ||--o{ SCHEDULE : "scheduled by"
    EXECUTION_RECORD ||--o| CHECKPOINT : "has checkpoint"
    SCHEDULE ||--o{ TRIGGER_RECORD : "has triggers"

    NAMESPACE ||--o{ SCHEMA_VERSION : "has schemas"
    NAMESPACE ||--o| RETENTION_POLICY : "has policy"
    NAMESPACE ||--o{ DATA_RECORD : "contains"
    NAMESPACE ||--o{ DEAD_LETTER_ENTRY : "has DLQ"

    DATASET_REGISTRATION ||--o{ AUDIT_ENTRY : "has audit trail"
    DATASET_REGISTRATION ||--o{ LINEAGE_EDGE : "has lineage"
    LINEAGE_NODE ||--o{ LINEAGE_EDGE : "connected by"

    TRANSFER_REQUEST ||--o| TRANSFER_METADATA : "has metadata"
    ACCESS_POLICY ||--o{ TRANSFER_REQUEST : "governs"
    TRANSFER_REQUEST ||--o{ AUDIT_LOG_ENTRY : "audited by"

    AUTH_TOKEN }o--|| ROLE_DEFINITION : "has roles"
```

### Database Schema (PostgreSQL)

#### DataNet Tables

```sql
CREATE TABLE job_definitions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    current_version INT NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by VARCHAR(255) NOT NULL
);

CREATE TABLE job_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id UUID NOT NULL REFERENCES job_definitions(id),
    version INT NOT NULL,
    type VARCHAR(50) NOT NULL CHECK (type IN ('batch', 'streaming', 'transform')),
    source_config JSONB NOT NULL,
    destination_config JSONB NOT NULL,
    transformation_rules JSONB NOT NULL,
    retry_policy JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(job_id, version)
);

CREATE TABLE execution_records (
    run_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id UUID NOT NULL REFERENCES job_definitions(id),
    job_version INT NOT NULL,
    status VARCHAR(20) NOT NULL CHECK (status IN ('pending', 'running', 'succeeded', 'failed', 'retrying')),
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    checkpoint JSONB,
    metrics JSONB NOT NULL DEFAULT '{}',
    error JSONB,
    retry_count INT NOT NULL DEFAULT 0,
    correlation_id UUID NOT NULL
);
```

#### DJS Tables

```sql
CREATE TABLE schedules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id UUID NOT NULL REFERENCES job_definitions(id),
    trigger_type VARCHAR(20) NOT NULL CHECK (trigger_type IN ('cron', 'interval', 'event')),
    trigger_config JSONB NOT NULL,
    overlap_policy VARCHAR(20) NOT NULL DEFAULT 'skip' CHECK (overlap_policy IN ('skip', 'queue', 'allow_parallel')),
    time_tolerance_ms INT NOT NULL DEFAULT 5000,
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'disabled')),
    next_fire_time TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE trigger_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    schedule_id UUID NOT NULL REFERENCES schedules(id),
    fired_at TIMESTAMPTZ NOT NULL,
    outcome VARCHAR(20) NOT NULL CHECK (outcome IN ('executed', 'skipped', 'queued')),
    execution_run_id UUID REFERENCES execution_records(run_id),
    reason TEXT
);
```

#### Andes Tables

```sql
CREATE TABLE namespaces (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL UNIQUE,
    description TEXT,
    current_schema_version INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    owner VARCHAR(255) NOT NULL
);

CREATE TABLE schema_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    namespace_id UUID NOT NULL REFERENCES namespaces(id),
    version INT NOT NULL,
    schema_definition JSONB NOT NULL,
    compatibility_mode VARCHAR(20) NOT NULL DEFAULT 'backward',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by VARCHAR(255) NOT NULL,
    UNIQUE(namespace_id, version)
);

CREATE TABLE retention_policies (
    namespace_id UUID PRIMARY KEY REFERENCES namespaces(id),
    retention_days INT NOT NULL,
    action VARCHAR(20) NOT NULL CHECK (action IN ('archive', 'delete')),
    legal_hold BOOLEAN NOT NULL DEFAULT FALSE,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    modified_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE dead_letter_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    namespace_id UUID NOT NULL REFERENCES namespaces(id),
    batch_id UUID NOT NULL,
    record_data JSONB NOT NULL,
    validation_errors JSONB NOT NULL,
    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

#### DataCentral Tables

```sql
CREATE TABLE dataset_registrations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    namespace VARCHAR(255) NOT NULL,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    owner VARCHAR(255) NOT NULL,
    schema_ref JSONB,
    tags TEXT[] NOT NULL DEFAULT '{}',
    classification VARCHAR(20) NOT NULL CHECK (classification IN ('public', 'internal', 'confidential', 'restricted')),
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'deprecated')),
    freshness_indicator TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(namespace, name)
);

CREATE TABLE dataset_audit_trail (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    dataset_id UUID NOT NULL REFERENCES dataset_registrations(id),
    actor VARCHAR(255) NOT NULL,
    action VARCHAR(100) NOT NULL,
    previous_value JSONB,
    new_value JSONB,
    timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE lineage_nodes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    type VARCHAR(20) NOT NULL CHECK (type IN ('dataset', 'job')),
    name VARCHAR(255) NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'
);

CREATE TABLE lineage_edges (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_node_id UUID NOT NULL REFERENCES lineage_nodes(id),
    target_node_id UUID NOT NULL REFERENCES lineage_nodes(id),
    job_run_id UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

#### EDX Tables

```sql
CREATE TABLE transfer_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_config JSONB NOT NULL,
    destination_config JSONB NOT NULL,
    format VARCHAR(20) NOT NULL CHECK (format IN ('json', 'avro', 'parquet', 'csv')),
    encryption_config JSONB NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed', 'failed', 'paused')),
    resumable BOOLEAN NOT NULL DEFAULT TRUE,
    last_confirmed_chunk INT,
    checksum VARCHAR(128),
    metadata JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by VARCHAR(255) NOT NULL,
    correlation_id UUID NOT NULL
);

CREATE TABLE access_policies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    principals TEXT[] NOT NULL,
    operations TEXT[] NOT NULL,
    data_scope JSONB NOT NULL,
    time_window JSONB,
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'revoked')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ
);

CREATE TABLE audit_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    correlation_id UUID NOT NULL,
    actor VARCHAR(255) NOT NULL,
    action VARCHAR(100) NOT NULL,
    source VARCHAR(255),
    destination VARCHAR(255),
    outcome VARCHAR(20) NOT NULL CHECK (outcome IN ('success', 'failure', 'denied')),
    details JSONB NOT NULL DEFAULT '{}',
    integrity_hash VARCHAR(128) NOT NULL
);
CREATE INDEX idx_audit_log_timestamp ON audit_log(timestamp);
CREATE INDEX idx_audit_log_actor ON audit_log(actor);
CREATE INDEX idx_audit_log_action ON audit_log(action);
CREATE INDEX idx_audit_log_correlation ON audit_log(correlation_id);
```

#### Auth Tables

```sql
CREATE TABLE roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL UNIQUE,
    permissions JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE tokens (
    token_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subject VARCHAR(255) NOT NULL,
    roles TEXT[] NOT NULL,
    issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    revoked BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX idx_tokens_subject ON tokens(subject);
CREATE INDEX idx_tokens_expires ON tokens(expires_at);
```


## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Job definition validation

*For any* job definition input, the system should accept it if and only if it contains a valid name (non-empty string), a valid type ("batch", "streaming", or "transform"), a well-formed source config, a well-formed destination config, and valid transformation rules. Invalid inputs should be rejected with descriptive errors.

**Validates: Requirements 1.1**

### Property 2: Entity persistence round-trip

*For any* entity (job definition, dataset registration, access policy, or schedule) that is successfully created, retrieving it by its assigned identifier should return an object equivalent to the original input, augmented with system-generated fields (id, timestamps, version).

**Validates: Requirements 1.3, 9.1, 13.1**

### Property 3: Version history preservation

*For any* versioned entity (job definition or schema), after N updates, exactly N+1 versions should exist (including the original), each retrievable by version number, and the current version number should equal N+1.

**Validates: Requirements 1.4, 6.3**

### Property 4: Execution record completeness on terminal states

*For any* job execution or data transfer that reaches a terminal state (succeeded, failed, completed), the record should contain non-null values for all required metadata fields: status, start time, completion time, duration, and output metrics (for executions) or size/checksum (for transfers).

**Validates: Requirements 2.3, 2.4, 12.3**

### Property 5: Execution submission produces unique run ID

*For any* valid job definition submitted for execution, the system should create an execution record with a unique run ID that does not collide with any previously issued run ID.

**Validates: Requirements 2.1**

### Property 6: Retry policy adherence

*For any* job with a retry policy specifying maxRetries=N and a retryable error, the system should retry exactly up to N times. After N failed retries, the execution status should be "failed" and retryCount should equal N.

**Validates: Requirements 3.1, 3.3**

### Property 7: Checkpoint-based retry resumption

*For any* failed job execution that has a checkpoint, retrying should produce a new execution whose starting offset matches the checkpoint offset of the failed execution, not the beginning of the data source.

**Validates: Requirements 3.2**

### Property 8: Schedule trigger type acceptance

*For any* valid cron expression, fixed interval configuration, or event-based trigger definition, the system should accept it as a valid schedule trigger. For any malformed cron expression or negative interval, the system should reject it.

**Validates: Requirements 4.1**

### Property 9: Schedule pause preserves configuration

*For any* schedule, pausing it should change its status to "paused" while preserving all other fields (trigger config, overlap policy, job reference) unchanged. Resuming should compute a next fire time that is strictly in the future.

**Validates: Requirements 4.3, 4.4**

### Property 10: Overlap policy enforcement

*For any* schedule with a configured overlap policy, when a trigger fires while a previous execution is running: if policy is "skip", the trigger record outcome should be "skipped"; if "queue", the outcome should be "queued"; if "allow_parallel", a new concurrent execution should be started. In all cases, the outcome must match the configured policy.

**Validates: Requirements 5.1, 5.2, 5.3, 5.4**

### Property 11: Schema validation on write

*For any* data record and target namespace with a registered schema, writing a record that conforms to the schema should succeed, and writing a record that violates the schema should be rejected. Rejected records should appear in the dead-letter queue with validation error details.

**Validates: Requirements 6.1, 8.1, 8.2**

### Property 12: Schema backward compatibility enforcement

*For any* pair of schema versions (old, new) where the new schema removes a required field or changes a field type incompatibly, the system should reject the evolution unless force-override is specified. Compatible changes (adding optional fields, widening types) should be accepted.

**Validates: Requirements 6.2**

### Property 13: Schema-versioned read consistency

*For any* data written under schema version V, reading it back with schema version V should return data equivalent to what was written. This is a round-trip property for the storage layer.

**Validates: Requirements 6.4**

### Property 14: Retention policy respects legal hold

*For any* namespace with a legal hold flag set to true, no data should be archived or deleted by the retention processor, regardless of the configured retention period or action.

**Validates: Requirements 7.4**

### Property 15: Retention action matches policy

*For any* data that has exceeded its retention period in a namespace without legal hold, the action taken (archive or delete) should match the policy's configured action.

**Validates: Requirements 7.2, 7.3**

### Property 16: Batch ingestion count invariant

*For any* batch ingestion of N records, the reported acceptedRecords + rejectedRecords should equal N (totalRecords). The deadLetterCount should equal rejectedRecords.

**Validates: Requirements 8.3**

### Property 17: Streaming deduplication

*For any* set of records ingested from a streaming source where some records share the same deduplication key, the stored records should contain no duplicates — each unique key appears at most once.

**Validates: Requirements 8.4**

### Property 18: Dataset identifier uniqueness

*For any* two dataset registrations with the same namespace and name, the second registration should be rejected. Registrations with different namespace-name combinations should both succeed.

**Validates: Requirements 9.2**

### Property 19: Metadata update audit trail

*For any* dataset metadata update, the system should append an audit entry containing the actor identity, timestamp, previous value, and new value. The number of audit entries for a dataset should equal the number of updates performed.

**Validates: Requirements 9.3**

### Property 20: Dataset deprecation status

*For any* dataset that is deprecated, its status field should be "deprecated" and it should still be retrievable (not deleted) from the catalog.

**Validates: Requirements 9.4**

### Property 21: Search result relevance and filtering

*For any* catalog search query with optional filters, all returned datasets should match the query string in at least one of: name, description, tags, schema fields, or owner. If filters are applied (classification, owner, tags, freshness), every result should satisfy all active filter criteria.

**Validates: Requirements 10.1, 10.2, 10.3**

### Property 22: Lineage graph recording

*For any* job execution that reads from dataset A and writes to dataset B, a lineage edge should exist from A (through the job node) to B. Querying lineage for B should include A in upstream results, and querying lineage for A should include B in downstream results.

**Validates: Requirements 11.1, 11.2**

### Property 23: Downstream impact identification

*For any* dataset with downstream dependents in the lineage graph, when its schema changes, the system should identify all transitive downstream dataset owners. The set of identified owners should be a superset of the direct downstream owners.

**Validates: Requirements 11.3**

### Property 24: Lineage graph is a valid DAG

*For any* lineage graph returned by the system, it should be a valid directed acyclic graph — no node should be reachable from itself by following directed edges.

**Validates: Requirements 11.4**

### Property 25: Transfer integrity verification

*For any* data transferred from source to destination, the checksum computed at the destination should match the checksum computed at the source. If they differ, the transfer should be marked as failed.

**Validates: Requirements 12.2**

### Property 26: Resumable transfer continuation

*For any* failed transfer with lastConfirmedChunk = C, resuming the transfer should start from chunk C+1, not from chunk 0.

**Validates: Requirements 12.4**

### Property 27: Access policy evaluation with deny-by-default

*For any* data transfer request and set of applicable access policies: if any policy denies the operation, or if no policy explicitly allows it, the transfer should be denied. A transfer is allowed only when at least one active, non-expired policy grants permission and no policy denies it.

**Validates: Requirements 13.2, 13.4**

### Property 28: Expired policy blocks access

*For any* access policy that has passed its expiresAt timestamp, its status should be "expired" and any transfer request that relied solely on this policy should be denied.

**Validates: Requirements 13.3**

### Property 29: Audit log completeness

*For any* data exchange operation (transfer, policy evaluation, access check), an audit log entry should exist containing non-null values for: timestamp, actor, action, source, destination, and outcome. The entry should be immutable (subsequent operations should not modify it).

**Validates: Requirements 14.1**

### Property 30: Audit query filtering

*For any* audit query with filters (time range, actor, action type, outcome), all returned entries should satisfy every specified filter criterion. No entry outside the filter criteria should be returned.

**Validates: Requirements 14.2**

### Property 31: Audit export integrity

*For any* exported audit log, the output should be valid JSON, and the integrity hash of each entry should be verifiable against the entry's content. Re-computing the hash from the entry data should produce the same hash.

**Validates: Requirements 14.3**

### Property 32: Compliance report aggregation correctness

*For any* compliance report over a time period, the totalTransfers count should equal the sum of transfers across all policies in the byPolicy breakdown. The totalDenied count should equal the count of entries with outcome "denied".

**Validates: Requirements 14.4**

### Property 33: Serialization round-trip

*For any* valid platform data object, serializing it to the canonical format (JSON/Avro) with a schema reference and then deserializing it should produce an object equivalent to the original. Malformed payloads should be rejected during deserialization with a validation error.

**Validates: Requirements 16.1, 16.2**

### Property 34: Schema version compatibility transformation

*For any* pair of compatible schema versions (producer V1, consumer V2), deserializing data serialized under V1 using V2's schema should succeed with appropriate transformations applied. For incompatible versions, deserialization should fail with a clear error message.

**Validates: Requirements 16.3**

### Property 35: Token issuance contains required claims

*For any* successful authentication, the issued token should contain non-null values for: subject (identity), roles, permissions, issuedAt, and expiresAt. The expiresAt should be strictly after issuedAt.

**Validates: Requirements 17.1**

### Property 36: Token-based authorization enforcement

*For any* API request with a token, the system should allow the request if and only if the token is not expired, not revoked, and the token's permissions include the requested resource and action. Expired or revoked tokens should always result in rejection.

**Validates: Requirements 17.2, 17.4**

### Property 37: Structured log correlation

*For any* operation performed in the system, the emitted structured log entry should contain a non-empty correlation ID. All log entries for operations within the same request chain should share the same correlation ID.

**Validates: Requirements 18.2**

### Property 38: Cross-service catalog synchronization

*For any* completed DataNet job with an output dataset, the DataCentral catalog should contain a registration for that dataset with correct metadata. For any created Andes namespace, a corresponding catalog entry should be discoverable.

**Validates: Requirements 15.1, 15.2**

### Property 39: Cross-service event triggering

*For any* completed EDX transfer with configured downstream jobs, those DataNet jobs should be submitted for execution. The execution records should reference the transfer as the trigger source.

**Validates: Requirements 15.3**

## Error Handling

### Error Classification

Errors are classified into categories that determine retry behavior and user-facing responses:

| Category | HTTP Status | Retryable | Examples |
|----------|-------------|-----------|----------|
| Validation | 400 | No | Invalid schema, malformed input, constraint violation |
| Authentication | 401 | No | Missing/invalid token, expired credentials |
| Authorization | 403 | No | Insufficient permissions, policy denial |
| Not Found | 404 | No | Unknown job ID, missing dataset |
| Conflict | 409 | No | Duplicate registration, version conflict |
| Rate Limited | 429 | Yes | Throttled requests |
| Internal | 500 | Yes | Database timeout, service unavailable |
| Dependency | 502/503 | Yes | Downstream service failure, message bus unavailable |

### Error Response Format

All services use a consistent error response format:

```typescript
interface ErrorResponse {
  error: {
    code: string;           // machine-readable error code, e.g., "SCHEMA_VALIDATION_FAILED"
    message: string;        // human-readable description
    details: ErrorDetail[]; // field-level errors for validation failures
    correlationId: string;  // for distributed tracing
    timestamp: string;
  };
}

interface ErrorDetail {
  field: string;
  constraint: string;
  message: string;
}
```

### Service-Specific Error Handling

**DataNet**: Failed executions capture full error context (stack trace, checkpoint, metrics at failure point). Retryable errors trigger the configured retry policy. Non-retryable errors immediately mark the execution as failed.

**DJS**: Schedule trigger failures are logged in trigger_records with the reason. If the job submission fails, the trigger outcome is recorded but the schedule continues operating for future triggers.

**Andes**: Schema validation errors route records to the dead-letter queue with per-field error details. Storage write failures trigger retries at the storage layer. Legal hold violations prevent any retention action and log a warning.

**DataCentral**: Search index failures fall back to database queries with degraded relevance ranking. Lineage graph cycles are detected and rejected at write time.

**EDX**: Transfer failures record the last confirmed chunk for resumption. Policy evaluation failures are logged to the audit trail. Integrity check failures (checksum mismatch) mark the transfer as failed and trigger alerts.

### Circuit Breaker Pattern

Inter-service calls use circuit breakers with the following configuration:
- **Failure threshold**: 5 consecutive failures to open the circuit
- **Recovery timeout**: 30 seconds before attempting a half-open probe
- **Fallback**: Graceful degradation (cached responses, queued operations) where possible

## Testing Strategy

### Dual Testing Approach

The platform uses both unit tests and property-based tests for comprehensive coverage:

- **Unit tests**: Verify specific examples, edge cases, integration points, and error conditions
- **Property-based tests**: Verify universal properties across randomly generated inputs

### Property-Based Testing Configuration

- **Library**: fast-check (TypeScript) — chosen for its mature generator ecosystem and shrinking capabilities
- **Minimum iterations**: 100 per property test
- **Tag format**: Each property test must include a comment referencing the design property:
  ```
  // Feature: business-data-platform, Property {N}: {property title}
  ```
- **Each correctness property must be implemented by a single property-based test**

### Test Organization

```
tests/
├── unit/
│   ├── datanet/
│   │   ├── job-definition.test.ts
│   │   ├── execution.test.ts
│   │   └── retry.test.ts
│   ├── djs/
│   │   ├── schedule.test.ts
│   │   └── overlap.test.ts
│   ├── andes/
│   │   ├── schema-validation.test.ts
│   │   ├── retention.test.ts
│   │   └── ingestion.test.ts
│   ├── datacentral/
│   │   ├── catalog.test.ts
│   │   ├── search.test.ts
│   │   └── lineage.test.ts
│   ├── edx/
│   │   ├── transfer.test.ts
│   │   ├── policy.test.ts
│   │   └── audit.test.ts
│   └── shared/
│       ├── auth.test.ts
│       └── serialization.test.ts
├── property/
│   ├── datanet/
│   │   ├── job-validation.property.ts      # Properties 1, 2
│   │   ├── versioning.property.ts          # Property 3
│   │   ├── execution.property.ts           # Properties 4, 5
│   │   └── retry.property.ts              # Properties 6, 7
│   ├── djs/
│   │   ├── schedule.property.ts            # Properties 8, 9
│   │   └── overlap.property.ts             # Property 10
│   ├── andes/
│   │   ├── schema.property.ts              # Properties 11, 12, 13
│   │   ├── retention.property.ts           # Properties 14, 15
│   │   └── ingestion.property.ts           # Properties 16, 17
│   ├── datacentral/
│   │   ├── catalog.property.ts             # Properties 18, 19, 20
│   │   ├── search.property.ts              # Property 21
│   │   └── lineage.property.ts             # Properties 22, 23, 24
│   ├── edx/
│   │   ├── transfer.property.ts            # Properties 25, 26
│   │   ├── policy.property.ts              # Properties 27, 28
│   │   └── audit.property.ts              # Properties 29, 30, 31, 32
│   └── shared/
│       ├── serialization.property.ts       # Properties 33, 34
│       ├── auth.property.ts                # Properties 35, 36
│       ├── observability.property.ts       # Property 37
│       └── integration.property.ts         # Properties 38, 39
└── integration/
    ├── cross-service-events.test.ts
    ├── end-to-end-pipeline.test.ts
    └── health-check.test.ts
```

### Unit Test Focus Areas

- Specific examples demonstrating correct behavior for each API endpoint
- Edge cases: empty inputs, boundary values, maximum sizes
- Error conditions: invalid schemas, expired tokens, conflicting policies
- Integration points: event emission verification, cross-service API calls
- Database constraint enforcement

### Property Test Generators

Key generators needed for property-based testing:

- **JobDefinition generator**: Random valid/invalid job definitions with varied types, sources, and transformation rules
- **Schema generator**: Random JSON schemas with varying complexity, including compatible and incompatible evolution pairs
- **DataRecord generator**: Random data records that may or may not conform to a given schema
- **Schedule generator**: Random cron expressions, intervals, and event triggers
- **AccessPolicy generator**: Random policies with varying scopes, time windows, and principal lists
- **LineageGraph generator**: Random DAGs with dataset and job nodes
- **AuditLogEntry generator**: Random audit entries with all required fields
- **AuthToken generator**: Random tokens with varying roles, permissions, and expiry times
