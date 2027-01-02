// ← wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/LocalLibraryItemEditor.php: the library item editor (the
// Theme Builder page with ?tb_template=<item> or ?tb_set=<item>). Each time the page opens, a Theme Builder post of its own (the
// "interim" one, marked `_et_library_theme_builder`) gets templates and layouts made from the saved item; the app edits those,
// saves them back into the item (et_theme_builder_api_save with library_theme_builder_id / library_item_id) and trashes them when
// it closes (et_theme_builder_trash_theme_builder). One editor per item and one interim post per request, as the class's
// instances and its static property are.
import type { WP } from '../../../../../../../wp-settings';
import { add_post_meta, get_post_meta } from '../../../../../../../wp-includes/post';
import { ET_THEME_BUILDER_ITEM_SET, ET_THEME_BUILDER_ITEM_TEMPLATE } from './TBItemLibrary';
import { get_item_title, local_library_item, type LocalLibraryItem } from './LocalLibraryItem';
import { et_theme_builder_create_template_from_library_template, et_theme_builder_insert_library_theme_builder } from './local-library';
import { get_post_meta_all, intval } from './theme-builder';

export type LocalLibraryItemEditor = { item: LocalLibraryItem };
// The request's editors by item (self::$_instances) and its interim Theme Builder post (self::$_theme_builder_id).
const instances = new WeakMap<WP, Map<number, LocalLibraryItemEditor>>();
const interim_theme_builder_ids = new WeakMap<WP, number | false>();

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/LocalLibraryItemEditor.php ET_Theme_Builder_Local_Library_Item_Editor::instance 4.27.6
// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/LocalLibraryItemEditor.php ET_Theme_Builder_Local_Library_Item_Editor::__construct 4.27.6
export async function item_editor_instance(wp: WP, item_id: number): Promise<LocalLibraryItemEditor> {
	if (!instances.has(wp)) instances.set(wp, new Map());
	const editors = instances.get(wp)!;
	if (!editors.has(item_id)) {
		if (!interim_theme_builder_ids.get(wp)) interim_theme_builder_ids.set(wp, await et_theme_builder_insert_library_theme_builder(wp));
		editors.set(item_id, { item: await local_library_item(wp, item_id) });
	}
	return editors.get(item_id)!;
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/LocalLibraryItemEditor.php ET_Theme_Builder_Local_Library_Item_Editor::get_interim_theme_builder_id 4.27.6
export const get_interim_theme_builder_id = (wp: WP): number => interim_theme_builder_ids.get(wp) || 0;

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/LocalLibraryItemEditor.php ET_Theme_Builder_Local_Library_Item_Editor::init_library_template_item_editor 4.27.6
async function init_library_template_item_editor(wp: WP, editor: LocalLibraryItemEditor) {
	const theme_builder_id = interim_theme_builder_ids.get(wp);
	if (theme_builder_id === undefined) return false;
	// Insert template.
	const template_id = await et_theme_builder_create_template_from_library_template(wp, editor.item.item_post!);
	if (!template_id) return false;
	if (theme_builder_id) await add_post_meta(wp, theme_builder_id, '_et_template', template_id); // (add_post_meta() of post 0 does nothing)
	return undefined;
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/LocalLibraryItemEditor.php ET_Theme_Builder_Local_Library_Item_Editor::init_library_set_item_editor 4.27.6
async function init_library_set_item_editor(wp: WP, editor: LocalLibraryItemEditor) {
	const theme_builder_id = interim_theme_builder_ids.get(wp);
	if (theme_builder_id === undefined) return false;
	const template_ids = await get_post_meta_all(wp, editor.item.item_post!.ID, '_et_template_id');
	const default_template_item_id = intval(await get_post_meta(wp, editor.item.item_post!.ID, '_et_default_template_id'));
	let global_layouts: Record<string, number> = {};
	for (const maybe_template_id of template_ids) {
		const template_item_id = Math.abs(intval(maybe_template_id));
		const template_item = await local_library_item(wp, template_item_id);
		if (!template_item.item_post) continue;
		// Insert template.
		const template_id = await et_theme_builder_create_template_from_library_template(wp, template_item.item_post, global_layouts);
		if (!template_id) continue;
		if (template_item_id === default_template_item_id) {
			global_layouts = {
				body: intval(await get_post_meta(wp, template_id, '_et_body_layout_id')),
				header: intval(await get_post_meta(wp, template_id, '_et_header_layout_id')),
				footer: intval(await get_post_meta(wp, template_id, '_et_footer_layout_id')),
			};
		}
		if (theme_builder_id) await add_post_meta(wp, theme_builder_id, '_et_template', template_id);
	}
	return undefined;
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/LocalLibraryItemEditor.php ET_Theme_Builder_Local_Library_Item_Editor::init_library_item_editor 4.27.6
export async function init_library_item_editor(wp: WP, editor: LocalLibraryItemEditor) {
	const item_type = editor.item.item_type;
	if (item_type === ET_THEME_BUILDER_ITEM_TEMPLATE) await init_library_template_item_editor(wp, editor);
	else if (item_type === ET_THEME_BUILDER_ITEM_SET) await init_library_set_item_editor(wp, editor);
}

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/LocalLibraryItemEditor.php ET_Theme_Builder_Local_Library_Item_Editor::get_library_item_editor_item_title 4.27.6
export function get_library_item_editor_item_title(editor: LocalLibraryItemEditor): string | undefined {
	if (editor.item.item_type === ET_THEME_BUILDER_ITEM_SET) return `Edit Set: ${get_item_title(editor.item)}`;
	if (editor.item.item_type === ET_THEME_BUILDER_ITEM_TEMPLATE) return `Edit Template: ${get_item_title(editor.item)}`;
	return undefined;
}
