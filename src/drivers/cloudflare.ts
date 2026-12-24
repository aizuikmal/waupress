// The Cloudflare drivers are the Worker's own bindings (D1, R2, Images, assets), passed through as they are. These
// assignments only make `tsc` prove that each binding has the shape src/drivers/types.ts asks for.
import type { Assets, Database, Images, Storage } from './types';

export const d1 = (db: D1Database): Database => db;
export const r2 = (bucket: R2Bucket): Storage => bucket;
export const cloudflare_images = (images: ImagesBinding): Images => images;
export const workers_assets = (assets: Fetcher): Assets => assets;
