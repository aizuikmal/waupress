// ← wp-content/themes/Divi/includes/builder/feature/dynamic-content.php: dynamic content, the values a module attribute or
// its content holds as "@ET-DC@<base64 JSON>@" (the post title, excerpt, date, author, featured image, categories and tags,
// the site title, tagline and logo, the current date, links, custom fields, …), resolved when the module renders. With
// class-et-builder-value.php (ET_Builder_Value), the parts of class-et-builder-element.php that resolve them in _render
// (_get_enabled_dynamic_attributes, _encode_legacy_dynamic_content, process_dynamic_attrs, _resolve_value, …) and the Theme
// Builder's placeholders (frontend-builder/theme-builder/dynamic-content.php).
//
// Ported for the public site (the 'display' context). Not ported: WooCommerce's product fields (no WooCommerce here), the
// Visual Builder's lists of fields (their sorting, the most used meta keys on a Theme Builder layout) and the Theme Builder's
// placeholders (a layout shown on its own, or a template preview): those throw "not ported yet".
import { run_shortcode } from '../../../../../../wp-includes/class-wp-embed';
import type { WP } from '../../../../../../wp-settings';
import { home_url } from '../../../../../../wp-settings';
import { esc_attr, esc_html } from '../../../../../../html';
import type { PhpValue } from '../../../../../../php';
import type { Post } from '../../../../../../wp-includes/class-wp-query';
import { get_queried_object } from '../../../../../../wp-includes/class-wp-query';
import { current_user_can, user_can } from '../../../../../../wp-includes/capabilities';
import { get_comments_link, get_comments_number } from '../../../../../../wp-includes/comment-template';
import { esc_url, sanitize_text_field, wptexturize } from '../../../../../../wp-includes/formatting';
import { current_time_mysql, mysql2date, wp_json_encode } from '../../../../../../wp-includes/functions';
import { get_search_query, get_the_archive_title, get_the_date } from '../../../../../../wp-includes/general-template';
import { wp_kses_post } from '../../../../../../wp-includes/kses';
import { get_author_posts_url, get_avatar_url, get_permalink } from '../../../../../../wp-includes/link-template';
import { get_option } from '../../../../../../wp-includes/option';
import { add_filter, apply_filters } from '../../../../../../wp-includes/plugin';
import { get_post, get_post_meta, get_post_type_object, post_type_publicly_queryable, theme_post_types } from '../../../../../../wp-includes/post';
import { do_shortcode, has_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { get_object_taxonomies, get_taxonomy, get_term_link, get_term_meta, get_terms_query, get_the_terms, type Term } from '../../../../../../wp-includes/taxonomy';
import { get_user_by, get_user_meta, type WP_User } from '../../../../../../wp-includes/user';
import { THEME } from '../../../theme';
import { et_get_option } from '../../../epanel/custom_functions';
import { et_builder_bfb_enabled, et_pb_is_allowed } from '../core';
import { get_theme_builder_layout_id, is_theme_builder_layout } from '../class-et-builder-element';
import { ET_THEME_BUILDER_TEMPLATE_POST_TYPE, et_theme_builder_get_layout_post_types, et_theme_builder_is_layout_post_type } from '../frontend-builder/theme-builder/theme-builder';

// A dynamic content's settings (before, after, date_format, …): strings, wp_kses_post()'d when parsed.
export type Settings = Record<string, string>;
type FieldSetting = { label: string; type: string; default?: string; options?: Record<string, string>; show_if?: Record<string, string>; show_on?: string; post_type?: string };
type Field = { label: string; type: string; fields?: Record<string, FieldSetting>; group?: string; custom?: boolean; meta_key?: string; id?: string };
type Fields = Record<string, Field>;

// PHP's trim() (no Unicode spaces) and ucwords().
const php_trim = (s: string) => s.replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, '');
const ucwords = (s: string) => s.replace(/(^|[ \t\r\n\f\v])([a-z])/g, (_m, sep: string, ch: string) => sep + ch.toUpperCase());
// empty() and (bool) of a decoded JSON value.
const php_empty = (v: unknown) => v === undefined || v === null || v === false || v === 0 || v === '' || v === '0' || (Array.isArray(v) && !v.length);
// ET_Core_Data_Utils::array_get() on a flat array: the value if set (isset()), else the default.
const array_get = (settings: Settings, key: string, fallback: string): string => (settings[key] !== undefined && settings[key] !== null ? settings[key] : fallback);

// ---- The current post ----

// @ports wp-content/themes/Divi/includes/builder/post/PostStack.php ET_Post_Stack::get_main_post 4.27.6
// The main query's post ($wp_query->post: the loop's current post, else its first). While a module renders, _render() makes it
// the global post too (ET_Post_Stack::replace( ET_Post_Stack::get_main_post() )), whatever the template set (a Theme Builder
// layout's post here).
export function get_main_post(wp: WP): Post | null {
	const q = wp.globals.wp_query;
	if (!q || q.post_count === 0) return null;
	return (wp.globals.in_the_loop && wp.globals.loop_index >= 0 ? q.posts[wp.globals.loop_index] : q.posts[0]) ?? null;
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::get_the_ID 4.27.6
// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::get_current_post_id_reverse 4.27.6
// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::_get_main_post_id 4.27.6
// @ports wp-content/themes/Divi/includes/builder/post/PostStack.php ET_Post_Stack::get_main_post_id 4.27.6
// (no third party changes the global post behind Divi's post stack here, so it is always the main query's post; 0 for none).
// Also what WordPress's get_the_ID() returns while a module renders.
export const get_the_ID = (wp: WP): number => get_main_post(wp)?.ID ?? 0;

// get_post( $post_id ): an empty ID is the global post (the main post, while a module renders).
const get_post_or_global = async (wp: WP, post_id: number | null | false): Promise<Post | null> => (!post_id ? get_main_post(wp) : (await get_post(wp, post_id)) ?? null);
// get_post_type( $post_id ): false (here '') without a post.
const get_post_type = async (wp: WP, post_id: number | null | false): Promise<string> => (await get_post_or_global(wp, post_id))?.post_type ?? '';

// ---- ET_Builder_Value ----

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-value.php ET_Builder_Value 4.27.6
// A simple value, or a dynamic one (its content is the dynamic content's name).
export class ET_Builder_Value {
	constructor(protected dynamic: boolean, protected content: string, protected settings: Settings = {}) {}

	// @ports wp-content/themes/Divi/includes/builder/class-et-builder-value.php ET_Builder_Value::is_dynamic 4.27.6
	is_dynamic() { return this.dynamic; }

	// @ports wp-content/themes/Divi/includes/builder/class-et-builder-value.php ET_Builder_Value::get_content 4.27.6
	get_content() { return this.content; }

	// @ports wp-content/themes/Divi/includes/builder/class-et-builder-value.php ET_Builder_Value::resolve 4.27.6
	async resolve(wp: WP, post_id: number | null): Promise<string> {
		if (!this.dynamic) return this.content;
		return et_builder_resolve_dynamic_content(wp, this.content, this.settings, post_id, 'display');
	}

	// @ports wp-content/themes/Divi/includes/builder/class-et-builder-value.php ET_Builder_Value::serialize 4.27.6
	serialize(): string {
		if (!this.dynamic) return this.content;
		return et_builder_serialize_dynamic_content(this.dynamic, this.content, this.settings);
	}

	// @ports wp-content/themes/Divi/includes/builder/class-et-builder-value.php ET_Builder_Value::get_settings 4.27.6
	get_settings(setting_name: string): string | null { return this.settings[setting_name] ?? null; }

	// @ports wp-content/themes/Divi/includes/builder/class-et-builder-value.php ET_Builder_Value::set_settings 4.27.6
	set_settings(setting_name: string, setting_value: string | null) {
		if (setting_value === null) return;
		this.settings[setting_name] = setting_value;
	}
}

// ---- Parsing and serializing ----

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-content.php et_builder_clean_dynamic_content 4.27.6
// Clean potential dynamic content from filter artifacts.
export function et_builder_clean_dynamic_content(value: string): string {
	// Strip wrapping <p></p> tag as it appears in shortcode content in certain cases (e.g. BB preview).
	return php_trim(value).replace(/^<p>([^\n]*)<\/p>$/i, '$1');
}

// PHP's base64_decode() (not strict: characters outside the alphabet, padding included, are skipped), its bytes read as UTF-8
// (json_decode() fails on invalid UTF-8: null here).
function base64_decode_utf8(s: string): string | null {
	const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
	const bytes: number[] = [];
	let bits = 0, count = 0;
	for (const ch of s) {
		const v = ALPHABET.indexOf(ch);
		if (v < 0) continue;
		bits = (bits << 6) | v;
		count += 6;
		if (count >= 8) { count -= 8; bytes.push((bits >> count) & 0xff); }
	}
	try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }) /* (a BOM is kept: invalid JSON, as in PHP) */.decode(Uint8Array.from(bytes)); } catch { return null; }
}

