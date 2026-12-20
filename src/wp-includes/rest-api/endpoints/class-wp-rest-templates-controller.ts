// ← wp-includes/rest-api/endpoints/class-wp-rest-templates-controller.php
// The theme's templates are registered responses; this file only answers which template a post
// would use (/wp/v2/templates/lookup), by walking the template hierarchy over the theme's files.
import type { WP } from '../../../wp-settings';
import { ACTIVE_THEME, READABLE, registered_response, rest_error, route, type WP_REST_Request } from '../../rest-api';

// @ports wp-includes/block-template-utils.php get_template_hierarchy 7.2 (single, page and front page)
function get_template_hierarchy(slug: string): string[] {
	if (slug === 'front-page') return ['front-page', 'home', 'index'];
	const single = slug.match(/^single-([^-]+)(?:-(.+))?$/);
	if (single) return [...(single[2] ? [`single-${single[1]}-${single[2]}`] : []), `single-${single[1]}`, 'single', 'singular', 'index'];
	const page = slug.match(/^page(?:-(.+))?$/);
	if (page) return [...(page[1] ? [`page-${page[1]}`] : []), 'page', 'singular', 'index'];
	return [slug, 'index'];
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-templates-controller.php WP_REST_Templates_Controller::get_template_fallback 7.2
async function get_template_fallback(wp: WP, req: WP_REST_Request) {
	const asked = registered_response(wp, 'GET', '/wp/v2/templates/lookup', new URLSearchParams({ slug: String(req.params.slug ?? '') }));
	if (asked) return asked;
	for (const slug of get_template_hierarchy(String(req.params.slug ?? ''))) {
		const file = await wp.env.ASSETS.fetch(new Request(`${wp.siteurl}/wp-content/themes/${ACTIVE_THEME}/templates/${slug}.html`));
		if (!file.ok) continue;
		const res = registered_response(wp, 'GET', '/wp/v2/templates/lookup', new URLSearchParams({ slug }));
		if (res) return res;
	}
	return rest_error('rest_template_not_found', 'No templates exist with that slug.', 404);
}

export const routes = [route('/wp/v2/templates/lookup', { methods: READABLE, callback: get_template_fallback })];
