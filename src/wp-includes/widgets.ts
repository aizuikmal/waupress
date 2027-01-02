// ← wp-includes/widgets.php, class-wp-widget.php and widgets/class-wp-widget-block.php: sidebars (widget areas) and
// the widgets in them. A theme registers its sidebars (its functions.php); sidebars_widgets says which widgets each
// holds ("block-2", …), and each widget type keeps its instances in an option (widget_block[2] = { content }).
import { add_theme_support, current_theme_supports } from './theme';
import { esc_attr, esc_html } from '../html';
import { unserialize, type PhpValue } from '../php';
import { wp_hash } from './pluggable';
import type { WP } from '../wp-settings';
import { parse_blocks } from './class-wp-block-parser';
import { sanitize_title } from './formatting';
import { get_option, update_option } from './option';
import { do_shortcode } from './shortcodes';
import { esc_textarea } from './formatting';
import { apply_filters } from './plugin';
import { current_user_can } from './capabilities';
import { wp_kses_post } from './kses';
import registry from './widget-types.json' with { type: 'json' };
import { WP_Widget_Archives } from './widgets/class-wp-widget-archives';
import { WP_Widget_Categories } from './widgets/class-wp-widget-categories';
import { WP_Widget_Meta } from './widgets/class-wp-widget-meta';
import { WP_Widget_Pages } from './widgets/class-wp-widget-pages';
import { recent_comments_style, WP_Widget_Recent_Comments } from './widgets/class-wp-widget-recent-comments';
import { WP_Widget_Recent_Posts } from './widgets/class-wp-widget-recent-posts';
import { WP_Widget_Search } from './widgets/class-wp-widget-search';
import { WP_Nav_Menu_Widget } from './widgets/class-wp-nav-menu-widget';
import { WP_Widget_Text } from './widgets/class-wp-widget-text';
import { WP_Widget_Custom_HTML } from './widgets/class-wp-widget-custom-html';
import { WP_Widget_Tag_Cloud } from './widgets/class-wp-widget-tag-cloud';
import { WP_Widget_Calendar } from './widgets/class-wp-widget-calendar';
import { WP_Widget_Media_Image } from './widgets/class-wp-widget-media-image';
import { WP_Widget_Media_Gallery } from './widgets/class-wp-widget-media-gallery';
import { WP_Widget_Media_Audio } from './widgets/class-wp-widget-media-audio';
import { WP_Widget_Media_Video } from './widgets/class-wp-widget-media-video';
import { add_late_action } from './plugin';
import { is_customize_preview } from './customize-preview';

export type Sidebar = {
	name: string; id: string; description: string; class: string; before_widget: string; after_widget: string;
	before_title: string; after_title: string; before_sidebar: string; after_sidebar: string; show_in_rest: boolean;
};
// (`number`: the widget object's $this->number where it is not the widget id's: the_widget()'s -1)
export type WidgetArgs = Partial<Sidebar> & { widget_id: string; widget_name: string; before_widget: string; after_widget: string; number?: string };
export type Instance = Record<string, PhpValue>;
// A WP_Widget subclass: what WordPress registers (widget-types.json, npm run upstream widgets) and, where ported, what it does.
export type WidgetType = {
	id_base: string; name: string; description: string; classname: string; show_instance_in_rest: boolean;
	theme: string; // the theme whose files register it ('' for WordPress's own)
	widget?: (wp: WP, args: WidgetArgs, instance: Instance) => Promise<string>;   // WP_Widget::widget
	form?: (field: (name: string) => { id: string; name: string }, instance: Instance, wp: WP) => string | Promise<string>; // WP_Widget::form
	update?: (wp: WP, new_instance: Instance, old_instance: Instance) => Promise<Instance>; // WP_Widget::update
};

// What a ported widget class does (src/wp-includes/widgets/, a theme's widget files).
export type WidgetImpl = Required<Pick<WidgetType, 'widget' | 'form' | 'update'>>;

const sidebars_by_theme = new Map<string, Sidebar[]>();
const widget_types = new Map<string, WidgetType>((registry.widget_types as WidgetType[]).map(t => [t.id_base, { ...t }]));
// $wp_widget_factory->widgets: WordPress's types and the active theme's, in registration order.
export const widget_factory = (wp: WP) => [...widget_types.values()].filter(t => !t.theme || t.theme === (wp.options.get('stylesheet') ?? ''));
// wp-includes/default-widgets.php: WordPress's widget classes, where ported.
const DEFAULT_WIDGETS: Record<string, WidgetImpl> = {
	pages: WP_Widget_Pages, archives: WP_Widget_Archives, meta: WP_Widget_Meta, search: WP_Widget_Search, text: WP_Widget_Text, categories: WP_Widget_Categories,
	'recent-posts': WP_Widget_Recent_Posts, 'recent-comments': WP_Widget_Recent_Comments, nav_menu: WP_Nav_Menu_Widget, custom_html: WP_Widget_Custom_HTML, tag_cloud: WP_Widget_Tag_Cloud, calendar: WP_Widget_Calendar,
	media_image: WP_Widget_Media_Image, media_gallery: WP_Widget_Media_Gallery, media_audio: WP_Widget_Media_Audio, media_video: WP_Widget_Media_Video,
};
for (const [id_base, impl] of Object.entries(DEFAULT_WIDGETS)) Object.assign(widget_types.get(id_base)!, impl);
// A theme's widget class (register_widget): what it does, once ported.
export const port_widget = (id_base: string, impl: WidgetImpl) => { Object.assign(widget_types.get(id_base)!, impl); };
const get_widget_object = (wp: WP, id_base: string) => widget_factory(wp).find(t => t.id_base === id_base) ?? null;

