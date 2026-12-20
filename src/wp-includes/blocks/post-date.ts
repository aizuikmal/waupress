// ← wp-includes/blocks/post-date.php (and the core/post-data binding source it reads the date from)
import type { WP } from '../../wp-settings';
import { esc_attr, esc_html } from '../../html';
import type { BlockAttrs } from '../class-wp-block-parser';
import type { WP_Block } from '../class-wp-block';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import { esc_url } from '../formatting';
import { human_time_diff, local_to_timestamp, wp_date } from '../functions';
import { get_permalink } from '../link-template';
import { get_post } from '../post';
import { post_password_required } from '../post-template';

// @ports wp-includes/block-bindings/post-data.php _block_bindings_post_data_get_value 7.2 (date, modified)
async function post_data_date(wp: WP, block: WP_Block, field: 'date' | 'modified'): Promise<string | null> {
	const post = block.context.postId !== undefined ? await get_post(wp, Number(block.context.postId)) : null;
	if (!post) return null;
	if ((post.post_status !== 'publish' && !wp.user) || post_password_required(wp, post)) return null;
	const iso = (mysql: string) => wp_date(wp, 'c', local_to_timestamp(wp, mysql)).replace(/\+00:00$/, offset(wp));
	if (field === 'modified') return post.post_modified > post.post_date ? iso(post.post_modified) : '';
	return iso(post.post_date);
}
const offset = (wp: WP) => {
	const o = Number(wp.options.get('gmt_offset') ?? 0), h = Math.floor(Math.abs(o)), m = Math.round((Math.abs(o) - h) * 60);
	return `${o < 0 ? '-' : '+'}${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

// @ports wp-includes/blocks/post-date.php render_block_core_post_date 7.2
export async function render_block_core_post_date(wp: WP, attributes: BlockAttrs, _content: string, block: WP_Block): Promise<string> {
	const classes: string[] = [];
	let field: string | undefined;
	if (attributes.datetime === undefined && !(attributes.metadata?.bindings?.datetime?.source !== undefined && attributes.metadata?.bindings?.datetime?.args !== undefined)) {
		field = attributes.displayType === 'modified' ? 'modified' : 'date';
		attributes = { ...attributes, datetime: await post_data_date(wp, block, field as 'date' | 'modified') };
	}
	if (field === 'modified') classes.push('wp-block-post-date__modified-date');
	if (!attributes.datetime) return '';
	const unformatted = String(attributes.datetime);
	const ts = Date.parse(unformatted) / 1000;
	let formatted: string;
	if (attributes.format === 'human-diff') formatted = ts > Date.now() / 1000 ? `${human_time_diff(ts)} from now` : `${human_time_diff(ts)} ago`;
	else formatted = wp_date(wp, attributes.format || (wp.options.get('date_format') ?? 'F j, Y'), ts);
	if (attributes.textAlign !== undefined) classes.push(`has-text-align-${attributes.textAlign}`);
	if (attributes.style?.elements?.link?.color?.text !== undefined) classes.push('has-link-color');
	const wrapper = get_block_wrapper_attributes(wp, { class: classes.join(' ') });
	let time = `<time datetime="${esc_attr(unformatted)}">${esc_html(formatted)}</time>`;
	if (attributes.isLink && block.context.postId !== undefined) {
		const post = await get_post(wp, Number(block.context.postId));
		time = `<a href="${esc_url(post ? get_permalink(wp, post) : '')}">${time}</a>`;
	}
	return `<div ${wrapper}>${time}</div>`;
}
register_block_type('core/post-date', { render_callback: render_block_core_post_date });
