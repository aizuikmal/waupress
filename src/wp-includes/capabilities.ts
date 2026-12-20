// ← wp-includes/capabilities.php, class-wp-roles.php
// The five core roles and the capabilities our screens ask about so far. Add caps as features need them.
import { get_user_role, type WP_User } from './user';

const CAPS: Record<string, string[]> = {
	administrator: ['manage_options', 'edit_posts', 'read'],
	editor: ['edit_posts', 'read'],
	author: ['edit_posts', 'read'],
	contributor: ['edit_posts', 'read'],
	subscriber: ['read'],
};

// @ports wp-includes/capabilities.php user_can 7.2 (core roles only)
export async function user_can(db: D1Database, user: WP_User, capability: string): Promise<boolean> {
	return CAPS[await get_user_role(db, user.ID)]?.includes(capability) ?? false;
}