// @ports wp-includes/widgets.php register_sidebar 7.2 (`theme`: the theme whose functions.php registers it)
export function register_sidebar(theme: string, args: Partial<Sidebar>): string {
	const list = sidebars_by_theme.get(theme) ?? [];
	const i = list.length + 1;
	const sidebar: Sidebar = {
		name: `Sidebar ${i}`, id: `sidebar-${i}`, description: '', class: '', before_widget: '<li id="%1$s" class="widget %2$s">', after_widget: '</li>\n',
		before_title: '<h2 class="widgettitle">', after_title: '</h2>\n', before_sidebar: '', after_sidebar: '', show_in_rest: false, ...args,
	};
	sidebars_by_theme.set(theme, [...list.filter(s => s.id !== sidebar.id), sidebar]);
	add_theme_support(theme, 'widgets');
	return sidebar.id;
}
// $wp_registered_sidebars: the active theme's.
export const registered_sidebars = (wp: WP) => sidebars_by_theme.get(wp.options.get('stylesheet') ?? '') ?? [];

// @ports wp-includes/widgets.php wp_get_sidebars_widgets 7.2
export async function wp_get_sidebars_widgets(wp: WP): Promise<Record<string, string[]>> {
	const value = await get_option(wp, 'sidebars_widgets', []);
	const out: Record<string, string[]> = {};
	if (value && typeof value === 'object') {
		for (const [k, v] of Object.entries(value)) {
			if (k === 'array_version') continue;
			out[k] = Array.isArray(v) ? v.map(String) : v && typeof v === 'object' ? Object.values(v).map(String) : [];
		}
	}
	wp.globals.sidebars_widgets = clone_sidebars(out); // (the global, less array_version)
	return out;
}
const clone_sidebars = (s: Record<string, string[]>) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, [...v]]));

// A sidebar's id from dynamic_sidebar()'s argument: a number is "sidebar-N"; a name finds its sidebar.
function sidebar_index(wp: WP, index: number | string): string {
	if (typeof index === 'number') return `sidebar-${index}`;
	const id = sanitize_title(index);
	if (registered_sidebars(wp).some(s => s.id === id)) return id;
	return registered_sidebars(wp).find(s => sanitize_title(s.name) === id)?.id ?? id;
}

// @ports wp-includes/widgets.php is_active_sidebar 7.2
export async function is_active_sidebar(wp: WP, index: number | string): Promise<boolean> {
	const id = typeof index === 'number' ? `sidebar-${index}` : sanitize_title(index);
	tally_sidebar(wp, id); // the is_active_sidebar filter
	return ((await wp_get_sidebars_widgets(wp))[id] ?? []).length > 0;
}

// @ports wp-includes/class-wp-customize-widgets.php WP_Customize_Widgets::tally_sidebars_via_is_active_sidebar_calls 7.2
// @ports wp-includes/class-wp-customize-widgets.php WP_Customize_Widgets::tally_sidebars_via_dynamic_sidebar_calls 7.2
// In the Customizer's preview: the widget areas the page asked about or printed, so the Widgets panel shows their sections.
function tally_sidebar(wp: WP, id: string) {
	if (!wp.customize || !registered_sidebars(wp).some(s => s.id === id)) return;
	const t = (wp.globals.customize_rendered ??= { sidebars: [], widgets: [] });
	if (!t.sidebars.includes(id)) t.sidebars.push(id);
}

// @ports wp-includes/class-wp-widget.php WP_Widget::get_settings 7.2 (multi-widgets: number -> instance, no "__i__")
async function get_settings(wp: WP, type: WidgetType): Promise<Record<string, PhpValue>> {
	const settings = await get_option(wp, `widget_${type.id_base}`, []);
	const out = settings && typeof settings === 'object' ? { ...(settings as Record<string, PhpValue>) } : {};
	delete out.__i__;
	return out;
}
// @ports wp-includes/class-wp-widget.php WP_Widget::save_settings 7.2
async function save_settings(wp: WP, type: WidgetType, settings: Record<string, PhpValue>) {
	settings._multiwidget = 1;
	await update_option(wp, `widget_${type.id_base}`, settings);
}

