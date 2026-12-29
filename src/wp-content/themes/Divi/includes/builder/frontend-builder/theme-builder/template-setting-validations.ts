// ← wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/template-setting-validations.php: whether a request
// (its type, subtype and id: ET_Theme_Builder_Request) fulfills a template setting ("use on" / "exclude from" a condition). The
// setting is its id split at the separator (`singular:post_type:post:id:12` -> ['singular', 'post_type', 'post', 'id', '12']).
// No hooks in this module: theme-builder.ts names these in the flat template settings.
import type { WP } from '../../../../../../../wp-settings';
import { apply_filters } from '../../../../../../../wp-includes/plugin';
import { get_post_ancestors } from '../../../../../../../wp-includes/post';
import { has_term, term_is_ancestor_of } from '../../../../../../../wp-includes/taxonomy';
import { intval } from './theme-builder';

export type Validate = (wp: WP, type: string, subtype: string, id: number, setting: string[]) => Promise<boolean> | boolean;

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/template-setting-validations.php et_theme_builder_template_setting_filter_validation_object_id 4.27.6
const et_theme_builder_template_setting_filter_validation_object_id = async (wp: WP, id: number, type: string, subtype: string) =>
	intval(await apply_filters(wp, 'et_theme_builder_template_setting_filter_validation_id', id, type, subtype));

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/template-setting-validations.php et_theme_builder_template_setting_validate_homepage 4.27.6
export const et_theme_builder_template_setting_validate_homepage: Validate = (_wp, type) => type === 'front_page';

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/template-setting-validations.php et_theme_builder_template_setting_validate_singular_post_type_all 4.27.6
export const et_theme_builder_template_setting_validate_singular_post_type_all: Validate = (wp, type, subtype, id, setting) => {
	if (type === 'front_page' && setting[2] === 'page' && id === intval(wp.options.get('page_on_front') ?? 0)) {
		// Cover the homepage as well.
		return true;
	}
	return type === 'singular' && subtype === setting[2];
};

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/template-setting-validations.php et_theme_builder_template_setting_validate_archive_post_type 4.27.6
export const et_theme_builder_template_setting_validate_archive_post_type: Validate = (_wp, type, subtype, _id, setting) => type === 'archive' && subtype === setting[2];

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/template-setting-validations.php et_theme_builder_template_setting_validate_singular_post_type_id 4.27.6
export const et_theme_builder_template_setting_validate_singular_post_type_id: Validate = async (wp, type, _subtype, id, setting) => {
	const object_id = await et_theme_builder_template_setting_filter_validation_object_id(wp, intval(setting[4]), 'post', setting[2]);
	// Cover the special case where the post selected is assigned as the website homepage.
	return (type === 'front_page' && id === object_id) || (type === 'singular' && id === object_id);
};

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/template-setting-validations.php et_theme_builder_template_setting_validate_singular_post_type_children_id 4.27.6
export const et_theme_builder_template_setting_validate_singular_post_type_children_id: Validate = async (wp, type, _subtype, id, setting) => {
	if (type !== 'singular') return false;
	const object_id = await et_theme_builder_template_setting_filter_validation_object_id(wp, intval(setting[5]), 'post', setting[2]);
	return (await get_post_ancestors(wp, id)).includes(object_id);
};

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/template-setting-validations.php et_theme_builder_template_setting_validate_singular_taxonomy_term_id 4.27.6
export const et_theme_builder_template_setting_validate_singular_taxonomy_term_id: Validate = async (wp, type, _subtype, id, setting) => {
	if (type !== 'singular') return false;
	const taxonomy = setting[2];
	const object_id = await et_theme_builder_template_setting_filter_validation_object_id(wp, intval(setting[5]), 'taxonomy', taxonomy);
	return has_term(wp, object_id, taxonomy, id);
};

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/template-setting-validations.php et_theme_builder_template_setting_validate_archive_all 4.27.6
export const et_theme_builder_template_setting_validate_archive_all: Validate = (_wp, type) => ['archive', 'term', 'author', 'date'].includes(type);

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/template-setting-validations.php et_theme_builder_template_setting_validate_archive_taxonomy_all 4.27.6
export const et_theme_builder_template_setting_validate_archive_taxonomy_all: Validate = (_wp, type, subtype, _id, setting) => type === 'term' && subtype === setting[2];

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/template-setting-validations.php et_theme_builder_template_setting_validate_archive_taxonomy_term_id 4.27.6
export const et_theme_builder_template_setting_validate_archive_taxonomy_term_id: Validate = async (wp, type, subtype, id, setting) => {
	const taxonomy = setting[2];
	const object_id = await et_theme_builder_template_setting_filter_validation_object_id(wp, intval(setting[5]), 'post', taxonomy);
	if (type === 'term' && subtype === taxonomy) {
		// Exact match.
		if (id === object_id) return true;
		// Specified setting term id is an ancestor of the request term id ($id).
		if (await term_is_ancestor_of(wp, object_id, id, taxonomy)) return true;
	}
	return false;
};

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/template-setting-validations.php et_theme_builder_template_setting_validate_archive_user_all 4.27.6
export const et_theme_builder_template_setting_validate_archive_user_all: Validate = (_wp, type) => type === 'author';

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/template-setting-validations.php et_theme_builder_template_setting_validate_archive_user_id 4.27.6
export const et_theme_builder_template_setting_validate_archive_user_id: Validate = (_wp, type, _subtype, id, setting) => type === 'author' && id === intval(setting[3]);

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/template-setting-validations.php et_theme_builder_template_setting_validate_archive_user_role 4.27.6
// @ports wp-includes/capabilities.php is_super_admin 7.2 (a single site: a user who may delete users)
// (the request's id as a user's, whatever the request: a super admin matches "administrator" on any request whose id is theirs)
export const et_theme_builder_template_setting_validate_archive_user_role: Validate = async (wp, type, _subtype, id, setting) => {
	const { get_user_by } = await import('../../../../../../../wp-includes/user');
	const user = id ? await get_user_by(wp.db, 'id', id) : null; // get_userdata()
	if (!user) return false;
	const { maybe_unserialize } = await import('../../../../../../../php');
	const caps = maybe_unserialize(String((await wp.db.prepare("SELECT meta_value FROM wp_usermeta WHERE user_id = ? AND meta_key = 'wp_capabilities'").bind(user.ID).first<{ meta_value: string }>())?.meta_value ?? ''));
	const roles = caps && typeof caps === 'object' ? Object.entries(caps as Record<string, unknown>).filter(([, on]) => on).map(([r]) => r) : [];
	if (setting[3] === 'administrator') {
		// Superadmins may have a low-level role assigned in the current site, or not be added to the site at all: they are treated
		// as administrators.
		const { wp_roles } = await import('../../../../../../../wp-includes/user');
		const all = await wp_roles(wp);
		const can_delete_users = roles.some(r => all[r]?.capabilities?.delete_users) || (caps && typeof caps === 'object' && (caps as Record<string, unknown>).delete_users === true);
		if (can_delete_users) return true;
	}
	return type === 'author' && roles.includes(setting[3]);
};

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/template-setting-validations.php et_theme_builder_template_setting_validate_archive_date_all 4.27.6
export const et_theme_builder_template_setting_validate_archive_date_all: Validate = (_wp, type) => type === 'date';

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/template-setting-validations.php et_theme_builder_template_setting_validate_search 4.27.6
export const et_theme_builder_template_setting_validate_search: Validate = (_wp, type) => type === 'search';

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/template-setting-validations.php et_theme_builder_template_setting_validate_404 4.27.6
export const et_theme_builder_template_setting_validate_404: Validate = (_wp, type) => type === '404';
