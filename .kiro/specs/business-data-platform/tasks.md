# Implementation Plan: Business Data Platform

## Overview

Implement a modular, service-oriented Business Data Platform with five core services (DataNet, DJS, Andes, DataCentral, EDX) and shared infrastructure (Auth, Schema Registry, Event Bus). The implementation follows a bottom-up approach: shared infrastructure first, then individual services, then cross-service integration. All code is TypeScript with fast-check for property-based testing.

## Tasks

- [x] 1. Project scaffolding and shared infrastructure
  - [x] 1.1 Initialize monorepo structure and shared configuration
    - Create top-level `package.json` with workspaces for each service and shared packages
    - Set up `tsconfig.json` base config and per-service extends
    - Create directory structure: `packages/shared/`, `services/datanet/`, `services/djs/`, `services/andes/`, `services/datacentral/`, `services/edx/`
    - Install core dependencies: `express`, `pg`, `fast-check`, `vitest`, `uuid`, `zod`
    - Set up vitest config for unit and property test directories
    - _Requirements: Platform architecture_

  - [x] 1.2 Implement shared types and interfaces
    - Create `packages/shared/src/types/` with all TypeScript interfaces from the design: `JobDefinition`, `ExecutionRecord`, `Schedule`, `Namespace`, `SchemaVersion`, `DatasetRegistration`, `TransferRequest`, `AccessPolicy`, `AuditLogEntry`, `AuthToken`, `PlatformEvent`, `ErrorResponse`
    - Implement Zod validation schemas for each interface
    - _Requirements: 1.1, 6.1, 9.1, 12.1, 13.1, 16.1, 17.1_

  - [x] 1.3 Implement error handling framework
    - Create `packages/shared/src/errors/` with error classes matching the error classification table (Validation, Authentication, Authorization, NotFound, Conflict, RateLimited, Internal, Dependency)
    - Implement consistent `ErrorResponse` formatting with correlation ID propagation
    - Create Express error-handling middleware
    - _Requirements: Error handling design_

  - [x] 1.4 Implement Event Bus module
    - Create `packages/shared/src/events/event-bus.ts` with in-memory event bus supporting publish/subscribe
    - Define typed event channels for all event types: `job.submitted`, `job.completed`, `job.failed`, `schedule.triggered`, `transfer.completed`, `schema.updated`, `dataset.registered`, `dataset.deprecated`, `namespace.created`, `policy.created`, `policy.expired`, `policy.violated`
    - Implement correlation ID propagation across events
    - _Requirements: 15.1, 15.2, 15.3, 18.2_

  - [x] 1.5 Implement Auth Service
    - Create `packages/shared/src/auth/` with token issuance, validation, and RBAC enforcement
    - Implement `AuthToken` creation with required claims (subject, roles, permissions, issuedAt, expiresAt)
    - Implement token validation middleware: check expiry, revocation, and permission matching
    - Implement role-based permission resolution with deny-by-default semantics
    - Create SQL migration for `roles` and `tokens` tables
    - _Requirements: 17.1, 17.2, 17.4_

  - [x]* 1.6 Write property tests for Auth Service
    - **Property 35: Token issuance contains required claims**
    - **Validates: Requirements 17.1**

  - [x]* 1.7 Write property test for token-based authorization
    - **Property 36: Token-based authorization enforcement**
    - **Validates: Requirements 17.2, 17.4**

  - [x] 1.8 Implement Schema Registry
    - Create `packages/shared/src/schema-registry/` with schema storage, retrieval, and compatibility checking
    - Implement compatibility modes: backward, forward, full, none
    - Implement schema evolution validation (reject incompatible changes, accept compatible ones)
    - _Requirements: 6.2, 6.3, 16.1_

  - [x] 1.9 Implement serialization utilities
    - Create `packages/shared/src/serialization/` with JSON/Avro serialization and deserialization
    - Implement schema-validated serialization with round-trip guarantees
    - Implement cross-version deserialization with transformation support
    - _Requirements: 16.1, 16.2, 16.3_

  - [x]* 1.10 Write property tests for serialization
    - **Property 33: Serialization round-trip**
    - **Validates: Requirements 16.1, 16.2**

  - [x]* 1.11 Write property test for schema version compatibility
    - **Property 34: Schema version compatibility transformation**
    - **Validates: Requirements 16.3**

  - [x] 1.12 Implement structured logging with correlation ID
    - Create `packages/shared/src/observability/logger.ts` with structured JSON logging
    - Implement correlation ID middleware that generates or propagates correlation IDs across request chains
    - _Requirements: 18.2_

  - [x]* 1.13 Write property test for structured log correlation
    - **Property 37: Structured log correlation**
    - **Validates: Requirements 18.2**