// @ports wp-includes/class-wp-widget.php WP_Widget::_register 7.2
// $wp_registered_widgets: one widget per saved instance of each type ("block-2" is widget_block[2]); a type with none
// is registered once with the number 1, as a template.
// Its order is the request's: the widgets registered when it began (widgets_init), then those registered since, as they were
// (WP_Widget::_register_one() after a REST save: register_one).
export async function registered_widgets(wp: WP): Promise<Map<string, { type: WidgetType; number: number }>> {
	const out = new Map<string, { type: WidgetType; number: number }>();
	for (const type of widget_factory(wp)) {
		const numbers = Object.keys(await get_settings(wp, type)).filter(n => /^\d+$/.test(n)).map(Number);
		for (const number of numbers.length ? numbers : [1]) out.set(`${type.id_base}-${number}`, { type, number });
	}
	const order = registration_order.get(wp);
	if (!order) { registration_order.set(wp, [...out.keys()]); return out; }
	const sorted = new Map<string, { type: WidgetType; number: number }>();
	for (const id of order) { const w = out.get(id); if (w) sorted.set(id, w); }
	for (const [id, w] of out) if (!sorted.has(id)) sorted.set(id, w);
	return sorted;
}
// array_keys( $wp_registered_widgets ) as the request has built it.
const registration_order = new WeakMap<WP, string[]>();
// @ports wp-includes/class-wp-widget.php WP_Widget::_register_one 7.2 (where it goes in $wp_registered_widgets: at the end)
export async function register_one(wp: WP, id: string) {
	if (!registration_order.has(wp)) await registered_widgets(wp);
	const order = registration_order.get(wp)!;
	if (!order.includes(id)) order.push(id);
}

// A widget id's type and instance, when it is a registered widget with a saved instance.
async function registered_widget(wp: WP, id: string): Promise<{ type: WidgetType; instance: Instance } | null> {
	const w = (await registered_widgets(wp)).get(id);
	if (!w) return null;
	const instance = (await get_settings(wp, w.type))[w.number];
	return instance && typeof instance === 'object' ? { type: w.type, instance: instance as Instance } : null;
}

// What a widget type prints, where ported.
async function call_widget(wp: WP, type: WidgetType, args: WidgetArgs, instance: Instance): Promise<string> {
	if (!type.widget) throw new Error(`The ${type.name} widget (${type.id_base}) is not ported yet.`);
	return type.widget(wp, args, instance);
}

// What a theme does with a widget's output where it buffers it from the dynamic_sidebar action to the next one, the last widget's
// with the area's closing markup until dynamic_sidebar_after (ob_start() / ob_get_clean() in its callbacks): Divi's Visual
// Builder balances its tags (frontend-builder/view.ts).
const sidebar_buffers: ((wp: WP, html: string) => Promise<string> | string)[] = [];
export const add_sidebar_buffer = (buffer: (wp: WP, html: string) => Promise<string> | string) => { sidebar_buffers.push(buffer); };

// @ports wp-includes/widgets.php dynamic_sidebar 7.2 (the sidebar's widgets as a string; `had_widgets` is its return)
export async function dynamic_sidebar(wp: WP, index: number | string = 1): Promise<{ html: string; had_widgets: boolean }> {
	const id = sidebar_index(wp, index);
	const sidebar = registered_sidebars(wp).find(s => s.id === id);
	const rendering = partial_render.get(wp);
	// WP_Customize_Widgets::filter_sidebars_widgets_for_rendering_widget: a partial renders its widget alone.
	const ids = rendering?.sidebar_id === id && rendering.widget_id ? [rendering.widget_id] : (await wp_get_sidebars_widgets(wp))[id];
	const partials = selective_refresh_widgets(wp);
	tally_sidebar(wp, id); // dynamic_sidebar_has_widgets
	if (!sidebar || !ids?.length) return { html: partials ? start_dynamic_sidebar(wp, id) + end_dynamic_sidebar(wp, id) : '', had_widgets: false };
	let html = partials ? start_dynamic_sidebar(wp, id) : '';
	html += sidebar.before_sidebar ? sidebar.before_sidebar.replace('%1$s', sidebar.id).replace('%2$s', sidebar.class) : '';
	let did_one = false;
	// The output from each widget's dynamic_sidebar action to the next one (the last: to dynamic_sidebar_after), for the
	// themes that buffer it there (sidebar_buffers).
	const segments: string[] = [];
	for (const widget_id of ids) {
		const w = await registered_widget(wp, widget_id);
		if (!w) continue;
		const args: WidgetArgs = {
			...sidebar, widget_id, widget_name: w.type.name,
			before_widget: sidebar.before_widget.replace('%1$s', widget_id.replace(/\\/g, '_')).replace('%2$s', w.type.classname),
		};
		if (partials) args.before_widget = filter_dynamic_sidebar_params(wp, args.before_widget, id, widget_id);
		// @ports wp-includes/class-wp-customize-widgets.php WP_Customize_Widgets::tally_rendered_widgets 7.2 (the dynamic_sidebar action)
		if (wp.customize) { const t = (wp.globals.customize_rendered ??= { sidebars: [], widgets: [] }); if (!t.widgets.includes(widget_id)) t.widgets.push(widget_id); }
		segments.push(await call_widget(wp, w.type, args, w.instance)); // (do_action( 'dynamic_sidebar' ) before it)
		did_one = true;
	}
	if (sidebar.after_sidebar) { if (segments.length) segments[segments.length - 1] += sidebar.after_sidebar; else html += sidebar.after_sidebar; }
	for (let segment of segments) {
		for (const buffer of sidebar_buffers) segment = await buffer(wp, segment);
		html += segment;
	}
	if (partials) html += end_dynamic_sidebar(wp, id);
	return { html, had_widgets: did_one };
}

