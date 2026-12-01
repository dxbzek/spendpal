// The AI Advisor chat helpers: what reaches the model and how memory changes.
import { describe, it, expect } from 'vitest';
import { applyMemory, cardEstimates, openPlans, parseTurns, readMemoryTags, statementText } from '../../supabase/functions/ai-finance/chat';

describe('advisor chat', () => {
  it('keeps only valid turns and needs the last one from the user', () => {
    expect(parseTurns({ messages: [{ role: 'user', content: 'hi' }] })).toEqual([{ role: 'user', content: 'hi' }]);
    expect(parseTurns({ messages: [{ role: 'assistant', content: 'x' }, { role: 'user', content: 'q' }] })).toEqual([{ role: 'user', content: 'q' }]);
    expect(parseTurns({ messages: [{ role: 'user', content: 'q' }, { role: 'assistant', content: 'a' }] })).toBeNull();
    expect(parseTurns({ messages: [{ role: 'system', content: 'q' }] })).toBeNull();
    expect(parseTurns({})).toBeNull();
  });

  it('pulls memory tags out of the reply', () => {
    const r = readMemoryTags('You get paid on the 24th.\n<remember>Payday is the 24th</remember><forget>Payday is the 1st</forget>');
    expect(r.reply).toBe('You get paid on the 24th.');
    expect(r.remember).toEqual(['Payday is the 24th']);
    expect(r.forget).toEqual(['Payday is the 1st']);
  });

  it('adds new facts once and drops forgotten ones', () => {
    expect(applyMemory(['Payday is the 1st', 'Saves for a car'], ['payday is the 24th', 'Saves for a car'], ['payday is the 1st']))
      .toEqual(['Saves for a car', 'payday is the 24th']);
  });
});

describe('advisor card bill', () => {
  const card = { id: 'c', name: 'Card', type: 'credit', balance: 10000, statement_date: 16, statement_total_due: 0, statement_due_on: '2026-12-11' };
  const row = (merchant: string, amount: number, paid: number, total: number, left: number | null, date = '2026-06-01') =>
    ({ account_id: 'c', merchant, amount, current_installment: paid, total_installments: total, remaining_principal: left, date });
  const plans = [row('A', 100, 1, 12, 1000), row('B', 150, 4, 47, 3000), row('C', 200, 6, 48, 4000), row('Done', 30, 48, 48, 0), row('Settled early', 30, 1, 48, 0)];

  it('takes the unbilled principal out and adds one payment of each open plan', () => {
    expect(cardEstimates([card], plans, '2026-12-01')[0]).toContain('next statement bill about 2450 ');
  });

  it('does not count an earlier bill that is still unpaid', () => {
    expect(cardEstimates([{ ...card, statement_total_due: 1000 }], plans, '2026-12-01')[0]).toContain('next statement bill about 1450 ');
  });

  it('gives no figure when a plan has no principal entered, and skips cards without a statement day', () => {
    expect(cardEstimates([card], [row('A', 100, 1, 12, null)], '2026-12-01')[0]).toContain('no estimate');
    expect(cardEstimates([{ ...card, statement_date: null }], plans, '2026-12-01')).toEqual([]);
  });

  it('keeps the latest row of a plan', () => {
    const rows = [row('A', 100, 1, 12, 1000, '2026-10-03'), row('A', 100, 2, 12, 900, '2026-11-03')];
    expect(openPlans(rows)).toEqual([rows[1]]);
  });

  it('says whether the last bill is still to pay', () => {
    expect(statementText({ statement_total_due: 250, statement_due_on: '2027-01-12' })).toContain('still to pay 250');
    expect(statementText({ statement_total_due: 0, statement_due_on: '2026-12-11' })).toContain('nothing left to pay');
    expect(statementText({ statement_total_due: null, statement_due_on: null })).toBe('');
  });
});
