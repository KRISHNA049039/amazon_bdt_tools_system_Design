import { v4 as uuidv4 } from 'uuid';
import type { PlatformEvent } from '../types/index.js';

export type EventHandler = (event: PlatformEvent) => void | Promise<void>;

export const EVENT_TYPES = [
  'job.submitted', 'job.completed', 'job.failed', 'job.retrying',
  'schedule.triggered', 'schedule.paused', 'schedule.resumed',
  'transfer.initiated', 'transfer.completed', 'transfer.failed',
  'schema.registered', 'schema.updated',
  'dataset.registered', 'dataset.deprecated', 'dataset.updated',
  'namespace.created',
  'policy.created', 'policy.expired', 'policy.violated',
] as const;

export type EventType = typeof EVENT_TYPES[number];

export class EventBus {
  private handlers: Map<string, EventHandler[]> = new Map();

  subscribe(eventType: string, handler: EventHandler): () => void {
    const existing = this.handlers.get(eventType) || [];
    existing.push(handler);
    this.handlers.set(eventType, existing);

    return () => {
      const handlers = this.handlers.get(eventType) || [];
      const idx = handlers.indexOf(handler);
      if (idx >= 0) handlers.splice(idx, 1);
    };
  }

  async publish(
    eventType: string,
    source: string,
    payload: Record<string, unknown>,
    correlationId?: string
  ): Promise<PlatformEvent> {
    const event: PlatformEvent = {
      eventId: uuidv4(),
      eventType,
      source,
      timestamp: new Date().toISOString(),
      correlationId: correlationId || uuidv4(),
      payload,
    };

    const handlers = this.handlers.get(eventType) || [];
    for (const handler of handlers) {
      await handler(event);
    }

    return event;
  }

  clear(): void {
    this.handlers.clear();
  }
}

// Singleton instance
export const eventBus = new EventBus();
