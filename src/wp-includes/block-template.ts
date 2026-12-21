// ← wp-includes/block-template.php
// The block template for the request (resolve_block_template), rendered to the page body.
import type { WP } from '../wp-settings';
import { esc_html } from '../html';
import { parse_blocks } from './class-wp-block-parser';
import { render_block } from './blocks';
import { _inject_theme_attribute_in_template_part_block, get_block_templates, type WP_Block_Template } from './block-template-utils';
import { wptexturize } from './formatting';
import { WP_HTML_Tag_Processor } from './html-api/class-wp-html-tag-processor';

// @ports wp-includes/block-template.php _strip_template_file_suffix 7.2
const _strip_template_file_suffix = (f: string) => f.replace(/\.(php|html)$/, '');

// @ports wp-includes/block-template.php resolve_block_template 7.2 (the theme has no PHP templates)
export async function resolve_block_template(wp: WP, type: string, hierarchy: string[]): Promise<WP_Block_Template | null> {
	if (!type) return null;
	const slugs = (hierarchy.length ? hierarchy : [type]).map(_strip_template_file_suffix);
	const templates = await get_block_templates(wp, { slug__in: slugs });
	templates.sort((a, b) => slugs.indexOf(a.slug) - slugs.indexOf(b.slug));
	return templates[0] ?? null;
}

// @ports wp-includes/block-template.php locate_block_template 7.2
// True when a block template was found (the page renders through template-canvas.php).
export async function locate_block_template(wp: WP, type: string, templates: string[]): Promise<boolean> {
	const t = await resolve_block_template(wp, type, templates);
	if (t) {
		wp.globals.template_id = t.id;
		wp.globals.template_content = t.content || (wp.user ? empty_template_warning(t) : '');
		return true;
	}
	return type === 'index';
}

// @ports wp-includes/block-template.php wp_render_empty_block_template_warning 7.2 (the alert, without its edit link)
const empty_template_warning = (t: WP_Block_Template) =>
	`<div id="wp-empty-template-alert">\n\t\t\t<h2>${esc_html(t.title)}</h2>\n\t\t\t<p>This page is blank because the template is empty. You can reset or customize it in the Site Editor.</p>\n\t\t</div>`;

// @ports wp-includes/block-template.php get_the_block_template_html 7.2 (no shortcodes or embeds yet)
export async function get_the_block_template_html(wp: WP): Promise<string> {
	const g = wp.globals;
	if (!g.template_content) return wp.user ? '<h1>No matching template found</h1>' : '';
	// The template's template parts belong to the active theme (_build_block_template_result_from_file).
	const blocks = _inject_theme_attribute_in_template_part_block(wp, parse_blocks(g.template_content));
	let content = '';
	// A singular page renders its template inside the loop (have_posts(), the_post()).
	const q = g.wp_query;
	const loop = !!q && g.template_id.startsWith(`${wp.options.get('stylesheet')}//`) && q.is_singular && q.post_count === 1;
	if (loop) g.in_the_loop = true;
	for (const b of blocks) content += await render_block(wp, b);
	if (loop) g.in_the_loop = false;
	content = wptexturize(content);
	content = content.replaceAll(']]>', ']]&gt;');
	return _block_template_add_skip_link(`<div class="wp-site-blocks">${content}</div>`);
}

// @ports wp-includes/block-template.php _block_template_add_skip_link 7.2
function _block_template_add_skip_link(html: string): string {
	const p = new WP_HTML_Tag_Processor(html);
	if (!p.next_tag({ tag_name: 'DIV', class_name: 'wp-site-blocks' })) return html;
	if (!p.next_tag('MAIN')) return html;
	let id = p.get_attribute('id');
	if (typeof id !== 'string' || id === '') { id = 'wp--skip-link--target'; p.set_attribute('id', id); }
	const updated = p.get_updated_html();
	const at = updated.indexOf('<div class="wp-site-blocks">');
	return updated.slice(0, at) + `<a class="skip-link screen-reader-text" id="wp-skip-link" href="#${id}">Skip to content</a>` + updated.slice(at);
}
