// ← wp-includes/blocks/navigation.php, class-wp-navigation-fallback.php
// The Navigation block: its menu (a wp_navigation post, or the fallback: the newest one, created with
// a Page List the first time), the responsive overlay with its open/close buttons and the
// Interactivity API directives the navigation script uses.
import type { WP } from '../../wp-settings';
import { esc_attr } from '../../html';
import { parse_blocks, type BlockAttrs, type ParsedBlock } from '../class-wp-block-parser';
import { WP_Block } from '../class-wp-block';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';
import type { Post } from '../class-wp-query';
import { wp_enqueue_script_module } from '../class-wp-scripts';
import { get_block_template } from '../block-template-utils';
import { current_time_mysql, wp_json_encode } from '../functions';
import { WP_HTML_Tag_Processor } from '../html-api/class-wp-html-tag-processor';
import { safecss_filter_attr } from '../kses';
import { get_post } from '../post';
import { get_pages } from './page-list';

type Colors = { css_classes: string[]; inline_styles: string; overlay_css_classes: string[]; overlay_inline_styles: string };
// Per request: WP_Navigation_Block_Renderer's static $has_submenus and $seen_menu_names.
const state = new WeakMap<WP, { has_submenus: boolean; seen: Map<string, number> }>();
const st = (wp: WP) => state.get(wp) ?? state.set(wp, { has_submenus: false, seen: new Map() }).get(wp)!;
const NEEDS_LIST_ITEM = ['core/site-title', 'core/site-logo', 'core/social-links'];

// @ports wp-includes/blocks/navigation.php block_core_navigation_get_submenu_visibility 7.2
const submenu_visibility = (a: BlockAttrs) => (a.openSubmenusOnClick !== undefined && a.openSubmenusOnClick !== null ? (a.openSubmenusOnClick ? 'click' : 'hover') : a.submenuVisibility ?? 'hover');

// @ports wp-includes/interactivity-api/interactivity-api.php wp_interactivity_data_wp_context 7.2
const wp_interactivity_data_wp_context = (context: Record<string, unknown>) =>
	`data-wp-context='${Object.keys(context).length ? wp_json_encode(context, { hex_tag: true, hex_apos: true, hex_quot: true, hex_amp: true }) : '{}'}'`;

// @ports wp-includes/blocks/navigation.php WP_Navigation_Block_Renderer::is_responsive 7.2
const is_responsive = (a: BlockAttrs) => (a.overlayMenu !== undefined && a.overlayMenu !== 'never') || !!a.isResponsive;

// @ports wp-includes/blocks/navigation.php WP_Navigation_Block_Renderer::has_submenus 7.2
async function has_submenus(wp: WP, inner: WP_Block[]): Promise<boolean> {
	const s = st(wp);
	if (s.has_submenus) return true;
	for (const b of inner) {
		if (b.name === 'core/page-list' && (await get_pages(wp)).some(p => p.post_parent)) s.has_submenus = true;
		if (b.name === 'core/navigation-submenu') { s.has_submenus = true; break; }
	}
	return s.has_submenus;
}

// @ports wp-includes/blocks/navigation.php WP_Navigation_Block_Renderer::is_interactive 7.2
async function is_interactive(wp: WP, a: BlockAttrs, inner: WP_Block[]): Promise<boolean> {
	const subs = await has_submenus(wp, inner);
	return (subs && (submenu_visibility(a) === 'click' || !!a.showSubmenuIcon)) || is_responsive(a);
}