// json_decode( $json, true ): null when invalid.
function json_decode(json: string | null): unknown {
	if (json === null) return null;
	try { return JSON.parse(json); } catch { return null; }
}

// A setting as array_map( 'wp_kses_post', … ) leaves it: a scalar as a string, sanitized. With `iframes_allowed` (the
// et_builder_wp_kses_post_tags filter: a user who can post unfiltered HTML keeps iframes), an iframe throws: this sanitizer
// always strips them.
function kses_post(value: unknown, iframes_allowed: boolean): string {
	if (value !== null && typeof value === 'object') throw new Error("BINA's dynamic content with a setting that is not a string is not ported yet.");
	const s = value === true ? '1' : value === false || value === null || value === undefined ? '' : String(value);
	if (iframes_allowed && /<iframe/i.test(s)) throw new Error("BINA's iframes in dynamic content for a user who can post unfiltered HTML (et_builder_wp_kses_post_tags) are not ported yet.");
	return wp_kses_post(s);
}

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-content.php et_builder_parse_dynamic_content_json 4.27.6
// Parse a JSON-encoded string into an ET_Builder_Value instance or null on failure. (The category_type correction for a
// layout added from the library never runs: `! 0 === substr_compare()` compares true with an integer.)
export function et_builder_parse_dynamic_content_json(json: string | null, iframes_allowed = false): ET_Builder_Value | null {
	const dynamic_content = json_decode(json);
	const is_array = dynamic_content !== null && typeof dynamic_content === 'object';
	const dc = dynamic_content as Record<string, unknown>;
	const is_dynamic_content = is_array && dc.dynamic !== undefined && dc.dynamic !== null && !php_empty(dc.dynamic);
	const has_content = is_array && typeof dc.content === 'string';
	const has_settings = is_array && dc.settings !== undefined && dc.settings !== null && typeof dc.settings === 'object';
	if (!is_dynamic_content || !has_content || !has_settings) return null;
	const settings: Settings = {};
	for (const [key, value] of Object.entries(dc.settings as Record<string, unknown>)) settings[key] = kses_post(value, iframes_allowed);
	return new ET_Builder_Value(true, sanitize_text_field(dc.content as string), settings);
}

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-content.php et_builder_parse_dynamic_content 4.27.6
// Convert a value to an ET_Builder_Value representation: "@ET-DC@<base64 JSON>@", the legacy JSON, or a static value.
export function et_builder_parse_dynamic_content(content: string, iframes_allowed = false): ET_Builder_Value {
	let json: string | null = et_builder_clean_dynamic_content(content);
	json = json.replace(/^@ET-DC@([^\n]*?)@$/, '$1');
	let dynamic_content = et_builder_parse_dynamic_content_json(json, iframes_allowed);
	if (dynamic_content === null) {
		json = base64_decode_utf8(json);
		dynamic_content = et_builder_parse_dynamic_content_json(json, iframes_allowed);
	}
	if (dynamic_content === null) return new ET_Builder_Value(false, kses_post(content, iframes_allowed), {});
	return dynamic_content;
}

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-content.php et_builder_serialize_dynamic_content 4.27.6
// JSON_UNESCAPED_SLASHES; the settings always an object ({} when empty).
export function et_builder_serialize_dynamic_content(dynamic: boolean, content: string, settings: Settings): string {
	const flags = { unescaped_slashes: true };
	const settings_json = Object.keys(settings).length ? wp_json_encode(settings, flags) : '{}';
	const result = `{"dynamic":${dynamic ? 'true' : 'false'},"content":${wp_json_encode(content, flags)},"settings":${settings_json}}`;
	return `@ET-DC@${Buffer.from(result, 'utf8').toString('base64')}@`;
}

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-content.php et_builder_strip_dynamic_content 4.27.6
export const et_builder_strip_dynamic_content = (content: string) => content.replace(/@ET-DC@([^\n]*?)@/g, '');

