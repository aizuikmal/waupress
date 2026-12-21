// ← wp-includes/icons.php, class-wp-icons-registry.php
// The core-admin icons as wp_get_icon() prints them (src/wp-includes/admin-icons.json, npm run upstream registry).
import icons from './admin-icons.json' with { type: 'json' };

const NAMES = icons.names as Record<string, string>;
const DASHICONS = icons.dashicons as Record<string, string>;

// @ports wp-includes/icons.php wp_get_icon 7.2 (no label)
export const wp_get_icon = (name: string, size = 24) =>
	size === 24 ? NAMES[name] ?? '' : (NAMES[name] ?? '').replace('height="24" width="24"', `height="${size}" width="${size}"`);

// @ports wp-includes/class-wp-icons-registry.php WP_Icons_Registry::get_admin_icon_name_for_dashicon 7.2
export const get_admin_icon_name_for_dashicon = (dashicon: string): string | null => DASHICONS[dashicon] ?? null;

// @ports wp-includes/icons.php wp_is_valid_icon_name 7.2
export const wp_is_valid_icon_name = (name: string) => /^[a-z0-9](?:[a-z0-9_-]*[a-z0-9])?\/[a-z0-9](?:[a-z0-9_-]*[a-z0-9])?$/.test(name);
