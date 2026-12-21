// ← wp-includes/blocks/site-logo.php, and get_custom_logo() from general-template.php
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import { get_theme_mod } from '../class-wp-customize-manager';
import { is_customize_preview } from '../customize-preview';
import { esc_url } from '../formatting';
import { wp_get_attachment_image } from '../media';
import { get_post } from '../post';

// @ports wp-includes/general-template.php get_custom_logo 7.2
// The logo is the site_logo option (a block theme's: _override_custom_logo_theme_mod), else the custom_logo theme mod.
// Not here yet: the block's width resizing the image (its wp_get_attachment_image_src filter).
async function get_custom_logo(wp: WP): Promise<string> {
	const home = esc_url(`${(wp.options.get('home') ?? wp.siteurl).replace(/\/$/, '')}/`);
	const id = Number(wp.options.get('site_logo') || 0) || Number(await get_theme_mod(wp, 'custom_logo', 0));
	const post = id ? await get_post(wp, id) : null;
	if (post) {
		const image = await wp_get_attachment_image(wp, post, 'full', false, { class: 'custom-logo' });
		if (!image) return '';
		const q = wp.globals.wp_query;
		const current = q && !q.is_paged && (q.is_front_page || (q.is_home && Number(wp.options.get('page_for_posts') ?? 0) !== q.queried_object_id)) ? ' aria-current="page"' : '';
		return `<a href="${home}" class="custom-logo-link" rel="home"${current}>${image}</a>`;
	}
	// In the Customizer's preview: an empty logo the preview can fill.
	return is_customize_preview(wp) ? `<a href="${home}" class="custom-logo-link" style="display:none;"><img class="custom-logo" alt="" /></a>` : '';
}

// @ports wp-includes/blocks/site-logo.php render_block_core_site_logo 7.2
export async function render_block_core_site_logo(wp: WP, attributes: BlockAttrs): Promise<string> {
	let logo = await get_custom_logo(wp);
	if (!logo) return ''; // no wrapper without a logo
	const is_link = attributes.isLink ?? true, target = attributes.linkTarget ?? '_self';
	if (!is_link) logo = logo.replace(/<a.*?>(.*?)<\/a>/i, '$1');
	// WP_HTML_Tag_Processor adds new attributes right after the tag name.
	if (is_link && target === '_blank' && /<a\b[^>]*rel="home"/.test(logo)) logo = logo.replace(/<a\b/, '<a aria-label="(Home link, opens in a new tab)" target="_blank"');
	const classes = attributes.width ? '' : 'is-default-size';
	return `<div ${get_block_wrapper_attributes(wp, { class: classes })}>${logo}</div>`;
}
register_block_type('core/site-logo', { render_callback: render_block_core_site_logo });
