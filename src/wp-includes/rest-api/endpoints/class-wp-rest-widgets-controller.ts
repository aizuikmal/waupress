// ← wp-includes/rest-api/endpoints/class-wp-rest-widgets-controller.php
// /wp/v2/widgets: the widgets in the sidebars, as the widgets editor reads and saves them (a block widget's instance is
// its block markup).
import { Buffer } from 'node:buffer';
import { intval, parse_str, serialize, unserialize, type PhpValue } from '../../../php';
import type { WP } from '../../../wp-settings';
import { current_user_can } from '../../capabilities';
import { wp_hash } from '../../pluggable';
import { do_action } from '../../plugin';
import { CREATABLE, DELETABLE, EDITABLE, READABLE, rest_authorization_required_code, rest_ensure_response, rest_error, rest_url, route, type WP_REST_Request, type WP_REST_Response } from '../../rest-api';
import {
	get_widget_object, next_widget_id_number, register_one, registered_widgets, retrieve_widgets, widget_delete_instance, widget_save_settings, widget_settings, widget_update_callback,
	wp_assign_widget_to_sidebar, wp_find_widgets_sidebar, wp_get_sidebars_widgets, wp_parse_widget_id, wp_render_widget, wp_render_widget_control,
} from '../../widgets';

type Instance = Record<string, PhpValue>;

// @ports wp-includes/rest-api/endpoints/class-wp-rest-widgets-controller.php WP_REST_Widgets_Controller::permissions_check 7.2
// (no sidebar here is show_in_rest, so reading needs the same capability)
const permission = async (wp: WP) => (await current_user_can(wp, 'edit_theme_options'))
	? true as const
	: rest_error('rest_cannot_manage_widgets', 'Sorry, you are not allowed to manage widgets on this site.', rest_authorization_required_code(wp));

// @ports wp-includes/rest-api/endpoints/class-wp-rest-widgets-controller.php WP_REST_Widgets_Controller::retrieve_widgets 7.2
// (once a request: $widgets_retrieved)
const widgets_retrieved = new WeakSet<WP>();
const controller_retrieve_widgets = async (wp: WP) => {
	if (widgets_retrieved.has(wp)) return;
	widgets_retrieved.add(wp);
	await retrieve_widgets(wp);
};
// @ports wp-includes/rest-api/endpoints/class-wp-rest-widgets-controller.php WP_REST_Widgets_Controller::get_items_permissions_check 7.2
// @ports wp-includes/rest-api/endpoints/class-wp-rest-widgets-controller.php WP_REST_Widgets_Controller::get_item_permissions_check 7.2
// (also asked by rest_send_allow_header after a create: the widgets are retrieved then, from the request's global
// $sidebars_widgets)
const read_permission = async (wp: WP) => { await controller_retrieve_widgets(wp); return permission(wp); };

const base64 = (s: string) => Buffer.from(s, 'utf8').toString('base64');

