// ← wp-content/themes/Divi/includes/builder/main-structure-elements.php: the builder's structure elements. Sections, rows
// and columns are ported with their default settings (a regular or fullwidth section, a row, a column of a given type);
// specialty sections, inner rows and columns, backgrounds, spacing, dividers and the other design options throw "not
// ported yet" (class-et-builder-element.ts checks the attributes).
import type { WP } from '../../../../../wp-settings';
import { esc_attr, esc_html } from '../../../../../html';
import { add_shortcode, do_shortcode, type ShortcodeAtts } from '../../../../../wp-includes/shortcodes';
import { THEME } from '../../theme';
import {
	_render, add_classname, background_mask, background_pattern, builder_state, generate_css_filters, get_module_data_attributes, get_parallax_image_background,
	module_classname, module_id, remove_classname, video_background, type Element,
} from './class-et-builder-element';
import { et_pb_fix_shortcodes } from './functions';

const STRUCTURE = { is_structure_element: true };
// ET_Builder_Element::contains( $content, array( 'et_pb_menu', 'et_pb_fullwidth_menu' ) )
const contains_menu = (content: string) => content.includes('[et_pb_menu') || content.includes('[et_pb_fullwidth_menu');

// @ports wp-content/themes/Divi/includes/builder/main-structure-elements.php ET_Builder_Section::render 4.27.6 (a regular
// or fullwidth section with default settings: no background, video, parallax, inner shadow, divider or positioning)
async function section_render(wp: WP, el: Element, _atts: ShortcodeAtts, content: string, function_name: string): Promise<string> {
	const specialty = el.props.specialty;
	// CSS Filters.
	add_classname(el, generate_css_filters(function_name));
	if (el.props.fullwidth === 'on') add_classname(el, 'et_pb_fullwidth_section');
	add_classname(el, specialty === 'on' ? 'et_section_specialty' : 'et_section_regular');
	// Remove automatically added classnames.
	remove_classname(el, 'et_pb_module');
	if (contains_menu(content)) add_classname(el, 'et_pb_section--with-menu');
	// Save module classes into variable BEFORE processing the content with `do_shortcode()`.
	const module_classes = module_classname(el);
	const top = '', bottom = '', muti_view_attributes = '';
	return `<div${module_id(el)} class="${module_classes}"${get_module_data_attributes(el)} ${muti_view_attributes}>
				${top}
				${get_parallax_image_background(el)}
				${video_background(el)}
				${background_pattern(el)}
				${background_mask(el)}
				${''}
				${await do_shortcode(wp, et_pb_fix_shortcodes(content))}
				${''}
				${bottom}
			</div>`;
}

// @ports wp-content/themes/Divi/includes/builder/main-structure-elements.php ET_Builder_Row::render 4.27.6 (default
// settings: no custom gutter, padding, equal columns, background or global row)
async function row_render(wp: WP, el: Element, _atts: ShortcodeAtts, content: string, function_name: string): Promise<string> {
	const state = builder_state(wp);
	const et_pb_all_column_settings_backup = structuredClone(state.all_column_settings);
	// $et_pb_rendering_column_content is false outside a specialty section: a regular row.
	state.all_column_settings.regular_row = { keep_column_padding_mobile: el.props.column_padding_mobile, et_pb_columns_counter: 0 };
	const gutter_hover_data = '';
	const parallax_image = get_parallax_image_background(el);
	const background_video = video_background(el);
	// CSS Filters.
	add_classname(el, generate_css_filters(function_name));
	// Remove automatically added classnames.
	remove_classname(el, 'et_pb_module');
	if (contains_menu(content)) add_classname(el, 'et_pb_row--with-menu');
	// Save module classes into variable BEFORE processing the content with `do_shortcode()`.
	const module_classes = module_classname(el);
	// Inner content shortcode parsing has to be done after all classname addition/removal.
	const inner_content = await do_shortcode(wp, et_pb_fix_shortcodes(content));
	const content_dependent_classname = inner_content.trim() === '' ? ' et_pb_row_empty' : '';
	// reset the global column settings to make sure they are not affected by internal content.
	state.all_column_settings = et_pb_all_column_settings_backup;
	void esc_html(function_name); // %3$s: printed nowhere
	return `<div${module_id(el)} class="${module_classes}${content_dependent_classname}"${gutter_hover_data}>
				${inner_content}
				${parallax_image}
				${background_video}
				${background_pattern(el)}
				${background_mask(el)}
			</div>`;
}

