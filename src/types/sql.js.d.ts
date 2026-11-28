declare module 'sql.js' {
  export interface QueryExecResult {
    columns: string[];
    values: Array<Array<string | number | Uint8Array | null>>;
  }

  export interface Statement {
    bind(values?: Array<string | number | Uint8Array | null> | Record<string, string | number | Uint8Array | null>): boolean;
    step(): boolean;
    getAsObject(params?: Record<string, string | number | Uint8Array | null>): Record<string, string | number | Uint8Array | null>;
    free(): boolean;
    reset(): void;
  }

  export interface Database {
    run(sql: string, params?: Array<string | number | Uint8Array | null> | Record<string, string | number | Uint8Array | null>): Database;
    exec(sql: string): QueryExecResult[];
    prepare(sql: string): Statement;
    export(): Uint8Array;
    close(): void;
  }

  export interface SqlJsStatic {
    Database: new (data?: ArrayLike<number> | Buffer | null) => Database;
  }

  export default function initSqlJs(config?: {
    locateFile?: (file: string) => string;
  }): Promise<SqlJsStatic>;
}