// @ports wp-includes/rest-api/endpoints/class-wp-rest-widgets-controller.php WP_REST_Widgets_Controller::prepare_item_for_response 7.2
async function prepare_item_for_response(wp: WP, widget_id: string, sidebar_id: string, req: WP_REST_Request): Promise<WP_REST_Response> {
	if (!(await registered_widgets(wp)).has(widget_id)) return rest_error('rest_invalid_widget', 'The requested widget is invalid.', 500);
	if (req.method === 'HEAD') return rest_ensure_response([]);
	const parsed = wp_parse_widget_id(widget_id);
	const prepared: Record<string, unknown> = {
		id: widget_id, id_base: parsed.id_base, sidebar: sidebar_id, rendered: '', rendered_form: null, instance: null,
	};
	if (sidebar_id !== 'wp_inactive_widgets') prepared.rendered = (await wp_render_widget(wp, widget_id, sidebar_id)).trim();
	const context = req.params.context ? String(req.params.context) : 'view';
	// rendered_form and instance are in the edit context only (filter_response_by_context): not made for the others.
	if (context === 'edit') {
		const form = await wp_render_widget_control(wp, widget_id);
		if (form !== null) prepared.rendered_form = form.trim();
		const type = get_widget_object(wp, parsed.id_base);
		if (type && parsed.number !== undefined) {
			const instance = (await widget_settings(wp, type))[parsed.number] ?? null;
			const serialized = serialize(instance);
			const out: Record<string, unknown> = { encoded: base64(serialized), hash: wp_hash(wp, serialized) };
			if (type.show_instance_in_rest) out.raw = instance; // an empty one is {} (new stdClass)
			prepared.instance = out;
		}
	} else {
		delete prepared.rendered_form;
		delete prepared.instance;
	}
	const res = rest_ensure_response(prepared);
	// @ports wp-includes/rest-api/endpoints/class-wp-rest-widgets-controller.php WP_REST_Widgets_Controller::prepare_links 7.2
	res.links = {
		self: [{ href: rest_url(wp, `wp/v2/widgets/${widget_id}`) }],
		collection: [{ href: rest_url(wp, 'wp/v2/widgets') }],
		about: [{ embeddable: true, href: rest_url(wp, `wp/v2/widget-types/${parsed.id_base || widget_id}`) }],
		'https://api.w.org/sidebar': [{ href: rest_url(wp, `wp/v2/sidebars/${sidebar_id}/`) }],
	};
	return res;
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-widgets-controller.php WP_REST_Widgets_Controller::get_items 7.2
async function get_items(wp: WP, req: WP_REST_Request) {
	if (req.method === 'HEAD') return rest_ensure_response([]);
	await controller_retrieve_widgets(wp);
	const sidebar = req.params.sidebar === undefined ? undefined : String(req.params.sidebar);
	const prepared: WP_REST_Response[] = [];
	for (const [sidebar_id, widget_ids] of Object.entries(await wp_get_sidebars_widgets(wp))) {
		if (sidebar !== undefined && sidebar_id !== sidebar) continue;
		for (const widget_id of widget_ids) {
			const res = await prepare_item_for_response(wp, widget_id, sidebar_id, req);
			if (res.status < 400) prepared.push(res);
		}
	}
	return rest_ensure_response(prepared);
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-widgets-controller.php WP_REST_Widgets_Controller::get_item 7.2
async function get_item(wp: WP, req: WP_REST_Request) {
	await controller_retrieve_widgets(wp);
	const widget_id = String(req.params.id);
	const sidebar_id = await wp_find_widgets_sidebar(wp, widget_id);
	if (sidebar_id === null) return rest_error('rest_widget_not_found', 'No widget was found with that id.', 404);
	return prepare_item_for_response(wp, widget_id, sidebar_id, req);
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-widgets-controller.php WP_REST_Widgets_Controller::save_widget 7.2
// (an instance given raw, or encoded with its hash, or the fields of the widget's classic form: form_data)
const php_empty_value = (v: unknown) => v === undefined || v === null || v === false || v === '' || v === '0' || v === 0;
async function save_widget(wp: WP, req: WP_REST_Request, sidebar_id: string): Promise<string | WP_REST_Response> {
	let id: string, id_base: string, number: number | undefined, creating: boolean;
	if (req.params.id !== undefined) {
		id = String(req.params.id);
		({ id_base, number } = wp_parse_widget_id(id));
		creating = false;
	} else if (req.params.id_base) {
		id_base = String(req.params.id_base);
		number = get_widget_object(wp, id_base) ? await next_widget_id_number(wp, id_base) : undefined;
		id = number !== undefined ? `${id_base}-${number}` : id_base;
		creating = true;
	} else return rest_error('rest_invalid_widget', 'Widget type (id_base) is required.', 400);
	const type = get_widget_object(wp, id_base);
	if (!type) return rest_error('rest_invalid_widget', 'The provided widget type (id_base) cannot be updated.', 400); // $wp_registered_widget_updates
	const given = req.params.instance as Record<string, PhpValue> | undefined | null;
	if (given !== undefined && given !== null) {
		let instance: Instance;
		if (given.raw !== undefined && given.raw !== null) {
			if (!type.show_instance_in_rest) return rest_error('rest_invalid_widget', 'Widget type does not support raw instances.', 400);
			instance = given.raw as Instance;
		} else if (given.encoded !== undefined && given.hash !== undefined) {
			const serialized = Buffer.from(String(given.encoded), 'base64').toString('utf8');
			if (wp_hash(wp, serialized) !== String(given.hash)) return rest_error('rest_invalid_widget', 'The provided instance is malformed.', 400);
			instance = unserialize(serialized) as Instance;
		} else return rest_error('rest_invalid_widget', 'The provided instance is invalid. Must contain raw OR encoded and hash.', 400);
		await widget_update_callback(wp, type, number!, Array.isArray(instance) ? {} : instance);
	} else if (req.params.form_data !== undefined) {
		// The form's fields as $_POST (form_data's sanitize_callback: wp_parse_str), then WP_Widget::update_callback(): the first
		// instance of widget-<id_base> (by the form's own number), or an empty one for the id_base and widget_number fields.
		const form_data = parse_str(new URLSearchParams(String(req.params.form_data ?? '')));
		const fields = form_data[`widget-${id_base}`];
		let settings: [string, PhpValue][] | null = null;
		if (fields && typeof fields === 'object') settings = Object.entries(fields);
		else if (form_data.id_base === id_base) settings = [[String(!php_empty_value(form_data.multi_number) ? intval(String(form_data.multi_number)) : intval(String(form_data.widget_number ?? ''))), []]];
		if (settings) {
			const [form_number, new_instance] = settings[0] ?? [];
			if (form_number !== undefined) await widget_update_callback(wp, type, Number(form_number), new_instance && typeof new_instance === 'object' && !Array.isArray(new_instance) ? new_instance as Instance : {});
			else await widget_save_settings(wp, type);
		}
	}
	// Register any multi-widget that the update callback just created.
	if (number !== undefined) await register_one(wp, id);
	await do_action(wp, 'rest_after_save_widget', id, sidebar_id, req, creating);
	return id;
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-widgets-controller.php WP_REST_Widgets_Controller::create_item 7.2
async function create_item(wp: WP, req: WP_REST_Request) {
	const sidebar_id = req.params.sidebar === undefined ? 'wp_inactive_widgets' : String(req.params.sidebar); // the schema's default
	const widget_id = await save_widget(wp, req, sidebar_id);
	if (typeof widget_id !== 'string') return widget_id;
	await wp_assign_widget_to_sidebar(wp, widget_id, sidebar_id);
	req.params.context = 'edit';
	const res = await prepare_item_for_response(wp, widget_id, sidebar_id, req);
	if (res.status < 400) res.status = 201;
	return res;
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-widgets-controller.php WP_REST_Widgets_Controller::update_item 7.2
async function update_item(wp: WP, req: WP_REST_Request) {
	await controller_retrieve_widgets(wp);
	const widget_id = String(req.params.id);
	let sidebar_id = await wp_find_widgets_sidebar(wp, widget_id);
	if (sidebar_id === null && get_widget_object(wp, wp_parse_widget_id(widget_id).id_base)) return rest_error('rest_widget_not_found', 'No widget was found with that id.', 404);
	if (req.has('instance') || req.has('form_data')) {
		const saved = await save_widget(wp, req, sidebar_id ?? '');
		if (typeof saved !== 'string') return saved;
	}
	if (req.has('sidebar') && sidebar_id !== String(req.params.sidebar)) {
		sidebar_id = String(req.params.sidebar);
		await wp_assign_widget_to_sidebar(wp, widget_id, sidebar_id);
	}
	req.params.context = 'edit';
	return prepare_item_for_response(wp, widget_id, sidebar_id ?? '', req);
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-widgets-controller.php WP_REST_Widgets_Controller::delete_item 7.2
// With force the widget's settings go and it leaves every sidebar; without, it moves to the inactive widgets.
async function delete_item(wp: WP, req: WP_REST_Request) {
	await controller_retrieve_widgets(wp);
	const widget_id = String(req.params.id);
	const sidebar_id = await wp_find_widgets_sidebar(wp, widget_id);
	if (sidebar_id === null) return rest_error('rest_widget_not_found', 'No widget was found with that id.', 404);
	req.params.context = 'edit';
	let res: WP_REST_Response;
	const force = req.params.force === true || req.params.force === 'true' || req.params.force === '1';
	if (force) {
		res = await prepare_item_for_response(wp, widget_id, sidebar_id, req);
		const { id_base, number } = wp_parse_widget_id(widget_id);
		await do_action(wp, 'delete_widget', widget_id, sidebar_id, id_base);
		const type = get_widget_object(wp, id_base);
		if (type && number !== undefined) await widget_delete_instance(wp, type, number);
		await wp_assign_widget_to_sidebar(wp, widget_id, '');
		res.data = { deleted: true, previous: res.data }; // the response keeps the widget's links
	} else {
		await wp_assign_widget_to_sidebar(wp, widget_id, 'wp_inactive_widgets');
		res = await prepare_item_for_response(wp, widget_id, 'wp_inactive_widgets', req);
	}
	await do_action(wp, 'rest_delete_widget', widget_id, sidebar_id, res, req);
	return res;
}

export const routes = [
	route('/wp/v2/widgets', { methods: READABLE, callback: get_items, permission: read_permission }, { methods: CREATABLE, callback: create_item, permission }),
	route('/wp/v2/widgets/(?P<id>[\\w\\-]+)', { methods: READABLE, callback: get_item, permission: read_permission }, { methods: EDITABLE, callback: update_item, permission }, { methods: DELETABLE, callback: delete_item, permission }),
];
