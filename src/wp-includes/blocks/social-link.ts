// ← wp-includes/blocks/social-link.php (the services' names and icons: front-end.json)
import front from '../front-end.json' with { type: 'json' };
import type { WP } from '../../wp-settings';
import { esc_html } from '../../html';
import type { BlockAttrs } from '../class-wp-block-parser';
import type { BlockContext, WP_Block } from '../class-wp-block';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import { esc_url, is_email } from '../formatting';
import { WP_HTML_Tag_Processor } from '../html-api/class-wp-html-tag-processor';

const SERVICES = (front as unknown as { social_link_services: Record<string, { name: string; icon: string }> }).social_link_services;
// @ports wp-includes/blocks/social-link.php block_core_social_link_get_icon 7.2
const get_icon = (s: string) => (SERVICES[s] ?? SERVICES.share).icon;
// @ports wp-includes/blocks/social-link.php block_core_social_link_get_name 7.2
const get_name = (s: string) => (SERVICES[s] ?? SERVICES.share).name;
// @ports wp-includes/blocks/social-link.php block_core_social_link_get_color_styles 7.2
const color_styles = (c: BlockContext) => ('iconColorValue' in c ? `color:${c.iconColorValue};` : '') + ('iconBackgroundColorValue' in c ? `background-color:${c.iconBackgroundColorValue};` : '');
// @ports wp-includes/blocks/social-link.php block_core_social_link_get_color_classes 7.2
const color_classes = (c: BlockContext) => ' ' + [...('iconColor' in c ? [`has-${c.iconColor}-color`] : []), ...('iconBackgroundColor' in c ? [`has-${c.iconBackgroundColor}-background-color`] : [])].join(' ');

// @ports wp-includes/blocks/social-link.php render_block_core_social_link 7.2
export function render_block_core_social_link(wp: WP, attributes: BlockAttrs, _content: string, block: WP_Block): string {
	const new_tab = block.context.openInNewTab ?? false;
	let text = typeof attributes.label === 'string' && attributes.label !== '' ? attributes.label.trim() : '';
	const service = typeof attributes.service === 'string' ? attributes.service : 'Icon';
	let url = attributes.url ?? false;
	text = text || get_name(service);
	const rel = typeof attributes.rel === 'string' ? attributes.rel : '';
	const show_labels = 'showLabels' in block.context ? block.context.showLabels : false;
	if (!url || typeof url !== 'string') return '';
	if (is_email(url)) url = 'mailto:' + url;
	if (!/^[a-z][a-z0-9+.-]*:/i.test(url) && !url.startsWith('//') && !url.startsWith('#')) url = 'https://' + url;
	const wrapper = get_block_wrapper_attributes(wp, { class: `wp-social-link wp-social-link-${service}${color_classes(block.context)}`, style: color_styles(block.context) });
	const link = `<li ${wrapper}><a href="${esc_url(url)}" class="wp-block-social-link-anchor">${get_icon(service)}<span class="wp-block-social-link-label${show_labels ? '' : ' screen-reader-text'}">${esc_html(text)}</span></a></li>`;
	const p = new WP_HTML_Tag_Processor(link);
	p.next_tag('a');
	if (new_tab) { p.set_attribute('rel', `${rel} noopener nofollow`.trim()); p.set_attribute('target', '_blank'); }
	else if (rel !== '') p.set_attribute('rel', rel.trim());
	return p.get_updated_html();
}
register_block_type('core/social-link', { render_callback: render_block_core_social_link });
