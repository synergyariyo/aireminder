import type { Category } from '../types';

export function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

export function fmtSize(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export const CATEGORY_COLORS: Record<Category, string> = {
  Business: '#4f46e5',
  Health: '#10b981',
  Faith: '#f59e0b',
  Learning: '#0ea5e9',
  Finance: '#8b5cf6',
  Personal: '#ec4899',
};

export const CADENCE_LABEL: Record<string, string> = {
 daily: 'Every day',
 weekly: 'Every week',
 monthly: 'Every month',
 yearly: 'Every year',
 every10years: 'Every 10 years',
 custom: 'Custom repeat',
 once: 'One-time',
};

/** What "done" covers for each cadence. */
export const CADENCE_SPAN: Record<string, string> = {
 daily: 'today',
 weekly: 'this week',
 monthly: 'this month',
 yearly: 'this year',
 every10years: 'in this 10-year period',
 custom: 'for this period',
 once: 'already',
};
