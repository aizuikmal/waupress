// ← wp-includes/widgets.php, class-wp-widget.php and widgets/class-wp-widget-block.php: sidebars (widget areas) and
// the widgets in them. A theme registers its sidebars (its functions.php); sidebars_widgets says which widgets each
// holds ("block-2", …), and each widget type keeps its instances in an option (widget_block[2] = { content }).
import type { PhpValue } from '../php';
import type { WP } from '../wp-settings';
import { parse_blocks } from './class-wp-block-parser';
import { sanitize_title } from './formatting';
import { get_option } from './option';
import { do_shortcode } from './shortcodes';

export type Sidebar = {
	name: string; id: string; description: string; class: string; before_widget: string; after_widget: string;
	before_title: string; after_title: string; before_sidebar: string; after_sidebar: string; show_in_rest: boolean;
};
type WidgetArgs = Sidebar & { widget_id: string; widget_name: string };
type WidgetType = {
	id_base: string; name: string; classname: string;
	widget: (wp: WP, args: WidgetArgs, instance: Record<string, PhpValue>) => Promise<string>;
};

const sidebars_by_theme = new Map<string, Sidebar[]>();
const widget_types = new Map<string, WidgetType>();

// @ports wp-includes/widgets.php register_sidebar 7.2 (`theme`: the theme whose functions.php registers it)
export function register_sidebar(theme: string, args: Partial<Sidebar>): string {
	const list = sidebars_by_theme.get(theme) ?? [];
	const i = list.length + 1;
	const sidebar: Sidebar = {
		name: `Sidebar ${i}`, id: `sidebar-${i}`, description: '', class: '', before_widget: '<li id="%1$s" class="widget %2$s">', after_widget: '</li>\n',
		before_title: '<h2 class="widgettitle">', after_title: '</h2>\n', before_sidebar: '', after_sidebar: '', show_in_rest: false, ...args,
	};
	sidebars_by_theme.set(theme, [...list.filter(s => s.id !== sidebar.id), sidebar]);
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
	return out;
}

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
	return ((await wp_get_sidebars_widgets(wp))[id] ?? []).length > 0;
}

// A widget id's type and instance: "block-2" is widget_block[2]. Registered only when the instance exists
// (WP_Widget::_register makes one widget per saved instance).
async function registered_widget(wp: WP, id: string): Promise<{ type: WidgetType; instance: Record<string, PhpValue> } | null> {
	const m = /^(.+)-(\d+)$/.exec(id);
	if (!m) return null;
	const type = widget_types.get(m[1]);
	if (!type) return null;
	const settings = await get_option(wp, `widget_${type.id_base}`, []);
	const instance = settings && typeof settings === 'object' ? (settings as Record<string, PhpValue>)[m[2]] : undefined;
	return instance && typeof instance === 'object' ? { type, instance: instance as Record<string, PhpValue> } : null;
}

// @ports wp-includes/widgets.php dynamic_sidebar 7.2 (the sidebar's widgets as a string; `had_widgets` is its return)
export async function dynamic_sidebar(wp: WP, index: number | string = 1): Promise<{ html: string; had_widgets: boolean }> {
	const id = sidebar_index(wp, index);
	const sidebar = registered_sidebars(wp).find(s => s.id === id);
	const ids = (await wp_get_sidebars_widgets(wp))[id];
	if (!sidebar || !ids?.length) return { html: '', had_widgets: false };
	let html = sidebar.before_sidebar ? sidebar.before_sidebar.replace('%1$s', sidebar.id).replace('%2$s', sidebar.class) : '';
	let did_one = false;
	for (const widget_id of ids) {
		const w = await registered_widget(wp, widget_id);
		if (!w) continue;
		const args: WidgetArgs = {
			...sidebar, widget_id, widget_name: w.type.name,
			before_widget: sidebar.before_widget.replace('%1$s', widget_id.replace(/\\/g, '_')).replace('%2$s', w.type.classname),
		};
		html += await w.type.widget(wp, args, w.instance);
		did_one = true;
	}
	if (sidebar.after_sidebar) html += sidebar.after_sidebar;
	return { html, had_widgets: did_one };
}

// The class a block widget's wrapper gets from its first block.
const BLOCK_CLASSNAMES: Record<string, string> = {
	'core/paragraph': 'widget_text', 'core/calendar': 'widget_calendar', 'core/search': 'widget_search', 'core/html': 'widget_custom_html',
	'core/archives': 'widget_archive', 'core/latest-posts': 'widget_recent_entries', 'core/latest-comments': 'widget_recent_comments',
	'core/tag-cloud': 'widget_tag_cloud', 'core/categories': 'widget_categories', 'core/audio': 'widget_media_audio', 'core/video': 'widget_media_video',
	'core/image': 'widget_media_image', 'core/gallery': 'widget_media_gallery', 'core/rss': 'widget_rss',
};

// @ports wp-includes/widgets/class-wp-widget-block.php WP_Widget_Block 7.2
widget_types.set('block', {
	id_base: 'block', name: 'Block', classname: 'widget_block',
	// @ports wp-includes/widgets/class-wp-widget-block.php WP_Widget_Block::widget 7.2
	async widget(wp, args, instance) {
		const content = String(instance.content ?? '');
		// @ports wp-includes/widgets/class-wp-widget-block.php WP_Widget_Block::get_dynamic_classname 7.2
		const first = parse_blocks(content)[0]?.blockName ?? null;
		const classname = first && BLOCK_CLASSNAMES[first] ? `widget_block ${BLOCK_CLASSNAMES[first]}` : 'widget_block';
		// widget_block_content: do_blocks 9, do_shortcode 11, wp_filter_content_tags 12.
		const { do_blocks } = await import('./blocks');
		const { wp_filter_content_tags } = await import('./media');
		let html = await do_blocks(wp, content);
		html = await do_shortcode(wp, html);
		html = await wp_filter_content_tags(wp, html, 'widget_block_content');
		return args.before_widget.replace('widget_block', classname) + html + args.after_widget;
	},
});

