// What the reference registers for one of Divi's prebuilt bundles on an admin page, as a dump records it (epanel.json, npm run
// upstream epanel): the handles the step registers, its changes to registered handles' extra fields, and what it queues.
// Placeholders: {{siteurl}} and {{nonce:<action>}}. The theme's names in it (its localized strings) go through brand_theme().
import type { WP } from '../../../../wp-settings';
import { wp_enqueue_script, wp_enqueue_style, wp_override_extra, wp_register, type Entry } from '../../../../wp-includes/class-wp-scripts';
import { wp_create_nonce } from '../../../../wp-includes/pluggable';
import { brand_theme } from '../../../../brand';
import { wp_json_encode } from '../../../../wp-includes/functions';

type Kind = 'scripts' | 'styles';
export type DumpedAssets = { registered: Record<Kind, Record<string, Entry>>; extra: Partial<Record<Kind, Record<string, Record<string, unknown>>>>; queue: Record<Kind, string[]> };

export const fill_dumped = <T>(wp: WP, v: T): T => JSON.parse(brand_theme(wp, JSON.stringify(v)).replaceAll('{{siteurl}}', wp.siteurl).replace(/\{\{nonce:([^}]+)\}\}/g, (_m, a: string) => wp_create_nonce(wp, a)));

// A step's registrations, its changes to registered handles and what it queues, in that order.
export function apply_dumped_assets(wp: WP, delta: unknown) {
	const d = delta as DumpedAssets;
	for (const kind of ['scripts', 'styles'] as const) {
		for (const [handle, entry] of Object.entries(d.registered[kind])) wp_register(wp, kind, handle, fill_dumped(wp, entry));
		for (const [handle, fields] of Object.entries(fill_dumped(wp, d.extra[kind] ?? {}))) wp_override_extra(wp, kind, handle, fields);
	}
	wp_enqueue_script(wp, ...d.queue.scripts);
	wp_enqueue_style(wp, ...d.queue.styles);
}

// A value as wp_localize_script encodes a nested one (JSON_HEX_TAG | JSON_UNESCAPED_SLASHES).
export const localized_json = (v: unknown) => wp_json_encode(v, { hex_tag: true, unescaped_slashes: true });
// A dumped step with this site's values in its {{json:<name>}} holes (each given already encoded, as localized_json does)
// and {{siteurl_json}} (the site URL in a script's data that escaped its slashes).
export function fill_values(wp: WP, delta: unknown, values: Record<string, string>): DumpedAssets {
	return JSON.parse(JSON.stringify(delta)
		.replace(/\{\{json:(\w+)\}\}/g, (_m, k: string) => {
			if (!(k in values)) throw new Error(`The dumped value {{json:${k}}} has no value here.`);
			return JSON.stringify(values[k]).slice(1, -1);
		})
		.replaceAll('{{siteurl_json}}', JSON.stringify(wp.siteurl.replaceAll('/', '\\/')).slice(1, -1))) as DumpedAssets;
}
