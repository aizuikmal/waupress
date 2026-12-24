// ← wp-includes/class-wp-session-tokens.php + class-wp-user-meta-session-tokens.php
// Sessions live in wp_usermeta 'session_tokens', keyed by sha256(token), exactly as WordPress stores them.
import type { Database } from '../drivers/types';
import { createHash, randomBytes } from 'node:crypto';
import type { PhpValue } from '../php';
import { get_user_meta, update_user_meta } from './user';

type Session = { expiration: number; ip: string; ua: string; login: number };

export class WP_Session_Tokens {
	constructor(private db: Database, private user_id: number) {}

	private hash = (token: string) => createHash('sha256').update(token).digest('hex');

	private async all(): Promise<Record<string, Session>> {
		const v = await get_user_meta(this.db, this.user_id, 'session_tokens');
		return v && typeof v === 'object' ? (v as unknown as Record<string, Session>) : {};
	}

	private async save(sessions: Record<string, Session>) {
		const now = Date.now() / 1000;
		for (const [k, s] of Object.entries(sessions)) if (s.expiration < now) delete sessions[k];
		await update_user_meta(this.db, this.user_id, 'session_tokens', sessions as unknown as PhpValue);
	}

	// @ports wp-includes/class-wp-session-tokens.php WP_Session_Tokens::create 7.2
	async create(expiration: number, req: Request): Promise<string> {
		const token = randomBytes(32).toString('base64url').slice(0, 43);
		const sessions = await this.all();
		sessions[this.hash(token)] = {
			expiration,
			ip: req.headers.get('cf-connecting-ip') ?? '127.0.0.1',
			ua: req.headers.get('user-agent') ?? '',
			login: Math.floor(Date.now() / 1000),
		};
		await this.save(sessions);
		return token;
	}

	// @ports wp-includes/class-wp-session-tokens.php WP_Session_Tokens::verify 7.2
	async verify(token: string): Promise<boolean> {
		const s = (await this.all())[this.hash(token)];
		return !!s && s.expiration >= Date.now() / 1000;
	}

	// @ports wp-includes/class-wp-session-tokens.php WP_Session_Tokens::destroy 7.2
	async destroy(token: string) {
		const sessions = await this.all();
		delete sessions[this.hash(token)];
		await this.save(sessions);
	}

	// @ports wp-includes/class-wp-session-tokens.php WP_Session_Tokens::get_all 7.2 (the sessions still valid)
	async get_all(): Promise<Session[]> {
		const now = Date.now() / 1000;
		return Object.values(await this.all()).filter(s => s.expiration >= now);
	}

	// @ports wp-includes/class-wp-session-tokens.php WP_Session_Tokens::destroy_others 7.2
	async destroy_others(token_to_keep: string) {
		const keep = (await this.all())[this.hash(token_to_keep)];
		await update_user_meta(this.db, this.user_id, 'session_tokens', (keep ? { [this.hash(token_to_keep)]: keep } : {}) as unknown as PhpValue);
	}

	// @ports wp-includes/class-wp-session-tokens.php WP_Session_Tokens::destroy_all 7.2
	async destroy_all() {
		await update_user_meta(this.db, this.user_id, 'session_tokens', {} as unknown as PhpValue);
	}
}
