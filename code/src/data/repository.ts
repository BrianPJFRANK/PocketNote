import type { Account, Category, FixedExpense, Memo, Settings, Snapshot, Subtask, Task, Transaction } from '../domain/types.ts'
import { makeId } from '../lib/id.ts'
import { enqueue, queryAll, run, withTransaction } from './db.ts'
import { fromCents, toCents } from './money.ts'
import { emptySnapshot, normalizeSnapshot, readLocalSnapshot } from './snapshot.ts'

export interface CaptureDraft {
  id: string
  source: 'photo' | 'email'
  amount: number | null
  date: string | null
  merchant: string
  rawText: string
  createdAt: string
}

export async function prepareDatabase(): Promise<Snapshot> {
  const existing = await loadSnapshot()
  if (existing) {
    await withTransaction(() => writeMeta(null))
    return existing
  }
  const migrated = readLocalSnapshot()
  const snapshot = migrated ?? emptySnapshot()
  await withTransaction(async () => {
    await writeSnapshot(snapshot)
    await writeMeta(migrated != null)
  })
  if (migrated) localStorage.removeItem('pocketnote')
  return snapshot
}

export function saveDiff(prev: Snapshot, next: Snapshot): Promise<void> {
  return enqueue(() =>
    withTransaction(async () => {
      if (JSON.stringify(prev.settings) !== JSON.stringify(next.settings) || JSON.stringify(prev.period) !== JSON.stringify(next.period)) {
        await writeSettings(next)
      }
      await syncRows(prev.accounts, next.accounts, writeAccount, deleteId('accounts'))
      await syncRows(prev.categories, next.categories, writeCategory, deleteId('categories'))
      await syncRows(prev.transactions, next.transactions, writeTransaction, deleteId('transactions'))
      await syncRows(prev.fixedExpenses, next.fixedExpenses, writeFixed, deleteId('fixed_expenses'))
      await syncRows(prev.tasks, next.tasks, writeTask, deleteId('tasks'))
      await syncRows(prev.memos, next.memos, writeMemo, deleteId('memos'))
      if (
        prev.budgetTotal !== next.budgetTotal ||
        prev.budgetStart !== next.budgetStart ||
        prev.budgetEnd !== next.budgetEnd ||
        JSON.stringify(prev.budgetByCategory) !== JSON.stringify(next.budgetByCategory)
      ) {
        await writeBudget(next)
      }
    }),
  )
}

export function replaceAll(snapshot: Snapshot): Promise<void> {
  return enqueue(() => withTransaction(() => writeSnapshot(snapshot)))
}

export function insertDraft(draft: Omit<CaptureDraft, 'id' | 'createdAt'>): Promise<CaptureDraft> {
  const row: CaptureDraft = { ...draft, id: makeId(), createdAt: new Date().toISOString() }
  return enqueue(async () => {
    await withTransaction(() => writeDraft(row))
    return row
  })
}

export function listDrafts(source?: CaptureDraft['source']): Promise<CaptureDraft[]> {
  return enqueue(async () => {
    const rows = source
      ? await queryAll(`SELECT * FROM capture_drafts WHERE source = ? ORDER BY created_at DESC`, [source])
      : await queryAll(`SELECT * FROM capture_drafts ORDER BY created_at DESC`)
    return rows.map(readDraft)
  })
}

export function deleteDraft(id: string): Promise<void> {
  return enqueue(() => withTransaction(() => run(`DELETE FROM capture_drafts WHERE id = ?`, [id])))
}

export function deleteDrafts(source: CaptureDraft['source']): Promise<void> {
  return enqueue(() => withTransaction(() => run(`DELETE FROM capture_drafts WHERE source = ?`, [source])))
}

export function replaceDrafts(source: CaptureDraft['source'], drafts: Omit<CaptureDraft, 'id' | 'createdAt'>[]): Promise<CaptureDraft[]> {
  const rows = drafts.map((draft) => ({ ...draft, id: makeId(), createdAt: new Date().toISOString() }))
  return enqueue(async () => {
    await withTransaction(async () => {
      await run(`DELETE FROM capture_drafts WHERE source = ?`, [source])
      for (const row of rows) await writeDraft(row)
    })
    return rows
  })
}

