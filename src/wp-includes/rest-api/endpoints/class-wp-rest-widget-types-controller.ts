// ← wp-includes/rest-api/endpoints/class-wp-rest-widget-types-controller.php
// /wp/v2/widget-types: the kinds of widget (WP_Widget subclasses) WordPress and the theme register, and the Legacy Widget
// block's helpers: encode (a widget's form and preview for an instance) and render (its preview page, not ported yet).
import { Buffer } from 'node:buffer';
import { parse_str, unserialize, serialize, type PhpValue } from '../../../php';
import type { WP } from '../../../wp-settings';
import { current_user_can } from '../../capabilities';
import { html_entity_decode } from '../../class-wp-scripts';
import { wp_hash } from '../../pluggable';
import { apply_filters } from '../../plugin';
import { CREATABLE, READABLE, rest_authorization_required_code, rest_ensure_response, rest_error, rest_url, route, type WP_REST_Request, type WP_REST_Response } from '../../rest-api';
import { get_widget_object, registered_widgets, widget_form, wp_parse_widget_id, type WidgetType } from '../../widgets';

type Instance = Record<string, PhpValue>;

// @ports wp-includes/rest-api/endpoints/class-wp-rest-widget-types-controller.php WP_REST_Widget_Types_Controller::check_read_permission 7.2
const check_read_permission = async (wp: WP) => (await current_user_can(wp, 'edit_theme_options'))
	? true as const
	: rest_error('rest_cannot_manage_widgets', 'Sorry, you are not allowed to manage widgets on this site.', rest_authorization_required_code(wp));

// @ports wp-includes/rest-api/endpoints/class-wp-rest-widget-types-controller.php WP_REST_Widget_Types_Controller::get_widgets 7.2
// One per type of the registered widgets, sorted by id (ksort).
async function get_widgets(wp: WP): Promise<WidgetType[]> {
	const types = new Map<string, WidgetType>();
	for (const id of (await registered_widgets(wp)).keys()) {
		const type = get_widget_object(wp, wp_parse_widget_id(id).id_base);
		if (type) types.set(type.id_base, type);
	}
	return [...types.values()].sort((a, b) => (a.id_base < b.id_base ? -1 : a.id_base > b.id_base ? 1 : 0));
}
const get_widget = async (wp: WP, id: string) => (await get_widgets(wp)).find(t => t.id_base === id)
	?? rest_error('rest_widget_type_invalid', 'Invalid widget type.', 404);

