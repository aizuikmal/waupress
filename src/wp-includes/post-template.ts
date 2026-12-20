// ← wp-includes/post-template.php, and the slice of the_content / the_excerpt filters the REST API
// needs. The full the_content chain (do_blocks, wptexturize, wpautop, shortcodes…) comes with the front end.
import type { Post } from './class-wp-query';
import type { Term } from './taxonomy';

// @ports wp-includes/post-template.php get_post_class 7.2 (no sticky/thumbnail classes yet)
// Outside wp-admin (the front end, the REST API) the post type is a class too.
export function get_post_class(post: Post, terms: Term[] = [], is_admin = false): string[] {
	const classes = [`post-${post.ID}`, ...(is_admin ? [] : [post.post_type]), `type-${post.post_type}`, `status-${post.post_status}`];
	if (post.post_type === 'post') classes.push('format-standard');
	if (post.post_password) classes.push('post-password-required');
	classes.push('hentry');
	for (const t of terms) classes.push(`${t.taxonomy === 'post_tag' ? 'tag' : t.taxonomy}-${t.slug}`);
	return classes;
}

// What the_content prints for block content, for now: block delimiters removed, and the class name
// block supports give a paragraph. Classic (non-block) content gets wpautop's paragraphs.
// @ports wp-includes/blocks.php do_blocks 7.2 (static blocks only)
export function the_content(content: string): string {
	if (!content) return '';
	if (!content.includes('<!-- wp:')) return wpautop(content);
	return content
		.replace(/<!-- \/?wp:[\s\S]*?-->/g, '')
		.replace(/<p(?=[\s>])(?![^>]*\bclass=)/g, '<p class="wp-block-paragraph"');
}

// @ports wp-includes/formatting.php wpautop 7.2 (paragraphs and line breaks; no block-level analysis)
export function wpautop(text: string): string {
	if (!text.trim()) return '';
	return text.replace(/\r\n?/g, '\n').split(/\n\s*\n/).map(p => p.trim()).filter(Boolean)
		.map(p => `<p>${p.replace(/\n/g, '<br />\n')}</p>\n`).join('');
}

// @ports wp-includes/formatting.php wp_trim_excerpt 7.2 (55 words, " [&hellip;]")
// @ports wp-includes/formatting.php wp_trim_words 7.2
export function get_the_excerpt_rendered(post: Post): string {
	if (post.post_excerpt) return wpautop(post.post_excerpt);
	const text = the_content(post.post_content).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
	if (!text) return '';
	const words = text.split(' ');
	return wpautop(words.length > 55 ? words.slice(0, 55).join(' ') + ' [&hellip;]' : text);
}

// @ports wp-includes/blocks.php block_version 7.2
export const block_version = (content: string) => (content.includes('<!-- wp:') ? 1 : 0);
