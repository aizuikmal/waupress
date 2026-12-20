// ← wp-includes/option.php
import { maybe_serialize, maybe_unserialize, type PhpValue } from '../php';
import type { WP } from '../wp-settings';

// @ports wp-includes/option.php wp_load_alloptions 7.2
export async function wp_load_alloptions(db: D1Database): Promise<Map<string, string>> {
	const { results } = await db.prepare(
		`SELECT option_name, option_value FROM wp_options WHERE autoload IN ('yes','on','auto-on','auto')`,
	).all<{ option_name: string; option_value: string }>();
	return new Map(results.map(r => [r.option_name, r.option_value]));
}

// @ports wp-includes/option.php get_option 7.2
export async function get_option(wp: WP, name: string, fallback: PhpValue = false): Promise<PhpValue> {
	if (!wp.options.has(name)) {
		const row = await wp.db.prepare('SELECT option_value FROM wp_options WHERE option_name = ?').bind(name).first<{ option_value: string }>();
		if (!row) return fallback;
		wp.options.set(name, row.option_value);
	}
	return maybe_unserialize(wp.options.get(name)!);
}

// @ports wp-includes/option.php update_option 7.2
export async function update_option(wp: WP, name: string, value: PhpValue): Promise<void> {
	const v = maybe_serialize(value);
	await wp.db.prepare(
		'INSERT INTO wp_options (option_name, option_value) VALUES (?, ?) ON CONFLICT(option_name) DO UPDATE SET option_value = excluded.option_value',
	).bind(name, v).run();
	wp.options.set(name, v);
}
