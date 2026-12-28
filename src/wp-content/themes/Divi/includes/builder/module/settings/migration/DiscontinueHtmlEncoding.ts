// ← wp-content/themes/Divi/includes/builder/module/settings/migration/DiscontinueHtmlEncoding.php:
// ET_Builder_Module_Settings_Migration_DiscontinueHtmlEncoding (3.17.3, no $version of its own), the HTML entities older
// builders encoded into the Code modules' content and the Email Optin's description and footer decoded.
import type { Migration, MigrationFields } from '../Migration';
import type { WP } from '../../../../../../../../wp-settings';
import { is_admin } from '../../../../../../../../wp-settings';
import { et_builder_replace_code_content_entities } from '../../../functions';
import { convert_smart_quotes_and_amp, php_html_entity_decode } from '../../../class-et-builder-element';
import { wp_kses_post } from '../../../../../../../../wp-includes/kses';
import { get_user_by } from '../../../../../../../../wp-includes/user';
import { user_can } from '../../../../../../../../wp-includes/capabilities';

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/DiscontinueHtmlEncoding.php ET_Builder_Module_Settings_Migration_DiscontinueHtmlEncoding::get_modules 4.27.6
function get_modules(group = ''): string[] {
	const modules: string[] = [];
	if (['', 'signup'].includes(group)) modules.push('et_pb_signup');
	if (['', 'code'].includes(group)) modules.push('et_pb_code', 'et_pb_fullwidth_code');
	return modules;
}

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/DiscontinueHtmlEncoding.php ET_Builder_Module_Settings_Migration_DiscontinueHtmlEncoding::get_fields 4.27.6
const get_fields = (): MigrationFields => ({
	raw_content: { affected_fields: { raw_content: get_modules('code') } },
	description: { affected_fields: { description: get_modules('signup') } },
	footer_content: { affected_fields: { footer_content: get_modules('signup') } },
});

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/DiscontinueHtmlEncoding.php ET_Builder_Module_Settings_Migration_DiscontinueHtmlEncoding::_sanitize_code_module_content_regex 4.27.6
function _sanitize_code_module_content_regex(match0: string, match1: string): string {
	const sanitized_content = wp_kses_post(match1);
	return match1 === '' ? match0 : match0.replaceAll(match1, sanitized_content); // (str_replace() with an empty search changes nothing)
}

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/DiscontinueHtmlEncoding.php ET_Builder_Module_Settings_Migration_DiscontinueHtmlEncoding::_post_content_capability_check 4.27.6
function _post_content_capability_check(content: string): string {
	content = content.replace(/\[et_pb_code.*?\](.*)\[\/et_pb_code\]/gis, _sanitize_code_module_content_regex);
	content = content.replace(/\[et_pb_fullwidth_code.*?\](.*)\[\/et_pb_fullwidth_code\]/gis, _sanitize_code_module_content_regex);
	return content;
}

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/DiscontinueHtmlEncoding.php ET_Builder_Module_Settings_Migration_DiscontinueHtmlEncoding::decode_code_module_raw_content 4.27.6
async function decode_code_module_raw_content(wp: WP, content: string): Promise<string> {
	// convert previously escaped/encoded content back to normal
	content = et_builder_replace_code_content_entities(content);
	content = convert_smart_quotes_and_amp(content);
	// TODO, not sure about this, but single quotes were encoded so this seemed to be needed
	content = content.replaceAll('&#39;', "'");
	// get_post_field( 'post_author', get_the_ID() ) || get_current_user_id(): a boolean, which user_can() reads as user 1 (true)
	// or no user (false).
	const post_author = String(wp.globals.post?.post_author ?? '');
	const author_id = (post_author !== '' && post_author !== '0') || !!wp.user?.ID;
	if (!(await user_can(wp, author_id ? await get_user_by(wp.db, 'id', 1) : null, 'unfiltered_html'))) content = _post_content_capability_check(content);
	content = php_html_entity_decode(content, 'quotes');
	// Only apply this aspect of the migration on FE, its not needed to run in VB or BB,
	// thats the purpose ! is_admin() check is serving in this case.
	if (!is_admin(wp)) {
		// convert <br /> tags into placeholder so wpautop will leave them alone.
		content = content.replace(/<br\s?\/?>/g, '<!–- [et_pb_br_holder] -–>');
		// convert <p> tag to <pee> tag, so wpautop will leave them alone,
		// *and* so that we can clearly spot the <p> tags that wpautop adds
		// so we can quickly remove them.
		content = content.replaceAll('<p ', '<pee ');
		content = content.replaceAll('<p>', '<pee>');
		content = content.replaceAll('</p>', '</pee>');
	}
	return content;
}

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/DiscontinueHtmlEncoding.php ET_Builder_Module_Settings_Migration_DiscontinueHtmlEncoding::get_content_migration_modules 4.27.6
function get_content_migration_modules(group = ''): string[] {
	const modules: string[] = [];
	if (['', 'code'].includes(group)) modules.push('et_pb_code', 'et_pb_fullwidth_code');
	return modules;
}

const migration: Migration = {
	name: 'ET_Builder_Module_Settings_Migration_DiscontinueHtmlEncoding',
	version: null,
	get_fields,
	get_modules: () => get_modules(),
	// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/DiscontinueHtmlEncoding.php ET_Builder_Module_Settings_Migration_DiscontinueHtmlEncoding::migrate 4.27.6
	async migrate(wp, _field_name, _current_value, module_slug, saved_value, saved_field_name, _attrs, content) {
		// code module migration for BB
		if (get_modules('code').includes(module_slug) && saved_field_name === 'raw_content') return decode_code_module_raw_content(wp, content);
		const signup_fields = ['description', 'footer_content'];
		if (get_modules('signup').includes(module_slug) && signup_fields.includes(saved_field_name)) return php_html_entity_decode(saved_value, 'compat');
		return saved_value;
	},
	get_content_migration_modules: () => get_content_migration_modules(),
	// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/DiscontinueHtmlEncoding.php ET_Builder_Module_Settings_Migration_DiscontinueHtmlEncoding::migrate_content 4.27.6
	async migrate_content(wp, module_slug, _attrs, content) {
		if (get_content_migration_modules('code').includes(module_slug)) return decode_code_module_raw_content(wp, content);
		return content;
	},
};
export default migration;