// @ports wp-includes/blocks/navigation.php block_core_navigation_build_css_colors 7.2
function build_css_colors(a: BlockAttrs): Colors {
	const c: Colors = { css_classes: [], inline_styles: '', overlay_css_classes: [], overlay_inline_styles: '' };
	const pick = (named: string, custom: string, classes: string[], suffix: string, prop: string, inline: 'inline_styles' | 'overlay_inline_styles', marker: string) => {
		if (custom in a || named in a) classes.push(marker);
		if (named in a) classes.push(`has-${a[named]}-${suffix}`);
		else if (custom in a) c[inline] += `${prop}: ${a[custom]};`;
	};
	pick('textColor', 'customTextColor', c.css_classes, 'color', 'color', 'inline_styles', 'has-text-color');
	pick('backgroundColor', 'customBackgroundColor', c.css_classes, 'background-color', 'background-color', 'inline_styles', 'has-background');
	pick('overlayTextColor', 'customOverlayTextColor', c.overlay_css_classes, 'color', 'color', 'overlay_inline_styles', 'has-text-color');
	pick('overlayBackgroundColor', 'customOverlayBackgroundColor', c.overlay_css_classes, 'background-color', 'background-color', 'overlay_inline_styles', 'has-background');
	return c;
}

// @ports wp-includes/blocks/navigation.php block_core_navigation_build_css_font_sizes 7.2
function build_css_font_sizes(a: BlockAttrs) {
	if ('fontSize' in a) return { css_classes: [`has-${a.fontSize}-font-size`], inline_styles: '' };
	if ('customFontSize' in a) return { css_classes: [] as string[], inline_styles: `font-size: ${a.customFontSize}px;` };
	return { css_classes: [] as string[], inline_styles: '' };
}

// @ports wp-includes/blocks/navigation.php WP_Navigation_Block_Renderer::get_layout_class 7.2
function get_layout_class(a: BlockAttrs): string {
	const map: Record<string, string> = { left: 'items-justified-left', right: 'items-justified-right', center: 'items-justified-center', 'space-between': 'items-justified-space-between' };
	let cls = '';
	const jc = a.layout?.justifyContent;
	if (typeof jc === 'string' && map[jc]) cls += map[jc];
	if (a.layout?.orientation === 'vertical') cls += ' is-vertical';
	if (a.layout?.flexWrap === 'nowrap') cls += ' no-wrap';
	return cls;
}

// @ports wp-includes/blocks/navigation.php WP_Navigation_Block_Renderer::get_classes 7.2
function get_classes(a: BlockAttrs): string {
	const layout = get_layout_class(a), deco = a.style?.typography?.textDecoration;
	return [...build_css_colors(a).css_classes, ...build_css_font_sizes(a).css_classes, ...(is_responsive(a) ? ['is-responsive'] : []), ...(layout ? [layout] : []), ...(deco ? [`has-text-decoration-${deco}`] : [])].join(' ');
}

// @ports wp-includes/blocks/navigation.php WP_Navigation_Block_Renderer::get_styles 7.2
const get_styles = (a: BlockAttrs) => (a.styles ?? '') + build_css_colors(a).inline_styles + build_css_font_sizes(a).inline_styles;

// @ports wp-includes/blocks/navigation.php WP_Navigation_Block_Renderer::get_inner_blocks_html 7.2
async function get_inner_blocks_html(wp: WP, a: BlockAttrs, inner: WP_Block[]): Promise<string> {
	const subs = await has_submenus(wp, inner), interactive = await is_interactive(wp, a, inner);
	const container = get_block_wrapper_attributes(wp, { class: 'wp-block-navigation__container ' + get_classes(a), style: get_styles(a) });
	let html = '', open = false;
	for (const b of inner) {
		let markup = await b.render();
		if (markup && NEEDS_LIST_ITEM.includes(b.name ?? '')) markup = `<li class="wp-block-navigation-item">${markup}</li>`;
		if (markup === '') continue;
		const is_li = new WP_HTML_Tag_Processor(markup).next_tag('LI');
		if (is_li && !open) { open = true; html += `<ul ${container}>`; }
		if (!is_li && open) { open = false; html += '</ul>'; }
		html += markup;
	}
	if (open) html += '</ul>';
	if (subs && interactive) html = add_directives_to_submenu(new WP_HTML_Tag_Processor(html), a);
	return html;
}

