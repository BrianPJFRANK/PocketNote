import { defaultAccounts, defaultCategories } from '../domain/defaults.ts'
import type { Period, Settings, Snapshot } from '../domain/types.ts'
import { detectLocale } from '../i18n/detect.ts'
import { currentMonthPeriod } from '../lib/period.ts'

export function freshSettings(): Settings {
  return {
    locale: detectLocale(),
    defaultModule: 'todo',
    appLockEnabled: false,
    passwordHash: null,
    biometricEnabled: false,
    biometricCredentialId: null,
    googleEmail: null,
    mailboxEmail: null,
  }
}

export function emptySnapshot(): Snapshot {
  return {
    settings: freshSettings(),
    accounts: defaultAccounts,
    categories: defaultCategories,
    transactions: [],
    fixedExpenses: [],
    budgetTotal: null,
    budgetStart: null,
    budgetEnd: null,
    budgetByCategory: {},
    tasks: [],
    memos: [],
    period: currentMonthPeriod(),
  }
}

export function normalizeSnapshot(value: unknown): Snapshot | null {
  if (!value || typeof value !== 'object') return null
  const row = value as Partial<Snapshot>
  if (!row.settings || !Array.isArray(row.accounts) || !Array.isArray(row.transactions) || !Array.isArray(row.tasks) || !Array.isArray(row.memos)) {
    return null
  }
  const base = emptySnapshot()
  return {
    settings: { ...base.settings, ...row.settings },
    accounts: row.accounts,
    categories: Array.isArray(row.categories) ? row.categories : base.categories,
    transactions: row.transactions,
    fixedExpenses: Array.isArray(row.fixedExpenses) ? row.fixedExpenses : [],
    budgetTotal: row.budgetTotal ?? null,
    budgetStart: row.budgetStart ?? null,
    budgetEnd: row.budgetEnd ?? null,
    budgetByCategory: row.budgetByCategory ?? {},
    tasks: row.tasks,
    memos: row.memos,
    period: isPeriod(row.period) ? row.period : base.period,
  }
}

function isPeriod(value: unknown): value is Period {
  if (!value || typeof value !== 'object') return false
  const period = value as Period
  return period.kind === 'week' || period.kind === 'month' || period.kind === 'year' || period.kind === 'custom'
}

export function readLocalSnapshot(): Snapshot | null {
  try {
    const raw = localStorage.getItem('pocketnote')
    if (!raw) return null
    const parsed = JSON.parse(raw) as { state?: unknown }
    return normalizeSnapshot(parsed.state)
  } catch {
    return null
  }
}
