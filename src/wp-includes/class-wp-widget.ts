// ← wp-includes/class-wp-widget.php: what the WP_Widget classes share (src/wp-includes/widgets/, a theme's widgets).
import { esc_html } from '../html';
import { wptexturize } from './formatting';

// $this->number: the widget's number, from its id (archives-2).
// `number`: what the caller set it to (the_widget(): -1).
export const widget_number = (widget_id: string, number?: string) => number ?? /-(\d+)$/.exec(widget_id)?.[1] ?? '-1';
// PHP's empty() of an instance value.
export const php_empty = (v: unknown) => v === undefined || v === null || v === false || v === '' || v === '0' || v === 0;

// @ports wp-includes/formatting.php convert_chars 7.2
export const convert_chars = (content: string) => (content.includes('&') ? content.replace(/&([^#])(?![a-z1-4]{1,8};)/gi, '&#038;$1') : content);
// apply_filters( 'widget_title', $title ): WordPress's own callbacks (default-filters.php: wptexturize, convert_chars, esc_html).
export const widget_title = (title: string) => esc_html(convert_chars(wptexturize(title)));