- [x] 2. Checkpoint - Shared infrastructure validation
  - Ensure all tests pass, ask the user if questions arise.

- [x] 3. DataNet - Job Engine service
  - [x] 3.1 Implement DataNet data layer
    - Create SQL migrations for `job_definitions`, `job_versions`, and `execution_records` tables
    - Implement repository classes with CRUD operations for job definitions, versions, and executions
    - Implement version auto-increment on job update
    - _Requirements: 1.1, 1.3, 1.4, 2.1_

  - [x] 3.2 Implement job definition validation and CRUD API
    - Create `services/datanet/src/routes/jobs.ts` with REST endpoints: POST/GET/PUT for job definitions, GET for versions
    - Implement input validation using Zod schemas (name, type, source, destination, transformation rules)
    - Wire up auth middleware for all endpoints
    - _Requirements: 1.1, 1.2, 1.3, 1.4_

  - [x]* 3.3 Write property test for job definition validation
    - **Property 1: Job definition validation**
    - **Validates: Requirements 1.1**

  - [x]* 3.4 Write property test for entity persistence round-trip (jobs)
    - **Property 2: Entity persistence round-trip** (job definition portion)
    - **Validates: Requirements 1.3**

  - [x]* 3.5 Write property test for version history preservation (jobs)
    - **Property 3: Version history preservation** (job definition portion)
    - **Validates: Requirements 1.4**

  - [x] 3.6 Implement job execution engine
    - Create `services/datanet/src/engine/executor.ts` with execution lifecycle: pending → running → succeeded/failed
    - Generate unique run IDs per execution submission
    - Implement checkpoint capture during execution
    - Implement execution metrics tracking (recordsProcessed, recordsFailed, bytesRead, bytesWritten)
    - Emit `job.submitted`, `job.completed`, `job.failed` events to the event bus
    - _Requirements: 2.1, 2.2, 2.3, 2.4_

  - [x]* 3.7 Write property test for execution submission
    - **Property 5: Execution submission produces unique run ID**
    - **Validates: Requirements 2.1**

  - [x]* 3.8 Write property test for execution record completeness
    - **Property 4: Execution record completeness on terminal states**
    - **Validates: Requirements 2.3, 2.4**

  - [x] 3.9 Implement retry logic
    - Create `services/datanet/src/engine/retry.ts` with retry policy enforcement
    - Implement backoff strategies: fixed, exponential, linear with maxDelayMs cap
    - Implement checkpoint-based resumption: on retry, start from last checkpoint offset
    - Emit `job.retrying` events
    - _Requirements: 3.1, 3.2, 3.3_

  - [x]* 3.10 Write property test for retry policy adherence
    - **Property 6: Retry policy adherence**
    - **Validates: Requirements 3.1, 3.3**

  - [x]* 3.11 Write property test for checkpoint-based retry resumption
    - **Property 7: Checkpoint-based retry resumption**
    - **Validates: Requirements 3.2**

  - [x] 3.12 Wire DataNet Express app and routes
    - Create `services/datanet/src/app.ts` with Express setup, auth middleware, error handling, and all route registrations
    - Include execution endpoints: POST execute, GET status, GET logs, POST retry
    - _Requirements: 1.1, 2.1, 3.1_

- [x] 4. Checkpoint - DataNet validation
  - Ensure all tests pass, ask the user if questions arise.

- [x] 5. DJS - Data Job Scheduler service
  - [x] 5.1 Implement DJS data layer
    - Create SQL migrations for `schedules` and `trigger_records` tables
    - Implement repository classes with CRUD operations for schedules and trigger history
    - _Requirements: 4.1, 4.2_

  - [x] 5.2 Implement schedule management API
    - Create `services/djs/src/routes/schedules.ts` with REST endpoints: POST/GET/PUT/DELETE for schedules, POST pause/resume, GET history
    - Implement trigger type validation: cron expression parsing, interval validation (positive values), event trigger validation
    - Implement pause/resume logic preserving all config fields, computing next fire time on resume
    - Wire up auth middleware
    - _Requirements: 4.1, 4.2, 4.3, 4.4_

  - [x]* 5.3 Write property test for schedule trigger type acceptance
    - **Property 8: Schedule trigger type acceptance**
    - **Validates: Requirements 4.1**

  - [x]* 5.4 Write property test for schedule pause preserves configuration
    - **Property 9: Schedule pause preserves configuration**
    - **Validates: Requirements 4.3, 4.4**

  - [x] 5.5 Implement overlap policy enforcement
    - Create `services/djs/src/engine/overlap.ts` with overlap detection and policy enforcement
    - Implement "skip" policy: record trigger as skipped when previous execution is running
    - Implement "queue" policy: queue trigger for execution after current completes
    - Implement "allow_parallel" policy: start new concurrent execution
    - Record trigger outcomes in `trigger_records`
    - _Requirements: 5.1, 5.2, 5.3, 5.4_

  - [x]* 5.6 Write property test for overlap policy enforcement
    - **Property 10: Overlap policy enforcement**
    - **Validates: Requirements 5.1, 5.2, 5.3, 5.4**

  - [x] 5.7 Implement scheduler tick engine
    - Create `services/djs/src/engine/scheduler.ts` with timer-based schedule evaluation
    - Compute next fire times for cron and interval triggers
    - Emit `schedule.triggered` events to the event bus on trigger fire
    - Emit `job.trigger` events to DataNet via event bus
    - _Requirements: 4.1, 5.1_

  - [x] 5.8 Wire DJS Express app and routes
    - Create `services/djs/src/app.ts` with Express setup, auth middleware, error handling, and all route registrations
    - _Requirements: 4.1_

