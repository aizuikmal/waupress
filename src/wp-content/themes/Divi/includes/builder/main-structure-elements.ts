// ← wp-content/themes/Divi/includes/builder/main-structure-elements.php: the builder's structure elements. Sections, rows
// and columns are ported with their default settings (a regular, fullwidth or specialty section, a row, an inner row, a
// column or inner column of a given type), their backgrounds (with parallax images and videos) and a specialty section's
// column videos and parallax; spacing, dividers, the specialty columns' other settings and the other design options throw
// "not ported yet" (class-et-builder-element.ts checks the attributes).
import type { WP } from '../../../../../wp-settings';
import { esc_attr, esc_html } from '../../../../../html';
import { add_shortcode, do_shortcode, type ShortcodeAtts } from '../../../../../wp-includes/shortcodes';
import { THEME } from '../../theme';
import {
	_render, add_classname, background_mask, background_pattern, builder_state, generate_css_filters, get_module_data_attributes, get_parallax_image_background,
	module_classname, module_id, remove_classname, set_style, video_background, type Element, add_css_selector_filter, get_hover_value, get_media_query, port_setting,
	box_shadow_overrides,
} from './class-et-builder-element';
import * as box_shadow_field from './module/field/BoxShadow';
import { et_pb_fix_shortcodes } from './functions';
import { module_definition } from './module-fields';
import * as responsive from './module/helpers/ResponsiveOptions';
import * as hover from './module/helpers/HoverOptions';
import { et_divi_maybe_adjust_row_advanced_options_selector } from '../../et-pagebuilder/et-pagebuilder';
import * as sticky from './module/helpers/StickyOptions';
import { divider_field, get_svg, process_svg } from './module/field/Divider';
import { et_pb_multi_view_options, has_value, render_attrs } from './module/helpers/MultiViewOptions';

const STRUCTURE = { is_structure_element: true };
// ET_Builder_Element::contains( $content, array( 'et_pb_menu', 'et_pb_fullwidth_menu' ) )
const contains_menu = (content: string) => content.includes('[et_pb_menu') || content.includes('[et_pb_fullwidth_menu');

// The column globals of a specialty section ($et_pb_rendering_specialty_section, $et_specialty_column_type,
// $et_pb_all_column_settings_inner), per request.
type SpecialtyState = { rendering_specialty_section: boolean; specialty_column_type: string; all_column_settings_inner: Record<string, { keep_column_padding_mobile: string; et_pb_columns_counter: number }> };
const specialty_state = (wp: WP): SpecialtyState => {
	const g = builder_state(wp).globals;
	return (g.specialty ??= { rendering_specialty_section: false, specialty_column_type: '', all_column_settings_inner: {} }) as SpecialtyState;
};

// @ports wp-content/themes/Divi/includes/builder/main-structure-elements.php ET_Builder_Section::is_transparent_background 4.27.6
// (no layout block, no page setting section background (et_pb_section_background_color: the Divi Builder plugin's), the theme)
const is_transparent_background = (background_color = '') => background_color === 'rgba(255,255,255,0)';

// @ports wp-content/themes/Divi/includes/builder/main-structure-elements.php ET_Builder_Section::is_initial_background_color 4.27.6
function is_initial_background_color(el: Element, mode = 'desktop'): boolean {
	mode = mode === '' ? 'desktop' : mode;
	const device_suffix = mode !== 'desktop' && mode !== 'hover' ? `_${mode}` : '';
	const parallax = mode === 'hover' ? hover.get_raw_value('parallax', el.props) : responsive.get_any_value(el.props, `parallax${device_suffix}`, '', true);
	const background_blend = mode === 'hover' ? hover.get_raw_value('background_blend', el.props) : responsive.get_any_value(el.props, `background_blend${device_suffix}`, '', true);
	const use_gradient_value = responsive.get_inheritance_background_value(el.props, 'use_background_color_gradient', mode);
	const background_image = responsive.get_inheritance_background_value(el.props, 'background_image', mode);
	const bg_blend_default = String(module_definition(el.slug)?.fields.background_blend?.default ?? '');
	const is_gradient_active = use_gradient_value === 'on';
	const is_image_active = background_image !== '' && parallax !== 'on';
	const is_image_blend = !!background_blend && background_blend !== bg_blend_default;
	return is_gradient_active && is_image_active && is_image_blend;
}