// WP_Customize_Widgets::selective_refresh_init: in the Customizer's preview, with the theme's support, each widget is a
// partial (data-customize-partial-* on its wrapper) and each sidebar is marked with comments.
const selective_refresh_widgets = (wp: WP) => !!wp.customize && current_theme_supports(wp, 'customize-selective-refresh-widgets');
type SidebarTally = { stack: string[]; count: Record<string, number> };
const sidebar_tally = (wp: WP): SidebarTally => ((wp.globals as { customize_sidebar_tally?: SidebarTally }).customize_sidebar_tally ??= { stack: [], count: {} });

// @ports wp-includes/class-wp-customize-widgets.php WP_Customize_Widgets::start_dynamic_sidebar 7.2
function start_dynamic_sidebar(wp: WP, index: string): string {
	const t = sidebar_tally(wp);
	t.stack.unshift(index);
	t.count[index] = (t.count[index] ?? 0) + 1;
	return partial_render.has(wp) ? '' : `\n<!--dynamic_sidebar_before:${esc_html(index)}:${t.count[index]}-->\n`;
}
// @ports wp-includes/class-wp-customize-widgets.php WP_Customize_Widgets::end_dynamic_sidebar 7.2
function end_dynamic_sidebar(wp: WP, index: string): string {
	const t = sidebar_tally(wp);
	t.stack.shift();
	return partial_render.has(wp) ? '' : `\n<!--dynamic_sidebar_after:${esc_html(index)}:${t.count[index]}-->\n`;
}
// @ports wp-includes/class-wp-customize-widgets.php WP_Customize_Widgets::filter_dynamic_sidebar_params 7.2
function filter_dynamic_sidebar_params(wp: WP, before_widget: string, sidebar_id: string, widget_id: string): string {
	const t = sidebar_tally(wp);
	if (!registered_sidebars(wp).some(s => s.id === sidebar_id) || t.stack[0] !== sidebar_id || !/^<\w+/.test(before_widget)) return before_widget;
	const context: Record<string, string | number> = { sidebar_id };
	const number = partial_render.get(wp)?.instance_number;
	if (number !== undefined) context.sidebar_instance_number = number;
	else if (t.count[sidebar_id] !== undefined) context.sidebar_instance_number = t.count[sidebar_id];
	const attributes = ` data-customize-partial-id="${esc_attr(`widget[${widget_id}]`)}" data-customize-partial-type="widget"`
		+ ` data-customize-partial-placement-context="${esc_attr(JSON.stringify(context))}" data-customize-widget-id="${esc_attr(widget_id)}"`;
	return before_widget.replace(/^(<\w+)/, `$1 ${attributes}`);
}

// A render-partials request (WP_Customize_Selective_Refresh::is_render_partials_request) and the widget partial it renders.
const partial_render = new WeakMap<WP, { sidebar_id?: string; widget_id?: string; instance_number?: number }>();
export const start_render_partials = (wp: WP) => { partial_render.set(wp, {}); };

// @ports wp-includes/class-wp-customize-widgets.php WP_Customize_Widgets::render_widget_partial 7.2 (false: no such area)
export async function render_widget_partial(wp: WP, partial_id: string, context: unknown): Promise<string | false> {
	const widget_id = /^widget\[(.+)\]$/.exec(partial_id)?.[1] ?? '';
	const c = context && typeof context === 'object' ? context as Record<string, unknown> : null;
	if (!c || !c.sidebar_id || !registered_sidebars(wp).some(s => s.id === c.sidebar_id)) return false;
	const sidebar_id = String(c.sidebar_id);
	partial_render.set(wp, { sidebar_id, widget_id, instance_number: c.sidebar_instance_number !== undefined ? Math.trunc(Number(c.sidebar_instance_number)) : undefined });
	const { html } = await dynamic_sidebar(wp, sidebar_id);
	partial_render.set(wp, {});
	return html;
}

// The class a block widget's wrapper gets from its first block.
const BLOCK_CLASSNAMES: Record<string, string> = {
	'core/paragraph': 'widget_text', 'core/calendar': 'widget_calendar', 'core/search': 'widget_search', 'core/html': 'widget_custom_html',
	'core/archives': 'widget_archive', 'core/latest-posts': 'widget_recent_entries', 'core/latest-comments': 'widget_recent_comments',
	'core/tag-cloud': 'widget_tag_cloud', 'core/categories': 'widget_categories', 'core/audio': 'widget_media_audio', 'core/video': 'widget_media_video',
	'core/image': 'widget_media_image', 'core/gallery': 'widget_media_gallery', 'core/rss': 'widget_rss',
};