- [x] 6. Checkpoint - DJS validation
  - Ensure all tests pass, ask the user if questions arise.

- [x] 7. Andes - Storage Layer service
  - [x] 7.1 Implement Andes data layer
    - Create SQL migrations for `namespaces`, `schema_versions`, `retention_policies`, and `dead_letter_entries` tables
    - Implement repository classes with CRUD operations for namespaces, schemas, retention policies, and DLQ
    - _Requirements: 6.1, 7.1, 8.1_

  - [x] 7.2 Implement namespace and schema management API
    - Create `services/andes/src/routes/namespaces.ts` with REST endpoints for namespace CRUD, schema registration, and schema version retrieval
    - Integrate with Schema Registry for compatibility checking on schema evolution
    - Auto-increment schema version numbers
    - Emit `namespace.created` and `schema.registered` events
    - _Requirements: 6.1, 6.2, 6.3, 6.4_

  - [x]* 7.3 Write property test for schema validation on write
    - **Property 11: Schema validation on write**
    - **Validates: Requirements 6.1, 8.1, 8.2**

  - [x]* 7.4 Write property test for schema backward compatibility
    - **Property 12: Schema backward compatibility enforcement**
    - **Validates: Requirements 6.2**

  - [x]* 7.5 Write property test for schema-versioned read consistency
    - **Property 13: Schema-versioned read consistency**
    - **Validates: Requirements 6.4**

  - [x]* 7.6 Write property test for version history preservation (schemas)
    - **Property 3: Version history preservation** (schema portion)
    - **Validates: Requirements 6.3**

  - [x] 7.7 Implement data ingestion (batch and streaming)
    - Create `services/andes/src/engine/ingestion.ts` with batch and streaming ingestion
    - Validate each record against the namespace's current schema
    - Route invalid records to the dead-letter queue with per-field validation errors
    - Implement streaming deduplication by deduplication key
    - Track and return `IngestionResult` with accepted/rejected/deduplicated counts
    - _Requirements: 8.1, 8.2, 8.3, 8.4_

  - [x]* 7.8 Write property test for batch ingestion count invariant
    - **Property 16: Batch ingestion count invariant**
    - **Validates: Requirements 8.3**

  - [x]* 7.9 Write property test for streaming deduplication
    - **Property 17: Streaming deduplication**
    - **Validates: Requirements 8.4**

  - [x] 7.10 Implement retention policy management and enforcement
    - Create `services/andes/src/engine/retention.ts` with retention policy CRUD and enforcement processor
    - Implement legal hold check: skip all retention actions when `legalHold` is true
    - Implement archive and delete actions based on policy configuration
    - Expose retention policy endpoints: PUT retention, GET DLQ
    - _Requirements: 7.1, 7.2, 7.3, 7.4_

  - [x]* 7.11 Write property test for retention respects legal hold
    - **Property 14: Retention policy respects legal hold**
    - **Validates: Requirements 7.4**

  - [x]* 7.12 Write property test for retention action matches policy
    - **Property 15: Retention action matches policy**
    - **Validates: Requirements 7.2, 7.3**

  - [x] 7.13 Wire Andes Express app and routes
    - Create `services/andes/src/app.ts` with Express setup, auth middleware, error handling, and all route registrations
    - Include data read endpoint and streaming endpoint
    - _Requirements: 6.1, 7.1, 8.1_

- [x] 8. Checkpoint - Andes validation
  - Ensure all tests pass, ask the user if questions arise.

