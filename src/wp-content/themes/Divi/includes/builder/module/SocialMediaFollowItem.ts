// ← wp-content/themes/Divi/includes/builder/module/SocialMediaFollowItem.php: ET_Builder_Module_Social_Media_Follow_Item, a
// Social Media Follow module's network (et_pb_social_media_follow_network): its link, follow button and the network's
// color (saved with the network as its background_color). Ported with its default settings and its main attributes
// (social_network, url, the Skype account and action, background_color, the content): no icon colors or sizes, no
// padding.
import type { WP } from '../../../../../../wp-settings';
import { esc_attr, esc_html } from '../../../../../../html';
import { esc_url, sanitize_text_field, wp_strip_all_tags } from '../../../../../../wp-includes/formatting';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import {
	_render, add_classname, generate_styles, get_parallax_image_background, module_classname, remove_classname, video_background, type Element,
} from '../class-et-builder-element';
import { process_advanced_background_options } from './helpers/Background';
import { et_pb_multi_view_options, has_value } from './helpers/MultiViewOptions';
import { social_media_follow_globals } from './SocialMediaFollow';

// The social_network field's options: each network's name (and its color, which the Visual Builder saves as the
// network's background_color).
const NETWORKS: Record<string, string> = {
	amazon: 'Amazon', bandcamp: 'Bandcamp', behance: 'Behance', bitbucket: 'BitBucket', buffer: 'Buffer', codepen: 'CodePen', deviantart: 'DeviantArt',
	dribbble: 'dribbble', facebook: 'Facebook', flikr: 'Flickr', flipboard: 'FlipBoard', foursquare: 'Foursquare', github: 'GitHub', goodreads: 'Goodreads',
	google: 'Google', houzz: 'Houzz', instagram: 'Instagram', itunes: 'iTunes', last_fm: 'Last.fm', line: 'Line', linkedin: 'LinkedIn', medium: 'Medium',
	meetup: 'Meetup', myspace: 'MySpace', odnoklassniki: 'Odnoklassniki', patreon: 'Patreon', periscope: 'Periscope', pinterest: 'Pinterest', quora: 'Quora',
	reddit: 'Reddit', researchgate: 'ResearchGate', rss: 'RSS', skype: 'skype', snapchat: 'Snapchat', soundcloud: 'SoundCloud', spotify: 'Spotify',
	steam: 'Steam', telegram: 'Telegram', tiktok: 'TikTok', tripadvisor: 'TripAdvisor', tumblr: 'tumblr', twitch: 'Twitch', twitter: 'X', vimeo: 'Vimeo',
	vk: 'VK', weibo: 'Weibo', whatsapp: 'WhatsApp', xing: 'XING', yelp: 'Yelp', youtube: 'Youtube',
};

// @ports wp-content/themes/Divi/includes/builder/feature/icon-manager/ExtendedFontIcons.php et_pb_get_social_net_fa_icons 4.27.6
export const et_pb_get_social_net_fa_icons = () => ['amazon', 'bandcamp', 'telegram', 'bitbucket', 'behance', 'buffer', 'codepen', 'deviantart', 'flipboard',
	'foursquare', 'github', 'goodreads', 'google', 'houzz', 'itunes', 'last_fm', 'line', 'medium', 'meetup', 'odnoklassniki', 'patreon', 'periscope', 'quora',
	'researchgate', 'reddit', 'snapchat', 'soundcloud', 'spotify', 'steam', 'tripadvisor', 'tiktok', 'twitch', 'vk', 'weibo', 'whatsapp', 'xing', 'yelp'];

// @ports wp-content/themes/Divi/includes/builder/module/SocialMediaFollowItem.php ET_Builder_Module_Social_Media_Follow_Item::get_network_name 4.27.6
const get_network_name = (network: string) => NETWORKS[network] ?? network;