// @ports wp-includes/widgets/class-wp-widget-block.php WP_Widget_Block 7.2
Object.assign(widget_types.get('block')!, {
	// @ports wp-includes/widgets/class-wp-widget-block.php WP_Widget_Block::widget 7.2
	async widget(wp: WP, args: WidgetArgs, instance: Instance) {
		const content = String(instance.content ?? '');
		// @ports wp-includes/widgets/class-wp-widget-block.php WP_Widget_Block::get_dynamic_classname 7.2
		const first = parse_blocks(content)[0]?.blockName ?? null;
		const classname = first && BLOCK_CLASSNAMES[first] ? `widget_block ${BLOCK_CLASSNAMES[first]}` : 'widget_block';
		// widget_block_content: WP_Embed's run_shortcode and autoembed 8, do_blocks 9, do_shortcode 11, wp_filter_content_tags 12.
		const { do_blocks } = await import('./blocks');
		const { wp_filter_content_tags } = await import('./media');
		const { autoembed, run_shortcode } = await import('./class-wp-embed');
		let html = await autoembed(wp, await run_shortcode(wp, content));
		html = await do_blocks(wp, html);
		html = await do_shortcode(wp, html);
		html = await wp_filter_content_tags(wp, html, 'widget_block_content');
		return args.before_widget.replace('widget_block', classname) + html + args.after_widget;
	},
	// @ports wp-includes/widgets/class-wp-widget-block.php WP_Widget_Block::form 7.2
	form: (field: (name: string) => { id: string; name: string }, instance: Instance) => {
		const content = field('content');
		return `
		<p>
			<label for="${content.id}">
				Block HTML:			</label>
			<textarea id="${content.id}" name="${content.name}" rows="6" cols="50" class="widefat code">${esc_textarea(String(instance.content ?? ''))}</textarea>
		</p>
		`;
	},
	// @ports wp-includes/widgets/class-wp-widget-block.php WP_Widget_Block::update 7.2
	async update(wp: WP, new_instance: Instance, old_instance: Instance) {
		const content = String(new_instance.content ?? '');
		const instance: Instance = { content: '', ...old_instance }; // array_merge( $this->default_instance, $old_instance )
		instance.content = (await current_user_can(wp, 'unfiltered_html')) ? content : wp_kses_post(content);
		return instance;
	},
});


// array_keys( $wp_registered_widgets )
const registered_widget_ids = async (wp: WP) => [...(await registered_widgets(wp)).keys()];

// @ports wp-includes/widgets.php _wp_remove_unregistered_widgets 7.2
const _wp_remove_unregistered_widgets = (sidebars: Record<string, string[]>, allowed: string[]) =>
	Object.fromEntries(Object.entries(sidebars).map(([k, v]) => [k, v.filter(id => allowed.includes(id))]));

// @ports wp-includes/widgets.php wp_map_sidebars_widgets 7.2 (sidebars of the same id; the rest inactive, the slug-group guesses not yet)
async function wp_map_sidebars_widgets(wp: WP, existing: Record<string, string[]>): Promise<Record<string, string[]>> {
	const out: Record<string, string[]> = { wp_inactive_widgets: [] };
	const rest = { ...existing };
	for (const [sidebar, widgets] of Object.entries(rest)) {
		if (sidebar === 'wp_inactive_widgets' || sidebar.startsWith('orphaned_widgets')) { out.wp_inactive_widgets.push(...widgets); delete rest[sidebar]; }
	}
	const registered = registered_sidebars(wp);
	if (Object.keys(rest).length === 1 && registered.length === 1) { out[registered[0].id] = Object.values(rest)[0]; return out; }
	for (const { id } of registered) {
		if (id in rest) { out[id] = rest[id]; delete rest[id]; } else if (!(id in out)) out[id] = [];
	}
	for (const widgets of Object.values(rest)) if (widgets.length) out.wp_inactive_widgets.push(...widgets);
	// The layout this theme had before it was switched away from comes back, less the widgets shown elsewhere now.
	// (PHP keeps the array keys an unset leaves; the lists here are renumbered.)
	const { get_theme_mod } = await import('./class-wp-customize-manager');
	const saved = await get_theme_mod(wp, 'sidebars_widgets');
	const data = saved && typeof saved === 'object' ? (saved as Record<string, PhpValue>).data : undefined;
	if (data && typeof data === 'object') {
		let old: Record<string, string[]> = {};
		for (const [k, v] of Object.entries(data)) {
			const list = Array.isArray(v) ? v.map(String) : v && typeof v === 'object' ? Object.values(v).map(String) : [];
			if (list.length && !k.startsWith('orphaned_widgets') && !(k in out && out[k].length)) old[k] = list;
		}
		old = _wp_remove_unregistered_widgets(old, await registered_widget_ids(wp));
		for (const [old_sidebar, old_widgets] of Object.entries(old)) {
			for (const [new_sidebar, new_widgets] of Object.entries(out)) {
				for (const widget_id of [...old_widgets]) {
					if (!new_widgets.includes(widget_id)) continue;
					if (new_sidebar === 'wp_inactive_widgets') out.wp_inactive_widgets = out.wp_inactive_widgets.filter(w => w !== widget_id);
					else old[old_sidebar] = old[old_sidebar].filter(w => w !== widget_id);
				}
			}
		}
		Object.assign(out, old);
	}
	return out;
}