- [x] 9. DataCentral - Catalog Service
  - [x] 9.1 Implement DataCentral data layer
    - Create SQL migrations for `dataset_registrations`, `dataset_audit_trail`, `lineage_nodes`, and `lineage_edges` tables
    - Implement repository classes with CRUD operations for datasets, audit entries, and lineage graph
    - _Requirements: 9.1, 11.1_

  - [x] 9.2 Implement dataset registration and metadata API
    - Create `services/datacentral/src/routes/datasets.ts` with REST endpoints: POST/GET/PUT for datasets, POST deprecate
    - Enforce unique namespace+name constraint, reject duplicates with Conflict error
    - Append audit trail entry on every metadata update with actor, timestamp, previous/new values
    - Emit `dataset.registered`, `dataset.deprecated`, `dataset.updated` events
    - _Requirements: 9.1, 9.2, 9.3, 9.4_

  - [x]* 9.3 Write property test for dataset uniqueness
    - **Property 18: Dataset uniqueness constraint**
    - **Validates: Requirements 9.2**

  - [x]* 9.4 Write property test for entity persistence round-trip (datasets)
    - **Property 2: Entity persistence round-trip** (dataset registration portion)
    - **Validates: Requirements 9.1**

  - [x]* 9.5 Write property test for metadata update audit trail
    - **Property 19: Metadata update audit trail**
    - **Validates: Requirements 9.3**

  - [x]* 9.6 Write property test for dataset deprecation status
    - **Property 20: Dataset deprecation status**
    - **Validates: Requirements 9.4**

  - [x] 9.7 Implement catalog search
    - Create `services/datacentral/src/engine/search.ts` with full-text search across name, description, tags, schema fields, owner
    - Implement filter support: classification, owner, tags, freshness
    - Return paginated `SearchResult` with relevance scores
    - _Requirements: 10.1, 10.2, 10.3_

  - [x]* 9.8 Write property test for search result relevance and filtering
    - **Property 21: Search result relevance and filtering**
    - **Validates: Requirements 10.1, 10.2, 10.3**

  - [x] 9.9 Implement lineage tracking
    - Create `services/datacentral/src/engine/lineage.ts` with lineage graph management
    - Record lineage edges when jobs read from and write to datasets
    - Implement upstream and downstream lineage traversal
    - Implement DAG validation: reject edges that would create cycles
    - Implement downstream impact identification for schema changes (transitive owner lookup)
    - _Requirements: 11.1, 11.2, 11.3, 11.4_

  - [x]* 9.10 Write property test for lineage graph recording
    - **Property 22: Lineage graph recording**
    - **Validates: Requirements 11.1, 11.2**

  - [x]* 9.11 Write property test for downstream impact identification
    - **Property 23: Downstream impact identification**
    - **Validates: Requirements 11.3**

  - [x]* 9.12 Write property test for lineage graph is a valid DAG
    - **Property 24: Lineage graph is a valid DAG**
    - **Validates: Requirements 11.4**

  - [x] 9.13 Wire DataCentral Express app and routes
    - Create `services/datacentral/src/app.ts` with Express setup, auth middleware, error handling, and all route registrations
    - Include search and lineage endpoints
    - _Requirements: 9.1, 10.1, 11.1_

- [x] 10. Checkpoint - DataCentral validation
  - Ensure all tests pass, ask the user if questions arise.

