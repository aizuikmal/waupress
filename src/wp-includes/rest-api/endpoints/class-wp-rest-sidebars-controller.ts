// ← wp-includes/rest-api/endpoints/class-wp-rest-sidebars-controller.php
// /wp/v2/sidebars: the theme's widget areas (and the inactive widgets) with the widgets in each; the widgets editor
// reorders and moves widgets by updating them.
import type { WP } from '../../../wp-settings';
import { current_user_can } from '../../capabilities';
import { do_action } from '../../plugin';
import { wp_is_block_theme } from '../../../wp-content/themes';
import { EDITABLE, READABLE, rest_authorization_required_code, rest_ensure_response, rest_error, rest_url, route, type WP_REST_Request, type WP_REST_Response } from '../../rest-api';
import { registered_sidebars, registered_widgets, retrieve_widgets, wp_get_sidebar, wp_get_sidebars_widgets, wp_set_sidebars_widgets } from '../../widgets';

// @ports wp-includes/rest-api/endpoints/class-wp-rest-sidebars-controller.php WP_REST_Sidebars_Controller::do_permissions_check 7.2
// (no sidebar here is show_in_rest, so reading needs the same capability)
const permission = async (wp: WP) => (await current_user_can(wp, 'edit_theme_options'))
	? true as const
	: rest_error('rest_cannot_manage_widgets', 'Sorry, you are not allowed to manage widgets on this site.', rest_authorization_required_code(wp));

// @ports wp-includes/rest-api/endpoints/class-wp-rest-sidebars-controller.php WP_REST_Sidebars_Controller::retrieve_widgets 7.2
// (once a request: $widgets_retrieved)
const widgets_retrieved = new WeakSet<WP>();
const controller_retrieve_widgets = async (wp: WP) => {
	if (widgets_retrieved.has(wp)) return;
	widgets_retrieved.add(wp);
	await retrieve_widgets(wp);
};
// @ports wp-includes/rest-api/endpoints/class-wp-rest-sidebars-controller.php WP_REST_Sidebars_Controller::get_items_permissions_check 7.2
// (no sidebar is show_in_rest: each one looked at, then the capability)
const get_items_permission = async (wp: WP) => { await controller_retrieve_widgets(wp); await wp_get_sidebars_widgets(wp); return permission(wp); };
// @ports wp-includes/rest-api/endpoints/class-wp-rest-sidebars-controller.php WP_REST_Sidebars_Controller::get_item_permissions_check 7.2
const get_item_permission = async (wp: WP) => { await controller_retrieve_widgets(wp); return permission(wp); };

// @ports wp-includes/rest-api/endpoints/class-wp-rest-sidebars-controller.php WP_REST_Sidebars_Controller::prepare_item_for_response 7.2
// The schema's properties in order: what is set, else the property's default.
async function prepare_item_for_response(wp: WP, raw: { id: string; name?: string }, req: WP_REST_Request): Promise<WP_REST_Response> {
	if (req.method === 'HEAD') return rest_ensure_response([]);
	const registered = registered_sidebars(wp).find(s => s.id === raw.id);
	const sidebar: Record<string, unknown> = registered
		? { status: 'active', name: registered.name, description: registered.description, class: registered.class, before_widget: registered.before_widget,
			after_widget: registered.after_widget, before_title: registered.before_title, after_title: registered.after_title }
		: { status: 'inactive', name: raw.name, description: '', class: '' };
	if (wp_is_block_theme(wp)) sidebar.status = 'inactive';
	const known = await registered_widgets(wp);
	const widgets = ((await wp_get_sidebars_widgets(wp))[raw.id] ?? []).filter(id => known.has(id));
	const data = {
		id: raw.id, name: sidebar.name, description: sidebar.description, class: sidebar.class, before_widget: sidebar.before_widget ?? '',
		after_widget: sidebar.after_widget ?? '', before_title: sidebar.before_title ?? '', after_title: sidebar.after_title ?? '', status: sidebar.status, widgets,
	};
	const res = rest_ensure_response(data);
	// @ports wp-includes/rest-api/endpoints/class-wp-rest-sidebars-controller.php WP_REST_Sidebars_Controller::prepare_links 7.2
	res.links = {
		collection: [{ href: rest_url(wp, 'wp/v2/sidebars') }],
		self: [{ href: rest_url(wp, `wp/v2/sidebars/${raw.id}`) }],
		'https://api.w.org/widget': [{ embeddable: true, href: `${rest_url(wp, '/wp/v2/widgets')}?sidebar=${encodeURIComponent(raw.id)}` }],
	};
	return res;
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-sidebars-controller.php WP_REST_Sidebars_Controller::get_items 7.2
async function get_items(wp: WP, req: WP_REST_Request) {
	if (req.method === 'HEAD') return rest_ensure_response([]);
	await controller_retrieve_widgets(wp);
	const data: WP_REST_Response[] = [];
	for (const id of Object.keys(await wp_get_sidebars_widgets(wp))) {
		const sidebar = wp_get_sidebar(wp, id);
		if (sidebar) data.push(await prepare_item_for_response(wp, sidebar, req));
	}
	return rest_ensure_response(data);
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-sidebars-controller.php WP_REST_Sidebars_Controller::get_item 7.2
async function get_item(wp: WP, req: WP_REST_Request) {
	await controller_retrieve_widgets(wp);
	const sidebar = wp_get_sidebar(wp, String(req.params.id));
	if (!sidebar) return rest_error('rest_sidebar_not_found', 'No sidebar exists with that id.', 404);
	return prepare_item_for_response(wp, sidebar, req);
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-sidebars-controller.php WP_REST_Sidebars_Controller::update_item 7.2
// The widgets given move here (out of any other area); those it held and no longer does go to the inactive widgets.
async function update_item(wp: WP, req: WP_REST_Request) {
	const id = String(req.params.id);
	if (req.params.widgets !== undefined && req.params.widgets !== null) {
		const wanted = Object.values(req.params.widgets as Record<string, unknown>).map(String);
		const sidebars = await wp_get_sidebars_widgets(wp);
		for (const [sidebar_id, widgets] of Object.entries({ ...sidebars })) {
			for (const widget_id of widgets) {
				if (sidebar_id !== id && wanted.includes(widget_id)) sidebars[sidebar_id] = sidebars[sidebar_id].filter(w => w !== widget_id);
				if (sidebar_id === id && !wanted.includes(widget_id)) (sidebars.wp_inactive_widgets ??= []).push(widget_id);
			}
		}
		sidebars[id] = wanted;
		await wp_set_sidebars_widgets(wp, sidebars);
	}
	req.params.context = 'edit';
	const sidebar = wp_get_sidebar(wp, id);
	await do_action(wp, 'rest_save_sidebar', sidebar, req);
	return prepare_item_for_response(wp, sidebar ?? { id, name: undefined }, req);
}

export const routes = [
	route('/wp/v2/sidebars', { methods: READABLE, callback: get_items, permission: get_items_permission }),
	route('/wp/v2/sidebars/(?P<id>[\\w-]+)', { methods: READABLE, callback: get_item, permission: get_item_permission }, { methods: EDITABLE, callback: update_item, permission }),
];