// @ports wp-includes/blocks/navigation.php block_core_navigation_add_directives_to_submenu 7.2
function add_directives_to_submenu(tags: WP_HTML_Tag_Processor, a: BlockAttrs): string {
	while (tags.next_tag({ tag_name: 'LI', class_name: 'has-child' })) {
		tags.set_attribute('data-wp-interactive', 'core/navigation');
		tags.set_attribute('data-wp-context', '{ "submenuOpenedBy": { "click": false, "hover": false, "focus": false }, "type": "submenu", "modal": null, "previousFocus": null }');
		tags.set_attribute('data-wp-watch', 'callbacks.initMenu');
		tags.set_attribute('data-wp-on--focusout', 'actions.handleMenuFocusout');
		tags.set_attribute('data-wp-on--keydown', 'actions.handleMenuKeydown');
		tags.set_attribute('tabindex', '-1');
		if (submenu_visibility(a) === 'hover') {
			tags.set_attribute('data-wp-on--pointerenter', 'actions.openMenuOnHover');
			tags.set_attribute('data-wp-on--pointerleave', 'actions.closeMenuOnHover');
		}
		if (tags.next_tag({ tag_name: 'BUTTON', class_name: 'wp-block-navigation-submenu__toggle' })) {
			tags.set_attribute('data-wp-on--click', 'actions.toggleMenuOnClick');
			tags.set_attribute('data-wp-bind--aria-expanded', 'state.isSubmenuOpen');
		}
		if (tags.next_tag({ tag_name: 'UL', class_name: 'wp-block-navigation__submenu-container' })) tags.set_attribute('data-wp-on--focus', 'actions.openMenuOnFocus');
	}
	return tags.get_updated_html();
}

// @ports wp-includes/blocks/navigation.php block_core_navigation_filter_out_empty_blocks 7.2
const filter_out_empty_blocks = (blocks: ParsedBlock[]) => blocks.filter(b => b.blockName !== null);

// @ports wp-includes/class-wp-navigation-fallback.php WP_Navigation_Fallback::get_fallback 7.2 (no classic menus yet)
// The newest published wp_navigation post; with none, one is created holding a Page List.
export async function get_fallback(wp: WP): Promise<Post | null> {
	const newest = () => wp.db.prepare("SELECT * FROM wp_posts WHERE post_type = 'wp_navigation' AND post_status = 'publish' ORDER BY post_date DESC, ID DESC LIMIT 1").first<Post>();
	const found = await newest();
	if (found) return found;
	// @ports wp-includes/class-wp-navigation-fallback.php WP_Navigation_Fallback::create_default_fallback 7.2
	const now = current_time_mysql(Number(wp.options.get('gmt_offset') ?? 0)), gmt = current_time_mysql();
	const [y, m, d] = now.split(/[- ]/);
	await wp.db.prepare(`INSERT INTO wp_posts (post_author, post_date, post_date_gmt, post_content, post_title, post_excerpt, post_status, comment_status, ping_status, post_password, post_name, to_ping, pinged, post_modified, post_modified_gmt, post_content_filtered, post_parent, guid, menu_order, post_type, post_mime_type, comment_count)
		VALUES (?, ?, ?, '<!-- wp:page-list /-->', 'Main', '', 'publish', 'closed', 'closed', '', 'navigation', '', '', ?, ?, '', 0, ?, 0, 'wp_navigation', '', 0)`)
		.bind(wp.user?.ID ?? 0, now, gmt, now, gmt, `${wp.siteurl}/${y}/${m}/${d}/navigation/`).run();
	return newest();
}

// @ports wp-includes/blocks/navigation.php block_core_navigation_get_fallback_blocks 7.2
async function get_fallback_blocks(wp: WP): Promise<ParsedBlock[]> {
	let blocks: ParsedBlock[] = [{ blockName: 'core/page-list', innerContent: [], attrs: {}, innerBlocks: [], innerHTML: '' }];
	const nav = await get_fallback(wp);
	if (nav) {
		const maybe = filter_out_empty_blocks(parse_blocks(nav.post_content));
		if (maybe.length) blocks = maybe;
	}
	return blocks;
}