// ---- The element's side (ET_Builder_Element) ----

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::_get_enabled_dynamic_attributes 4.27.6
// The attributes which have dynamic content enabled (the comma separated _dynamic_attributes).
export function _get_enabled_dynamic_attributes(attrs: ShortcodeAtts | Record<string, string>): string[] {
	const list = (attrs instanceof Map ? attrs.get('_dynamic_attributes') : attrs._dynamic_attributes) ?? '';
	return list.split(',').filter(a => a !== '' && a !== '0');
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::_is_dynamic_value 4.27.6
export function _is_dynamic_value(attribute: string, value: string, enabled_dynamic_attributes: string[]): boolean {
	if (!enabled_dynamic_attributes.includes(attribute)) return false;
	return et_builder_parse_dynamic_content(value).is_dynamic();
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::_encode_legacy_dynamic_content 4.27.6
// Re-encode legacy dynamic content values in an attrs array.
export function _encode_legacy_dynamic_content(attrs: ShortcodeAtts, enabled_dynamic_attributes: string[]): ShortcodeAtts {
	const out: ShortcodeAtts = new Map();
	for (const [field, value] of attrs) out.set(field, _encode_legacy_dynamic_content_value(field, value, enabled_dynamic_attributes));
	return out;
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::_encode_legacy_dynamic_content_value 4.27.6
export function _encode_legacy_dynamic_content_value(field: string, value: string, enabled_dynamic_attributes: string[]): string {
	if (!enabled_dynamic_attributes.includes(field)) return value;
	const json = et_builder_clean_dynamic_content(value);
	if (/^@ET-DC@([^\n]*?)@$/.test(json)) return value;
	return _resolve_value_from_json(field, json, enabled_dynamic_attributes);
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::_resolve_value_from_json 4.27.6
// Resolve a value from the legacy JSON format of dynamic content (as a migration, before the others).
export function _resolve_value_from_json(field: string, value: string, enabled_dynamic_attributes: string[]): string {
	if (!enabled_dynamic_attributes.includes(field)) return value;
	let json = et_builder_clean_dynamic_content(value);
	// Replace encoded quotes.
	for (const q of ['&#8220;', '&#8221;', '&#8243;', '%22']) json = json.replaceAll(q, '"');
	// Strip <p></p> artifacts from wpautop in before/after settings. Example:
	// {"dynamic":true,"content":"post_title","settings":{"before":"</p>
	// <h1>","after":"</h1>
	// <p>"}}
	// This is a rough solution implemented due to time constraints.
	json = json.replace(/("(?:before|after)":")(?:<\/?p>[\r\n]+)*(?:([^"]*)[\r\n]+<\/?p>)*/gi, (_m, $1: string, $2: string | undefined) => $1 + ($2 ?? ''));
	// Remove line-breaks which break the json strings.
	json = json.replace(/\r|\n/g, '');
	const json_value = et_builder_parse_dynamic_content_json(json);
	if (json_value === null) return value;
	return json_value.serialize();
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::_resolve_value 4.27.6
// Resolve a value, be it static or dynamic to a static one (`serialize`: the Visual Builder's, which keeps it serialized).
// Outside a singular page (and a Blog module's posts) a dynamic value resolves without a post.
export async function _resolve_value(wp: WP, post_id: number, field: string, value: string, enabled_dynamic_attributes: string[], serialize: boolean): Promise<string> {
	if (!enabled_dynamic_attributes.includes(field)) return value;
	const builder_value = et_builder_parse_dynamic_content(value, await current_user_can(wp, 'unfiltered_html'));
	if (serialize) return builder_value.serialize();
	const q = wp.globals.wp_query;
	const is_blog_query = !!(q as { et_pb_blog_query?: boolean } | null)?.et_pb_blog_query;
	if (!is_blog_query && !q?.is_singular) return builder_value.resolve(wp, null);
	return builder_value.resolve(wp, post_id);
}

// @ports wp-content/themes/Divi/includes/builder/class-et-builder-element.php ET_Builder_Element::process_dynamic_attrs 4.27.6
// Resolves the values for dynamic attributes (`serialize`: in the Visual Builder).
export async function process_dynamic_attrs(wp: WP, original_attrs: ShortcodeAtts, serialize = false): Promise<ShortcodeAtts> {
	const enabled_dynamic_attributes = _get_enabled_dynamic_attributes(original_attrs);
	const attrs: ShortcodeAtts = new Map();
	for (const [key, value] of original_attrs) attrs.set(key, await _resolve_value(wp, get_the_ID(wp), key, value, enabled_dynamic_attributes, serialize));
	return attrs;
}

// What _render does with dynamic content before the props are set: the legacy JSON values re-encoded (the element keeps these,
// $this->attrs_unprocessed), then every value resolved. A dynamic background image makes Divi print every module style inline
// (ET_Builder_Element::$forced_inline_styles, in ET_Builder_Module_Helper_Background): not ported yet.
export async function resolve_dynamic_attrs(wp: WP, attrs: ShortcodeAtts, serialize = false): Promise<{ enabled_dynamic_attributes: string[]; attrs_unprocessed: ShortcodeAtts; attrs: ShortcodeAtts }> {
	const enabled_dynamic_attributes = _get_enabled_dynamic_attributes(attrs);
	const attrs_unprocessed = _encode_legacy_dynamic_content(attrs, enabled_dynamic_attributes);
	if (!serialize) {
		for (const [name, value] of attrs_unprocessed) {
			if (/(^|_)(background|bg)_image($|_|__)/.test(name) && _is_dynamic_value(name, value, enabled_dynamic_attributes)) {
				throw new Error(`BINA's dynamic background image (${name}: Divi's forced inline styles) is not ported yet.`);
			}
		}
	}
	return { enabled_dynamic_attributes, attrs_unprocessed, attrs: await process_dynamic_attrs(wp, attrs_unprocessed, serialize) };
}

// ---- Fields ----

// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_is_post_type_public 4.27.6
// (the page post type is not publicly_queryable but is treated as such)
const et_builder_is_post_type_public = async (wp: WP, post_type: string) => post_type === 'page' || (await post_type_publicly_queryable(wp, post_type));

const public_post_types_cache = new WeakMap<WP, { name: string; label: string }[]>();
// @ports wp-content/themes/Divi/includes/builder/core.php et_builder_get_public_post_types 4.27.6
// (get_post_types(): WordPress's post, page and attachment, its other types being private, then the theme's; each type's name
// and singular label, the attachment's "Media")
export async function et_builder_get_public_post_types(wp: WP): Promise<{ name: string; label: string }[]> {
	if (!public_post_types_cache.has(wp)) {
		const blocklist = ['et_pb_layout', ET_THEME_BUILDER_TEMPLATE_POST_TYPE, ...et_theme_builder_get_layout_post_types()];
		const post_types: { name: string; label: string }[] = [];
		for (const name of ['post', 'page', 'attachment', ...theme_post_types(wp).map(t => t.name)]) {
			if (blocklist.includes(name) || !(await et_builder_is_post_type_public(wp, name))) continue;
			post_types.push({ name, label: get_post_type_object(wp, name)?.labels.singular_name ?? (name === 'attachment' ? 'Media' : name) });
		}
		public_post_types_cache.set(wp, post_types);
	}
	return apply_filters(wp, 'et_builder_get_public_post_types', public_post_types_cache.get(wp)!);
}

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-content.php et_builder_get_taxonomy_types 4.27.6
// The public taxonomies (with a UI) of a post type: name => label.
export function et_builder_get_taxonomy_types(wp: WP, post_type: string): Record<string, string> {
	const list: Record<string, string> = {};
	for (const name of get_object_taxonomies(wp, post_type)) {
		const taxonomy = get_taxonomy(wp, name);
		if (taxonomy && taxonomy.public && taxonomy.show_ui) list[taxonomy.name] = taxonomy.labels.name;
	}
	return list;
}

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-content.php et_builder_get_dynamic_content_custom_field_label 4.27.6
export const et_builder_get_dynamic_content_custom_field_label = (key: string) => php_trim(ucwords(key.replace(/[_-]/g, ' ')));

const built_in_fields_cache = new WeakMap<WP, Fields>();
// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-content.php et_builder_get_built_in_dynamic_content_fields 4.27.6
// (cached for the request, whichever post asks first, as et_core_cache keeps it; no WooCommerce product fields)
export async function et_builder_get_built_in_dynamic_content_fields(wp: WP, post_id: number | null): Promise<Fields> {
	const cached = built_in_fields_cache.get(wp);
	if (cached) return cached;
	const post_type = (await get_post_type(wp, post_id)) || 'post';
	let post_type_label = get_post_type_object(wp, post_type)?.labels.singular_name ?? '';
	let post_taxonomy_types = et_builder_get_taxonomy_types(wp, post_type);
	let tag_taxonomy_post_type = post_type;
	const fields: Fields = {};
	const before_after_field_types = ['text', 'any'];
	if (et_theme_builder_is_layout_post_type(post_type)) {
		post_type_label = esc_html('Post');
		tag_taxonomy_post_type = 'post';
		for (const public_post_type of await et_builder_get_public_post_types(wp)) {
			post_taxonomy_types = { ...post_taxonomy_types, ...et_builder_get_taxonomy_types(wp, public_post_type.name) };
		}
	}
	let default_category_type = post_type === 'post' ? 'category' : `${post_type}_category`;
	if (!(default_category_type in post_taxonomy_types)) {
		default_category_type = 'category';
		// Use the 1st available taxonomy as the default value.
		if (Object.keys(post_taxonomy_types).length) default_category_type = Object.keys(post_taxonomy_types)[0];
	}
	const date_format_options = {
		default: 'Default', 'M j, Y': esc_html('Aug 6, 1999 (M j, Y)'), 'F d, Y': esc_html('August 06, 1999 (F d, Y)'), 'm/d/Y': esc_html('08/06/1999 (m/d/Y)'),
		'm.d.Y': esc_html('08.06.1999 (m.d.Y)'), 'j M, Y': esc_html('6 Aug, 1999 (j M, Y)'), 'l, M d': esc_html('Tuesday, Aug 06 (l, M d)'), custom: esc_html('Custom'),
	};
	const yes_no = { on: 'Yes', off: 'No' };
	fields.post_title = { label: esc_html(`${post_type_label}/Archive Title`), type: 'text' };
	fields.post_excerpt = {
		label: esc_html(`${post_type_label} Excerpt`), type: 'text',
		fields: { words: { label: esc_html('Number of Words'), type: 'text', default: '' }, read_more_label: { label: esc_html('Read More Text'), type: 'text', default: '' } },
	};
	fields.post_date = {
		label: esc_html(`${post_type_label} Publish Date`), type: 'text',
		fields: {
			date_format: { label: esc_html('Date Format'), type: 'select', options: date_format_options, default: 'default' },
			custom_date_format: { label: esc_html('Custom Date Format'), type: 'text', default: '', show_if: { date_format: 'custom' } },
		},
	};
	fields.post_comment_count = {
		label: esc_html(`${post_type_label} Comment Count`), type: 'text',
		fields: { link_to_comments_page: { label: esc_html('Link to Comments Area'), type: 'yes_no_button', options: yes_no, default: 'on' } },
	};
	if (Object.keys(post_taxonomy_types).length) {
		fields.post_categories = {
			label: esc_html(`${post_type_label} Categories`), type: 'text',
			fields: {
				link_to_term_page: { label: esc_html('Link to Category Index Pages'), type: 'yes_no_button', options: yes_no, default: 'on' },
				separator: { label: esc_html('Categories Separator'), type: 'text', default: ' | ' },
				category_type: { label: esc_html('Category Type'), type: 'select', options: post_taxonomy_types, default: default_category_type },
			},
		};
	}
	// Fill in tag taxonomies.
	if (`${tag_taxonomy_post_type}_tag` in post_taxonomy_types) {
		fields.post_tags = {
			label: esc_html(`${post_type_label} Tags`), type: 'text',
			fields: {
				link_to_term_page: { label: esc_html('Link to Tag Index Pages'), type: 'yes_no_button', options: yes_no, default: 'on' },
				separator: { label: esc_html('Tags Separator'), type: 'text', default: ' | ' },
				category_type: { label: esc_html('Category Type'), type: 'select', options: post_taxonomy_types, default: `${tag_taxonomy_post_type}_tag` },
			},
		};
	}
	fields.post_link = {
		label: esc_html(`${post_type_label} Link`), type: 'text',
		fields: {
			text: { label: esc_html('Link Text'), type: 'select', options: { post_title: esc_html(`${post_type_label} Title`), custom: esc_html('Custom') }, default: 'post_title' },
			custom_text: { label: esc_html('Custom Link Text'), type: 'text', default: '', show_if: { text: 'custom' } },
		},
	};
	fields.post_author = {
		label: esc_html(`${post_type_label} Author`), type: 'text',
		fields: {
			name_format: {
				label: esc_html('Name Format'), type: 'select', default: 'display_name',
				options: {
					display_name: esc_html('Public Display Name'), first_last_name: esc_html('First & Last Name'), last_first_name: esc_html('Last, First Name'),
					first_name: esc_html('First Name'), last_name: esc_html('Last Name'), nickname: esc_html('Nickname'), username: esc_html('Username'),
				},
			},
			link: { label: esc_html('Link Name'), type: 'yes_no_button', options: yes_no, default: 'off' },
			link_destination: {
				label: esc_html('Link Destination'), type: 'select', options: { author_archive: esc_html('Author Archive Page'), author_website: esc_html('Author Website') },
				default: 'author_archive', show_if: { link: 'on' },
			},
		},
	};
	fields.post_author_bio = { label: esc_html('Author Bio'), type: 'text' };
	const { et_builder_tb_enabled } = await import('../frontend-builder/init'); // (loaded late: it loads after this file)
	if (await et_builder_tb_enabled(wp)) fields.term_description = { label: esc_html('Category Description'), type: 'text' };
	fields.site_title = { label: esc_html('Site Title'), type: 'text' };
	fields.site_tagline = { label: esc_html('Site Tagline'), type: 'text' };
	fields.current_date = {
		label: esc_html('Current Date'), type: 'text',
		fields: {
			date_format: { label: esc_html('Date Format'), type: 'select', options: date_format_options, default: 'default' },
			custom_date_format: { label: esc_html('Custom Date Format'), type: 'text', default: '', show_if: { date_format: 'custom' } },
		},
	};
	fields.post_link_url = { label: esc_html(`Current ${post_type_label} Link`), type: 'url' };
	fields.post_author_url = { label: esc_html('Author Page Link'), type: 'url' };
	fields.home_url = { label: esc_html('Homepage Link'), type: 'url' };
	// Fill in post type URL options.
	for (const public_post_type of await et_builder_get_public_post_types(wp)) {
		fields[`post_link_url_${public_post_type.name}`] = {
			label: esc_html(`${public_post_type.label} Link`), type: 'url',
			fields: { post_id: { label: public_post_type.label, type: 'select_post', post_type: public_post_type.name, default: '' } },
		};
	}
	fields.post_featured_image = { label: esc_html('Featured Image'), type: 'image' };
	fields.post_author_profile_picture = { label: esc_html('Author Profile Picture'), type: 'image' };
	fields.site_logo = { label: esc_html('Site Logo'), type: 'image' };
	fields.post_meta_key = { label: esc_html('Manual Custom Field Name'), type: 'any', group: esc_html('Custom Fields'), fields: { meta_key: { label: esc_html('Field Name'), type: 'text' } } };
	if (await current_user_can(wp, 'unfiltered_html')) {
		fields.post_meta_key.fields!.enable_html = { label: esc_html('Enable raw HTML'), type: 'yes_no_button', options: yes_no, default: 'off', show_on: 'text' };
	}
	// (Product dynamic fields on the Product post type: no WooCommerce here.)
	// Fill in boilerplate.
	for (const [key, field] of Object.entries(fields)) {
		field.custom = false;
		field.group = field.group ?? 'Default';
		if (before_after_field_types.includes(field.type)) {
			fields[key].fields = { before: { label: 'Before', type: 'text', default: '' }, after: { label: 'After', type: 'text', default: '' }, ...(field.fields ?? {}) };
		}
	}
	built_in_fields_cache.set(wp, fields);
	return fields;
}

const meta_keys_cache = new WeakMap<WP, Map<number, string[]>>();
// get_post_meta( $post_id ): the post's meta keys (read once per request); none without a post ID.
async function post_meta_keys(wp: WP, post_id: number | null): Promise<string[]> {
	if (!post_id) return [];
	let cache = meta_keys_cache.get(wp);
	if (!cache) meta_keys_cache.set(wp, cache = new Map());
	if (!cache.has(post_id)) {
		const { results } = await wp.db.prepare('SELECT meta_key FROM wp_postmeta WHERE post_id = ? ORDER BY meta_id').bind(post_id).all<{ meta_key: string }>();
		cache.set(post_id, [...new Set(results.map(r => r.meta_key))]);
	}
	return cache.get(post_id)!;
}

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-content.php et_builder_get_custom_dynamic_content_fields 4.27.6
// (a Theme Builder layout's most used and used meta keys, for the Visual Builder, are not ported)
export async function et_builder_get_custom_dynamic_content_fields(wp: WP, post_id: number | null): Promise<Fields> {
	const raw_custom_fields = await post_meta_keys(wp, post_id);
	const custom_fields: Fields = {};
	// Post meta prefixed with `_` is considered hidden from dynamic content options by default.
	const display_hidden_meta_keys = await apply_filters<string[]>(wp, 'et_builder_dynamic_content_display_hidden_meta_keys', [], post_id);
	// Custom dynamic fields to be displayed on the TB.
	if (et_theme_builder_is_layout_post_type(await get_post_type(wp, post_id))) throw new Error("BINA's custom fields of a Theme Builder layout's dynamic content (the most used meta keys) are not ported yet.");
	const unfiltered_html = await current_user_can(wp, 'unfiltered_html');
	for (const key of raw_custom_fields) {
		// Ignore hidden meta keys.
		if (key.startsWith('_') && !display_hidden_meta_keys.includes(key)) continue;
		// Ignore ET meta keys as they are not suitable for dynamic content use.
		if (key.startsWith('et_')) continue;
		const label = await apply_filters(wp, 'et_builder_dynamic_content_custom_field_label', et_builder_get_dynamic_content_custom_field_label(key), key);
		const field: Field = {
			label, type: 'any',
			fields: { before: { label: 'Before', type: 'text', default: '', show_on: 'text' }, after: { label: 'After', type: 'text', default: '', show_on: 'text' } },
			meta_key: key, custom: true, group: 'Custom Fields',
		};
		if (unfiltered_html) field.fields!.enable_html = { label: esc_html('Enable raw HTML'), type: 'yes_no_button', options: { on: 'Yes', off: 'No' }, default: 'off', show_on: 'text' };
		custom_fields[`custom_meta_${key}`] = field;
	}
	return apply_filters(wp, 'et_builder_custom_dynamic_content_fields', custom_fields, post_id, Object.fromEntries(raw_custom_fields.map(k => [k, []])));
}

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-content.php et_builder_get_dynamic_content_fields 4.27.6
// (not sorted: et_builder_sort_dynamic_content_fields orders them for the Visual Builder's list only)
export async function et_builder_get_dynamic_content_fields(wp: WP, post_id: number | null, context: string): Promise<Fields> {
	const fields = await et_builder_get_built_in_dynamic_content_fields(wp, post_id);
	let custom_fields: Fields = {};
	if (context === 'display' || (await et_pb_is_allowed(wp, 'read_dynamic_content_custom_fields'))) custom_fields = await et_builder_get_custom_dynamic_content_fields(wp, post_id);
	const all: Fields = {};
	for (const [id, field] of Object.entries({ ...fields, ...custom_fields })) all[id] = { ...field, id };
	return all;
}

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-content.php et_builder_get_dynamic_attribute_field_default 4.27.6
// Get default value for a dynamic content field's setting ("$field.fields.$setting.default", '' when not set).
export async function et_builder_get_dynamic_attribute_field_default(wp: WP, post_id: number | null, field: string, setting: string): Promise<string> {
	const fields = await et_builder_get_dynamic_content_fields(wp, post_id, 'edit');
	let node: unknown = fields;
	for (const key of `${field}.fields.${setting}.default`.split('.')) {
		if (!node || typeof node !== 'object' || (node as Record<string, unknown>)[key] === undefined || (node as Record<string, unknown>)[key] === null) return '';
		node = (node as Record<string, unknown>)[key];
	}
	return String(node);
}

// ---- Resolving ----

// @ports wp-content/themes/Divi/includes/builder/core.php et_maybe_enable_embed_shortcode 4.27.6
// Maybe enable [embed] shortcode at the content (WP_Embed::run_shortcode, as the_content does before wpautop).
export async function et_maybe_enable_embed_shortcode(wp: WP, content: string, is_content: boolean): Promise<string> {
	if (is_content && has_shortcode(wp, content, 'embed')) content = await run_shortcode(wp, content);
	return content;
}

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-content.php et_builder_resolve_dynamic_content 4.27.6
// Resolve dynamic content to a simple value (`is_content`: the module's main content, through the builder's ajax).
export async function et_builder_resolve_dynamic_content(wp: WP, name: string, settings: Settings, post_id: number | null, context: string, overrides: Record<string, string> = {}, is_content = false): Promise<string> {
	// Generic filter for content resolution based on a given field and post.
	let content = await apply_filters(wp, 'et_builder_resolve_dynamic_content', '', name, settings, post_id, context, overrides);
	// Field-specific filter for content resolution based on a given field and post.
	content = await apply_filters(wp, `et_builder_resolve_dynamic_content_${name}`, content, settings, post_id, context, overrides);
	content = await et_maybe_enable_embed_shortcode(wp, content, is_content);
	return is_content ? do_shortcode(wp, content) : content;
}

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-content.php et_builder_wrap_dynamic_content 4.27.6
// Wrap a dynamic content value with its before/after settings values (sanitized when the post's author, or the Theme Builder
// layout's, cannot post unfiltered HTML: that wp_kses() allowlist is not ported, so markup there throws).
export async function et_builder_wrap_dynamic_content(wp: WP, post_id: number | null, name: string, value: string, settings: Settings): Promise<string> {
	const def = et_builder_get_dynamic_attribute_field_default;
	const before = array_get(settings, 'before', await def(wp, post_id, name, 'before'));
	const after = array_get(settings, 'after', await def(wp, post_id, name, 'after'));
	const tb_post_id = get_theme_builder_layout_id(wp);
	const cap_post_id = tb_post_id ? tb_post_id : post_id;
	const cap_post = await get_post_or_global(wp, cap_post_id); // get_post_field( 'post_author', $cap_post_id )
	const user = cap_post && Number(cap_post.post_author) ? await get_user_by(wp.db, 'id', Number(cap_post.post_author)) : null;
	if (!(await user_can(wp, user, 'unfiltered_html'))) {
		// wp_kses( $before | $after, wp_kses_allowed_html( '' ) + h1-h6, ol, ul, li, span, p )
		if (/[<>&\\\x00-\x08\x0B\x0C\x0E-\x1F]/.test(before + after)) throw new Error(`BINA's dynamic content (${name}) with a before or after text sanitized for an author who cannot post unfiltered HTML is not ported yet.`);
	}
	return before + value + after;
}

// @ports wp-content/themes/Divi/includes/builder/feature/post-content.php et_builder_list_terms 4.27.6
export async function et_builder_list_terms(wp: WP, terms: Term[], link = true, separator = ' | '): Promise<string> {
	const output: string[] = [];
	for (const term of terms) {
		let label = esc_html(term.name);
		if (link) label = `<a href="${esc_url(await get_term_link(wp, term))}">${label}</a>`;
		output.push(label);
	}
	return output.join(esc_html(separator));
}

// @ports wp-content/themes/Divi/includes/builder/feature/post-content.php et_builder_get_current_title 4.27.6
// Get the title for the current page be it a post, a tax archive, search etc. (a post type archive's title is not ported)
export async function et_builder_get_current_title(wp: WP, post_id: number | null = 0): Promise<string> {
	const { get_the_title, apply_the_title } = await import('../../../../../../wp-includes/post-template'); // (it adds WordPress's callbacks)
	const q = wp.globals.wp_query;
	if (post_id === 0) post_id = get_main_post(wp)?.ID ?? 0; // get_the_ID(): the global post's
	post_id = Math.trunc(Number(post_id)) || 0;
	if (!is_theme_builder_layout(wp) || q?.is_singular) {
		const post = await get_post_or_global(wp, post_id);
		return post ? get_the_title(post, wp) : apply_the_title('');
	}
	if (q?.is_front_page) return 'Home';
	if (q?.is_home) return 'Blog';
	if (q?.is_404) return 'No Results Found';
	if (q?.is_search) return `Results for "${get_search_query(q)}"`;
	if (q?.is_author) {
		// get_the_author(): $authordata, the queried author (WP::register_globals; the main post's author when it has posts).
		const author = await get_queried_object(wp, q) as WP_User | null;
		return apply_filters(wp, 'the_author', author ? author.display_name : '');
	}
	if (q?.is_post_type_archive) throw new Error("BINA's dynamic post title on a post type archive (post_type_archive_title) is not ported yet.");
	if (q?.is_category || q?.is_tag || q?.is_tax) {
		// single_term_title( '', false ): the term's name (single_cat_title, single_tag_title: wptexturize and strip_tags).
		const term = await get_queried_object(wp, q) as Term | null;
		if (!term) return '';
		const term_name = q.is_tax ? term.name : wptexturize(term.name).replace(/<[^>]*>/g, '');
		return term_name;
	}
	return q ? get_the_archive_title(wp, q) : '';
}

// The author's fields (WP_User::__get(): a field that is not a column of wp_users is the user's meta; user_url is a column).
async function author_field(wp: WP, author: WP_User, key: 'first_name' | 'last_name' | 'nickname' | 'description' | 'user_url'): Promise<string> {
	if (key === 'user_url') return (await wp.db.prepare('SELECT user_url FROM wp_users WHERE ID = ?').bind(author.ID).first<{ user_url: string }>())?.user_url ?? '';
	return String(await get_user_meta(wp.db, author.ID, key) ?? '');
}

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-content.php et_builder_filter_resolve_default_dynamic_content 4.27.6
// Resolve built-in dynamic content fields (WooCommerce's product fields throw: no WooCommerce here).
export async function et_builder_filter_resolve_default_dynamic_content(wp: WP, content: string, name: string, settings: Settings, post_id: number | null, _context: string, overrides: Record<string, string>): Promise<string> {
	const q = wp.globals.wp_query;
	const def = et_builder_get_dynamic_attribute_field_default;
	const post = Number.isInteger(post_id) && post_id !== 0 ? await get_post(wp, post_id!) : null;
	let author: WP_User | null = null;
	let wrapped = false;
	if (post) author = await get_user_by(wp.db, 'id', Number(post.post_author)); // get_userdata()
	else if (q?.is_author) author = await get_queried_object(wp, q) as WP_User | null;
	const is_blog_query = !!(q as { et_pb_blog_query?: boolean } | null)?.et_pb_blog_query;
	const is_term_archive = !!(q && (q.is_category || q.is_tag || q.is_tax));
	const queried_object_id = async () => (q ? ((await get_queried_object(wp, q)) ? q.queried_object_id : 0) : 0);
	const { get_the_title, get_the_excerpt, wp_trim_words } = await import('../../../../../../wp-includes/post-template'); // (it adds WordPress's callbacks)
	const { wp_get_attachment_image_url } = await import('../../../../../../wp-includes/media');
	const { get_the_post_thumbnail_url, get_post_thumbnail_id } = await import('../../../../../../wp-includes/post-thumbnail-template');
	const title_of = async (id: number) => { const p = await get_post(wp, id); return p ? get_the_title(p, wp) : ''; };
	switch (name) {
		case 'product_title': // Intentional fallthrough.
		case 'post_title':
			content = name in overrides ? overrides[name] : await et_builder_get_current_title(wp, post_id);
			break;
		case 'post_excerpt': {
			if (!post) break;
			const words = Math.trunc(Number.parseInt(array_get(settings, 'words', await def(wp, post_id, name, 'words')), 10)) || 0;
			const read_more = array_get(settings, 'read_more_label', await def(wp, post_id, name, 'read_more_label'));
			content = name in overrides ? overrides[name] : await get_the_excerpt(wp, post);
			if (words > 0) content = wp_trim_words(content, words);
			if (!php_empty(read_more)) content += ` <a href="${esc_url(get_permalink(wp, post))}">${esc_html(read_more)}</a>`;
			break;
		}
		case 'post_date': {
			if (!post) break;
			let format = array_get(settings, 'date_format', await def(wp, post_id, name, 'date_format'));
			const custom_format = array_get(settings, 'custom_date_format', await def(wp, post_id, name, 'custom_date_format'));
			if (format === 'default') format = '';
			if (format === 'custom') format = custom_format;
			content = esc_html(get_the_date(wp, format, post));
			break;
		}
		case 'post_comment_count': {
			if (!post) break;
			const link = array_get(settings, 'link_to_comments_page', await def(wp, post_id, name, 'link_to_comments_page')) === 'on';
			content = esc_html(String(await get_comments_number(wp, post)));
			if (link) {
				content = `<a href="${esc_url(await get_comments_link(wp, post))}">${await et_builder_wrap_dynamic_content(wp, post_id, name, content, settings)}</a>`;
				wrapped = true;
			}
			break;
		}
		case 'post_categories': // Intentional fallthrough.
		case 'post_tags': {
			if (!post) break;
			const overrides_map: Record<string, string> = { category: 'post_categories', post_tag: 'post_tags' };
			const post_taxonomies = et_builder_get_taxonomy_types(wp, post.post_type);
			let taxonomy = array_get(settings, 'category_type', '');
			// TB layouts were storing an invalid taxonomy in <= 4.0.3 so we have to correct it:.
			if (['et_header_layout_category', 'et_body_layout_category', 'et_footer_layout_category'].includes(taxonomy)) taxonomy = await def(wp, post_id, name, 'category_type');
			if (!(taxonomy in post_taxonomies)) break;
			const link = array_get(settings, 'link_to_term_page', await def(wp, post_id, name, 'link_to_category_page')) === 'on';
			let separator = array_get(settings, 'separator', await def(wp, post_id, name, 'separator'));
			separator = !php_empty(separator) ? separator : await def(wp, post_id, name, 'separator');
			const ids_key = overrides_map[taxonomy] ?? '';
			const ids = ids_key in overrides ? overrides[ids_key].split(',').map(id => Math.trunc(Number.parseInt(id, 10)) || 0).filter(Boolean) : [];
			const terms = ids.length ? await get_terms_query(wp, { taxonomy, include: ids, orderby: 'name' }) : (await get_the_terms(wp, [post.ID], taxonomy)).get(post.ID) ?? [];
			content = await et_builder_list_terms(wp, terms, link, separator);
			break;
		}
		case 'post_link': {
			if (!post) break;
			const text = array_get(settings, 'text', await def(wp, post_id, name, 'text'));
			const custom_text = array_get(settings, 'custom_text', await def(wp, post_id, name, 'custom_text'));
			const label = text === 'custom' ? custom_text : get_the_title(post, wp);
			content = `<a href="${esc_url(get_permalink(wp, post))}">${esc_html(label)}</a>`;
			break;
		}
		case 'post_author': {
			const name_format = array_get(settings, 'name_format', await def(wp, post_id, name, 'name_format'));
			const link = array_get(settings, 'link', await def(wp, post_id, name, 'link')) === 'on';
			const link_destination = array_get(settings, 'link_destination', await def(wp, post_id, name, 'link_destination'));
			const link_target = link_destination === 'author_archive' ? '_self' : '_blank';
			let label = '';
			let url = '';
			if (!author) { content = ''; break; }
			switch (name_format) {
				case 'display_name': label = author.display_name; break;
				case 'first_last_name': label = `${await author_field(wp, author, 'first_name')} ${await author_field(wp, author, 'last_name')}`; break;
				case 'last_first_name': label = `${await author_field(wp, author, 'last_name')}, ${await author_field(wp, author, 'first_name')}`; break;
				case 'first_name': label = await author_field(wp, author, 'first_name'); break;
				case 'last_name': label = await author_field(wp, author, 'last_name'); break;
				case 'nickname': label = await author_field(wp, author, 'nickname'); break;
				case 'username': label = author.user_login; break;
			}
			switch (link_destination) {
				case 'author_archive': url = get_author_posts_url(wp, author); break;
				case 'author_website': url = await author_field(wp, author, 'user_url'); break;
			}
			content = esc_html(label);
			if (link && url !== '') content = `<a href="${esc_url(url)}" target="${esc_attr(link_target)}">${content}</a>`;
			break;
		}
		case 'post_author_bio':
			if (!author) break;
			content = await author_field(wp, author, 'description');
			break;
		case 'term_description': {
			const { term_description } = await import('../../../../../../wp-includes/category-template');
			content = await term_description(wp);
			break;
		}
		case 'site_title':
			content = esc_html(String(await get_option(wp, 'blogname', ''))); // get_bloginfo( 'name' )
			break;
		case 'site_tagline':
			content = esc_html(String(await get_option(wp, 'blogdescription', ''))); // get_bloginfo( 'description' )
			break;
		case 'current_date': {
			let format = array_get(settings, 'date_format', await def(wp, post_id, name, 'date_format'));
			const custom_format = array_get(settings, 'custom_date_format', await def(wp, post_id, name, 'custom_date_format'));
			if (format === 'default') format = String(await get_option(wp, 'date_format', ''));
			if (format === 'custom') format = custom_format;
			content = esc_html(mysql2date(format, current_time_mysql(Number(await get_option(wp, 'gmt_offset', 0)) || 0))); // date_i18n( $format )
			break;
		}
		case 'post_link_url':
			if (!post) break;
			content = esc_url(get_permalink(wp, post));
			break;
		case 'post_author_url':
			if (!author) break;
			content = esc_url(get_author_posts_url(wp, author));
			break;
		case 'home_url':
			content = esc_url(home_url(wp, '/'));
			break;
		case 'any_post_link_url': {
			const selected_post = await get_post_or_global(wp, Math.trunc(Number.parseInt(array_get(settings, 'post_id', await def(wp, post_id, name, 'post_id')), 10)) || 0);
			content = selected_post ? esc_url(get_permalink(wp, selected_post)) : '';
			break;
		}
		case 'product_reviews_tab':
			content = '#product_reviews_tab';
			break;
		case 'post_featured_image': {
			if (name in overrides) {
				content = String(await wp_get_attachment_image_url(wp, Math.trunc(Number.parseInt(overrides[name], 10)) || 0, 'full') || '');
				break;
			}
			if (!is_blog_query && is_term_archive) {
				const attachment_id = Math.trunc(Number.parseInt(String(await get_term_meta(wp, await queried_object_id(), 'thumbnail_id')), 10)) || 0;
				const url = await wp_get_attachment_image_url(wp, attachment_id, 'full');
				content = url ? esc_url(url) : '';
				break;
			}
			if (post) {
				const url = await get_the_post_thumbnail_url(wp, post.ID, 'full');
				content = url ? esc_url(url) : '';
			}
			break;
		}
		case 'post_featured_image_alt_text':
		case 'post_featured_image_title_text': {
			// The image's alt text (its meta), or its title.
			const text_of = async (id: number) => (name === 'post_featured_image_alt_text' ? (id ? String(await get_post_meta(wp, id, '_wp_attachment_image_alt')) : '') : id ? await title_of(id) : '');
			if (name in overrides) {
				const text = await text_of(Math.trunc(Number.parseInt(overrides[name], 10)) || 0);
				content = text ? esc_attr(text) : '';
				break;
			}
			if (!is_blog_query && is_term_archive) {
				const text = await text_of(Math.trunc(Number.parseInt(String(await get_term_meta(wp, await queried_object_id(), 'thumbnail_id')), 10)) || 0);
				content = text ? esc_attr(text) : '';
				break;
			}
			if (post) {
				// get_post_thumbnail_id(): the global post's (the main post, while a module renders).
				const main = get_main_post(wp);
				const text = await text_of(main ? await get_post_thumbnail_id(wp, main.ID) : 0);
				content = text ? esc_attr(text) : '';
			}
			break;
		}
		case 'post_author_profile_picture':
			if (!author) break;
			content = await get_avatar_url(wp, author.user_email, 96);
			break;
		case 'site_logo': {
			const logo = await et_get_option(wp, 'divi_logo');
			content = '';
			if (!php_empty(logo)) content = esc_url(String(logo));
			break;
		}
		case 'product_breadcrumb':
		case 'product_price':
		case 'product_description':
		case 'product_short_description':
		case 'product_reviews_count':
		case 'product_sku':
		case 'product_reviews':
		case 'product_additional_information':
			if (!post) break;
			throw new Error(`BINA's WooCommerce dynamic content (${name}) is not ported yet.`);
		case 'post_meta_key': {
			const meta_key = array_get(settings, 'meta_key', '');
			const value = post_id ? await get_post_meta(wp, post_id, meta_key) : false;
			const is_fe = (await et_builder_get_current_builder_type(wp)) === 'fe' && !is_et_theme_builder_template_preview(wp);
			if ((is_fe && php_empty(value)) || php_empty(meta_key)) { content = ''; break; }
			if (php_empty(value)) content = et_builder_get_dynamic_content_custom_field_label(meta_key);
			else {
				if (typeof value === 'object') throw new Error(`BINA's dynamic content of a custom field that is not a string (${meta_key}) is not ported yet.`);
				content = String(value);
				if (array_get(settings, 'enable_html', '') !== 'on') content = esc_html(content);
			}
			break;
		}
	}
	// Handle in post type URL options.
	for (const public_post_type of await et_builder_get_public_post_types(wp)) {
		if (`post_link_url_${public_post_type.name}` !== name) continue;
		const selected_post = await get_post_or_global(wp, Math.trunc(Number.parseInt(array_get(settings, 'post_id', await def(wp, post_id, name, 'post_id')), 10)) || 0);
		content = selected_post ? esc_url(get_permalink(wp, selected_post)) : '';
		break;
	}
	// (Non plain text woo data is wrapped for styling inheritance: no WooCommerce here.)
	if (!wrapped) {
		content = await et_builder_wrap_dynamic_content(wp, post_id, name, content, settings);
		wrapped = true;
	}
	return content;
}
add_filter('et_builder_resolve_dynamic_content', 'et_builder_filter_resolve_default_dynamic_content', et_builder_filter_resolve_default_dynamic_content, 10, THEME);

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-content.php et_builder_filter_resolve_custom_field_dynamic_content 4.27.6
// Resolve custom field dynamic content fields (custom_meta_<key>: a meta key the post has).
export async function et_builder_filter_resolve_custom_field_dynamic_content(wp: WP, content: string, name: string, settings: Settings, post_id: number | null, context: string, _overrides: Record<string, string>): Promise<string> {
	const post = await get_post_or_global(wp, post_id);
	const fields = await et_builder_get_dynamic_content_fields(wp, post_id, context);
	if (php_empty(fields[name]?.meta_key)) return content;
	if (context === 'edit' && !(await et_pb_is_allowed(wp, 'read_dynamic_content_custom_fields'))) {
		if (fields[name].type === 'text') return esc_html("You don't have sufficient permissions to access this content.");
		return '';
	}
	const enable_html = array_get(settings, 'enable_html', await et_builder_get_dynamic_attribute_field_default(wp, post_id, name, 'enable_html'));
	let value: PhpValue = content;
	if (post) value = post_id ? await get_post_meta(wp, post_id, fields[name].meta_key!) : false;
	// Provide a hook for third party compatibility purposes of formatting meta values.
	value = await apply_filters(wp, 'et_builder_dynamic_content_meta_value', value, fields[name].meta_key, post_id);
	// Sanitize HTML contents.
	if (value !== null && typeof value === 'object') throw new Error(`BINA's dynamic content of a custom field that is not a string (${fields[name].meta_key}) is not ported yet.`);
	content = wp_kses_post(value === false || value === null ? '' : value === true ? '1' : String(value));
	if (enable_html !== 'on') content = esc_html(content);
	return et_builder_wrap_dynamic_content(wp, post_id, name, content, settings);
}
add_filter('et_builder_resolve_dynamic_content', 'et_builder_filter_resolve_custom_field_dynamic_content', et_builder_filter_resolve_custom_field_dynamic_content, 10, THEME);

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/dynamic-content.php et_theme_builder_filter_resolve_default_dynamic_content 4.27.6
// Placeholder content for a Theme Builder layout shown on its own (or a template preview): not ported yet.
export async function et_theme_builder_filter_resolve_default_dynamic_content(wp: WP, content: string, name: string, _settings: Settings, post_id: number | null): Promise<string> {
	const post_type = await get_post_type(wp, post_id);
	if (!et_theme_builder_is_layout_post_type(post_type) && !is_et_theme_builder_template_preview(wp)) return content;
	throw new Error(`BINA's Theme Builder placeholders for dynamic content (${name}) are not ported yet.`);
}
add_filter('et_builder_resolve_dynamic_content', 'et_theme_builder_filter_resolve_default_dynamic_content', et_theme_builder_filter_resolve_default_dynamic_content, 11, THEME);

// @ports wp-content/themes/Divi/includes/builder/frontend-builder/theme-builder/local-library.php is_et_theme_builder_template_preview 4.27.6
export function is_et_theme_builder_template_preview(wp: WP): boolean {
	const preview = wp.globals.wp_query?.query_vars.et_pb_preview ?? wp.url.searchParams.get('et_pb_preview');
	return preview === 'true' && wp.url.searchParams.has('et_pb_preview_nonce') && wp.url.searchParams.has('item_id');
}

// @ports wp-content/themes/Divi/includes/builder/feature/window.php et_builder_get_current_builder_type 4.27.6 (no Layout Block
// previews)
async function et_builder_get_current_builder_type(wp: WP): Promise<'fe' | 'tb' | 'bfb' | 'vb'> {
	const { et_builder_tb_enabled, et_core_is_fb_enabled } = await import('../frontend-builder/init'); // (loaded late: it loads after this file)
	if (await et_builder_tb_enabled(wp)) return 'tb';
	if (await et_builder_bfb_enabled(wp)) return 'bfb';
	if (await et_core_is_fb_enabled(wp)) return 'vb';
	return 'fe';
}

// @ports wp-content/themes/Divi/includes/builder/feature/dynamic-content.php et_builder_filter_resolve_dynamic_post_content_field 4.27.6
// Resolve a dynamic group post content field for the builder (et_builder_ajax_resolve_post_content).
add_filter('et_builder_resolve_dynamic_post_content_field', 'et_builder_filter_resolve_dynamic_post_content_field',
	(wp: WP, field: string, settings: Settings, post_id: number, overrides: Record<string, string> = {}, is_content = false) => et_builder_resolve_dynamic_content(wp, field, settings, post_id, 'edit', overrides, is_content), 10, THEME);
