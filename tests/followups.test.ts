/** Date-only comparisons must use the local calendar, not UTC conversion. */
import { describe, expect, it } from 'vitest';
import { isOverdue, localCalendarDate } from '../src/domain/followups.js';
describe('follow-up dates',()=>{
 it('formats a local date with padded month and day',()=>expect(localCalendarDate(new Date(2026,0,9,23,59))).toBe('2026-01-09'));
 it('treats only earlier open dated items as overdue',()=>{
  expect(isOverdue('open','2026-01-08','2026-01-09')).toBe(true);
  expect(isOverdue('open','2026-01-09','2026-01-09')).toBe(false);
  expect(isOverdue('open',null,'2026-01-09')).toBe(false);
  expect(isOverdue('completed','2025-12-31','2026-01-09')).toBe(false);
 });
});