// @ports wp-content/themes/Divi/includes/builder/main-structure-elements.php ET_Builder_Section::get_parallax_image_background 4.27.6
// (ET_Builder_Element's, but the gradient escaped with esc_attr (the same) and the wrapper's border radius on the order class)
const section_get_parallax_image_background = (wp: WP, el: Element, base_name = 'background', props: Record<string, string> = {}) =>
	get_parallax_image_background(wp, el, base_name, props, '%%order_class%%');

// The specialty columns' settings a section passes its columns ($et_pb_column_backgrounds_video, $et_pb_column_parallax), each
// '' when unset.
const SPECIALTY_COLUMNS = [1, 2, 3];

// $this->render_count() of the Section: how many sections have rendered in this request.
const section_render_counts = new WeakMap<WP, number>();
const section_render_count = (wp: WP) => section_render_counts.get(wp) ?? 0;

// @ports wp-content/themes/Divi/includes/builder/main-structure-elements.php ET_Builder_Section::is_section_divider_enabled 4.27.6
// (its device loop returns on the desktop pass: the desktop styles decide; the features manager's cache gives the same value)
const is_section_divider_enabled = (el: Element) => !!(responsive.get_any_value(el.props, 'top_divider_style', '') || responsive.get_any_value(el.props, 'bottom_divider_style', '')
	|| responsive.get_any_value(el.props, 'top_divider_style', '', true) || responsive.get_any_value(el.props, 'bottom_divider_style', '', true));