// @ports wp-includes/blocks/navigation.php WP_Navigation_Block_Renderer::get_inner_blocks 7.2
async function get_inner_blocks(wp: WP, a: BlockAttrs, block: WP_Block): Promise<WP_Block[]> {
	let inner = block.inner_blocks;
	if ('navigationMenuId' in a) a = { ...a, ref: a.navigationMenuId };
	if ('ref' in a) {
		const post = await get_post(wp, Number(a.ref));
		inner = post?.post_status === 'publish' ? filter_out_empty_blocks(parse_blocks(post.post_content)).map(b => new WP_Block(wp, b, a)) : [];
	}
	if (!inner.length) inner = (await get_fallback_blocks(wp)).map(b => new WP_Block(wp, b, a));
	return inner;
}

// @ports wp-includes/blocks/navigation.php WP_Navigation_Block_Renderer::get_navigation_name 7.2
async function get_navigation_name(wp: WP, a: BlockAttrs): Promise<string> {
	if (a.ariaLabel) return a.ariaLabel;
	if ('ref' in a) {
		const post = await get_post(wp, Number(a.ref));
		if (post?.post_status === 'publish') return post.post_title;
	}
	return '';
}

// @ports wp-includes/blocks/navigation.php WP_Navigation_Block_Renderer::get_unique_navigation_name 7.2
async function get_unique_navigation_name(wp: WP, a: BlockAttrs): Promise<string> {
	const name = await get_navigation_name(wp, a), seen = st(wp).seen;
	seen.set(name, (seen.get(name) ?? 0) + 1);
	return seen.get(name)! > 1 ? `${name} ${seen.get(name)}` : name;
}

// @ports wp-includes/blocks/navigation.php WP_Navigation_Block_Renderer::disable_overlay_menu_for_nested_navigation_blocks 7.2
function disable_overlay_menu_for_nested_navigation_blocks(blocks: ParsedBlock[]): ParsedBlock[] {
	return blocks.map(b => {
		let out = b;
		if (b.blockName === 'core/navigation') out = { ...out, attrs: { ...(b.attrs ?? {}), overlayMenu: 'never', _isWithinOverlayTemplatePart: true } };
		if (b.innerBlocks?.length) out = { ...out, innerBlocks: disable_overlay_menu_for_nested_navigation_blocks(b.innerBlocks) };
		return out;
	});
}

// @ports wp-includes/blocks/navigation.php WP_Navigation_Block_Renderer::get_overlay_blocks_from_template_part 7.2 (theme files)
async function get_overlay_blocks_from_template_part(wp: WP, id: unknown, a: BlockAttrs): Promise<WP_Block[]> {
	if (!id || typeof id !== 'string') return [];
	const [theme, slug] = id.includes('//') ? id.split('//', 2) : [wp.options.get('stylesheet'), id];
	if (theme !== wp.options.get('stylesheet')) return [];
	const t = await get_block_template(wp, `${theme}//${slug}`, 'wp_template_part');
	if (!t?.content) return [];
	return disable_overlay_menu_for_nested_navigation_blocks(filter_out_empty_blocks(parse_blocks(t.content))).map(b => new WP_Block(wp, b, a));
}

