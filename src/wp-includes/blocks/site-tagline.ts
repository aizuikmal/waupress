// ← wp-includes/blocks/site-tagline.php
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';

// @ports wp-includes/blocks/site-tagline.php render_block_core_site_tagline 7.2
export function render_block_core_site_tagline(wp: WP, attributes: BlockAttrs): string {
	const tagline = wp.options.get('blogdescription') ?? '';
	if (!tagline) return '';
	const align = attributes.textAlign ? `has-text-align-${attributes.textAlign}` : '';
	const wrapper = get_block_wrapper_attributes(wp, { class: align });
	const tag = attributes.level !== undefined && attributes.level !== 0 ? `h${parseInt(attributes.level, 10)}` : 'p';
	return `<${tag} ${wrapper}>${tagline}</${tag}>`;
}
register_block_type('core/site-tagline', { render_callback: render_block_core_site_tagline });
