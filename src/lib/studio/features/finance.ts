export type Payment = { date: string; amount: number };
export type Expense = { date: string; amount: number; category?: string };
export type MonthRow = { month: string; income: number; expenses: number; profit: number; margin: number | null };

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const monthOf = (d: string) => d.slice(0, 7);

/** Income against expenses per month (yyyy-mm), oldest first. Margin is profit as a share of income, or null when there was no income. */
export function monthlySummary(payments: Payment[], expenses: Expense[]): MonthRow[] {
  const m = new Map<string, { income: number; expenses: number }>();
  const row = (k: string) => m.get(k) || (m.set(k, { income: 0, expenses: 0 }), m.get(k)!);
  for (const p of payments) if (/^\d{4}-\d{2}/.test(p.date)) row(monthOf(p.date)).income += p.amount;
  for (const e of expenses) if (/^\d{4}-\d{2}/.test(e.date)) row(monthOf(e.date)).expenses += e.amount;
  return [...m.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([month, v]) => {
    const income = r2(v.income), exp = r2(v.expenses), profit = r2(income - exp);
    return { month, income, expenses: exp, profit, margin: income > 0 ? Math.round((profit / income) * 1000) / 10 : null };
  });
}

export function expensesByCategory(expenses: Expense[]): { category: string; amount: number }[] {
  const m = new Map<string, number>();
  for (const e of expenses) m.set(e.category || "Other", (m.get(e.category || "Other") || 0) + e.amount);
  return [...m.entries()].map(([category, amount]) => ({ category, amount: r2(amount) })).sort((a, b) => b.amount - a.amount);
}
