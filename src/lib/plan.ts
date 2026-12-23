import type { Goal, Milestone } from '../types';

/** Limits of the Free plan. Must match functions/_shared.js. */
export const FREE_GOAL_LIMIT = 10;
export const FREE_MILESTONE_LIMIT = 4;
export const FREE_DOC_LIMIT = 15;
export const PRO_DOC_LIMIT = 50;
export const FREE_DOC_CHARS = 100000;
export const PRO_DOC_CHARS = 500000;

export type Plan = 'free' | 'pro';

export const PRO_UPGRADE_HINT = 'Ask the admin to upgrade your plan to Pro.';

export interface PlanLimits {
  pro: boolean;
  /** Max active goals. */
  goals: number;
  /** Max milestones for one goal. */
  milestones: number;
  /** Max documents (scriptures and notes). */
  docs: number;
  /** Max total characters of document text. */
  docChars: number;
}

export function planLimits(plan: Plan | string | undefined): PlanLimits {
  const pro = plan === 'pro';
  return {
    pro,
    goals: pro ? Infinity : FREE_GOAL_LIMIT,
    milestones: pro ? Infinity : FREE_MILESTONE_LIMIT,
    docs: pro ? PRO_DOC_LIMIT : FREE_DOC_LIMIT,
    docChars: pro ? PRO_DOC_CHARS : FREE_DOC_CHARS,
  };
}

export function activeGoalCount(goals: Goal[]): number {
  return goals.filter((g) => !g.archived).length;
}

export function milestoneCount(goal: Goal): number {
  return (goal.milestones || []).length;
}

export function docChars(docs: { text: string }[]): number {
  return docs.reduce((n, d) => n + (d.text?.length || 0), 0);
}

export type { Milestone };