// @ports wp-content/themes/Divi/includes/builder/module/SocialMediaFollowItem.php ET_Builder_Module_Social_Media_Follow_Item::render 4.27.6
// (default settings and the main attributes: see the top of this file)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, content: string, render_slug: string): Promise<string> {
	const link = social_media_follow_globals(wp).et_pb_social_media_follow_link ?? { url_new_window: '', follow_button: '' };
	const multi_view = et_pb_multi_view_options(el);
	multi_view.custom_props.follow_button = link.follow_button; // set_custom_prop()
	const { social_network, url } = el.props;
	let skype_url = el.props.skype_url;
	let follow_button = '';
	let is_skype = false;
	const network_name = esc_attr(get_network_name(wp_strip_all_tags(content).replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, '')));
	if (social_network === 'skype') {
		skype_url = `skype:${sanitize_text_field(skype_url)}?${sanitize_text_field(el.props.skype_action)}`;
		is_skype = true;
	}
	if (has_value(multi_view, 'follow_button', 'on')) {
		const follow_button_multi_view_attr = ''; // render_attrs( visibility ): one view
		follow_button = `<a href="${!is_skype ? esc_url(url) : skype_url}" class="follow_button" title="${network_name}"${link.url_new_window === 'on' ? ' target="_blank"' : ''}${follow_button_multi_view_attr}>${esc_html('Follow')}</a>`;
	}
	// Custom padding (width: auto; height: auto): not ported yet. Icon Color (no value with default settings); Icon
	// Size: use_icon_font_size is not ported yet (off).
	await generate_styles(wp, el, { base_attr_name: 'icon_color', selector: '.et_pb_social_media_follow %%order_class%%.et_pb_social_icon .icon:before', css_property: 'color', render_slug, type: 'color' });
	const video = video_background(el);
	const parallax_image_background = get_parallax_image_background(el);
	const social_network_link_url = !is_skype ? esc_url(url) : skype_url;
	const social_network_link_target = link.url_new_window === 'on' ? ' target="_blank"' : '';
	// Module classnames
	add_classname(el, ['et_pb_social_icon', 'et_pb_social_network_link']);
	if (social_network !== '') {
		add_classname(el, ` et-social-${esc_attr(social_network)}`);
		if (et_pb_get_social_net_fa_icons().includes(social_network)) add_classname(el, 'et-pb-social-fa-icon');
	}
	// Remove automatically added classnames
	remove_classname(el, [render_slug, 'et_pb_module', 'et_pb_section_video', 'et_pb_preload', 'et_pb_section_parallax']);
	// Format i18n link title and text (visible, but ignored by screen readers)
	const social_network_link_title = esc_html('Follow on %s').replace('%s', network_name);
	const social_network_link_text = esc_html('Follow');
	// Prepare CSS classes for the link
	const link_classes = ['icon', 'et_pb_with_border'];
	if (video !== '') link_classes.push('et_pb_section_video', 'et_pb_preload', video);
	if (parallax_image_background !== '') link_classes.push('et_pb_section_parallax');
	const social_network_link_classes = link_classes.join(' ');
	return `<li
            class='${module_classname(el)}'><a
              href='${social_network_link_url}'
              class='${social_network_link_classes}'
              title='${social_network_link_title}'
              ${social_network_link_target}>${parallax_image_background}<span
                class='et_pb_social_media_follow_network_name'
                aria-hidden='true'
                >${social_network_link_text}</span></a>${follow_button}</li>`;
}

// ET_Builder_Element::__construct: the shortcode, with the attributes BINA renders (follow_button and url_new_window are
// the module's, which the Visual Builder also saves on its networks; the render reads the module's).
add_shortcode('et_pb_social_media_follow_network', (wp, atts, content) => _render(wp, 'et_pb_social_media_follow_network', atts, content ?? '', render, {
	is_structure_element: false, child: true,
	allowed: {
		social_network: ['', ...Object.keys(NETWORKS)], url: null, skype_url: null, skype_action: ['call', 'chat'], background_color: null, follow_button: ['on', 'off'],
		url_new_window: ['on', 'off'],
	},
	defaults: {
		social_network: '', url: '#', skype_url: '', skype_action: 'call', icon_color: '', use_icon_font_size: 'off', background_color: '', follow_button: '',
		url_new_window: '', module_id: '',
	},
	// process_advanced_background_options(): the network's color, on its icon (css.important 'all').
	process_additional_options: (wp, el, render_slug) => process_advanced_background_options(wp, el, render_slug, '%%order_class%% a.icon', true),
}), THEME);
