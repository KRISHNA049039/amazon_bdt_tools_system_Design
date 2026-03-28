import { v4 as uuidv4 } from 'uuid';
import type { Schedule, TriggerRecord } from '@bdp/shared';
import { NotFoundError } from '@bdp/shared';

export class ScheduleRepository {
  private schedules: Map<string, Schedule> = new Map();
  private triggerRecords: Map<string, TriggerRecord[]> = new Map();

  createSchedule(input: Omit<Schedule, 'id' | 'createdAt' | 'updatedAt'>): Schedule {
    const id = uuidv4();
    const now = new Date().toISOString();
    const schedule: Schedule = {
      id,
      ...input,
      status: input.status || 'active',
      createdAt: now,
      updatedAt: now,
    };
    this.schedules.set(id, schedule);
    this.triggerRecords.set(id, []);
    return schedule;
  }

  getSchedule(id: string): Schedule {
    const s = this.schedules.get(id);
    if (!s) throw new NotFoundError(`Schedule not found: ${id}`);
    return s;
  }

  updateSchedule(id: string, updates: Partial<Schedule>): Schedule {
    const existing = this.getSchedule(id);
    const updated: Schedule = {
      ...existing,
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    this.schedules.set(id, updated);
    return updated;
  }

  deleteSchedule(id: string): void {
    this.getSchedule(id); // ensure exists
    this.schedules.delete(id);
    this.triggerRecords.delete(id);
  }

  pauseSchedule(id: string): Schedule {
    return this.updateSchedule(id, { status: 'paused' });
  }

  resumeSchedule(id: string): Schedule {
    const schedule = this.getSchedule(id);
    const nextFireTime = new Date(Date.now() + 1000).toISOString();
    return this.updateSchedule(id, { status: 'active', nextFireTime });
  }

  addTriggerRecord(scheduleId: string, record: Omit<TriggerRecord, 'id'>): TriggerRecord {
    this.getSchedule(scheduleId);
    const full: TriggerRecord = { id: uuidv4(), ...record };
    const records = this.triggerRecords.get(scheduleId) || [];
    records.push(full);
    this.triggerRecords.set(scheduleId, records);
    return full;
  }

  getTriggerHistory(scheduleId: string): TriggerRecord[] {
    this.getSchedule(scheduleId);
    return this.triggerRecords.get(scheduleId) || [];
  }

  getAllActiveSchedules(): Schedule[] {
    return Array.from(this.schedules.values()).filter(s => s.status === 'active');
  }

  clear(): void {
    this.schedules.clear();
    this.triggerRecords.clear();
  }
}

export const scheduleRepository = new ScheduleRepository();
