// ← wp-includes/class-wp-customize-widgets.php: the Widgets panel's settings, made from the site (the dump's were the
// reference's widgets when it was taken): one per registered widget (`widget_<id_base>[<number>]`, its instance encoded
// for JS) and one per widget area (`sidebars_widgets[<id>]`, its widget ids).
import type { PhpValue } from '../php';
import { serialize } from '../php';
import type { WP } from '../wp-settings';
import type { CustomizeDump } from './class-wp-customize-manager';
import { wp_hash } from './pluggable';
import { current_theme_supports } from './theme';
import {
	get_widget_object, next_widget_id_number, registered_sidebars, registered_widgets, sanitize_sidebar_widgets, sanitize_widget_instance, wp_get_sidebars_widgets, widget_settings,
} from './widgets';

const is_widget_setting = (id: string) => id.startsWith('widget_') || id.startsWith('sidebars_widgets[');

// @ports wp-includes/class-wp-customize-widgets.php WP_Customize_Widgets::sanitize_widget_js_instance 7.2 (a widget shown in
// REST keeps its raw instance too)
export function sanitize_widget_js_instance(wp: WP, instance: PhpValue, id_base: string): Record<string, PhpValue> {
	const serialized = serialize(instance);
	const bytes = new TextEncoder().encode(serialized);
	const v = instance && typeof instance === 'object' ? instance as Record<string, PhpValue> : {};
	const js: Record<string, PhpValue> = {
		encoded_serialized_instance: btoa(String.fromCharCode(...bytes)), title: v.title ? v.title : '', is_widget_customizer_js_value: true,
		instance_hash_key: wp_hash(wp, serialized), // get_instance_hash_key()
	};
	if (get_widget_object(wp, id_base)?.show_instance_in_rest) js.raw_instance = Array.isArray(instance) && !instance.length ? {} : instance;
	return js;
}

// @ports wp-includes/class-wp-customize-widgets.php WP_Customize_Widgets::customize_register 7.2 (the widget and area settings)
// @ports wp-includes/class-wp-customize-widgets.php WP_Customize_Widgets::register_settings 7.2 (the posted ones first:
// widgets_init, before any other setting)
// `posted`: the request's (and its changeset's) values. Their widget settings print as sanitized, then encoded.
export async function customize_register_widgets(wp: WP, d: CustomizeDump, posted: Record<string, PhpValue>): Promise<CustomizeDump> {
	if (!current_theme_supports(wp, 'widgets')) return d;
	const first = d.settings.findIndex(([id]) => is_widget_setting(id));
	if (first === -1) return d;
	const transport = (id: string) => d.settings.find(([s]) => s === id)?.[1].transport ?? 'postMessage';
	const setting = (id: string, value: PhpValue): CustomizeDump['settings'][number] => [id, { value, transport: transport(id), dirty: false, type: 'option' }, 'WP_Customize_Setting', [], ''];
	const made: CustomizeDump['settings'] = [];
	for (const [, { type, number }] of await registered_widgets(wp)) {
		const id = `widget_${type.id_base}[${number}]`;
		const saved = (await widget_settings(wp, type))[String(number)];
		const instance = id in posted ? await sanitize_widget_instance(wp, posted[id], type.id_base) : saved ?? [];
		made.push(setting(id, sanitize_widget_js_instance(wp, instance ?? [], type.id_base)));
	}
	const sidebars = await wp_get_sidebars_widgets(wp);
	for (const area of ['wp_inactive_widgets', ...registered_sidebars(wp).map(s => s.id)]) {
		const id = `sidebars_widgets[${area}]`;
		made.push(setting(id, id in posted ? sanitize_sidebar_widgets(posted[id]) : sidebars[area] ?? []));
	}
	// A posted widget not registered yet (a new one in the pane): its own setting.
	for (const id of Object.keys(posted)) {
		const m = /^widget_([^[]+)\[(\d+)\]$/.exec(id);
		if (m && get_widget_object(wp, m[1]) && !made.some(([s]) => s === id)) made.push(setting(id, sanitize_widget_js_instance(wp, (await sanitize_widget_instance(wp, posted[id], m[1])) ?? [], m[1])));
	}
	const posted_first = Object.keys(posted).map(id => made.find(([s]) => s === id)).filter(s => !!s) as CustomizeDump['settings'];
	const rest = d.settings.filter(([id]) => !is_widget_setting(id));
	rest.splice(first, 0, ...made.filter(s => !posted_first.includes(s)));
	return { ...d, settings: [...posted_first, ...rest] };
}

// @ports wp-includes/class-wp-customize-widgets.php WP_Customize_Widgets::enqueue_scripts 7.2 (_wpCustomizeWidgetsSettings:
// registeredWidgets as the site's widgets register, each entry its type's dumped one with its id and number; availableWidgets'
// multi_number: the next number of each type)
export async function customize_widgets_data(wp: WP, data: string, numbers: Map<string, number>): Promise<string> {
	const entry = (id: string) => new RegExp(`"${id}":\\{"name":"[^"]*","id":"${id}","params":\\[\\{"number":-?\\d+\\}\\][^{}]*\\}`);
	const list = /"registeredWidgets":\{((?:"[^"]+":\{"name":[^{}]*\[\{"number":-?\d+\}\][^{}]*\},?)*)\}/.exec(data);
	if (list) {
		const templates = new Map<string, string>();
		for (const m of list[1].matchAll(/"([^"]+)":\{"name":[^{}]*\[\{"number":-?\d+\}\][^{}]*\}/g)) templates.set(m[1].replace(/-\d+$/, ''), m[0]);
		const entries: string[] = [];
		for (const [id, { type }] of await registered_widgets(wp)) {
			const template = templates.get(type.id_base);
			if (!template) continue;
			const old_id = /^"([^"]+)"/.exec(template)![1];
			entries.push(template.replace(entry(old_id), t => t.replaceAll(`"${old_id}"`, `"${id}"`)).replace(/"params":\[\{"number":-?\d+\}\]/, `"params":[{"number":${numbers.get(id) ?? -1}}]`));
		}
		data = data.replace(list[0], `"registeredWidgets":{${entries.join(',')}}`);
	}
	for (const type of new Set([...(await registered_widgets(wp)).values()].map(w => w.type.id_base))) {
		data = data.replace(new RegExp(`("temp_id":"${type}-__i__","is_multi":true,"multi_number":)\\d+`), `$1${await next_widget_id_number(wp, type)}`);
	}
	return data;
}

// The widget templates of the pane's footer: each type's next number (WP_Customize_Widgets::output_widget_control_templates).
export async function customize_widgets_footer(wp: WP, footer: string): Promise<string> {
	const first = new Map<string, string>();
	for (const [id, { type }] of await registered_widgets(wp)) if (!first.has(type.id_base)) first.set(type.id_base, id);
	for (const [base, id] of first) {
		const next = await next_widget_id_number(wp, base);
		footer = footer.replace(new RegExp(`(editwidget=${id}&#038;addnew=1&#038;num=)\\d+`, 'g'), `$1${next}`)
			.replace(new RegExp(`(id="widget-tpl-${id}"[^]*?name="multi_number" class="multi_number" value=")\\d+`), `$1${next}`);
	}
	return footer;
}
