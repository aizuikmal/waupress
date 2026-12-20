export type Env = {
	DB: D1Database;
	ASSETS: Fetcher;
	AUTH_KEY: string; // secret for cookies and nonces (wrangler secret put AUTH_KEY)
	MAILPIT_URL?: string; // local dev only: send email to Mailpit, e.g. http://localhost:8025
};