// @ports wp-includes/widgets.php retrieve_widgets 7.2 (the widgets mapped onto the theme's sidebars, and saved unless previewing
// in the Customizer)
export async function retrieve_widgets(wp: WP, theme_changed: boolean | 'customize' = false): Promise<Record<string, string[]>> {
	const registered = registered_sidebars(wp).map(s => s.id).sort();
	const allowed = await registered_widget_ids(wp);
	// global $sidebars_widgets: as the request's last wp_get_sidebars_widgets() (or retrieve_widgets()) left it, which may be
	// older than the option (wp_set_sidebars_widgets() does not change it): a widget assigned since is lost from it.
	let sidebars = wp.globals.sidebars_widgets ? clone_sidebars(wp.globals.sidebars_widgets) : await wp_get_sidebars_widgets(wp);
	const { get_theme_mod } = await import('./class-wp-customize-manager');
	if (!Array.isArray(await get_theme_mod(wp, 'sidebars_widgets')) && typeof (await get_theme_mod(wp, 'sidebars_widgets')) !== 'object') {
		if (!Object.keys(sidebars).length) return {};
		if (JSON.stringify(Object.keys(sidebars).sort()) === JSON.stringify(registered)) {
			sidebars = _wp_remove_unregistered_widgets(sidebars, allowed);
			wp.globals.sidebars_widgets = clone_sidebars(sidebars);
			return sidebars;
		}
	}
	sidebars = await wp_map_sidebars_widgets(wp, _wp_remove_unregistered_widgets(sidebars, allowed));
	const shown = Object.values(sidebars).flat();
	const lost = allowed.filter(id => !shown.includes(id) && !(Number(/-(\d+)$/.exec(id)?.[1]) < 2));
	sidebars.wp_inactive_widgets = [...lost, ...sidebars.wp_inactive_widgets];
	wp.globals.sidebars_widgets = clone_sidebars(sidebars);
	if (theme_changed !== 'customize') await wp_set_sidebars_widgets(wp, sidebars);
	return sidebars;
}

// @ports wp-includes/widgets.php wp_set_sidebars_widgets 7.2
export async function wp_set_sidebars_widgets(wp: WP, sidebars: Record<string, string[]>) {
	await update_option(wp, 'sidebars_widgets', { ...sidebars, array_version: 3 });
}

// @ports wp-includes/widgets.php wp_get_sidebar 7.2
export function wp_get_sidebar(wp: WP, id: string): (Partial<Sidebar> & { id: string; name: string }) | null {
	const sidebar = registered_sidebars(wp).find(s => s.id === id);
	if (sidebar) return sidebar;
	return id === 'wp_inactive_widgets' ? { id, name: 'Inactive widgets' } : null;
}

// @ports wp-includes/widgets.php wp_find_widgets_sidebar 7.2
export async function wp_find_widgets_sidebar(wp: WP, widget_id: string): Promise<string | null> {
	for (const [sidebar_id, widget_ids] of Object.entries(await wp_get_sidebars_widgets(wp))) if (widget_ids.includes(widget_id)) return sidebar_id;
	return null;
}

// @ports wp-includes/widgets.php wp_assign_widget_to_sidebar 7.2 (an empty sidebar id: in none)
export async function wp_assign_widget_to_sidebar(wp: WP, widget_id: string, sidebar_id: string) {
	const sidebars = await wp_get_sidebars_widgets(wp);
	for (const [maybe_sidebar_id, widgets] of Object.entries(sidebars)) {
		if (sidebar_id !== maybe_sidebar_id) sidebars[maybe_sidebar_id] = widgets.filter(w => w !== widget_id);
	}
	if (sidebar_id) (sidebars[sidebar_id] ??= []).push(widget_id);
	await wp_set_sidebars_widgets(wp, sidebars);
}

// @ports wp-includes/widgets.php wp_parse_widget_id 7.2
export function wp_parse_widget_id(id: string): { id_base: string; number?: number } {
	const m = /^(.+)-(\d+)$/.exec(id);
	return m ? { id_base: m[1], number: Number(m[2]) } : { id_base: id };
}

