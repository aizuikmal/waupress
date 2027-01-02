// ← wp-includes/widgets/class-wp-widget-archives.php: WP_Widget_Archives, the monthly archives as a list or a dropdown.
import type { WP } from '../../wp-settings';
import type { WidgetImpl } from '../widgets';
import { php_empty, widget_number, widget_title } from '../class-wp-widget';
import { esc_attr, esc_html } from '../../html';
import { sanitize_text_field } from '../formatting';
import { checked, current_theme_supports_html5, wp_get_archives } from '../general-template';

export const WP_Widget_Archives: WidgetImpl = {
	// @ports wp-includes/widgets/class-wp-widget-archives.php WP_Widget_Archives::widget 7.2 (no widget_title,
	// widget_archives_dropdown_args, widget_archives_args or navigation_widgets_format filters)
	async widget(wp: WP, args, instance) {
		const default_title = 'Archives';
		let title = widget_title(instance.title ? String(instance.title) : default_title);
		const count = !php_empty(instance.count);
		const dropdown = !php_empty(instance.dropdown);
		let out = args.before_widget;
		if (title) out += (args.before_title ?? '') + title + (args.after_title ?? '');
		if (dropdown) {
			const dropdown_id = `archives-dropdown-${widget_number(args.widget_id, args.number)}`;
			// (PHP drops the newline after each ?>)
			out += `		<label class="screen-reader-text" for="${esc_attr(dropdown_id)}">${title}</label>
		<select id="${esc_attr(dropdown_id)}" name="archive-dropdown">
			
			<option value="">${esc_html('Select Month')}</option>
			${await wp_get_archives(wp, { type: 'monthly', format: 'option', show_post_count: count })}
		</select>

			`;
			// wp_print_inline_script_tag( wp_remove_surrounding_empty_script_tags( ob_get_clean() ) . "\n//# sourceURL=" . rawurlencode( __METHOD__ ) )
			out += `<script>
( ( dropdownId ) => {
	const dropdown = document.getElementById( dropdownId );
	function onSelectChange() {
		setTimeout( () => {
			if ( 'escape' === dropdown.dataset.lastkey ) {
				return;
			}
			if ( dropdown.value ) {
				document.location.href = dropdown.value;
			}
		}, 250 );
	}
	function onKeyUp( event ) {
		if ( 'Escape' === event.key ) {
			dropdown.dataset.lastkey = 'escape';
		} else {
			delete dropdown.dataset.lastkey;
		}
	}
	function onClick() {
		delete dropdown.dataset.lastkey;
	}
	dropdown.addEventListener( 'keyup', onKeyUp );
	dropdown.addEventListener( 'click', onClick );
	dropdown.addEventListener( 'change', onSelectChange );
})( ${JSON.stringify(dropdown_id).replace(/</g, '\\u003C').replace(/>/g, '\\u003E')} );

//# sourceURL=WP_Widget_Archives%3A%3Awidget
</script>
`;
		} else {
			const format = (await current_theme_supports_html5(wp, 'navigation-widgets')) ? 'html5' : 'xhtml';
			if (format === 'html5') {
				// The title may be filtered: Strip out HTML and make sure the aria-label is never empty.
				title = title.replace(/<[^>]*>/g, '').trim();
				out += `<nav aria-label="${esc_attr(title || default_title)}">`;
			}
			out += `
			<ul>
				${await wp_get_archives(wp, { type: 'monthly', show_post_count: count })}			</ul>

			`;
			if (format === 'html5') out += '</nav>';
		}
		return out + args.after_widget;
	},
	// @ports wp-includes/widgets/class-wp-widget-archives.php WP_Widget_Archives::update 7.2
	async update(_wp, given, old_instance) {
		const new_instance = { title: '', count: 0, dropdown: '', ...given };
		return { ...old_instance, title: sanitize_text_field(String(new_instance.title ?? '')), count: php_empty(new_instance.count) ? 0 : 1, dropdown: php_empty(new_instance.dropdown) ? 0 : 1 };
	},
	// @ports wp-includes/widgets/class-wp-widget-archives.php WP_Widget_Archives::form 7.2
	form(field, given) {
		const instance = { title: '', count: 0, dropdown: '', ...given };
		// (PHP drops the newline after the ?>)
		return `		<p>
			<label for="${field('title').id}">Title:</label>
			<input class="widefat" id="${field('title').id}" name="${field('title').name}" type="text" value="${esc_attr(String(instance.title ?? ''))}" />
		</p>
		<p>
			<input class="checkbox" type="checkbox"${checked(instance.dropdown)} id="${field('dropdown').id}" name="${field('dropdown').name}" />
			<label for="${field('dropdown').id}">Display as dropdown</label>
			<br />
			<input class="checkbox" type="checkbox"${checked(instance.count)} id="${field('count').id}" name="${field('count').name}" />
			<label for="${field('count').id}">Show post counts</label>
		</p>
		`;
	},
};
