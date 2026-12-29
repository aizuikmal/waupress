// ← wp-content/themes/Divi/options_divi.php: the Theme Options list ($options, the one et_build_epanel() walks) and its
// main tabs ($epanelMainTabs), as et_load_core_options() requires the file once per request. The list is static text and
// comes from the reference (npm run upstream epanel -> epanel/epanel.json, after the et_epanel_layout_data filter that
// adds the builder's tab); what it takes from the site is filled in here: the pages and categories the two "exclude from
// the navigation bar" lists offer, and the Instagram icon's default (on for a fresh install).
import type { PhpValue } from '../../../php';
import type { WP } from '../../../wp-settings';
import type { Post } from '../../../wp-includes/class-wp-query';
import { get_categories } from '../../../wp-includes/category-template';
import { get_pages } from '../../../wp-includes/post-template';
import { et_get_option } from './epanel/custom_functions';
import dump from './epanel/epanel.json' with { type: 'json' };
import { brand_theme_on, brand_theme_value } from '../../../brand';

// One entry of the list: a box (text, select, checkbox, …) or a piece of the tabs' frame (contenttab-wrapstart, …).
export type EpanelOption = {
	type?: string; name?: string; id?: string; std?: PhpValue; default?: PhpValue; desc?: string; desc_kses?: string;
	options?: [string | number, string][]; options_callable?: string; usefor?: string; helper?: Record<string, string>; taxonomy_name?: string;
	et_array_for?: string; et_save_values?: boolean; excludeDefault?: string; max?: string | number; button_text?: string; items_amount?: number;
	is_global?: boolean; main_setting_name?: string; sub_setting_name?: string; hide_option?: boolean; hidden_option_message?: string;
	depends_on?: string; function_name?: string; validation_type?: string; is_builder_field?: boolean;
};
type Delta = { registered: Record<'scripts' | 'styles', Record<string, unknown>>; extra: Record<string, unknown>; queue: Record<'scripts' | 'styles', string[]> };
export type EpanelDump = {
	version: string; hook: string; tabs: [string, string][]; main_tabs: string[]; options: (EpanelOption | PhpValue)[];
	options_library: Delta; code_editor: Delta; library: Delta; library_footer: string; hooks_added: Record<string, unknown>;
};
export const EPANEL = dump as unknown as EpanelDump;

// @ports wp-includes/post.php get_page_children 7.2 (from the top: each page followed by its subpages, depth first; pages
// whose parent is not in the list are left out)
function get_page_children(pages: Post[]): Post[] {
	const children = new Map<number, Post[]>();
	for (const p of pages) children.set(p.post_parent, [...(children.get(p.post_parent) ?? []), p]);
	const list: Post[] = [];
	const to_look = [...(children.get(0) ?? [])].reverse();
	while (to_look.length) {
		const p = to_look.pop()!;
		list.push(p);
		for (const child of [...(children.get(p.ID) ?? [])].reverse()) to_look.push(child);
	}
	return list;
}

// @ports wp-content/themes/Divi/epanel/custom_functions.php et_load_core_options 4.27.6 (the list as options_divi.php makes it)
// @ports wp-content/themes/Divi/functions.php et_divi_is_fresh_install 4.27.6
export async function et_load_core_options(wp: WP): Promise<{ options: (EpanelOption | PhpValue)[]; main_tabs: string[]; tabs: [string, string][] }> {
	if (!EPANEL.version) throw new Error("BINA's Theme Options list is not dumped yet (npm run upstream epanel).");
	// get_pages( 'hide_empty=0' ) (hierarchical, by title) and get_categories( 'hide_empty=0' ): their IDs.
	const pages_ids = get_page_children(await get_pages(wp, {})).map(p => p.ID);
	const cats_ids = (await get_categories(wp, { hide_empty: false })).map(c => c.term_id);
	const fresh_install = (await et_get_option(wp, 'divi_logo')) === false;
	// (brand_theme_value: the options' labels and descriptions, while branding is on; the dump has the theme's name in no
	// id or default)
	const options = brand_theme_value(wp, EPANEL.options).map(o => {
		if (!o || typeof o !== 'object' || Array.isArray(o)) return o;
		const v = o as EpanelOption;
		if ((v.options as unknown) === '%pages%') return { ...v, options: pages_ids.map((id, i) => [i, id]) } as unknown as EpanelOption;
		if ((v.options as unknown) === '%categories%') return { ...v, options: cats_ids.map((id, i) => [i, id]) } as unknown as EpanelOption;
		if (v.std === '%fresh_install%') return { ...v, std: fresh_install ? 'on' : 'false' };
		return v;
	});
	if (!brand_theme_on(wp)) return { options, main_tabs: EPANEL.main_tabs, tabs: brand_theme_value(wp, EPANEL.tabs) };
	// Branded: no "Updates" tab (the vendor account's username and API key, its Divi 5 updates and version rollback), as the
	// branding layer has no Dashboard or Support Center. Its options are neither shown nor saved: what is stored stays.
	const start = options.findIndex(o => (o as EpanelOption | null)?.name === 'wrap-updates' && (o as EpanelOption).type === 'contenttab-wrapstart');
	const end = options.findIndex(o => (o as EpanelOption | null)?.name === 'wrap-updates' && (o as EpanelOption).type === 'contenttab-wrapend');
	if (start < 0 || end < start) throw new Error("BINA's Theme Options list has no Updates tab to hide (epanel.json changed).");
	return {
		options: [...options.slice(0, start), ...options.slice(end + 1)],
		main_tabs: EPANEL.main_tabs.filter(t => t !== 'updates'),
		tabs: brand_theme_value(wp, EPANEL.tabs).filter(([slug]) => slug !== 'updates'),
	};
}
