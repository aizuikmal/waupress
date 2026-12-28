// ← wp-content/themes/Divi/includes/builder/feature/post-content.php: the builder's ajax that resolves its dynamic content
// (the post's fields a module shows: et_builder_resolve_{group}_post_content_field, dynamic-content.ts for the "dynamic" group).
import type { WP } from '../../../../../../wp-settings';
import type { PhpValue } from '../../../../../../php';
import type { ThemeAjaxRequest } from '../../../../../../wp-admin/admin-ajax';
import { add_action, apply_filters } from '../../../../../../wp-includes/plugin';
import { get_post } from '../../../../../../wp-includes/post';
import { can_post } from '../../../../../../wp-includes/capabilities';
import { sanitize_text_field } from '../../../../../../wp-includes/formatting';
import { wp_kses_post } from '../../../../../../wp-includes/kses';
import { wp_verify_nonce } from '../../../../../../wp-includes/pluggable';
import { et_core_die, wp_send_json_success } from '../../../core/functions';
import { THEME } from '../../../theme';

const str = (v: PhpValue | undefined) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
const is_array = (v: PhpValue | undefined): v is Record<string, PhpValue> => !!v && typeof v === 'object';

// @ports wp-content/themes/Divi/includes/builder/feature/post-content.php et_builder_ajax_resolve_post_content 4.27.6 (the posted
// values are unslashed already: no wp_unslash)
add_action('wp_ajax_et_builder_resolve_post_content', 'et_builder_ajax_resolve_post_content', async (wp: WP, r: ThemeAjaxRequest) => {
	if (!wp_verify_nonce(wp, sanitize_text_field(str(r.post.nonce)) || null, 'et_fb_resolve_post_content')) return et_core_die(r);
	const post_id = Math.trunc(Number.parseInt(str(r.post.post_id), 10)) || 0; // (int)
	const groups = is_array(r.post.groups) ? r.post.groups : {};
	const overrides = Object.fromEntries(Object.entries(is_array(r.post.overrides) ? r.post.overrides : {}).map(([k, v]) => [k, wp_kses_post(str(v))]));
	const post = post_id ? await get_post(wp, post_id) : null;
	const invalid_permissions = !post || !(await can_post(wp, post, 'edit')); // current_user_can( 'edit_post', $post_id )
	if (invalid_permissions || !post) return et_core_die(r);
	const response: Record<string, unknown> = {};
	for (const [hash, field_group] of Object.entries(groups)) {
		const g = is_array(field_group) ? field_group : {};
		const group = sanitize_text_field(str(g.group));
		const field = sanitize_text_field(str(g.field));
		const settings = Object.fromEntries(Object.entries(is_array(g.settings) ? g.settings : {}).map(([k, v]) => [k, wp_kses_post(str(v))]));
		const is_content = g.attribute === 'content';
		response[hash] = await apply_filters(wp, `et_builder_resolve_${group}_post_content_field`, field, settings, post_id, overrides, is_content);
	}
	return wp_send_json_success(r, response);
}, 10, THEME);
