# Requirements Document

## Introduction

The Business Data Platform is an enterprise-grade data infrastructure that provides end-to-end data processing, scheduling, storage, cataloging, and exchange capabilities. The platform consists of five core services: DataNet Jobs (ETL job management), DJS (Data Job Scheduler), Andes (data storage/warehouse), DataCentral (data catalog and metadata management), and EDX (Enterprise Data Exchange). These services work together to enable teams to define, schedule, execute, store, discover, and share data across the organization.

## Glossary

- **DataNet_Jobs**: The ETL and data processing job management service responsible for defining, executing, and monitoring data transformation pipelines.
- **DJS**: The Data Job Scheduler service responsible for scheduling, orchestrating, and managing dependencies between data jobs.
- **Andes**: The data storage and warehouse service responsible for persisting structured and semi-structured data with schema management.
- **DataCentral**: The central data catalog and metadata management service responsible for dataset discovery, lineage tracking, and metadata governance.
- **EDX**: The Enterprise Data Exchange service responsible for data import/export, cross-team data sharing, and external system integration.
- **Job**: A unit of data processing work that reads input data, applies transformations, and writes output data.
- **Job_Definition**: A declarative specification of a Job including its inputs, outputs, transformation logic, and resource requirements.
- **Schedule**: A time-based or event-based trigger configuration that determines when a Job executes.
- **DAG**: A Directed Acyclic Graph representing job dependencies and execution order within
