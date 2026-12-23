export type Env = {
	DB: D1Database;
	ASSETS: Fetcher;
	UPLOADS: R2Bucket; // wp-content/uploads
	IMAGES: ImagesBinding; // resize, crop, rotate, flip
	AUTH_KEY: string; // secret for cookies and nonces (wrangler secret put AUTH_KEY)
	MAILPIT_URL?: string; // local dev only: send email to Mailpit, e.g. http://localhost:8025
	LOCAL_IMAGE_OPS?: string; // local dev only: crop and flip in JS (wrangler's Images emulator cannot)
	BRAND_THEME?: string; // '1': the theme's own names (Divi) printed as ours (BINA), see src/brand.ts. Off by default
};
