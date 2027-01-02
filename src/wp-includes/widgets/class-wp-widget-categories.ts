// ← wp-includes/widgets/class-wp-widget-categories.php: WP_Widget_Categories, the post categories as a list or a dropdown.
import type { WP } from '../../wp-settings';
import type { Instance, WidgetImpl } from '../widgets';
import { esc_attr } from '../../html';
import { esc_url, sanitize_text_field } from '../formatting';
import { checked, current_theme_supports_html5 } from '../general-template';
import { wp_dropdown_categories, wp_list_categories } from '../category-template';
import { php_empty, widget_number, widget_title } from '../class-wp-widget';

// The widget's static $first_dropdown: the first dropdown on a page gets the id "cat".
const first_dropdown_done = new WeakSet<WP>();

export const WP_Widget_Categories: WidgetImpl = {
	// @ports wp-includes/widgets/class-wp-widget-categories.php WP_Widget_Categories::widget 7.2 (the widget_title filters: WordPress's own; no
	// widget_categories_dropdown_args, widget_categories_args or navigation_widgets_format filters)
	async widget(wp: WP, args, instance) {
		const default_title = 'Categories';
		let title = widget_title(instance.title ? String(instance.title) : default_title);
		const count = !php_empty(instance.count);
		const hierarchical = !php_empty(instance.hierarchical);
		let out = args.before_widget;
		if (title) out += (args.before_title ?? '') + title + (args.after_title ?? '');
		if (!php_empty(instance.dropdown)) {
			out += `<form action="${esc_url(wp.options.get('home') ?? wp.siteurl)}" method="get">`;
			const dropdown_id = first_dropdown_done.has(wp) ? `categories-dropdown-${widget_number(args.widget_id, args.number)}` : 'cat';
			first_dropdown_done.add(wp);
			out += `<label class="screen-reader-text" for="${esc_attr(dropdown_id)}">${title}</label>`;
			out += await wp_dropdown_categories(wp, { orderby: 'name', show_count: count, hierarchical, show_option_none: 'Select Category', id: dropdown_id });
			out += '</form>';
			// wp_print_inline_script_tag( wp_remove_surrounding_empty_script_tags( ob_get_clean() ) . "\n//# sourceURL=" . rawurlencode( __METHOD__ ) )
			out += `<script>
( ( dropdownId ) => {
	const dropdown = document.getElementById( dropdownId );
	function onSelectChange() {
		setTimeout( () => {
			if ( 'escape' === dropdown.dataset.lastkey ) {
				return;
			}
			if ( dropdown.value && parseInt( dropdown.value ) > 0 && dropdown instanceof HTMLSelectElement ) {
				dropdown.parentElement.submit();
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

//# sourceURL=WP_Widget_Categories%3A%3Awidget
</script>
`;
			return out + args.after_widget;
		}
		const format = (await current_theme_supports_html5(wp, 'navigation-widgets')) ? 'html5' : 'xhtml';
		if (format === 'html5') {
			// The title may be filtered: Strip out HTML and make sure the aria-label is never empty.
			title = title.replace(/<[^>]*>/g, '').trim();
			out += `<nav aria-label="${esc_attr(title || default_title)}">`;
		}
		// (PHP drops the newline after each ?>)
		out += `
			<ul>
				${(await wp_list_categories(wp, { orderby: 'name', show_count: count, hierarchical, title_li: '' })) || ''}			</ul>

			`;
		if (format === 'html5') out += '</nav>';
		return out + args.after_widget;
	},
	// @ports wp-includes/widgets/class-wp-widget-categories.php WP_Widget_Categories::update 7.2
	async update(_wp, new_instance, old_instance) {
		return {
			...old_instance, title: sanitize_text_field(String(new_instance.title ?? '')), count: php_empty(new_instance.count) ? 0 : 1,
			hierarchical: php_empty(new_instance.hierarchical) ? 0 : 1, dropdown: php_empty(new_instance.dropdown) ? 0 : 1,
		};
	},
	// @ports wp-includes/widgets/class-wp-widget-categories.php WP_Widget_Categories::form 7.2
	form(field, given) {
		// Defaults.
		const instance: Instance = { title: '', ...given };
		const bool = (v: unknown) => v !== undefined && v !== null && !php_empty(v);
		// (PHP drops the newline after the ?>)
		return `		<p>
			<label for="${field('title').id}">Title:</label>
			<input class="widefat" id="${field('title').id}" name="${field('title').name}" type="text" value="${esc_attr(String(instance.title ?? ''))}" />
		</p>

		<p>
			<input type="checkbox" class="checkbox" id="${field('dropdown').id}" name="${field('dropdown').name}"${checked(bool(instance.dropdown))} />
			<label for="${field('dropdown').id}">Display as dropdown</label>
			<br />

			<input type="checkbox" class="checkbox" id="${field('count').id}" name="${field('count').name}"${checked(bool(instance.count))} />
			<label for="${field('count').id}">Show post counts</label>
			<br />

			<input type="checkbox" class="checkbox" id="${field('hierarchical').id}" name="${field('hierarchical').name}"${checked(bool(instance.hierarchical))} />
			<label for="${field('hierarchical').id}">Show hierarchy</label>
		</p>
		`;
	},
};
