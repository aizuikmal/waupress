// ← wp-content/themes/Divi/includes/builder/module/Search.php: ET_Builder_Module_Search, the Search module. Ported with its
// default settings (overflow hidden, the field's 0.715em padding and 1em line height, left aligned, light background
// layout), its main attributes (placeholder, show_button, exclude_pages, exclude_posts, include_categories) and its button
// and placeholder colors: no fonts or borders, one value for every device.
import type { WP } from '../../../../../../wp-settings';
import { esc_attr, esc_html } from '../../../../../../html';
import { home_url } from '../../../../../../wp-settings';
import { esc_url } from '../../../../../../wp-includes/formatting';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import {
	_render, add_classname, background_mask, background_pattern, generate_styles, get_parallax_image_background, get_text_orientation_classname, module_classname,
	module_id, port_setting, set_style, video_background, type Element,
} from '../class-et-builder-element';
import { et_builder_replace_code_content_entities } from '../functions';
import { get_background_layout_attrs, get_background_layout_class } from './helpers/BackgroundLayout';
import { et_pb_multi_view_options, render_attrs, render_element } from './helpers/MultiViewOptions';

// The button and placeholder colors (every device, hover and sticky).
port_setting((name, _field, slug) => slug === 'et_pb_search' && ['button_color', 'placeholder_color'].includes(name));

// @ports wp-content/themes/Divi/includes/builder/module/Search.php ET_Builder_Module_Search::render 4.27.6 (default settings and
// the main attributes: see the top of this file)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const multi_view = et_pb_multi_view_options(el);
	const { include_categories: exclude_categories, exclude_posts, exclude_pages, show_button } = el.props;
	const placeholder = await render_element(wp, multi_view, { tag: 'input', attrs: { type: 'text', name: 's', class: 'et_pb_s', placeholder: '{{placeholder}}' } });
	const input_line_height = el.props.form_field_line_height;
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	el.content = et_builder_replace_code_content_entities(el.content);
	// Button Color.
	await generate_styles(wp, el, {
		base_attr_name: 'button_color', selector: '%%order_class%% input.et_pb_searchsubmit', hover_pseudo_selector_location: 'suffix', sticky_pseudo_selector_location: 'prefix',
		css_property: ['background-color', 'border-color'], important: true, render_slug, type: 'color',
	});
	await generate_styles(wp, el, {
		base_attr_name: 'button_color', selector: '%%order_class%% input.et_pb_s', hover_pseudo_selector_location: 'suffix', sticky_pseudo_selector_location: 'prefix',
		css_property: 'border-color', important: true, render_slug, type: 'color',
	});
	// Placeholder Color.
	const placeholder_selectors = [
		'%%order_class%% form input.et_pb_s::-webkit-input-placeholder',
		'%%order_class%% form input.et_pb_s::-moz-placeholder',
		'%%order_class%% form input.et_pb_s:-ms-input-placeholder',
	];
	await generate_styles(wp, el, {
		base_attr_name: 'placeholder_color', selector: placeholder_selectors.join(', '), hover_pseudo_selector_location: 'suffix', sticky_pseudo_selector_location: 'prefix',
		css_property: 'color', important: true, render_slug, type: 'color',
	});
	if (input_line_height !== '') set_style(wp, render_slug, { selector: '%%order_class%% input.et_pb_s', declaration: 'height: auto; min-height: 0;' });
	// Module classnames
	add_classname(el, [get_text_orientation_classname(el, true)]);
	// Background layout class names.
	add_classname(el, get_background_layout_class(el.props));
	if (show_button !== 'on') add_classname(el, 'et_pb_hide_search_button');
	const data_background_layout = get_background_layout_attrs(el.props);
	const multi_view_show_button_data_attr = await render_attrs(wp, multi_view, { classes: { et_pb_hide_search_button: { show_button: 'off' } } });
	return `<div${module_id(el)} class="${module_classname(el)}"${data_background_layout}${multi_view_show_button_data_attr}>
				${parallax_image_background}
				${video}
				${background_pattern(el)}
				${background_mask(el)}
				<form role="search" method="get" class="et_pb_searchform" action="${esc_url(home_url(wp, '/'))}">
					<div>
						<label class="screen-reader-text" for="s">${esc_html('Search for:')}</label>
						${placeholder}
						<input type="hidden" name="et_pb_searchform_submit" value="et_search_proccess" />
						${exclude_categories !== '' ? `<input type="hidden" name="et_pb_search_cat" value="${esc_attr(exclude_categories)}" />` : ''}
						${exclude_posts !== 'on' ? '<input type="hidden" name="et_pb_include_posts" value="yes" />' : ''}
						${exclude_pages !== 'on' ? '<input type="hidden" name="et_pb_include_pages" value="yes" />' : ''}
						<input type="submit" value="${esc_attr('Search')}" class="et_pb_searchsubmit">
					</div>
				</form>
			</div>`;
}

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders.
add_shortcode('et_pb_search', (wp, atts, content) => _render(wp, 'et_pb_search', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: { placeholder: null, show_button: ['on', 'off'], exclude_pages: ['on', 'off'], exclude_posts: ['on', 'off'], include_categories: null },
	defaults: {
		exclude_pages: '', exclude_posts: 'off', include_categories: '', show_button: 'on', placeholder: '', button_color: '', placeholder_color: '',
		form_field_line_height: '1em', custom_padding: '0.715em|0.715em|0.715em|0.715em|false|false', custom_margin: '', 'overflow-x': 'hidden', 'overflow-y': 'hidden',
		text_orientation: 'left', background_layout: 'light', module_id: '',
	},
}), THEME);