async function loadSnapshot(): Promise<Snapshot | null> {
  const settingsRows = await queryAll(`SELECT * FROM settings WHERE id = 1`)
  if (!settingsRows.length) return null
  const [accounts, categories, transactions, fixedExpenses, tasks, memos, budgetRows, budgetCategories] = await Promise.all([
    queryAll(`SELECT * FROM accounts`),
    queryAll(`SELECT * FROM categories`),
    queryAll(`SELECT * FROM transactions ORDER BY created_at DESC`),
    queryAll(`SELECT * FROM fixed_expenses`),
    queryAll(`SELECT * FROM tasks`),
    queryAll(`SELECT * FROM memos`),
    queryAll(`SELECT * FROM budget WHERE id = 1`),
    queryAll(`SELECT * FROM budget_categories`),
  ])
  const budget = budgetRows[0]
  const byCategory: Record<string, number> = {}
  for (const row of budgetCategories) byCategory[text(row.category_id)] = fromCents(num(row.amount_cents))
  return normalizeSnapshot({
    settings: readSettings(settingsRows[0]),
    accounts: accounts.map(readAccount),
    categories: categories.map(readCategory),
    transactions: transactions.map(readTransaction),
    fixedExpenses: fixedExpenses.map(readFixed),
    budgetTotal: budget && budget.total_cents != null ? fromCents(num(budget.total_cents)) : null,
    budgetStart: budget ? textOrNull(budget.start) : null,
    budgetEnd: budget ? textOrNull(budget.end) : null,
    budgetByCategory: byCategory,
    tasks: tasks.map(readTask),
    memos: memos.map(readMemo),
    period: parseJson(settingsRows[0].period_json, emptySnapshot().period),
  })
}

async function writeSnapshot(snapshot: Snapshot): Promise<void> {
  await run(`DELETE FROM accounts`)
  await run(`DELETE FROM categories`)
  await run(`DELETE FROM transactions`)
  await run(`DELETE FROM fixed_expenses`)
  await run(`DELETE FROM tasks`)
  await run(`DELETE FROM memos`)
  await run(`DELETE FROM budget`)
  await run(`DELETE FROM budget_categories`)
  await writeSettings(snapshot)
  for (const row of snapshot.accounts) await writeAccount(row)
  for (const row of snapshot.categories) await writeCategory(row)
  for (const row of snapshot.transactions) await writeTransaction(row)
  for (const row of snapshot.fixedExpenses) await writeFixed(row)
  for (const row of snapshot.tasks) await writeTask(row)
  for (const row of snapshot.memos) await writeMemo(row)
  await writeBudget(snapshot)
}

async function writeMeta(migrated: boolean | null): Promise<void> {
  await run(`INSERT OR IGNORE INTO meta (key, value) VALUES ('schema_version', '1')`)
  if (migrated != null) await run(`INSERT OR IGNORE INTO meta (key, value) VALUES ('migrated_local', ?)`, [migrated ? '1' : '0'])
}

