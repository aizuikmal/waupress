// ← wp-content/themes/Divi/includes/builder/main-modules.php and main-structure-elements.php: the builder's modules, each a
// shortcode (et_builder_add_main_elements). Registered here under their names, in Divi's order (the editors list them);
// what they print comes with the BINA modules (10f), so content using one fails loudly instead of showing the raw tag.
// Sections, rows, columns and the batch-1, batch-2 and batch-3 (10f4a, 10f4b) modules are ported (main-structure-elements.ts,
// module/*.ts).
import { add_shortcode } from '../../../../../wp-includes/shortcodes';
import { THEME } from '../../theme';
import { module_slugs } from './class-et-builder-element';
import './main-structure-elements';
import './module/Text';
import './module/Image';
import './module/Button';
import './module/Blurb';
import './module/Divider';
import './module/Code';
import './module/CTA';
import './module/Toggle';
import './module/Accordion';
import './module/Tabs';
import './module/TabsItem';
import './module/Testimonial';
import './module/SocialMediaFollow';
import './module/SocialMediaFollowItem';
import './module/FullwidthHeader';
import './module/Slider';
import './module/SliderItem';
import './module/ContactForm';
import './module/ContactFormItem';
import './module/Menu';
import './module/NumberCounter';
import './module/CircleCounter';
import './module/BarCounters';
import './module/BarCountersItem';
import './module/CountdownTimer';
import './module/Heading';
import './module/Icon';
import './module/Search';
import './module/Sidebar';
import './module/TeamMember';
import './module/PricingTables';
import './module/PricingTablesItem';
import './module/Blog';
import './module/PostTitle';
import './module/PostsNavigation';
import './module/Comments';
import './module/Login';
import './module/FullwidthCode';
import './module/FullwidthImage';
import './module/PostContent';
import './module/Map';
import './module/Portfolio';

const PORTED = ['et_pb_section', 'et_pb_row', 'et_pb_column', 'et_pb_text', 'et_pb_image', 'et_pb_button', 'et_pb_blurb', 'et_pb_divider', 'et_pb_code', 'et_pb_cta',
	'et_pb_toggle', 'et_pb_accordion_item', 'et_pb_accordion', 'et_pb_tabs', 'et_pb_tab', 'et_pb_testimonial',
	'et_pb_social_media_follow', 'et_pb_social_media_follow_network', 'et_pb_fullwidth_header', 'et_pb_slider',
	'et_pb_slide', 'et_pb_contact_form', 'et_pb_contact_field', 'et_pb_menu', 'et_pb_number_counter', 'et_pb_circle_counter', 'et_pb_counters', 'et_pb_counter',
	'et_pb_countdown_timer', 'et_pb_heading', 'et_pb_icon', 'et_pb_search', 'et_pb_sidebar', 'et_pb_team_member', 'et_pb_pricing_tables', 'et_pb_pricing_item',
	'et_pb_pricing_table', 'et_pb_blog', 'et_pb_post_title', 'et_pb_fullwidth_post_title', 'et_pb_post_nav', 'et_pb_comments', 'et_pb_login', 'et_pb_fullwidth_code',
	'et_pb_fullwidth_image', 'et_pb_post_content', 'et_pb_fullwidth_post_content', 'et_pb_map', 'et_pb_fullwidth_map', 'et_pb_map_pin', 'et_pb_fullwidth_menu',
	'et_pb_portfolio', 'et_pb_filterable_portfolio'];

const MODULES = ['et_pb_accordion', 'et_pb_audio', 'et_pb_counters', 'et_pb_counter', 'et_pb_blog', 'et_pb_blurb', 'et_pb_button', 'et_pb_circle_counter',
	'et_pb_code', 'et_pb_comments', 'et_pb_contact_form', 'et_pb_contact_field', 'et_pb_signup_custom_field', 'et_pb_countdown_timer', 'et_pb_cta', 'et_pb_divider',
	'et_pb_filterable_portfolio', 'et_pb_fullwidth_code', 'et_pb_fullwidth_header', 'et_pb_fullwidth_image', 'et_pb_fullwidth_map', 'et_pb_fullwidth_menu',
	'et_pb_fullwidth_portfolio', 'et_pb_fullwidth_post_content', 'et_pb_fullwidth_post_slider', 'et_pb_fullwidth_post_title', 'et_pb_fullwidth_slider',
	'et_pb_gallery', 'et_pb_heading', 'et_pb_icon', 'et_pb_image', 'et_pb_login', 'et_pb_map', 'et_pb_map_pin', 'et_pb_menu', 'et_pb_number_counter',
	'et_pb_portfolio', 'et_pb_post_content', 'et_pb_post_slider', 'et_pb_post_title', 'et_pb_post_nav', 'et_pb_pricing_tables', 'et_pb_pricing_item',
	'et_pb_pricing_table', 'et_pb_search', 'et_pb_sidebar', 'et_pb_signup', 'et_pb_slider', 'et_pb_slide', 'et_pb_social_media_follow',
	'et_pb_social_media_follow_network', 'et_pb_tabs', 'et_pb_tab', 'et_pb_team_member', 'et_pb_testimonial', 'et_pb_text', 'et_pb_toggle',
	'et_pb_accordion_item', 'et_pb_video', 'et_pb_video_slider', 'et_pb_video_slider_item',
	// main-structure-elements.php
	'et_pb_section', 'et_pb_row', 'et_pb_row_inner', 'et_pb_column', 'et_pb_column_inner'];

// @ports wp-content/themes/Divi/includes/builder/functions.php et_builder_add_main_elements 4.27.6 (the names; most modules are
// not ported yet)
// What a module that is not ported yet would need first.
const NEEDS: Record<string, string> = {
	et_pb_audio: "WordPress's [audio] shortcode (wp_audio_shortcode: the MediaElement player's markup) and Divi's et-builder-mediaelement script",
	et_pb_gallery: "the media library's attachments in Divi's gallery image sizes (et-pb-gallery-module-image-portrait, et-pb-portfolio-image) with their srcset",
	et_pb_video: 'oEmbed (et_builder_get_oembed / wp_oembed_get) for a YouTube or Vimeo URL, and wp_video_shortcode for a video file',
	et_pb_video_slider: 'its slides\' oEmbed videos and thumbnails (et_builder_get_oembed, the video overlay images)',
	et_pb_video_slider_item: 'oEmbed (et_builder_get_oembed) and the video\'s thumbnail overlay',
	et_pb_signup: "the email providers' APIs and accounts (Mailchimp and the others: the lists it subscribes to), out of scope",
	et_pb_signup_custom_field: 'the Email Optin module (its providers\' custom fields)',
	et_pb_post_slider: "its post loop as slides: the featured images as slide backgrounds, the excerpts, the slider's buttons and meta",
	et_pb_fullwidth_post_slider: "its post loop as slides: the featured images as slide backgrounds, the excerpts, the slider's buttons and meta",
	et_pb_fullwidth_portfolio: 'its project carousel (the projects, their thumbnails and the auto-rotation)',
	et_pb_fullwidth_slider: "the Slider's slides in a fullwidth section (et_pb_slide inside et_pb_fullwidth_slider)",
	et_pb_row_inner: 'inner rows (specialty sections)',
	et_pb_column_inner: 'inner columns (specialty sections)',
};
for (const tag of MODULES) {
	if (PORTED.includes(tag)) continue;
	add_shortcode(tag, () => { throw new Error(`BINA's [${tag}] module is not ported yet${NEEDS[tag] ? ` (${NEEDS[tag]})` : ''}.`); }, THEME);
}
module_slugs.push(...MODULES);