- [x] 11. EDX - Enterprise Data Exchange service
  - [x] 11.1 Implement EDX data layer
    - Create SQL migrations for `transfer_requests`, `access_policies`, and `audit_log` tables (with indexes)
    - Implement repository classes with CRUD operations for transfers, policies, and audit logs
    - _Requirements: 12.1, 13.1, 14.1_

  - [x] 11.2 Implement access policy management API
    - Create `services/edx/src/routes/policies.ts` with REST endpoints: POST/GET/PUT/DELETE for policies
    - Implement deny-by-default policy evaluation: allow only when at least one active, non-expired policy grants permission and none denies
    - Implement automatic expiry detection: mark policies as "expired" when past expiresAt
    - _Requirements: 13.1, 13.2, 13.3, 13.4_

  - [x]* 11.3 Write property test for entity persistence round-trip (policies)
    - **Property 2: Entity persistence round-trip** (access policy portion)
    - **Validates: Requirements 13.1**

  - [x]* 11.4 Write property test for access policy evaluation
    - **Property 27: Access policy evaluation with deny-by-default**
    - **Validates: Requirements 13.2, 13.4**

  - [x]* 11.5 Write property test for expired policy blocks access
    - **Property 28: Expired policy blocks access**
    - **Validates: Requirements 13.3**

  - [x] 11.6 Implement data transfer engine
    - Create `services/edx/src/engine/transfer.ts` with chunked data transfer, checksum computation, and integrity verification
    - Implement resumable transfers: track lastConfirmedChunk, resume from C+1 on retry
    - Implement encryption config handling (AES-256-GCM, ChaCha20-Poly1305)
    - Enforce access policy check before transfer execution
    - Emit `transfer.initiated`, `transfer.completed`, `transfer.failed` events
    - _Requirements: 12.1, 12.2, 12.3, 12.4_

  - [x]* 11.7 Write property test for transfer integrity verification
    - **Property 25: Transfer integrity verification**
    - **Validates: Requirements 12.2**

  - [x]* 11.8 Write property test for resumable transfer continuation
    - **Property 26: Resumable transfer continuation**
    - **Validates: Requirements 12.4**

  - [x]* 11.9 Write property test for execution record completeness (transfers)
    - **Property 4: Execution record completeness on terminal states** (transfer portion)
    - **Validates: Requirements 12.3**

  - [x] 11.10 Implement audit logging and compliance
    - Create `services/edx/src/engine/audit.ts` with immutable audit log recording for all exchange operations
    - Implement integrity hash computation per audit entry
    - Implement audit query with filtering: time range, actor, action type, outcome
    - Implement audit export as valid JSON with verifiable integrity hashes
    - Implement compliance report generation with aggregation (totalTransfers, totalDenied, byPolicy, byDataset)
    - Expose audit endpoints: GET audit, POST export, POST compliance report
    - _Requirements: 14.1, 14.2, 14.3, 14.4_

  - [x]* 11.11 Write property test for audit log completeness
    - **Property 29: Audit log completeness**
    - **Validates: Requirements 14.1**

  - [x]* 11.12 Write property test for audit query filtering
    - **Property 30: Audit query filtering**
    - **Validates: Requirements 14.2**

  - [x]* 11.13 Write property test for audit export integrity
    - **Property 31: Audit export integrity**
    - **Validates: Requirements 14.3**

  - [x]* 11.14 Write property test for compliance report aggregation
    - **Property 32: Compliance report aggregation correctness**
    - **Validates: Requirements 14.4**

  - [x] 11.15 Implement transfer API routes
    - Create `services/edx/src/routes/transfers.ts` with REST endpoints: POST initiate, GET status, POST resume, GET audit
    - Wire up policy enforcement before transfer execution
    - _Requirements: 12.1, 12.4_

  - [x] 11.16 Wire EDX Express app and routes
    - Create `services/edx/src/app.ts` with Express setup, auth middleware, error handling, and all route registrations
    - _Requirements: 12.1, 13.1, 14.1_

- [x] 12. Checkpoint - EDX validation
  - Ensure all tests pass, ask the user if questions arise.

- [x] 13. Cross-service integration and event wiring
  - [x] 13.1 Implement cross-service event handlers
    - Wire DJS `schedule.triggered` → DataNet job execution
    - Wire DataNet `job.completed` → DataCentral catalog update and lineage recording
    - Wire DataNet `job.completed` → EDX downstream transfer triggering
    - Wire Andes `namespace.created` → DataCentral catalog registration
    - Wire EDX `transfer.completed` → DataNet downstream job submission
    - _Requirements: 15.1, 15.2, 15.3_

  - [x]* 13.2 Write property test for cross-service catalog synchronization
    - **Property 38: Cross-service catalog synchronization**
    - **Validates: Requirements 15.1, 15.2**

  - [x]* 13.3 Write property test for cross-service event triggering
    - **Property 39: Cross-service event triggering**
    - **Validates: Requirements 15.3**

  - [x] 13.4 Implement entity persistence round-trip for schedules
    - Ensure schedule CRUD round-trip consistency (create → retrieve returns equivalent object with system fields)
    - _Requirements: 4.1, 4.2_

  - [x]* 13.5 Write property test for entity persistence round-trip (schedules)
    - **Property 2: Entity persistence round-trip** (schedule portion)
    - **Validates: Requirements 4.2**

  - [x]* 13.6 Write integration tests for end-to-end pipeline
    - Test full flow: schedule triggers job → job reads/writes data → catalog updated → lineage recorded → downstream transfer triggered
    - _Requirements: 15.1, 15.2, 15.3_

- [x] 14. Final checkpoint - Full platform validation
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation after each service is implemented
- Property tests validate universal correctness properties using fast-check with minimum 100 iterations
- All 39 correctness properties from the design are covered as property test sub-tasks
- Unit tests and integration tests complement property tests for edge cases and cross-service flows
