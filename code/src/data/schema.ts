export const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  locale TEXT NOT NULL,
  default_module TEXT NOT NULL,
  app_lock_enabled INTEGER NOT NULL,
  password_hash TEXT,
  biometric_enabled INTEGER NOT NULL,
  biometric_credential_id TEXT,
  google_email TEXT,
  mailbox_email TEXT,
  period_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  name_key TEXT,
  custom_name TEXT,
  initial_cents INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  name_key TEXT,
  custom_name TEXT,
  icon TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  date TEXT NOT NULL,
  category_id TEXT,
  account_id TEXT,
  to_account_id TEXT,
  note TEXT NOT NULL,
  refund_of_id TEXT,
  refunded INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS fixed_expenses (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  category_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  day_of_month INTEGER NOT NULL,
  add_to_todo INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  category_id TEXT NOT NULL,
  icon TEXT,
  priority TEXT,
  due_date TEXT,
  due_time TEXT,
  repeat TEXT,
  reminder TEXT NOT NULL,
  tags_json TEXT NOT NULL,
  subtasks_json TEXT NOT NULL,
  note TEXT NOT NULL,
  done INTEGER NOT NULL,
  completed_at TEXT,
  board TEXT NOT NULL,
  board_placed INTEGER NOT NULL,
  sort_order INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  repeat_series_id TEXT,
  fixed_expense_id TEXT
);
CREATE TABLE IF NOT EXISTS memos (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  pinned INTEGER NOT NULL,
  locked INTEGER NOT NULL,
  categories_json TEXT NOT NULL,
  tags_json TEXT NOT NULL,
  color TEXT,
  font_size INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE TABLE IF NOT EXISTS budget (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  total_cents INTEGER,
  start TEXT,
  end TEXT
);
CREATE TABLE IF NOT EXISTS budget_categories (
  category_id TEXT PRIMARY KEY,
  amount_cents INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS capture_drafts (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  amount_cents INTEGER,
  date TEXT,
  merchant TEXT NOT NULL,
  raw_text TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS transactions_date ON transactions (date);
CREATE INDEX IF NOT EXISTS transactions_account ON transactions (account_id);
CREATE INDEX IF NOT EXISTS tasks_due ON tasks (due_date);
CREATE INDEX IF NOT EXISTS tasks_fixed ON tasks (fixed_expense_id);
CREATE INDEX IF NOT EXISTS memos_deleted ON memos (deleted_at);
`
