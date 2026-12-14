// Android opens pocketnote.db through Capacitor SQLite. The browser uses sql.js
// with the same SQL statements, because jeep-sqlite cannot load the sql.js 1.17 wasm.
import { Capacitor } from '@capacitor/core'
import { SCHEMA } from './schema.ts'
import wasmUrl from 'sql.js/dist/sql-wasm-browser.wasm?url'

interface SqlStatement {
  bind(values: unknown[]): boolean
  step(): boolean
  getAsObject(): Record<string, unknown>
  free(): void
}

interface SqlDatabase {
  run(sql: string, values?: unknown[]): SqlDatabase
  exec(sql: string): void
  prepare(sql: string): SqlStatement
  export(): Uint8Array
}

interface SqlJsStatic {
  Database: new (data?: ArrayLike<number>) => SqlDatabase
}

interface Connection {
  execute(sql: string): Promise<void>
  run(sql: string, values?: unknown[]): Promise<void>
  query(sql: string, values?: unknown[]): Promise<Record<string, unknown>[]>
  begin(): Promise<void>
  commit(): Promise<void>
  rollback(): Promise<void>
  persist(): Promise<void>
}

const STORE = 'pocketnote-db'
const FILE = 'pocketnote'

let connection: Connection | null = null
let queue: Promise<void> = Promise.resolve()

export async function openDatabase(): Promise<void> {
  if (connection) return
  connection = Capacitor.getPlatform() === 'web' ? await openWeb() : await openNative()
  await connection.execute(SCHEMA)
  await connection.persist()
}

export function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job)
  queue = run.then(
    () => undefined,
    () => undefined,
  )
  return run
}

export async function withTransaction(job: () => Promise<void>): Promise<void> {
  const db = required()
  await db.begin()
  try {
    await job()
    await db.commit()
  } catch (error) {
    await db.rollback().catch(() => undefined)
    throw error
  }
  await db.persist()
}

export function queryAll(statement: string, values: unknown[] = []): Promise<Record<string, unknown>[]> {
  return required().query(statement, values)
}

export function run(statement: string, values: unknown[] = []): Promise<void> {
  return required().run(statement, values)
}

function required(): Connection {
  if (!connection) throw new Error('database is not open')
  return connection
}

async function openNative(): Promise<Connection> {
  const { CapacitorSQLite, SQLiteConnection } = await import('@capacitor-community/sqlite')
  const sqlite = new SQLiteConnection(CapacitorSQLite)
  const name = 'pocketnote'
  const existing = await sqlite.isConnection(name, false).catch(() => ({ result: false }))
  const db = existing.result ? await sqlite.retrieveConnection(name, false) : await sqlite.createConnection(name, false, 'no-encryption', 1, false)
  await db.open()
  return {
    execute: (sql) => db.execute(sql, false).then(() => undefined),
    run: (sql, values) => db.run(sql, values ?? [], false).then(() => undefined),
    query: async (sql, values) => {
      const result = await db.query(sql, values ?? [])
      return (result.values ?? []) as Record<string, unknown>[]
    },
    begin: () => db.beginTransaction().then(() => undefined),
    commit: () => db.commitTransaction().then(() => undefined),
    rollback: () => db.rollbackTransaction().then(() => undefined),
    persist: () => Promise.resolve(),
  }
}

async function openWeb(): Promise<Connection> {
  const imported = (await import('sql.js')) as { default: (config?: { locateFile?: (file: string) => string }) => Promise<SqlJsStatic> }
  const SQL = await imported.default({ locateFile: () => wasmUrl })
  const saved = await readFile()
  const db = saved ? new SQL.Database(saved) : new SQL.Database()
  return {
    execute: async (sql) => {
      db.exec(sql)
    },
    run: async (sql, values) => {
      db.run(sql, values)
    },
    query: async (sql, values) => {
      const statement = db.prepare(sql)
      if (values?.length) statement.bind(values)
      const rows: Record<string, unknown>[] = []
      while (statement.step()) rows.push(statement.getAsObject())
      statement.free()
      return rows
    },
    begin: async () => {
      db.run('BEGIN')
    },
    commit: async () => {
      db.run('COMMIT')
    },
    rollback: async () => {
      db.run('ROLLBACK')
    },
    persist: () => writeFile(db.export()),
  }
}

function readFile(): Promise<Uint8Array | null> {
  return withStore('readonly', (store) => store.get(FILE) as IDBRequest<Uint8Array | undefined>).then((value) => value ?? null)
}

function writeFile(bytes: Uint8Array): Promise<void> {
  return withStore('readwrite', (store) => store.put(bytes, FILE)).then(() => undefined)
}

function withStore<T>(mode: IDBTransactionMode, use: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(STORE, 1)
    open.onupgradeneeded = () => open.result.createObjectStore('files')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const database = open.result
      const transaction = database.transaction('files', mode)
      const request = use(transaction.objectStore('files'))
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    }
  })
}