// @ports wp-content/themes/Divi/includes/builder/main-structure-elements.php ET_Builder_Section::render 4.27.6 (a regular,
// fullwidth or specialty section, its dividers and positioning per device and on hover, a specialty section's equal columns and
// custom gutter: not the specialty columns' own backgrounds (but their videos and parallax), paddings and CSS, nor a global
// section; $et_pb_rendering_column_content is never set in Divi 4.27.6: a regular row)
async function section_render(wp: WP, el: Element, _atts: ShortcodeAtts, content: string, function_name: string): Promise<string> {
	const specialty = el.props.specialty;
	const state = builder_state(wp);
	const sp = specialty_state(wp);
	let et_pb_all_column_settings_backup: typeof state.all_column_settings | null = null;
	let gutter_class = '', gutter_hover_data = '';
	if (specialty === 'on') {
		et_pb_all_column_settings_backup = structuredClone(state.all_column_settings);
		if (el.props.make_equal === 'on') add_classname(el, 'et_pb_equal_columns');
		let gutter_width = el.props.gutter_width ?? '';
		if (el.props.use_custom_gutter === 'on' && gutter_width !== '') {
			gutter_width = gutter_width === '0' ? '1' : gutter_width; // set the gutter to 1 if 0 entered by user.
			gutter_class += ` et_pb_gutters${gutter_width}`;
			const gutter_width_hover = get_hover_value(el, 'gutter_width');
			if (hover.is_enabled('gutter_width', el.props) && gutter_width_hover && gutter_width_hover !== '0' && gutter_width !== gutter_width_hover) {
				gutter_class += ' et_pb_gutter_hover';
				gutter_hover_data = ` data-original_gutter="${esc_attr(gutter_width)}" data-hover_gutter="${esc_attr(gutter_width_hover)}"`;
			}
		}
		const p = (name: string) => el.props[name] ?? '';
		// $internal_columns_settings_array: the columns keep their mobile padding (their backgrounds, paddings and CSS: their
		// default settings).
		state.all_column_settings.regular_row = {
			keep_column_padding_mobile: 'on', et_pb_columns_counter: 0,
			et_pb_column_backgrounds_video: SPECIALTY_COLUMNS.map(n => ({
				background_video_mp4: p(`background_video_mp4_${n}`), background_video_webm: p(`background_video_webm_${n}`),
				background_video_width: p(`background_video_width_${n}`), background_video_height: p(`background_video_height_${n}`),
				background_video_allow_pause: p(`allow_player_pause_${n}`), background_video_pause_outside_viewport: p(`background_video_pause_outside_viewport_${n}`),
			})),
			et_pb_column_parallax: SPECIALTY_COLUMNS.map(n => [p(`parallax_${n}`), p(`parallax_method_${n}`)] as [string, string]),
		};
		sp.rendering_specialty_section = true;
	} else {
		sp.rendering_specialty_section = false;
	}
	const is_background_responsive = responsive.is_responsive_enabled(el.props, 'background');
	// Check Background Image.
	let background_image = el.props.background_image ?? '';
	if (background_image === '' && is_background_responsive) {
		const tablet = responsive.get_inheritance_background_value(el.props, 'background_image', 'tablet');
		background_image = tablet !== '' ? tablet : responsive.get_inheritance_background_value(el.props, 'background_image', 'phone');
	}
	// Background Color.
	const background_color = responsive.get_inheritance_background_value(el.props, 'background_color', 'desktop');
	let background_color_tablet = '', background_color_phone = '';
	const processed_background_color = is_initial_background_color(el) ? 'inherit' : background_color;
	let processed_background_color_tablet = '', processed_background_color_phone = '';
	if (is_background_responsive) {
		background_color_tablet = responsive.get_inheritance_background_value(el.props, 'background_color', 'tablet');
		background_color_phone = responsive.get_inheritance_background_value(el.props, 'background_color', 'phone');
		processed_background_color_tablet = is_initial_background_color(el, 'tablet') ? 'inherit' : background_color_tablet;
		processed_background_color_phone = is_initial_background_color(el, 'phone') ? 'inherit' : background_color_phone;
	}
	const background_video = await video_background(wp, el);
	const parallax_image = await section_get_parallax_image_background(wp, el);
	const not_transparent = (v: string) => (v !== 'rgba(255,255,255,0)' ? esc_html(v) : '');
	responsive.generate_responsive_css(wp, { desktop: not_transparent(processed_background_color), tablet: not_transparent(processed_background_color_tablet), phone: not_transparent(processed_background_color_phone) },
		'%%order_class%%.et_pb_section', 'background-color', function_name, ' !important;', 'color');
	// Background hover styles.
	const hover_background_color = hover.get_value('background_color', el.props, background_color);
	const hover_background_selector = '%%order_class%%.et_pb_section:hover';
	if (hover_background_color !== background_color) {
		set_style(wp, function_name, { selector: hover_background_selector, declaration: `background-color:${esc_attr(hover_background_color ?? '')} !important;` });
	}
	// Background sticky styles.
	const sticky_background_color = sticky.get_value('background_color', el.props, background_color);
	if (sticky_background_color !== background_color) {
		set_style(wp, function_name, { selector: sticky.add_sticky_to_order_class('%%order_class%%.et_pb_section', el.is_sticky_module), declaration: `background-color:${esc_attr(sticky_background_color ?? '')} !important;` });
		// Add hover style in sticky state.
		if (hover_background_color !== background_color) {
			set_style(wp, function_name, { selector: sticky.add_sticky_to_order_class(hover_background_selector, el.is_sticky_module), declaration: `background-color:${esc_attr(hover_background_color ?? '')} !important;` });
		}
	}
	// Transparent is default for Builder Plugin, but not for theme.
	const is_background_color = (background_color !== '' && !is_transparent_background(background_color)) || (background_color_tablet !== '' && !is_transparent_background(background_color_tablet))
		|| (background_color_phone !== '' && !is_transparent_background(background_color_phone));
	if (background_video !== '' || is_background_color || background_image !== '') add_classname(el, 'et_pb_with_background');
	// Background UI.
	if (el.props.parallax === 'on') add_classname(el, 'et_pb_section_parallax');
	// CSS Filters.
	add_classname(el, generate_css_filters(wp, el, function_name));
	if (el.props.inner_shadow === 'on' && !(background_image !== '' && el.props.parallax === 'on' && el.props.parallax_method === 'off')) add_classname(el, 'et_pb_inner_shadow');
	if (el.props.fullwidth === 'on') add_classname(el, 'et_pb_fullwidth_section');
	add_classname(el, specialty === 'on' ? 'et_section_specialty' : 'et_section_regular');
	if (is_transparent_background(background_color) || is_transparent_background(background_color_tablet) || is_transparent_background(background_color_phone)) add_classname(el, 'et_section_transparent');
	// Setup for SVG.
	let bottom = '', top = '';
	const divider = divider_field(wp);
	// pass section number for background color usage.
	divider.count = section_render_count(wp);
	// Check if animation is enabled.
	if (is_section_divider_enabled(el)) {
		// Divider Placement.
		for (const placement of ['bottom', 'top'] as const) {
			// Divider Responsive.
			for (const device of ['desktop', 'tablet', 'phone']) {
				// Ensure responsive settings for style is active on tablet and phone.
				const is_desktop = device === 'desktop';
				const is_responsive_style = responsive.is_responsive_enabled(el.props, `${placement}_divider_style`);
				// Get all responsive values if it's exist and not empty.
				const values = is_desktop ? {} : responsive.get_any_responsive_values(el.props, {
					[`${placement}_divider_color`]: '', [`${placement}_divider_height`]: '', [`${placement}_divider_repeat`]: '', [`${placement}_divider_flip`]: '', [`${placement}_divider_arrangement`]: '',
				}, false, device);
				// Get Divider Style.
				let divider_style = is_desktop || Object.keys(values).length ? responsive.get_any_value(el.props, `${placement}_divider_style`) : '';
				if (!is_desktop && is_responsive_style) divider_style = responsive.get_any_value(el.props, `${placement}_divider_style`, '', true, device);
				// Check if style is not default.
				if (divider_style === '') continue;
				// get an svg for using in ::before.
				process_svg(wp, divider, placement, el.props, !is_desktop ? device : '');
				// Get the placeholder for the bottom/top.
				if (placement === 'bottom' && bottom === '') bottom = get_svg('bottom');
				else if (placement === 'top' && top === '') top = get_svg('top');
				// add a corresponding class.
				add_classname(el, divider.classes);
			}
		}
	}
	// Position Options.
	const multi_view = et_pb_multi_view_options(el);
	if (has_value(multi_view, 'positioning', 'absolute')) add_classname(el, 'et_pb_section--absolute');
	if (has_value(multi_view, 'positioning', 'fixed')) add_classname(el, 'et_pb_section--fixed');
	const muti_view_attributes = await render_attrs(wp, multi_view, { classes: { 'et_pb_section--absolute': { positioning: 'absolute' }, 'et_pb_section--fixed': { positioning: 'fixed' } } });
	// Remove automatically added classnames.
	remove_classname(el, 'et_pb_module');
	if (contains_menu(content)) add_classname(el, 'et_pb_section--with-menu');
	// Save module classes into variable BEFORE processing the content with `do_shortcode()`.
	const module_classes = module_classname(el);
	const output = `<div${module_id(el)} class="${module_classes}"${get_module_data_attributes(el)} ${muti_view_attributes}>
				${top}
				${parallax_image}
				${background_video}
				${background_pattern(el)}
				${background_mask(el)}
				${specialty === 'on' ? `<div class="et_pb_row${gutter_class}"${gutter_hover_data}>` : ''}
				${await do_shortcode(wp, et_pb_fix_shortcodes(content))}
				${specialty === 'on' ? '</div>' : ''}
				${bottom}
			</div>`;
	// reset the global column settings to make sure they are not affected by internal content.
	if (et_pb_all_column_settings_backup) state.all_column_settings = et_pb_all_column_settings_backup;
	// $this->_bump_render_count() (in _render, once the section has rendered)
	section_render_counts.set(wp, section_render_count(wp) + 1);
	return output;
}