// @ports wp-includes/blocks/navigation.php WP_Navigation_Block_Renderer::get_responsive_container_markup 7.2
async function get_responsive_container_markup(wp: WP, a: BlockAttrs, inner: WP_Block[], inner_html: string): Promise<string> {
	const interactive = await is_interactive(wp, a, inner);
	const colors = build_css_colors(a);
	const modal_id = `modal-${++wp.globals.id_counter}`; // wp_unique_id( 'modal-' )
	const hidden_by_default = a.overlayMenu === 'always';
	let overlay_html = '', has_close_block = false;
	if (a.overlay) {
		for (const b of await get_overlay_blocks_from_template_part(wp, a.overlay, a)) overlay_html += await b.render();
		has_close_block = new WP_HTML_Tag_Processor(overlay_html).next_tag({ tag_name: 'BUTTON', class_name: 'wp-block-navigation-overlay-close' });
		if (has_close_block && interactive) {
			const tags = new WP_HTML_Tag_Processor(overlay_html);
			while (tags.next_tag({ tag_name: 'BUTTON', class_name: 'wp-block-navigation-overlay-close' })) tags.set_attribute('data-wp-on--click', 'actions.closeMenuOnClick');
			overlay_html = tags.get_updated_html();
		}
		const imgs = new WP_HTML_Tag_Processor(overlay_html);
		while (imgs.next_tag('IMG')) imgs.set_attribute('fetchpriority', 'low');
		overlay_html = imgs.get_updated_html();
	}
	const has_custom_overlay = overlay_html !== '';
	const container_classes = ['wp-block-navigation__responsive-container', ...(hidden_by_default ? ['hidden-by-default'] : []), has_custom_overlay ? 'disable-default-overlay' : colors.overlay_css_classes.join(' ')];
	const open_classes = ['wp-block-navigation__responsive-container-open', hidden_by_default ? 'always-shown' : ''];
	const show_icon = a.hasIcon === true;
	let icon = '<svg width="24" height="24" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 7.5h16v1.5H4z"></path><path d="M4 15h16v1.5H4z"></path></svg>';
	if (a.icon === 'menu') icon = '<svg width="24" height="24" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M5 5v1.5h14V5H5z"></path><path d="M5 12.8h14v-1.5H5v1.5z"></path><path d="M5 19h14v-1.5H5V19z"></path></svg>';
	const toggle_content = show_icon ? icon : 'Menu';
	const close_content = show_icon ? '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path d="m13.06 12 6.47-6.47-1.06-1.06L12 10.94 5.53 4.47 4.47 5.53 10.94 12l-6.47 6.47 1.06 1.06L12 13.06l6.47 6.47 1.06-1.06L13.06 12Z"></path></svg>' : 'Close';
	const label_open = show_icon ? 'aria-label="Open menu"' : '', label_close = show_icon ? 'aria-label="Close menu"' : '';
	let open_d = '', container_d = '', dialog_d = '', close_d = '', content_d = '';
	if (interactive) {
		open_d = '\n\t\t\t\tdata-wp-on--click="actions.openMenuOnClick"\n\t\t\t\tdata-wp-on--keydown="actions.handleMenuKeydown"\n\t\t\t';
		container_d = '\n\t\t\t\tdata-wp-class--has-modal-open="state.isMenuOpen"\n\t\t\t\tdata-wp-class--is-menu-open="state.isMenuOpen"\n\t\t\t\tdata-wp-watch="callbacks.initMenu"\n\t\t\t\tdata-wp-on--keydown="actions.handleMenuKeydown"\n\t\t\t\tdata-wp-on--focusout="actions.handleMenuFocusout"\n\t\t\t\ttabindex="-1"\n\t\t\t';
		dialog_d = '\n\t\t\t\tdata-wp-bind--aria-modal="state.ariaModal"\n\t\t\t\tdata-wp-bind--aria-label="state.ariaLabel"\n\t\t\t\tdata-wp-bind--role="state.roleAttribute"\n\t\t\t';
		close_d = '\n\t\t\t\tdata-wp-on--click="actions.closeMenuOnClick"\n\t\t\t';
		content_d = '\n\t\t\t\tdata-wp-watch="callbacks.focusFirstElement"\n\t\t\t';
		if (has_custom_overlay) container_d += ' ' + wp_interactivity_data_wp_context({ hasCustomOverlay: true });
	}
	const overlay_styles = has_custom_overlay ? '' : esc_attr(safecss_filter_attr(colors.overlay_inline_styles));
	const overlay_style_attr = overlay_styles ? `style="${overlay_styles}"` : '';
	const close_markup = has_close_block ? '' : `<button ${label_close} class="wp-block-navigation__responsive-container-close" ${close_d}>${close_content}</button>`;
	const custom_overlay = has_custom_overlay ? `<div class="wp-block-navigation__overlay-container">${overlay_html}</div>` : '';
	return `<button aria-haspopup="dialog" ${label_open} class="${esc_attr(open_classes.join(' ').trim())}" ${open_d}>${toggle_content}</button>
				<div class="${esc_attr(container_classes.join(' ').trim())}" ${overlay_style_attr} id="${esc_attr(modal_id)}" ${container_d}>
					<div class="wp-block-navigation__responsive-close" tabindex="-1">
						<div class="wp-block-navigation__responsive-dialog" ${dialog_d}>
							${close_markup}
							<div class="wp-block-navigation__responsive-container-content" ${content_d} id="${esc_attr(modal_id)}-content">
								${inner_html}
								${custom_overlay}
							</div>
						</div>
					</div>
				</div>`;
}