// strval() of a float: PHP prints 14 significant digits.
const php_float_strval = (n: number) => String(Number(n.toPrecision(14)));

// @ports wp-content/themes/Divi/includes/builder/main-structure-elements.php ET_Builder_Column::render 4.27.6 (a column of a
// regular row with default settings: no background, padding, custom CSS or parallax)
async function column_render(wp: WP, el: Element, _atts: ShortcodeAtts, content: string, function_name: string): Promise<string> {
	const state = builder_state(wp);
	const type = el.props.type;
	const current_row_position = 'regular_row'; // $et_pb_rendering_column_content_row is false outside a specialty section
	const settings = state.all_column_settings[current_row_position];
	const array_index = settings?.et_pb_columns_counter ?? 0;
	const custom_css_id = '';
	// et_pb_columns_counter should be updated for all columns to calculate the last column correctly.
	if (settings) settings.et_pb_columns_counter++;
	const column_type = type.split('_');
	if (column_type[0] !== undefined && column_type[1] !== undefined) {
		const denominator = Math.trunc(Number(column_type[1])) || 0; // intval()
		if (denominator === 0) throw new Error(`BINA's column type "${type}" (a division by zero in PHP) is not ported yet.`);
		const column_progress = (Math.trunc(Number(column_type[0])) || 0) / denominator;
		state.column_completion = array_index === 0 ? column_progress : state.column_completion + column_progress;
	}
	const is_last_column = php_float_strval(state.column_completion) === '1';
	const video = video_background(el).trim();
	const parallax_image = get_parallax_image_background(el);
	// Remove automatically added classname.
	remove_classname(el, 'et_pb_module');
	add_classname(el, `et_pb_column_${type}`, 1);
	// CSS Filters.
	add_classname(el, generate_css_filters(function_name));
	if (video !== '') add_classname(el, ['et_pb_section_video', 'et_pb_preload']);
	if (is_last_column) add_classname(el, 'et-last-child');
	if (contains_menu(content)) add_classname(el, 'et_pb_column--with-menu');
	// Module classname in column has to be contained in variable BEFORE content is being parsed as shortcode.
	const classname = module_classname(el);
	// Inner content shortcode parsing has to be done after all classname addition/removal.
	const inner_content = await do_shortcode(wp, et_pb_fix_shortcodes(content));
	const content_dependent_classname = inner_content.trim() === '' ? ' et_pb_column_empty' : '';
	return `<div class="${classname}${content_dependent_classname}"${custom_css_id !== '' ? ` id="${esc_attr(custom_css_id)}"` : ''}>
				${parallax_image}
				${video}
				${background_pattern(el)}
				${background_mask(el)}
				${inner_content}
			</div>`;
}

// The shortcodes (ET_Builder_Element::__construct registers each element's _render), with the attributes BINA renders.
const VB = { fb_built: ['1'], fullwidth: ['on', 'off'] };
add_shortcode('et_pb_section', (wp, atts, content) => _render(wp, 'et_pb_section', atts, content ?? '', section_render,
	{ ...STRUCTURE, allowed: VB, defaults: { fullwidth: 'off', specialty: 'off', module_id: '' } }), THEME);
add_shortcode('et_pb_row', (wp, atts, content) => _render(wp, 'et_pb_row', atts, content ?? '', row_render,
	// column_structure: the Visual Builder's layout picker; render() does not read it.
	{ ...STRUCTURE, allowed: { column_structure: null }, defaults: { column_padding_mobile: '', module_id: '' } }), THEME);
const COLUMN_TYPES = ['4_4', '1_2', '1_3', '2_3', '1_4', '3_4', '1_5', '2_5', '3_5', '4_5', '1_6', '5_6', '3_8', '5_8'];
add_shortcode('et_pb_column', (wp, atts, content) => _render(wp, 'et_pb_column', atts, content ?? '', column_render,
	{ ...STRUCTURE, allowed: { type: COLUMN_TYPES }, defaults: { type: '4_4' } }), THEME);