// The padding a row prints: each side's value (an older row's two values are its top and bottom), then the tablet and phone ones
// (ET_Builder_Row::render's and ET_Builder_Row_Inner::render's, each on its own selector).
function row_padding_styles(wp: WP, el: Element, function_name: string, selector: string) {
	const p = (name: string) => el.props[name] ?? '';
	const custom_padding_responsive_active = responsive.get_responsive_status(p('custom_padding_last_edited'));
	const padding_mobile_values: Record<'tablet' | 'phone', string[] | false> = custom_padding_responsive_active
		? { tablet: p('custom_padding_tablet').split('|'), phone: p('custom_padding_phone').split('|') } : { tablet: false, phone: false };
	const padding_values = p('custom_padding').split('|');
	const padding_settings: Record<string, string> = padding_values.length === 2
		? { top: padding_values[0] ?? '', bottom: padding_values[1] ?? '' }
		: { top: padding_values[0] ?? '', right: padding_values[1] ?? '', bottom: padding_values[2] ?? '', left: padding_values[3] ?? '' };
	for (const [padding_side, value] of Object.entries(padding_settings)) {
		if (value === '') continue;
		// Backward compatibility: Keep Padding on Mobile (deprecated) applies when no responsive padding is set.
		const padding_mobile = p('padding_mobile');
		const desktop_only = ['on', 'off'].includes(padding_mobile) && padding_mobile !== 'on' && !custom_padding_responsive_active;
		set_style(wp, function_name, { selector, declaration: `padding-${esc_html(padding_side)}: ${esc_html(value)};`, ...(desktop_only ? { media_query: get_media_query('min_width_981') } : {}) });
	}
	// (Divi checks $padding_values['phone'], never set: only the tablet values decide)
	if (padding_mobile_values.tablet && padding_mobile_values.tablet.length) {
		const processed: Record<string, Record<string, string>> = {};
		for (const device of ['tablet', 'phone'] as const) {
			const v = padding_mobile_values[device];
			if (!v || !v.length) continue;
			processed[device] = { 'padding-top': v[0] ?? '', 'padding-right': v[1] ?? '', 'padding-bottom': v[2] ?? '', 'padding-left': v[3] ?? '' };
		}
		if (Object.keys(processed).length) responsive.generate_responsive_css(wp, processed, selector, '', function_name, ' !important; ');
	}
}

