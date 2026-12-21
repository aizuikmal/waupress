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
		const caps = { ...roles[await get_user_role(wp.db, user.ID)]?.capabilities };
		// @ports wp-includes/capabilities.php wp_maybe_grant_site_health_caps 7.2
		if (caps.install_plugins) caps.view_site_health_checks = true;
		// @ports wp-includes/capabilities.php wp_maybe_grant_install_languages_cap 7.2
		if (caps.update_core || caps.install_plugins || caps.update_plugins || caps.update_themes) caps.install_languages = true;
		mine.set(user.ID, caps);
	}
	return mine.get(user.ID)!;
}

// @ports wp-includes/capabilities.php map_meta_cap 7.2 (the rules our screens meet so far)
async function map_meta_cap(wp: WP, capability: string): Promise<string[]> {
	switch (capability) {
		case 'manage_links': return wp.options.get('link_manager_enabled') === '1' ? ['manage_links'] : ['do_not_allow'];
		case 'customize': return ['edit_theme_options'];
		case 'export_others_personal_data': case 'erase_others_personal_data': case 'manage_privacy_options': return ['manage_options'];
		case 'create_posts': return ['edit_posts'];
		case 'edit_css': case 'unfiltered_html': return ['unfiltered_html']; // single site
	}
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

// @ports wp-includes/capabilities.php map_meta_cap 7.2 (edit_post / delete_post for posts and pages)
// The primitive caps needed to edit or delete one post, then checked against the user's role.
export async function can_post(wp: WP, post: { post_author: number; post_status: string; post_type: string; ID: number }, action: 'edit' | 'delete'): Promise<boolean> {
	if (!wp.user) return false;
	const type = post.post_type === 'page' ? 'pages' : 'posts';
	let status = post.post_status;
	if (status === 'trash') status = String((await wp.db.prepare("SELECT meta_value v FROM wp_postmeta WHERE post_id = ? AND meta_key = '_wp_trash_meta_status'").bind(post.ID).first<{ v: string }>())?.v ?? '');
	const published = status === 'publish' || status === 'future';
	const caps: string[] = [];
	if (post.post_author === wp.user.ID) {
		caps.push(published ? `${action}_published_${type}` : `${action}_${type}`);
	} else {
		caps.push(`${action}_others_${type}`);
		if (published) caps.push(`${action}_published_${type}`);
		else if (status === 'private') caps.push(`${action}_private_${type}`);
	}
	for (const cap of caps) if (!(await user_can(wp, wp.user, cap))) return false;
	return true;
}
