import { describe, it, expect } from 'vitest';
import { cleanGoals } from '../src/team/goals';
describe('cleanGoals', () => {
  it('keeps sane whole numbers', () => expect(cleanGoals({ goal: 20000.4, yearGoal: 225000, presGoal: '3' })).toEqual({ goal: 20000, yearGoal: 225000, presGoal: 3 }));
  it('drops junk and never zeroes a monthly goal', () => expect(cleanGoals({ goal: 0, dialGoal: -5, bookGoal: 'x', presGoal: 1e9 })).toEqual({}));
  it('a cleared yearly goal stays cleared, apart from the monthly one', () => expect(cleanGoals({ yearGoal: 0, goal: 15000 })).toEqual({ yearGoal: 0, goal: 15000 }));
  it('handles nothing', () => expect(cleanGoals(null)).toEqual({}));
});
