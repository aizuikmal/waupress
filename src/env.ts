export type Env = {
	DB: D1Database;
	ASSETS: Fetcher;
	AUTH_KEY: string; // secret for cookies and nonces (wrangler secret put AUTH_KEY)
};