// @ports wp-admin/includes/widgets.php next_widget_id_number 7.2
export async function next_widget_id_number(wp: WP, id_base: string): Promise<number> {
	let number = 1;
	const re = new RegExp(`${id_base.replace(/[.\\+*?[^\]$(){}=!<>|:\-#/]/g, '\\$&')}-([0-9]+)$`);
	for (const widget_id of (await registered_widgets(wp)).keys()) {
		const m = re.exec(widget_id);
		if (m) number = Math.max(number, Number(m[1]));
	}
	return number + 1;
}

// @ports wp-includes/widgets.php wp_render_widget 7.2 (no dynamic_sidebar_params filter or dynamic_sidebar action yet)
export async function wp_render_widget(wp: WP, widget_id: string, sidebar_id: string): Promise<string> {
	const w = (await registered_widgets(wp)).get(widget_id);
	if (!w) return '';
	const sidebar = registered_sidebars(wp).find(s => s.id === sidebar_id);
	if (!sidebar && sidebar_id !== 'wp_inactive_widgets') return '';
	const before = (sidebar?.before_widget ?? '').replace('%1$s', widget_id).replace('%2$s', w.type.classname);
	const instance = (await get_settings(wp, w.type))[w.number];
	// WP_Widget::display_callback: no instance, nothing printed.
	if (!instance || typeof instance !== 'object') return '';
	return call_widget(wp, w.type, { ...sidebar, widget_id, widget_name: w.type.name, before_widget: before, after_widget: sidebar?.after_widget ?? '' }, instance as Instance);
}

// @ports wp-includes/widgets.php the_widget 7.2 (no the_widget action)
// A widget of a type, outside any sidebar, with the given instance: the default arguments, those given over them.
export async function the_widget(wp: WP, type: WidgetType, given: Instance, args: Partial<WidgetArgs> = {}): Promise<string> {
	const a = { before_widget: '<div class="widget %s">', after_widget: '</div>', before_title: '<h2 class="widgettitle">', after_title: '</h2>', ...args };
	a.before_widget = a.before_widget.replace('%s', type.classname);
	const instance = await apply_filters(wp, 'widget_display_callback', given, type, a) as Instance | false;
	if (instance === false) return '';
	return call_widget(wp, type, { widget_id: '', widget_name: type.name, ...a, number: '-1' } as WidgetArgs, instance); // ($widget_obj->_set( -1 ))
}
// $widget_object->id as WP_Widget::_register() leaves it: its last saved instance's number (1 when it has none).
export async function widget_object_id(wp: WP, type: WidgetType): Promise<string> {
	const numbers = Object.keys(await get_settings(wp, type)).filter(n => /^\d+$/.test(n));
	return `${type.id_base}-${numbers.length ? numbers[numbers.length - 1] : 1}`;
}

// The field ids and names a widget's form uses: WP_Widget::get_field_id and get_field_name.
const fields = (id_base: string, number: number | string) => (name: string) => ({
	id: `widget-${id_base}-${number}-${name.replaceAll('[]', '').replaceAll('[', '-').replaceAll(']', '').replace(/^-+|-+$/g, '')}`,
	name: `widget-${id_base}[${number}][${name}]`,
});

// @ports wp-includes/widgets.php wp_render_widget_control 7.2
// @ports wp-includes/class-wp-widget.php WP_Widget::form_callback 7.2 (no widget_form_callback filter or in_widget_form action yet)
export async function wp_render_widget_control(wp: WP, widget_id: string): Promise<string | null> {
	const w = (await registered_widgets(wp)).get(widget_id);
	if (!w) return null;
	if (!w.type.form) throw new Error(`The ${w.type.name} widget's form (${w.type.id_base}) is not ported yet.`);
	const instance = (await get_settings(wp, w.type))[w.number];
	return w.type.form(fields(w.type.id_base, w.number), (instance && typeof instance === 'object' ? instance : {}) as Instance, wp);
}

// The widget's form and its preview for a given instance (WP_REST_Widget_Types_Controller::encode_form_data).
export async function widget_form(wp: WP, type: WidgetType, number: number | string, instance: Instance): Promise<string> {
	if (!type.form) throw new Error(`The ${type.name} widget's form (${type.id_base}) is not ported yet.`);
	return type.form(fields(type.id_base, number), instance, wp);
}

// @ports wp-includes/class-wp-widget.php WP_Widget::update_callback 7.2 (one instance from the request; widget_update_callback filter)
// Saves the instance as `number` of its type (a new number is added after the others).
export async function widget_update_callback(wp: WP, type: WidgetType, number: number, new_instance: Instance): Promise<void> {
	if (!type.update) throw new Error(`Saving the ${type.name} widget (${type.id_base}) is not ported yet.`);
	const all = await get_settings(wp, type);
	const old = all[number] && typeof all[number] === 'object' ? all[number] as Instance : {};
	let instance: Instance | false = await type.update(wp, new_instance, old);
	instance = await apply_filters(wp, 'widget_update_callback', instance, new_instance, old, type) as Instance | false;
	if (instance !== false) all[number] = instance;
	await save_settings(wp, type, all);
}

