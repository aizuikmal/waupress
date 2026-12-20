// ← wp-includes/capabilities.php, class-wp-roles.php
// Roles and their capabilities come from the wp_user_roles option, as in WordPress.
import type { WP } from '../wp-settings';
import { get_option } from './option';
import { get_user_role, type WP_User } from './user';

type Roles = Record<string, { name: string; capabilities: Record<string, boolean> }>;

// A user's capabilities, looked up once per request.
const cache = new WeakMap<WP, Map<number, Record<string, boolean>>>();
async function capabilities(wp: WP, user: WP_User): Promise<Record<string, boolean>> {
	const mine = cache.get(wp) ?? new Map();
	cache.set(wp, mine);
	if (!mine.has(user.ID)) {
		const roles = (await get_option(wp, 'wp_user_roles', {})) as Roles;
		mine.set(user.ID, roles[await get_user_role(wp.db, user.ID)]?.capabilities ?? {});
	}
	return mine.get(user.ID)!;
}

// @ports wp-includes/capabilities.php map_meta_cap 7.2 (the rules our screens meet so far)
async function map_meta_cap(wp: WP, capability: string): Promise<string[]> {
	if (capability === 'manage_links') return wp.options.get('link_manager_enabled') === '1' ? ['manage_links'] : ['do_not_allow'];
	return [capability];
}

// @ports wp-includes/capabilities.php user_can 7.2
export async function user_can(wp: WP, user: WP_User | null, capability: string): Promise<boolean> {
	if (!user) return false;
	const caps = await capabilities(wp, user);
	return (await map_meta_cap(wp, capability)).every(c => !!caps[c]);
}

// @ports wp-includes/capabilities.php current_user_can 7.2
export const current_user_can = (wp: WP, capability: string) => user_can(wp, wp.user, capability);
