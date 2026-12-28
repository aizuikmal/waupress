// ← wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder-library.php: what the Theme Builder's
// library modal shows of an item (a set's templates, a template's conditions as its description), its categories and tags
// managed from the modal, the temporary layouts an export of saved templates makes, and the exported content itself (not ported:
// it needs the portability's images, global colors and presets). No hooks: the API (api.ts) and the library (ThemeBuilderLibraryLocal.ts)
// use it.
import type { WP } from '../../../../../../../wp-settings';
import type { PhpValue } from '../../../../../../../php';
import { can_post, current_user_can } from '../../../../../../../wp-includes/capabilities';
import { sanitize_text_field, wp_unslash } from '../../../../../../../wp-includes/formatting';
import { get_post, get_post_meta, wp_delete_post } from '../../../../../../../wp-includes/post';
import { wp_delete_term, wp_insert_term, wp_update_term } from '../../../../../../../wp-includes/taxonomy';
import { tb_dump } from './dump';
import {
	array_get, et_theme_builder_get_valid_layout_post_type, get_post_meta_all, intval, tb_insert_post, type Assoc,
	ET_THEME_BUILDER_BODY_LAYOUT_POST_TYPE, ET_THEME_BUILDER_FOOTER_LAYOUT_POST_TYPE, ET_THEME_BUILDER_HEADER_LAYOUT_POST_TYPE,
} from './theme-builder';

