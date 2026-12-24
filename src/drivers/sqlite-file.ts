// Database driver: a SQLite file on disk, through Node's built-in node:sqlite (Node 22.5 or newer, no native build).
// It answers in D1's shape (src/drivers/types.ts), with D1's rules for values: true/false are stored as 1/0, and
// undefined is refused, as D1 refuses it.
import { DatabaseSync, type StatementSync, type SQLInputValue } from 'node:sqlite';
import type { Database, Result, Statement } from './types';

const value = (v: unknown): SQLInputValue => {
	if (v === undefined) throw new Error('D1_TYPE_ERROR: Type \'undefined\' not supported for value \'undefined\'');
	if (typeof v === 'boolean') return v ? 1 : 0;
	if (v === null || typeof v === 'number' || typeof v === 'bigint' || typeof v === 'string' || v instanceof Uint8Array) return v;
	if (v instanceof ArrayBuffer) return new Uint8Array(v);
	throw new Error(`D1_TYPE_ERROR: Type '${typeof v}' not supported for value '${String(v)}'`);
};

class SqliteStatement implements Statement {
	constructor(private db: DatabaseSync, private sql: string, private values: SQLInputValue[] = []) {}

	bind(...values: unknown[]): Statement {
		return new SqliteStatement(this.db, this.sql, values.map(value));
	}

	private stmt(): StatementSync {
		return this.db.prepare(this.sql);
	}

	// Runs the statement: rows for a statement that returns columns (SELECT, RETURNING), the changes either way.
	exec<T>(): Result<T> {
		const stmt = this.stmt();
		if (stmt.columns().length) {
			const before = this.db.prepare('SELECT changes() AS c, last_insert_rowid() AS r');
			const results = stmt.all(...this.values).map(row => ({ ...row }) as T);
			const after = before.get() as { c: number; r: number };
			const writes = /^\s*(insert|update|delete|replace|with)/i.test(this.sql);
			return { results, success: true, meta: { changes: writes ? Number(after.c) : 0, last_row_id: Number(after.r) } };
		}
		const r = stmt.run(...this.values);
		return { results: [], success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
	}

	async first<T>(column?: string): Promise<T | null> {
		const row = this.stmt().get(...this.values) as Record<string, unknown> | undefined;
		if (!row) return null;
		if (column === undefined) return { ...row } as T;
		if (!(column in row)) throw new Error(`D1_COLUMN_NOTFOUND: Column not found (${column})`);
		return row[column] as T;
	}

	async all<T>(): Promise<Result<T>> {
		return this.exec<T>();
	}

	async run<T>(): Promise<Result<T>> {
		return this.exec<T>();
	}
}

export class SqliteFile implements Database {
	private db: DatabaseSync;

	constructor(path: string) {
		this.db = new DatabaseSync(path);
		this.db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
	}

	prepare(sql: string): Statement {
		return new SqliteStatement(this.db, sql);
	}

	// All or nothing, as D1's batch.
	async batch<T>(statements: Statement[]): Promise<Result<T>[]> {
		this.db.exec('BEGIN');
		try {
			const out = statements.map(s => (s as SqliteStatement).exec<T>());
			this.db.exec('COMMIT');
			return out;
		} catch (e) {
			this.db.exec('ROLLBACK');
			throw e;
		}
	}

	// For the installer: a whole SQL file at once.
	exec_file(sql: string): void {
		this.db.exec(sql);
	}

	close(): void {
		this.db.close();
	}
}
