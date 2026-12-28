// ← wp-includes/widgets/class-wp-nav-menu-widget.php: WP_Nav_Menu_Widget, a navigation menu.
import type { WP } from '../../wp-settings';
import type { WidgetImpl } from '../widgets';
import { php_empty, widget_title } from '../class-wp-widget';
import { esc_attr, esc_html } from '../../html';
import { sanitize_text_field } from '../formatting';
import { current_theme_supports_html5, selected } from '../general-template';
import { wp_get_nav_menu_object, wp_get_nav_menus } from '../nav-menu';
import { wp_nav_menu, type NavMenuArgs } from '../nav-menu-template';

export const WP_Nav_Menu_Widget: WidgetImpl = {
	// @ports wp-includes/widgets/class-wp-nav-menu-widget.php WP_Nav_Menu_Widget::widget 7.2 (the widget_title filters: WordPress's
	// own; no navigation_widgets_format or widget_nav_menu_args filters)
	async widget(wp: WP, args, instance) {
		// Get menu.
		const nav_menu = !php_empty(instance.nav_menu) ? await wp_get_nav_menu_object(wp, instance.nav_menu) : null;
		if (!nav_menu) return '';
		const default_title = 'Menu';
		let title = widget_title(instance.title ? String(instance.title) : '');
		let out = args.before_widget;
		if (title) out += (args.before_title ?? '') + title + (args.after_title ?? '');
		const format = (await current_theme_supports_html5(wp, 'navigation-widgets')) ? 'html5' : 'xhtml';
		let nav_menu_args: Partial<NavMenuArgs>;
		if (format === 'html5') {
			// The title may be filtered: Strip out HTML and make sure the aria-label is never empty.
			title = title.replace(/<[^>]*>/g, '').trim();
			nav_menu_args = { fallback_cb: '', menu: nav_menu, container: 'nav', container_aria_label: title || default_title, items_wrap: '<ul id="%1$s" class="%2$s">%3$s</ul>' };
		} else nav_menu_args = { fallback_cb: '', menu: nav_menu };
		out += (await wp_nav_menu(wp, nav_menu_args)) || '';
		return out + args.after_widget;
	},
	// @ports wp-includes/widgets/class-wp-nav-menu-widget.php WP_Nav_Menu_Widget::update 7.2
	async update(_wp, new_instance) {
		const instance: Record<string, string | number> = {};
		if (!php_empty(new_instance.title)) instance.title = sanitize_text_field(String(new_instance.title));
		if (!php_empty(new_instance.nav_menu)) instance.nav_menu = Math.trunc(Number.parseInt(String(new_instance.nav_menu), 10) || 0);
		return instance;
	},
	// @ports wp-includes/widgets/class-wp-nav-menu-widget.php WP_Nav_Menu_Widget::form 7.2
	async form(field, instance, wp) {
		const title = String(instance.title ?? '');
		const nav_menu = instance.nav_menu ?? '';
		// Get menus.
		const menus = await wp_get_nav_menus(wp);
		const empty_menus_style = menus.length ? '' : ' style="display:none" ';
		const not_empty_menus_style = menus.length ? ' style="display:none" ' : '';
		const nav_menu_style = php_empty(nav_menu) ? 'display: none;' : '';
		const customizer = !!wp.customize;
		// If no menus exists, direct the user to go and create some.
		const url = customizer ? 'javascript: wp.customize.panel( "nav_menus" ).focus();' : `${wp.siteurl}/wp-admin/nav-menus.php`;
		let out = `
		<p class="nav-menu-widget-no-menus-message" ${not_empty_menus_style}>
			No menus have been created yet. <a href="${esc_attr(url)}">Create some</a>.		</p>
		<div class="nav-menu-widget-form-controls" ${empty_menus_style}>
			<p>
				<label for="${field('title').id}">Title:</label>
				<input type="text" class="widefat" id="${field('title').id}" name="${field('title').name}" value="${esc_attr(title)}" />
			</p>
			<p>
				<label for="${field('nav_menu').id}">Select Menu:</label>
				<select id="${field('nav_menu').id}" name="${field('nav_menu').name}">
					<option value="0">&mdash; Select &mdash;</option>
					`;
		// (PHP drops the newline after each ?>)
		for (const menu of menus) {
			out += `\t\t\t\t\t\t<option value="${esc_attr(String(menu.term_id))}" ${selected(nav_menu, menu.term_id)}>\n\t\t\t\t\t\t\t${esc_html(menu.name)}\t\t\t\t\t\t</option>\n\t\t\t\t\t`;
		}
		out += '\t\t\t\t</select>\n\t\t\t</p>\n\t\t\t';
		if (customizer) out += `\t\t\t\t<p class="edit-selected-nav-menu" style="${nav_menu_style}">\n\t\t\t\t\t<button type="button" class="button">Edit Menu</button>\n\t\t\t\t</p>\n\t\t\t`;
		return `${out}\t\t</div>\n\t\t`;
	},
};