// WP_Widget::update_callback with delete_widget: the instance removed.
export async function widget_delete_instance(wp: WP, type: WidgetType, number: number): Promise<void> {
	const all = await get_settings(wp, type);
	delete all[number];
	await save_settings(wp, type, all);
}

export { get_widget_object, get_settings as widget_settings };
// WP_Widget::update_callback with no instance in the request: the settings saved as they are.
export const widget_save_settings = async (wp: WP, type: WidgetType) => save_settings(wp, type, await get_settings(wp, type));

// The widget numbers the Customizer's pane prints for each registered widget: a saved instance's own number, -1 for a
// type with none (WP_Widget::_register_one's template). Taken before customize_convert_widget_settings writes.
export async function registered_widget_numbers(wp: WP): Promise<Map<string, number>> {
	const out = new Map<string, number>();
	for (const [id, { type, number }] of await registered_widgets(wp)) out.set(id, String(number) in (await get_settings(wp, type)) ? number : -1);
	return out;
}

// @ports wp-includes/widgets.php wp_convert_widget_settings 7.2
// @ports wp-includes/class-wp-widget.php WP_Widget::get_settings 7.2 (in the Customizer's pane)
// The pane previews each widget's setting (widget_text[1]) with its default where the option has no such instance, so a
// type whose option is empty reads back as {1: []}, an old-format value: get_settings converts it, and in wp-admin saves
// it ({1: [], _multiwidget: 1}).
export async function customize_convert_widget_settings(wp: WP) {
	const widgets = await registered_widgets(wp);
	for (const type of widget_factory(wp)) {
		const raw = await get_option(wp, `widget_${type.id_base}`, false);
		// A missing option: get_settings saves an empty one when the widgets register ({_multiwidget: 1}), so none to convert.
		if (raw === false) { await save_settings(wp, type, {}); continue; }
		const root: Record<string, PhpValue> = raw && typeof raw === 'object' ? { ...(raw as Record<string, PhpValue>) } : {};
		for (const [, w] of widgets) if (w.type === type && !(String(w.number) in root)) root[w.number] = [];
		if (!Object.keys(root).length || '_multiwidget' in root) continue;
		await update_option(wp, `widget_${type.id_base}`, { ...root, _multiwidget: 1 });
	}
}

// ---- The Customizer's widget settings (WP_Customize_Widgets) ----

// @ports wp-includes/class-wp-customize-widgets.php WP_Customize_Widgets::sanitize_sidebar_widgets 7.2
export const sanitize_sidebar_widgets = (ids: PhpValue): string[] => (Array.isArray(ids) ? ids : ids === null || ids === undefined ? [] : [ids]).map(id => String(id).replace(/[^a-z0-9_-]/g, ''));

// @ports wp-includes/class-wp-customize-widgets.php WP_Customize_Widgets::sanitize_widget_instance 7.2 (a widget shown in REST:
// its raw instance; else the encoded one, checked against its hash; null: invalid)
export async function sanitize_widget_instance(wp: WP, value: PhpValue, id_base: string): Promise<PhpValue> {
	if (Array.isArray(value) && !value.length) return value;
	const v = value && typeof value === 'object' ? value as Record<string, PhpValue> : {};
	const type = get_widget_object(wp, id_base);
	if (v.raw_instance && typeof v.raw_instance === 'object' && type?.show_instance_in_rest) {
		const raw = { ...(v.raw_instance as Record<string, PhpValue>) };
		if (id_base === 'block' && !(await current_user_can(wp, 'unfiltered_html'))) raw.content = wp_kses_post(String(raw.content ?? ''));
		return raw;
	}
	if (!v.is_widget_customizer_js_value || !v.instance_hash_key || !v.encoded_serialized_instance) return null;
	let decoded: string;
	try { decoded = new TextDecoder().decode(Uint8Array.from(atob(String(v.encoded_serialized_instance)), c => c.charCodeAt(0))); } catch { return null; }
	if (wp_hash(wp, decoded) !== v.instance_hash_key) return null; // get_instance_hash_key
	try { return unserialize(decoded); } catch { return null; }
}

// The widget instance setting ids the Customizer sends (widget_<id_base>[<number>]) for a registered widget type.
export const widget_instance_setting = (wp: WP, id: string): string | null => {
	const m = /^widget_([^[]+)\[(\d+)\]$/.exec(id);
	return m && get_widget_object(wp, m[1]) ? m[1] : null;
};

// @ports wp-includes/widgets/class-wp-widget-recent-comments.php WP_Widget_Recent_Comments::__construct 7.2 (its style in wp_head,
// added at widgets_init, after the theme's functions.php. The constructor runs before _register_widgets fills
// $wp_registered_widgets (widgets_init at 100), so is_active_widget() is false there: only the Customizer's preview has it)
add_late_action('wp_head', 'WP_Widget_Recent_Comments::recent_comments_style', (wp: WP) =>
	(is_customize_preview(wp) && current_theme_supports(wp, 'widgets') ? recent_comments_style : ''));