// @ports wp-includes/blocks/navigation.php WP_Navigation_Block_Renderer::get_nav_attributes 7.2
async function get_nav_attributes(wp: WP, a: BlockAttrs, inner: WP_Block[]): Promise<string> {
	const extra: Record<string, string> = { class: get_classes(a), style: get_styles(a) };
	const name = a._isWithinOverlayTemplatePart ? await get_navigation_name(wp, a) : await get_unique_navigation_name(wp, a);
	if (name) extra['aria-label'] = name;
	let wrapper = get_block_wrapper_attributes(wp, extra);
	if (is_responsive(a) && (await is_interactive(wp, a, inner))) {
		// @ports wp-includes/blocks/navigation.php WP_Navigation_Block_Renderer::get_nav_element_directives 7.2
		wrapper += ' \n\t\t data-wp-interactive="core/navigation" ' + wp_interactivity_data_wp_context({ overlayOpenedBy: { click: false, hover: false, focus: false }, type: 'overlay', roleAttribute: '', ariaLabel: 'Menu' });
	}
	return wrapper;
}

// @ports wp-includes/blocks/navigation.php block_core_navigation_block_tree_has_block_type 7.2
function tree_has_block_type(blocks: WP_Block[], type: string): boolean {
	return blocks.some(b => b.name === type || (b.parsed_block.innerBlocks?.length && tree_has_block_type(b.inner_blocks, type)));
}

// @ports wp-includes/blocks/navigation.php WP_Navigation_Block_Renderer::render 7.2
export async function render_block_core_navigation(wp: WP, attributes: BlockAttrs, _content: string, block: WP_Block): Promise<string> {
	let a = { ...attributes };
	if (a.rgbTextColor !== undefined && !a.textColor) a.customTextColor = a.rgbTextColor;
	if (a.rgbBackgroundColor !== undefined && !a.backgroundColor) a.customBackgroundColor = a.rgbBackgroundColor;
	const { rgbTextColor: _t, rgbBackgroundColor: _b, ...rest } = a;
	a = rest;
	st(wp).has_submenus = false;
	const inner = await get_inner_blocks(wp, a, block);
	if (tree_has_block_type(inner, 'core/navigation')) return '';
	if (await is_interactive(wp, a, inner)) wp_enqueue_script_module(wp, '@wordpress/block-library/navigation/view');
	const tag = a._isWithinOverlayTemplatePart ? 'div' : 'nav';
	const attrs = await get_nav_attributes(wp, a, inner);
	// @ports wp-includes/blocks/navigation.php WP_Navigation_Block_Renderer::get_inner_block_markup 7.2
	const inner_html = await get_inner_blocks_html(wp, a, inner);
	const markup = is_responsive(a) ? await get_responsive_container_markup(wp, a, inner, inner_html) : inner_html;
	return `<${tag} ${attrs}>${markup}</${tag}>`;
}
register_block_type('core/navigation', { render_callback: render_block_core_navigation });
