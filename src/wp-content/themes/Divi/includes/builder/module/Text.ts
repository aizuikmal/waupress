// ← wp-content/themes/Divi/includes/builder/module/Text.php: ET_Builder_Module_Text, the Text module: its content with the list
// and quote styles (per device, on hover and sticky), the text orientation and background layout (per device, hover and sticky).
import type { WP } from '../../../../../../wp-settings';
import { esc_attr } from '../../../../../../html';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import {
	_render, add_classname, background_mask, background_pattern, generate_styles, get_parallax_image_background, get_text_orientation_classname, module_classname, module_id,
	video_background, type Element,
} from '../class-et-builder-element';
import { et_builder_replace_code_content_entities } from '../functions';
import { get_background_layout_attrs, get_background_layout_class } from './helpers/BackgroundLayout';
import { et_pb_multi_view_options, render_element } from './helpers/MultiViewOptions';
import { generate_responsive_css, get_property_values } from './helpers/ResponsiveOptions';

// @ports wp-content/themes/Divi/includes/builder/module/Text.php ET_Builder_Module_Text::convert_embeds 4.27.6
function convert_embeds(_match: string, url: string): string {
	// e.g. https://www.youtube.com/watch?v=Wx6bTxiOmRc, else e.g. https://youtu.be/UABdOJQ3pdo
	const video_id = url.indexOf('?v=') > 0 ? url.split('v=')[1] : url.split('/').pop()!;
	return `<p><iframe width="1080" height="608" src="${`https://www.youtube.com/embed/${esc_attr(video_id)}`}" allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></p>`;
}

// @ports wp-content/themes/Divi/includes/builder/module/Text.php ET_Builder_Module_Text::render 4.27.6 (its changes to
// $this->content, code entities, Gutenberg comments and embeds, do not show: the element prints the content prop, set before)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const multi_view = et_pb_multi_view_options(el);
	const values = (name: string) => get_property_values(el.props, name);
	el.content = et_builder_replace_code_content_entities(el.content);
	// Un-autop converted GB block comments
	el.content = el.content.replace(/(<p>)?<!-- (\/)?divi:(.+?) (\/?)-->(<\/p>)?/g, '<!-- $2divi:$3 $4-->');
	// Convert GB embeds to iframes
	el.content = el.content.replace(/<!-- divi:core-embed\/youtube {"url":"([^"]+)"[\s\S]+?<!-- \/divi:core-embed\/youtube -->/g, convert_embeds);
	const video_background_element = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
	// UL.
	generate_responsive_css(wp, values('ul_type'), '%%order_class%% ul', 'list-style-type', render_slug, ' !important;', 'type');
	generate_responsive_css(wp, values('ul_position'), '%%order_class%% ul', 'list-style-position', render_slug, '', 'type');
	generate_responsive_css(wp, values('ul_item_indent'), '%%order_class%% ul', 'padding-left', render_slug, ' !important;');
	// OL.
	generate_responsive_css(wp, values('ol_type'), '%%order_class%% ol', 'list-style-type', render_slug, ' !important;', 'type');
	generate_responsive_css(wp, values('ol_position'), '%%order_class%% ol', 'list-style-position', render_slug, ' !important;', 'type');
	generate_responsive_css(wp, values('ol_item_indent'), '%%order_class%% ol', 'padding-left', render_slug, ' !important;');
	// Quote.
	await generate_styles(wp, el, { base_attr_name: 'quote_border_weight', selector: '%%order_class%% blockquote', hover_pseudo_selector_location: 'suffix', sticky_pseudo_selector_location: 'prefix',
		css_property: 'border-width', important: ['hover'], render_slug, type: 'range' });
	await generate_styles(wp, el, { base_attr_name: 'quote_border_color', selector: '%%order_class%% blockquote', hover_pseudo_selector_location: 'suffix', sticky_pseudo_selector_location: 'prefix',
		css_property: 'border-color', important: ['hover'], render_slug, type: 'color' });
	// Module classnames
	add_classname(el, [get_text_orientation_classname(el)]);
	// Background layout class names.
	add_classname(el, get_background_layout_class(el.props));
	// Background layout data attributes.
	const data_background_layout = get_background_layout_attrs(el.props);
	const content = await render_element(wp, multi_view, { tag: 'div', content: '{{content}}', attrs: { class: 'et_pb_text_inner' } });
	return `<div${module_id(el)} class="${module_classname(el)}"${data_background_layout}>
				${parallax_image_background}
				${video_background_element}
				${background_pattern(el)}
				${background_mask(el)}
				${content}
			</div>`;
}

const LIST_SETTINGS = ['ul_type', 'ul_position', 'ul_item_indent', 'ol_type', 'ol_position', 'ol_item_indent'];

// ET_Builder_Element::__construct: the shortcode, with the settings its render prints.
add_shortcode('et_pb_text', (wp, atts, content) => _render(wp, 'et_pb_text', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: { ...Object.fromEntries(LIST_SETTINGS.map(name => [name, null])), quote_border_weight: null, quote_border_color: null },
	responsive: [...LIST_SETTINGS, 'quote_border_weight', 'quote_border_color'],
	hover: ['quote_border_weight', 'quote_border_color'],
	sticky: ['quote_border_weight', 'quote_border_color'],
	defaults: { text_orientation: 'left', background_layout: 'light', module_id: '' },
}), THEME);