// @ports wp-includes/rest-api/endpoints/class-wp-rest-widget-types-controller.php WP_REST_Widget_Types_Controller::get_item_permissions_check 7.2
async function get_item_permissions_check(wp: WP, req: WP_REST_Request) {
	const check = await check_read_permission(wp);
	if (check !== true) return check;
	const type = await get_widget(wp, String(req.params.id));
	return 'status' in type ? type : true as const;
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-widget-types-controller.php WP_REST_Widget_Types_Controller::prepare_item_for_response 7.2
function prepare_item_for_response(wp: WP, type: WidgetType, req: WP_REST_Request): WP_REST_Response {
	if (req.method === 'HEAD') return rest_ensure_response([]);
	const res = rest_ensure_response({
		id: type.id_base, name: html_entity_decode(type.name), description: html_entity_decode(type.description), is_multi: true, classname: type.classname,
	});
	// @ports wp-includes/rest-api/endpoints/class-wp-rest-widget-types-controller.php WP_REST_Widget_Types_Controller::prepare_links 7.2
	res.links = { collection: [{ href: rest_url(wp, 'wp/v2/widget-types') }], self: [{ href: rest_url(wp, `wp/v2/widget-types/${type.id_base}`) }] };
	return res;
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-widget-types-controller.php WP_REST_Widget_Types_Controller::get_items 7.2
async function get_items(wp: WP, req: WP_REST_Request) {
	if (req.method === 'HEAD') return rest_ensure_response([]);
	return rest_ensure_response((await get_widgets(wp)).map(t => prepare_item_for_response(wp, t, req)));
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-widget-types-controller.php WP_REST_Widget_Types_Controller::get_item 7.2
async function get_item(wp: WP, req: WP_REST_Request) {
	const type = await get_widget(wp, String(req.params.id));
	return 'status' in type ? type : prepare_item_for_response(wp, type, req);
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-widget-types-controller.php WP_REST_Widget_Types_Controller::encode_form_data 7.2
async function encode_form_data(wp: WP, req: WP_REST_Request) {
	const id = String(req.params.id);
	const type = get_widget_object(wp, id);
	if (!type) return rest_error('rest_invalid_widget', 'Cannot preview a widget that does not extend WP_Widget.', 400);
	const number = req.params.number !== undefined && /^-?\d+(\.\d+)?$/.test(String(req.params.number)) ? Math.trunc(Number(req.params.number)) : -1;
	const given = (req.params.instance ?? {}) as Record<string, PhpValue>;
	let instance: Instance = {};
	if (given.encoded !== undefined && given.hash !== undefined) {
		const serialized = Buffer.from(String(given.encoded), 'base64').toString('utf8');
		if (wp_hash(wp, serialized) !== String(given.hash)) return rest_error('rest_invalid_widget', 'The provided instance is malformed.', 400);
		instance = unserialize(serialized) as Instance;
	}
	// form_data's sanitize_callback: wp_parse_str of the serialized form.
	const form_data = typeof req.params.form_data === 'string' ? parse_str(new URLSearchParams(req.params.form_data)) : {};
	const fields = form_data[`widget-${id}`];
	if (fields && typeof fields === 'object') {
		const new_instance = (Object.values(fields)[0] ?? {}) as Instance;
		if (!type.update) throw new Error(`Saving the ${type.name} widget (${type.id_base}) is not ported yet.`);
		const updated = await type.update(wp, new_instance, instance);
		instance = await apply_filters(wp, 'widget_update_callback', updated, new_instance, instance, type) as Instance;
	}
	const serialized = serialize(instance);
	const out: Record<string, unknown> = {
		form: (await widget_form(wp, type, number, instance)).trim(),
		preview: (await the_widget(wp, type, instance)).trim(),
		instance: { encoded: Buffer.from(serialized, 'utf8').toString('base64'), hash: wp_hash(wp, serialized) } as Record<string, unknown>,
	};
	if (type.show_instance_in_rest) (out.instance as Record<string, unknown>).raw = instance;
	return rest_ensure_response(out);
}

// @ports wp-includes/widgets.php the_widget 7.2 (the default arguments)
async function the_widget(wp: WP, type: WidgetType, instance: Instance): Promise<string> {
	if (!type.widget) throw new Error(`The ${type.name} widget (${type.id_base}) is not ported yet.`);
	return type.widget(wp, {
		widget_id: '', widget_name: type.name, before_widget: `<div class="widget ${type.classname}">`, after_widget: '</div>',
		before_title: '<h2 class="widgettitle">', after_title: '</h2>',
	}, instance);
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-widget-types-controller.php WP_REST_Widget_Types_Controller::render 7.2 (not yet)
const render = async (): Promise<WP_REST_Response> => { throw new Error("The Legacy Widget block's preview (widget-types render) is not ported yet."); };

const permission = (wp: WP) => check_read_permission(wp);
export const routes = [
	route('/wp/v2/widget-types', { methods: READABLE, callback: get_items, permission }),
	route('/wp/v2/widget-types/(?P<id>[a-zA-Z0-9_-]+)/encode', { methods: CREATABLE, callback: encode_form_data, permission: get_item_permissions_check }),
	route('/wp/v2/widget-types/(?P<id>[a-zA-Z0-9_-]+)/render', { methods: CREATABLE, callback: render, permission: get_item_permissions_check }),
	route('/wp/v2/widget-types/(?P<id>[a-zA-Z0-9_-]+)', { methods: READABLE, callback: get_item, permission: get_item_permissions_check }),
];