async function writeSettings(snapshot: Snapshot): Promise<void> {
  const settings = snapshot.settings
  await run(
    `INSERT OR REPLACE INTO settings (
      id, locale, default_module, app_lock_enabled, password_hash, biometric_enabled, biometric_credential_id,
      google_email, mailbox_email, period_json
    ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      settings.locale,
      settings.defaultModule,
      bit(settings.appLockEnabled),
      settings.passwordHash,
      bit(settings.biometricEnabled),
      settings.biometricCredentialId,
      settings.googleEmail,
      settings.mailboxEmail,
      JSON.stringify(snapshot.period),
    ],
  )
}

async function writeBudget(snapshot: Snapshot): Promise<void> {
  await run(`INSERT OR REPLACE INTO budget (id, total_cents, start, end) VALUES (1, ?, ?, ?)`, [
    snapshot.budgetTotal == null ? null : toCents(snapshot.budgetTotal),
    snapshot.budgetStart,
    snapshot.budgetEnd,
  ])
  await run(`DELETE FROM budget_categories`)
  for (const [categoryId, amount] of Object.entries(snapshot.budgetByCategory)) {
    await run(`INSERT INTO budget_categories (category_id, amount_cents) VALUES (?, ?)`, [categoryId, toCents(amount)])
  }
}

async function writeAccount(row: Account): Promise<void> {
  await run(`INSERT OR REPLACE INTO accounts (id, type, name_key, custom_name, initial_cents) VALUES (?, ?, ?, ?, ?)`, [
    row.id,
    row.type,
    row.nameKey,
    row.customName,
    toCents(row.initialAmount),
  ])
}

async function writeCategory(row: Category): Promise<void> {
  await run(`INSERT OR REPLACE INTO categories (id, kind, name_key, custom_name, icon) VALUES (?, ?, ?, ?, ?)`, [
    row.id,
    row.kind,
    row.nameKey,
    row.customName,
    row.icon,
  ])
}

async function writeTransaction(row: Transaction): Promise<void> {
  await run(
    `INSERT OR REPLACE INTO transactions (
      id, type, amount_cents, date, category_id, account_id, to_account_id, note, refund_of_id, refunded, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [row.id, row.type, toCents(row.amount), row.date, row.categoryId, row.accountId, row.toAccountId, row.note, row.refundOfId, bit(row.refunded), row.createdAt],
  )
}

async function writeFixed(row: FixedExpense): Promise<void> {
  await run(
    `INSERT OR REPLACE INTO fixed_expenses (id, name, amount_cents, category_id, account_id, day_of_month, add_to_todo) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [row.id, row.name, toCents(row.amount), row.categoryId, row.accountId, row.dayOfMonth, bit(row.addToTodo)],
  )
}

async function writeTask(row: Task): Promise<void> {
  await run(
    `INSERT OR REPLACE INTO tasks (
      id, title, category_id, icon, priority, due_date, due_time, repeat, reminder, tags_json, subtasks_json, note,
      done, completed_at, board, board_placed, sort_order, created_at, repeat_series_id, fixed_expense_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      row.id,
      row.title,
      row.categoryId,
      row.icon ?? null,
      row.priority,
      row.dueDate,
      row.dueTime,
      row.repeat,
      row.reminder,
      JSON.stringify(row.tags ?? []),
      JSON.stringify(row.subtasks ?? []),
      row.note,
      bit(row.done),
      row.completedAt,
      row.board,
      bit(row.boardPlaced),
      row.sortOrder,
      row.createdAt,
      row.repeatSeriesId,
      row.fixedExpenseId,
    ],
  )
}

async function writeMemo(row: Memo): Promise<void> {
  await run(
    `INSERT OR REPLACE INTO memos (
      id, title, body, pinned, locked, categories_json, tags_json, color, font_size, created_at, updated_at, deleted_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      row.id,
      row.title,
      row.body,
      bit(row.pinned),
      bit(!!row.locked),
      JSON.stringify(row.categories ?? []),
      JSON.stringify(row.tags ?? []),
      row.color ?? null,
      row.fontSize ?? null,
      row.createdAt,
      row.updatedAt,
      row.deletedAt,
    ],
  )
}

async function writeDraft(row: CaptureDraft): Promise<void> {
  await run(
    `INSERT OR REPLACE INTO capture_drafts (id, source, amount_cents, date, merchant, raw_text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [row.id, row.source, row.amount == null ? null : toCents(row.amount), row.date, row.merchant, row.rawText, row.createdAt],
  )
}

function readSettings(row: Record<string, unknown>): Settings {
  return {
    locale: text(row.locale) as Settings['locale'],
    defaultModule: text(row.default_module) as Settings['defaultModule'],
    appLockEnabled: flag(row.app_lock_enabled),
    passwordHash: textOrNull(row.password_hash),
    biometricEnabled: flag(row.biometric_enabled),
    biometricCredentialId: textOrNull(row.biometric_credential_id),
    googleEmail: textOrNull(row.google_email),
    mailboxEmail: textOrNull(row.mailbox_email),
  }
}

function readAccount(row: Record<string, unknown>): Account {
  return {
    id: text(row.id),
    type: text(row.type) as Account['type'],
    nameKey: textOrNull(row.name_key),
    customName: textOrNull(row.custom_name),
    initialAmount: fromCents(num(row.initial_cents)),
  }
}

function readCategory(row: Record<string, unknown>): Category {
  return {
    id: text(row.id),
    kind: text(row.kind) as Category['kind'],
    nameKey: textOrNull(row.name_key),
    customName: textOrNull(row.custom_name),
    icon: text(row.icon),
  }
}

function readTransaction(row: Record<string, unknown>): Transaction {
  return {
    id: text(row.id),
    type: text(row.type) as Transaction['type'],
    amount: fromCents(num(row.amount_cents)),
    date: text(row.date),
    categoryId: textOrNull(row.category_id),
    accountId: textOrNull(row.account_id),
    toAccountId: textOrNull(row.to_account_id),
    note: text(row.note),
    refundOfId: textOrNull(row.refund_of_id),
    refunded: flag(row.refunded),
    createdAt: text(row.created_at),
  }
}

function readFixed(row: Record<string, unknown>): FixedExpense {
  return {
    id: text(row.id),
    name: text(row.name),
    amount: fromCents(num(row.amount_cents)),
    categoryId: text(row.category_id),
    accountId: text(row.account_id),
    dayOfMonth: num(row.day_of_month),
    addToTodo: flag(row.add_to_todo),
  }
}

function readTask(row: Record<string, unknown>): Task {
  return {
    id: text(row.id),
    title: text(row.title),
    categoryId: text(row.category_id),
    icon: textOrNull(row.icon) ?? undefined,
    priority: (textOrNull(row.priority) as Task['priority']) ?? null,
    dueDate: textOrNull(row.due_date),
    dueTime: textOrNull(row.due_time),
    repeat: (textOrNull(row.repeat) as Task['repeat']) ?? null,
    reminder: text(row.reminder) as Task['reminder'],
    tags: parseJson<string[]>(row.tags_json, []),
    subtasks: parseJson<Subtask[]>(row.subtasks_json, []),
    note: text(row.note),
    done: flag(row.done),
    completedAt: textOrNull(row.completed_at),
    board: text(row.board) as Task['board'],
    boardPlaced: flag(row.board_placed),
    sortOrder: num(row.sort_order),
    createdAt: text(row.created_at),
    repeatSeriesId: textOrNull(row.repeat_series_id),
    fixedExpenseId: textOrNull(row.fixed_expense_id),
  }
}

function readMemo(row: Record<string, unknown>): Memo {
  return {
    id: text(row.id),
    title: text(row.title),
    body: text(row.body),
    pinned: flag(row.pinned),
    locked: flag(row.locked),
    categories: parseJson<string[]>(row.categories_json, []),
    tags: parseJson<string[]>(row.tags_json, []),
    color: textOrNull(row.color) ?? undefined,
    fontSize: row.font_size == null ? undefined : num(row.font_size),
    createdAt: text(row.created_at),
    updatedAt: text(row.updated_at),
    deletedAt: textOrNull(row.deleted_at),
  }
}

function readDraft(row: Record<string, unknown>): CaptureDraft {
  return {
    id: text(row.id),
    source: text(row.source) as CaptureDraft['source'],
    amount: row.amount_cents == null ? null : fromCents(num(row.amount_cents)),
    date: textOrNull(row.date),
    merchant: text(row.merchant),
    rawText: text(row.raw_text),
    createdAt: text(row.created_at),
  }
}

async function syncRows<T extends { id: string }>(prev: T[], next: T[], upsert: (row: T) => Promise<void>, remove: (id: string) => Promise<void>) {
  const before = new Map(prev.map((row) => [row.id, JSON.stringify(row)]))
  const after = new Map(next.map((row) => [row.id, row]))
  for (const [id, row] of after) {
    if (before.get(id) !== JSON.stringify(row)) await upsert(row)
  }
  for (const id of before.keys()) {
    if (!after.has(id)) await remove(id)
  }
}

function deleteId(table: string): (id: string) => Promise<void> {
  return (id) => run(`DELETE FROM ${table} WHERE id = ?`, [id])
}

function parseJson<T>(value: unknown, fallback: T): T {
  if (typeof value !== 'string') return fallback
  try {
    return JSON.parse(value) as T
  } catch {
    return fallback
  }
}

function text(value: unknown): string {
  return value == null ? '' : String(value)
}

function textOrNull(value: unknown): string | null {
  if (value == null || value === '') return null
  return String(value)
}

function num(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function bit(value: boolean): number {
  return value ? 1 : 0
}

function flag(value: unknown): boolean {
  return value === true || value === 1 || value === '1'
}