// A row's equal columns and custom gutter: their classes, and the gutter's hover data attributes.
function row_gutter(el: Element): string {
	const p = (name: string) => el.props[name] ?? '';
	if (p('make_equal') === 'on') add_classname(el, 'et_pb_equal_columns');
	let gutter_hover_data = '';
	let gutter_width = p('gutter_width');
	if (p('use_custom_gutter') === 'on' && gutter_width !== '') {
		gutter_width = gutter_width === '0' ? '1' : gutter_width; // set the gutter width to 1 if 0 entered by user.
		add_classname(el, `et_pb_gutters${gutter_width}`);
		const gutter_width_hover = get_hover_value(el, 'gutter_width');
		if (hover.is_enabled('gutter_width', el.props) && gutter_width_hover && gutter_width_hover !== '0' && gutter_width !== gutter_width_hover) {
			add_classname(el, 'et_pb_gutter_hover');
			gutter_hover_data = ` data-original_gutter="${esc_attr(gutter_width)}" data-hover_gutter="${esc_attr(gutter_width_hover)}"`;
		}
	}
	return gutter_hover_data;
}

// @ports wp-content/themes/Divi/includes/builder/main-structure-elements.php ET_Builder_Row_Inner::render 4.27.6 (no global row;
// $et_pb_rendering_column_content is never set in Divi 4.27.6: a regular row)
async function row_inner_render(wp: WP, el: Element, _atts: ShortcodeAtts, content: string, function_name: string): Promise<string> {
	const sp = specialty_state(wp);
	const et_pb_all_column_settings_backup = structuredClone(sp.all_column_settings_inner);
	row_padding_styles(wp, el, function_name, '.et_pb_column %%order_class%%');
	sp.all_column_settings_inner.regular_row = { keep_column_padding_mobile: el.props.column_padding_mobile, et_pb_columns_counter: 0 };
	const gutter_hover_data = row_gutter(el);
	const parallax_image = await get_parallax_image_background(wp, el);
	const background_video = await video_background(wp, el);
	// CSS Filters.
	add_classname(el, generate_css_filters(wp, el, function_name));
	// Remove automatically added classnames.
	remove_classname(el, 'et_pb_module');
	if (contains_menu(content)) add_classname(el, 'et_pb_row--with-menu');
	const module_classes = module_classname(el);
	const inner_content = await do_shortcode(wp, et_pb_fix_shortcodes(content));
	const content_dependent_classname = inner_content.trim() === '' ? ' et_pb_row_empty' : '';
	// reset the global column settings to make sure they are not affected by internal content.
	sp.all_column_settings_inner = et_pb_all_column_settings_backup;
	return `<div${module_id(el)} class="${module_classes}${content_dependent_classname}"${gutter_hover_data}>
				${inner_content}
				${parallax_image}
				${background_video}
				${background_pattern(el)}
				${background_mask(el)}
			</div>`;
}

