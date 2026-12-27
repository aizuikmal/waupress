// ← wp-content/themes/Divi/et-pagebuilder/et-pagebuilder.php: the Divi theme's adjustments of the builder (the row's selectors).
import type { WP } from '../../../../wp-settings';

// @ports wp-content/themes/Divi/et-pagebuilder/et-pagebuilder.php et_divi_get_row_advanced_options_selector_replacement 4.27.6
// (et_builder_is_post_type_custom: a type other than Divi's own)
export function et_divi_get_row_advanced_options_selector_replacement(wp: WP): string {
	const post_type = wp.globals.post?.post_type ?? '';
	if (post_type === 'project') return 'body.et_pb_pagebuilder_layout.single.et_full_width_portfolio_page #page-container #et-boc .et-l %%order_class%%.et_pb_row';
	return ['post', 'page', 'et_pb_layout'].includes(post_type)
		? 'body.et_pb_pagebuilder_layout.single.et_full_width_page #page-container #et-boc .et-l %%order_class%%.et_pb_row'
		: 'body.et_pb_pagebuilder_layout.single.et_full_width_page #page-container %%order_class%%.et_pb_row';
}

// @ports wp-content/themes/Divi/et-pagebuilder/et-pagebuilder.php et_divi_maybe_adjust_row_advanced_options_selector 4.27.6
// (the et_pb_row_css_selector filter: main-structure-elements.ts registers it)
export const et_divi_maybe_adjust_row_advanced_options_selector = (wp: WP, selector: string) =>
	selector.replaceAll('%%row_selector%%', et_divi_get_row_advanced_options_selector_replacement(wp));
