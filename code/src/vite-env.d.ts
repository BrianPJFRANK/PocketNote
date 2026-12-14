/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_GOOGLE_WEB_CLIENT_ID?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

declare module '*.wasm?url' {
  const url: string
  export default url
}

declare module 'sql.js' {
  interface Statement {
    bind(values?: unknown[]): boolean
    step(): boolean
    getAsObject(): Record<string, unknown>
    free(): void
  }
  interface Database {
    run(sql: string, values?: unknown[]): Database
    exec(sql: string): void
    prepare(sql: string): Statement
    export(): Uint8Array
  }
  interface SqlJsStatic {
    Database: new (data?: ArrayLike<number>) => Database
  }
  function initSqlJs(config?: { locateFile?: (file: string) => string }): Promise<SqlJsStatic>
  export default initSqlJs
}