// @ports wp-content/themes/Divi/includes/builder/main-structure-elements.php ET_Builder_Row::render 4.27.6 (no global row)
async function row_render(wp: WP, el: Element, _atts: ShortcodeAtts, content: string, function_name: string): Promise<string> {
	const state = builder_state(wp);
	const et_pb_all_column_settings_backup = structuredClone(state.all_column_settings);
	// $et_pb_rendering_column_content is false outside a specialty section: a regular row.
	state.all_column_settings.regular_row = { keep_column_padding_mobile: el.props.column_padding_mobile, et_pb_columns_counter: 0 };
	const gutter_hover_data = row_gutter(el);
	row_padding_styles(wp, el, function_name, '%%order_class%%.et_pb_row');
	const parallax_image = await get_parallax_image_background(wp, el);
	const background_video = await video_background(wp, el);
	// CSS Filters.
	add_classname(el, generate_css_filters(wp, el, function_name));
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
// regular row, a specialty section's column or an inner column, with default settings: no padding or custom CSS, the
// specialty section's column settings at their defaults but their videos and parallax)
async function column_render(wp: WP, el: Element, _atts: ShortcodeAtts, content: string, function_name: string): Promise<string> {
	const state = builder_state(wp);
	const sp = specialty_state(wp);
	let type = el.props.type;
	const is_specialty_column = function_name !== 'et_pb_column_inner' && sp.rendering_specialty_section;
	const current_row_position = 'regular_row'; // $et_pb_rendering_column_content_row is never set in Divi 4.27.6
	const holder = function_name === 'et_pb_column_inner' ? sp.all_column_settings_inner : state.all_column_settings;
	const settings = holder[current_row_position];
	if (is_specialty_column) sp.specialty_column_type = type;
	const array_index = settings?.et_pb_columns_counter ?? 0;
	// (a specialty column's id: the section's module_id_<n>, empty with its defaults)
	const custom_css_id = is_specialty_column ? '' : el.props.module_id ?? '';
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
	// An inner column's type, as a fraction of its specialty column.
	if (function_name === 'et_pb_column_inner') {
		if (type === '1_1') type = '4_4';
		sp.specialty_column_type = el.props.saved_specialty_column_type !== '' ? el.props.saved_specialty_column_type : sp.specialty_column_type;
		const map: Record<string, Record<string, string>> = { '1_2': { '1_2': '1_4', '1_3': '1_6' }, '2_3': { '1_3': '2_9', '1_2': '1_3', '1_4': '1_6' }, '3_4': { '1_2': '3_8', '1_3': '1_4' } };
		type = map[sp.specialty_column_type]?.[type] ?? type;
	}
	let video = '', parallax_image = '';
	// Column background video.
	if (is_specialty_column) {
		// The section's settings for this column ('' past its third column: then the column's own).
		const section_settings = state.all_column_settings[current_row_position];
		const background_video = section_settings?.et_pb_column_backgrounds_video?.[array_index];
		const column_parallax = section_settings?.et_pb_column_parallax ?? [];
		const parallax_method = column_parallax[array_index]?.[0] === 'on' ? column_parallax[array_index][1] : '';
		video = (await video_background(wp, el, background_video ?? {})).trim();
		// (the column's background image, bg_img_<n>, is one of its backgrounds, refused by the settings check: no parallax image)
		const background_img = '';
		if (background_img !== '' && parallax_method !== '') throw new Error("BINA's specialty column parallax images are not ported yet.");
		if (parallax_method !== '') add_classname(el, 'et_pb_section_parallax');
	} else {
		video = (await video_background(wp, el)).trim();
		parallax_image = await get_parallax_image_background(wp, el);
	}
	// Remove automatically added classname.
	remove_classname(el, 'et_pb_module');
	add_classname(el, `et_pb_column_${type}`, 1);
	// A specialty column's custom class: ' ' . the section's module_class_<n> (empty with default settings: a class of one space).
	if (is_specialty_column) add_classname(el, ' ');
	if (is_specialty_column && el.props.specialty_columns !== '') add_classname(el, 'et_pb_specialty_column');
	// CSS Filters.
	add_classname(el, generate_css_filters(wp, el, function_name));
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
const VB = { fb_built: ['1'], fullwidth: ['on', 'off'], specialty: ['on', 'off'] };
add_shortcode('et_pb_section', (wp, atts, content) => _render(wp, 'et_pb_section', atts, content ?? '', section_render,
	{ ...STRUCTURE, allowed: VB, defaults: { fullwidth: 'off', specialty: 'off', module_id: '' } }), THEME);
// @ports wp-content/themes/Divi/includes/builder/main-structure-elements.php ET_Builder_Section::process_box_shadow 4.27.6
// Make section z-index higher if it has outer box shadow #4762.
box_shadow_overrides.set('et_pb_section', (wp, el, function_name) => {
	const style = box_shadow_field.get_value(el.props), hover_style = box_shadow_field.get_value(el.props, { hover: true });
	if (style !== '' && style !== 'none' && !style.includes('inset')) set_style(wp, function_name, { selector: '%%order_class%%', declaration: 'z-index: 10;' });
	if (hover_style !== '' && hover_style !== 'none' && !hover_style.includes('inset')) set_style(wp, function_name, { selector: '%%order_class%%:hover', declaration: 'z-index: 10;' });
});

// The Section's own settings its render prints: the inner shadow, the dividers, a specialty section's equal columns, custom
// gutter and its column videos and parallax.
port_setting((name, _field, slug) => slug === 'et_pb_section' && (name === 'inner_shadow' || ['make_equal', 'use_custom_gutter', 'gutter_width'].includes(name)
	|| /^(top|bottom)_divider_(style|color|height|repeat|flip|arrangement)$/.test(name)
	|| /^(parallax|parallax_method|background_video_(mp4|webm|width|height|pause_outside_viewport)|allow_player_pause)_[123]$/.test(name)));
add_shortcode('et_pb_row_inner', (wp, atts, content) => _render(wp, 'et_pb_row_inner', atts, content ?? '', row_inner_render,
	{ ...STRUCTURE, allowed: { column_structure: null }, defaults: { column_padding_mobile: '', module_id: '' } }), THEME);
add_shortcode('et_pb_row', (wp, atts, content) => _render(wp, 'et_pb_row', atts, content ?? '', row_render,
	// column_structure: the Visual Builder's layout picker; render() does not read it.
	{ ...STRUCTURE, allowed: { column_structure: null }, defaults: { column_padding_mobile: '', module_id: '' } }), THEME);
const COLUMN_TYPES = ['4_4', '1_2', '1_3', '2_3', '1_4', '3_4', '1_5', '2_5', '3_5', '4_5', '1_6', '5_6', '3_8', '5_8'];
const COLUMN = { ...STRUCTURE, child: true, allowed: { type: [...COLUMN_TYPES, '1_1'], specialty_columns: ['2', '3'], saved_specialty_column_type: COLUMN_TYPES },
	defaults: { type: '4_4', specialty_columns: '', saved_specialty_column_type: '' } };
add_css_selector_filter('et_pb_row', et_divi_maybe_adjust_row_advanced_options_selector);
// The Row's and Inner Row's own settings their render prints: equal columns, the custom gutter, the deprecated Keep Padding on Mobile.
port_setting((name, _field, slug) => (slug === 'et_pb_row' || slug === 'et_pb_row_inner') && ['make_equal', 'use_custom_gutter', 'gutter_width', 'padding_mobile'].includes(name));
add_shortcode('et_pb_column', (wp, atts, content) => _render(wp, 'et_pb_column', atts, content ?? '', column_render, COLUMN), THEME);
// ET_Builder_Column's additional shortcode slug: the inner column, rendered by the same class.
add_shortcode('et_pb_column_inner', (wp, atts, content) => _render(wp, 'et_pb_column_inner', atts, content ?? '', column_render, { ...COLUMN, slug: 'et_pb_column' }), THEME);