const str = (v: PhpValue | undefined) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/TBItemLibrary.php ET_Builder_TBItem_Library::__ 4.27.6
// (cloud/i18n/library.php has none of the strings asked for here: each one is itself)
const TBItemLibrary__ = (string: string) => string;

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder-library.php et_theme_builder_library_get_item_items 4.27.6
// (a set's templates; a template has no et_theme_builder_library_get_template_items_data: none)
export async function et_theme_builder_library_get_item_items(wp: WP, item_type: string, item_id: number) {
	if (!['set', 'template'].includes(item_type)) return undefined;
	return item_type === 'set' ? et_theme_builder_library_get_set_items_data(wp, item_id) : [];
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder.php et_theme_builder_get_template_settings_options 4.27.6
// (the top-level settings, by group, as the reference's Theme Builder page has them: theme-builder.json's data blob)
function et_theme_builder_get_template_settings_options(): { settings: { id: string; label: string }[] }[] {
	const data = (tb_dump().bundle.extra.scripts?.['et-theme-builder'] as { data: string } | undefined)?.data ?? '';
	const json = data.slice(data.indexOf('{'), data.lastIndexOf('}') + 1);
	const groups = (JSON.parse(json) as { config: { templateSettings: { default: Record<string, { settings: { id: string; label: string }[] }> } } }).config.templateSettings.default;
	return Object.values(groups);
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder-library.php et_theme_builder_library_get_item_use_or_exclude_data 4.27.6
// (the labels of the conditions that are top-level settings, each once)
export async function et_theme_builder_library_get_item_use_or_exclude_data(wp: WP, post_id: number, key: string, meta_values: PhpValue[] = []): Promise<string[]> {
	const data: string[] = [];
	const template_options: { id: string; label: string }[] = [];
	if (post_id > 0 && !meta_values.length) meta_values = await get_post_meta_all(wp, post_id, key);
	// Flatten the template settings options.
	for (const options of et_theme_builder_get_template_settings_options()) for (const settings of options.settings) template_options.push(settings);
	// Prepare `Use On` OR `Exclude From` label.
	for (const template_id of meta_values) {
		for (const option of template_options) if (template_id === option.id) data.push(option.label);
	}
	return [...new Set(data)];
}

// The description's list of conditions (the same markup with Use On and with Exclude From).
const desc_list = (kind: 'use-on' | 'exclude-from', label: string, values: string[]) =>
	`\n\t\t\t<li class="et-cloud-app-layout-desc__${kind}-label">\n\t\t\t\t${label}\n\t\t\t</li>\n\t\t\t<ul class="et-cloud-app-layout-desc__inner_list">\n\t\t\t\t<li>${values.join(',</li><li>')}</li>\n\t\t\t</ul>\n\t\t`;

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder-library.php et_theme_builder_library_get_item_description 4.27.6
export async function et_theme_builder_library_get_item_description(wp: WP, post_id: number, is_default_template: PhpValue): Promise<string> {
	if (is_default_template && is_default_template !== '0') {
		return `<span class="et-cloud-app-layout-desc-item-global">${TBItemLibrary__('Default Website Template')}</span>`;
	}
	let output = '';
	const use_on = await et_theme_builder_library_get_item_use_or_exclude_data(wp, post_id, '_et_use_on');
	const exclude_from = await et_theme_builder_library_get_item_use_or_exclude_data(wp, post_id, '_et_exclude_from');
	if (!use_on.length && !exclude_from.length) return output;
	if (use_on.length) output += desc_list('use-on', TBItemLibrary__('Use On'), use_on);
	if (exclude_from.length) output += desc_list('exclude-from', TBItemLibrary__('Exclude From'), exclude_from);
	return `<ul class="et-cloud-app-layout-desc">${output}</ul>`;
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder-library.php et_theme_builder_library_get_set_items_data 4.27.6
export async function et_theme_builder_library_get_set_items_data(wp: WP, item_id: number): Promise<{ id: number; title: string }[]> {
	const items: { id: number; title: string }[] = [];
	const template_ids = (await get_post_meta_all(wp, item_id, '_et_template_id')).map(id => Math.abs(intval(id))); // absint
	for (const template_id of template_ids) {
		const template_post = template_id ? await get_post(wp, template_id) : null;
		if (!template_post) continue;
		items.push({ id: template_id, title: template_post.post_title });
	}
	return items;
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder-library.php et_theme_builder_library_update_taxonomy_terms 4.27.6
// (false on an empty payload or taxonomy; a payload item without its keys reads them as null, as PHP's warnings do)
export async function et_theme_builder_library_update_taxonomy_terms(wp: WP, payload: PhpValue[], et_library_taxonomy_: string) {
	const et_library_taxonomy = sanitize_text_field(et_library_taxonomy_);
	if (!payload.length || et_library_taxonomy === '' || et_library_taxonomy === '0') return false;
	const new_terms: { name: string; id: number; location: string }[] = [];
	let filter_type: string | null = null;
	for (const single_item of payload) {
		const item = (single_item && typeof single_item === 'object' ? single_item : {}) as Assoc;
		filter_type = sanitize_text_field(str(item.filterType));
		switch (item.updateType) {
			case 'remove':
				await wp_delete_term(wp, intval(item.id), et_library_taxonomy);
				break;
			case 'rename': {
				const term_id = intval(item.id);
				const new_name = str(item.newName);
				if (new_name !== '') {
					const updated_term_data = await wp_update_term(wp, term_id, et_library_taxonomy, { name: new_name });
					if (!('error' in updated_term_data)) new_terms.push({ name: new_name, id: updated_term_data.term_id, location: 'local' });
				}
				break;
			}
			case 'add': {
				const term_name = str(item.id);
				const new_term_data = await wp_insert_term(wp, term_name, et_library_taxonomy);
				if (!('error' in new_term_data)) new_terms.push({ name: term_name, id: new_term_data.term_id, location: 'local' });
				break;
			}
		}
	}
	return { newFilters: new_terms, filterType: filter_type };
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder-library.php et_theme_builder_library_get_temp_item_info 4.27.6
// (a saved template's layout: a global one's id, else a new layout post with its content, as a draft; a Divi Cloud item's
// layouts are not ported yet)
async function et_theme_builder_library_get_temp_item_info(wp: WP, layout_type: string, post_content: PhpValue, global_layouts: Record<string, PhpValue>, id: number) {
	const is_enabled = await get_post_meta(wp, id, `_et_${layout_type}_layout_enabled`);
	const is_global = await get_post_meta(wp, id, `_et_${layout_type}_layout_global`);
	const content = str(array_get(post_content, 'post_content', ''));
	let layout_id: PhpValue;
	if (is_global && is_global !== '0' && layout_type in global_layouts) {
		layout_id = global_layouts[layout_type];
	} else {
		if (!(await current_user_can(wp, 'edit_others_posts'))) return undefined;
		// (a draft of the layout's post type: wp_insert_post() unslashes the content)
		layout_id = await tb_insert_post(wp, { post_content: wp_unslash(content), post_type: et_theme_builder_get_valid_layout_post_type(layout_type), post_status: 'draft' });
	}
	return { id: layout_id, enabled: is_enabled };
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder-library.php et_theme_builder_library_save_temp_local_layout_data 4.27.6
export async function et_theme_builder_library_save_temp_local_layout_data(wp: WP, id: number, content: Assoc | null, global_layouts: Record<string, PhpValue> = {}) {
	if (!(await current_user_can(wp, 'edit_others_posts'))) throw new Error("BINA's Theme Builder library: et_theme_builder_library_save_temp_local_layout_data's wp_die() is not ported yet.");
	const template: Record<string, unknown> = {
		default: await get_post_meta(wp, id, '_et_default'),
		use_on: await get_post_meta_all(wp, id, '_et_use_on'),
		exclude_from: await get_post_meta_all(wp, id, '_et_exclude_from'),
	};
	for (const layout_type of ['header', 'body', 'footer']) {
		if (!content || content[layout_type] === undefined || content[layout_type] === null) continue;
		const layouts = (template.layouts ??= {}) as Record<string, unknown>;
		layouts[layout_type] = await et_theme_builder_library_get_temp_item_info(wp, layout_type, content[layout_type], global_layouts, id);
	}
	return template;
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder-library.php et_theme_builder_library_remove_temp_layout_data 4.27.6
// (the temporary layouts deleted for good)
export async function et_theme_builder_library_remove_temp_layout_data(wp: WP, data: PhpValue) {
	if (!(await current_user_can(wp, 'delete_others_posts'))) throw new Error("BINA's Theme Builder library: et_theme_builder_library_remove_temp_layout_data's wp_die() is not ported yet.");
	for (const [area, post_type] of [['header', ET_THEME_BUILDER_HEADER_LAYOUT_POST_TYPE], ['body', ET_THEME_BUILDER_BODY_LAYOUT_POST_TYPE], ['footer', ET_THEME_BUILDER_FOOTER_LAYOUT_POST_TYPE]]) {
		const layout = array_get(data, `layouts.${area}`, null);
		if (layout === null) continue;
		const post_id = Math.abs(intval(array_get(layout, 'id', 0)));
		const post = post_id ? await get_post(wp, post_id) : null;
		if (post && await can_post(wp, post, 'edit') && post.post_type === post_type) await wp_delete_post(wp, post_id);
	}
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/theme-builder-library.php et_theme_builder_library_get_exported_content 4.27.6 (not ported yet)
export function et_theme_builder_library_get_exported_content(): never {
	throw new Error("BINA's Theme Builder library export (et_theme_builder_library_get_exported_content: the portability's images, global colors and presets) is not ported yet.");
}

