// ← wp-content/themes/Divi/includes/navigation.php and includes/no-results.php
import { esc_html } from '../../../../html';
import type { WP } from '../../../../wp-settings';
import { get_next_posts_link, get_previous_posts_link } from '../../../../wp-includes/link-template';

// @ports wp-content/themes/Divi/includes/navigation.php 4.27.6
export const navigation_php = async (wp: WP) =>
	`<div class="pagination clearfix">\n\t<div class="alignleft">${get_next_posts_link(wp, esc_html('&laquo; Older Entries')) ?? ''}</div>\n\t<div class="alignright">${get_previous_posts_link(wp, esc_html('Next Entries &raquo;')) ?? ''}</div>\n</div>`;

// @ports wp-content/themes/Divi/includes/no-results.php 4.27.6 ($et_no_results_heading_tag unset: h1)
export const no_results_php = async () =>
	`<div class="entry">\n\t<h1 class="not-found-title">${esc_html('No Results Found')}</h1>\n\t<p>${esc_html('The page you requested could not be found. Try refining your search, or use the navigation above to locate the post.')}</p>\n</div>\n`;
