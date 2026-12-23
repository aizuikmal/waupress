// ← wp-content/themes/Divi/includes/builder/module/CountdownTimer.php: ET_Builder_Module_Countdown_Timer, the Countdown Timer
// module. Ported with its default settings (the accent color background, dark background layout) and its main attributes
// (title, date_time as the Visual Builder saves it: "YYYY-MM-DD HH:MM"): no other background, one value for every device.
// The end time is the date in the site's time zone (gmt_offset); the count runs in the theme's scripts.
import type { WP } from '../../../../../../wp-settings';
import { esc_attr, esc_html } from '../../../../../../html';
import { get_option } from '../../../../../../wp-includes/option';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import {
	_esc_attr, _render, add_classname, background_mask, background_pattern, get_parallax_image_background, module_classname, module_id, video_background, type Element,
} from '../class-et-builder-element';
import { et_builder_accent_color, et_pb_process_header_level } from '../functions';
import { process_advanced_background_options } from './helpers/Background';
import { get_background_layout_attrs, get_background_layout_class } from './helpers/BackgroundLayout';
import { et_pb_multi_view_options, render_element, type FilterArgs, type MultiView } from './helpers/MultiViewOptions';

// @ports wp-content/themes/Divi/includes/builder/module/CountdownTimer.php ET_Builder_Module_Countdown_Timer::multi_view_filter_value 4.27.6
function filter_value(raw_value: string, args: FilterArgs, mv: MultiView): string {
	if (raw_value && raw_value !== '0' && args.name === 'title') return _esc_attr(mv.el, 'title', 'none', raw_value);
	return raw_value;
}

// strtotime( $date_time ) under WordPress's UTC default time zone, for the dates the date picker saves ("2027-01-31 18:30",
// seconds optional) and an empty one (false: the epoch); anything else (relative dates, other formats) is not ported.
function strtotime_utc(date_time: string): number {
	if (date_time === '') return 0; // gmdate( …, false ): the epoch
	const m = date_time.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
	if (!m) throw new Error(`BINA's Countdown Timer date "${date_time}" (strtotime) is not ported yet.`);
	const [, y, mo, d, h = '0', mi = '0', s = '0'] = m;
	if (Number(mo) > 12 || Number(d) > 31 || Number(h) > 24 || Number(mi) > 59 || Number(s) > 59) throw new Error(`BINA's Countdown Timer date "${date_time}" (strtotime) is not ported yet.`);
	return Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s)) / 1000;
}

// @ports wp-content/themes/Divi/includes/builder/module/CountdownTimer.php ET_Builder_Module_Countdown_Timer::render 4.27.6 (default
// settings and the main attributes: see the top of this file)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, _content: string, render_slug: string): Promise<string> {
	const multi_view = et_pb_multi_view_options(el, filter_value);
	const title = await render_element(wp, multi_view, { tag: et_pb_process_header_level(el.props.header_level, 'h4'), content: '{{title}}', attrs: { class: 'title' } });
	const { date_time, use_background_color } = el.props;
	// $end_date = gmdate( 'M d, Y H:i:s', strtotime( $date_time ) ): the date's wall time, read back below with the site's
	// offset ($gmt: "GMT+0530"), so the timestamp is that wall time in the site's time zone (it does not depend on when
	// the page renders, unless the site's time zone has daylight saving time: gmt_offset then follows timezone_string now).
	const end_date = strtotime_utc(date_time);
	const gmt_offset = String(await get_option(wp, 'gmt_offset', '')); // strval( get_option( 'gmt_offset' ) )
	const gmt_divider = gmt_offset.startsWith('-') ? -1 : 1;
	const gmt_offset_hour = Math.abs(Math.trunc(Number.parseFloat(gmt_offset) || 0)); // abs( intval( $gmt_offset ) )
	// ( ( abs( $gmt_offset ) * 100 ) % 100 ) * ( 60 / 100 ): PHP's % on the integer parts.
	const gmt_offset_minute = (Math.trunc(Math.abs(Number.parseFloat(gmt_offset) || 0) * 100) % 100) * 0.6;
	const end_timestamp = end_date - gmt_divider * (gmt_offset_hour * 3600 + gmt_offset_minute * 60);
	const video = video_background(el);
	const parallax_image_background = get_parallax_image_background(el);
	// Background layout data attributes.
	const data_background_layout = get_background_layout_attrs(el.props);
	// Module classnames
	if (use_background_color !== 'on') add_classname(el, 'et_pb_no_bg');
	// Background layout class names.
	add_classname(el, get_background_layout_class(el.props));
	return `<div${module_id(el)} class="${module_classname(el)}"${''} data-end-timestamp="${esc_attr(String(end_timestamp))}"${data_background_layout}>
				${parallax_image_background}
				${video}
				${background_pattern(el)}
				${background_mask(el)}
				<div class="et_pb_countdown_timer_container clearfix">
					${title}
					<div class="days section values" data-short="${esc_attr('Day')}" data-full="${esc_html('Day(s)')}">
						<p class="value"></p>
						<p class="label">${esc_html('Day(s)')}</p>
					</div><div class="sep section">
						<p>:</p>
					</div><div class="hours section values" data-short="${esc_attr('Hrs')}" data-full="${esc_html('Hour(s)')}">
						<p class="value"></p>
						<p class="label">${esc_html('Hour(s)')}</p>
					</div><div class="sep section">
						<p>:</p>
					</div><div class="minutes section values" data-short="${esc_attr('Min')}" data-full="${esc_html('Minute(s)')}">
						<p class="value"></p>
						<p class="label">${esc_html('Minute(s)')}</p>
					</div><div class="sep section">
						<p>:</p>
					</div><div class="seconds section values" data-short="${esc_attr('Sec')}" data-full="${esc_html('Second(s)')}">
						<p class="value"></p>
						<p class="label">${esc_html('Second(s)')}</p>
					</div>
				</div>
			</div>`;
}

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders (the background color's default is the
// accent color, read per request).
add_shortcode('et_pb_countdown_timer', async (wp, atts, content) => _render(wp, 'et_pb_countdown_timer', atts, content ?? '', render, {
	is_structure_element: false,
	allowed: { title: null, date_time: null },
	defaults: {
		title: '', date_time: '', header_level: 'h4', use_background_color: 'on', background_color: await et_builder_accent_color(wp), text_orientation: 'center',
		background_layout: 'dark', module_id: '',
	},
	// process_advanced_background_options(): the background color, on the main element.
	process_additional_options: (wp, el, render_slug) => process_advanced_background_options(wp, el, render_slug, '%%order_class%%.et_pb_countdown_timer'),
}), THEME);
