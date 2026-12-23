export const ROLES = { owner: 'Owner', cashier: 'Cashier' } as const;
export type Role = keyof typeof ROLES;

export interface User {
  id: number; username: string; name: string; email: string; emailNotifications: boolean;
  role: Role; active: boolean; mustChange: boolean;
}

export const CONDITIONS = { new: 'Brand new', used: 'Second hand' } as const;
export const PAYMENTS = { cash: 'Cash', card: 'Card', transfer: 'Bank transfer' } as const;
export const ORDER_STATUSES = { new: 'New', ready: 'Ready / sent', collected: 'Completed', cancelled: 'Cancelled' } as const;
export type OrderStatus = keyof typeof ORDER_STATUSES;
export const WARRANTIES: Record<string, string> = {
  0: 'No warranty', 1: '1 month', 2: '2 months', 3: '3 months', 6: '6 months', 12: '1 year', 18: '1 year 6 months',
  24: '2 years', 30: '2 years 6 months', 60: '5 years',
};

export const REPORTS = {
  summary: 'Sales summary', sales: 'Sales register', products: 'Best sellers', stock: 'Stock on hand',
  low: 'Low stock', days: 'Daily closings', profit: 'Profit',
} as const;
export type ReportType = keyof typeof REPORTS;
export const reportsFor = (role: Role) => (Object.keys(REPORTS) as ReportType[]).filter((r) => r !== 'profit' || role === 'owner');

export const money = (n: number) => `Rs\u00a0${n.toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const billNo = (id: number) => `HW-${String(id).padStart(6, '0')}`;

export const passwordProblem = (p: string) =>
  p.length < 8 || p.length > 100 || !/[a-z]/i.test(p) || !/\d/.test(p) ? 'Use at least 8 characters with letters and numbers.' : '';
