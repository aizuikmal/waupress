// ← wp-content/themes/Divi/includes/builder/module/SocialMediaFollowItem.php: ET_Builder_Module_Social_Media_Follow_Item, a
// Social Media Follow module's network (et_pb_social_media_follow_network): its link, follow button and the network's
// color (saved with the network as its background_color). Ported with its default settings and its main attributes
// (social_network, url, the Skype account and action, background_color, the content) and its icon color (per device, hover
// and sticky: in a sticky Social Media Follow) and sizes: no padding.
import type { WP } from '../../../../../../wp-settings';
import { esc_attr, esc_html } from '../../../../../../html';
import { esc_url, sanitize_text_field, wp_strip_all_tags } from '../../../../../../wp-includes/formatting';
import { add_shortcode, type ShortcodeAtts } from '../../../../../../wp-includes/shortcodes';
import { THEME } from '../../../theme';
import {
	_render, add_classname, generate_styles, get_parallax_image_background, module_classname, remove_classname, set_style, video_background, type Element,
} from '../class-et-builder-element';
import { et_pb_multi_view_options, has_value, render_attrs, set_custom_prop } from './helpers/MultiViewOptions';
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

// @ports wp-content/themes/Divi/includes/builder/feature/icon-manager/ExtendedFontIcons.php et_pb_get_social_net_divi_icons 4.27.6
// (the networks of icons_base_social)
export const et_pb_get_social_net_divi_icons = () => ['pinterest', 'linkedin', 'tumblr', 'skype', 'flikr', 'myspace', 'dribbble', 'youtube', 'vimeo'];

// @ports wp-content/themes/Divi/includes/builder/module/SocialMediaFollowItem.php ET_Builder_Module_Social_Media_Follow_Item::get_network_name 4.27.6
const get_network_name = (network: string) => NETWORKS[network] ?? network;

// @ports wp-content/themes/Divi/includes/builder/module/SocialMediaFollowItem.php ET_Builder_Module_Social_Media_Follow_Item::render 4.27.6
// (default settings and the main attributes: see the top of this file)
async function render(wp: WP, el: Element, _attrs: ShortcodeAtts, content: string, render_slug: string): Promise<string> {
	const link = social_media_follow_globals(wp).et_pb_social_media_follow_link ?? { url_new_window: '', follow_button: {} };
	const multi_view = et_pb_multi_view_options(el);
	set_custom_prop(multi_view, 'follow_button', link.follow_button);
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
		const follow_button_multi_view_attr = await render_attrs(wp, multi_view, { visibility: { follow_button: 'on' } });
		follow_button = `<a href="${!is_skype ? esc_url(url) : skype_url}" class="follow_button" title="${network_name}"${link.url_new_window === 'on' ? ' target="_blank"' : ''}${follow_button_multi_view_attr}>${esc_html('Follow')}</a>`;
	}
	if ((el.props.custom_padding ?? '') !== '' || (el.props.custom_padding_tablet ?? '') !== '' || (el.props.custom_padding_phone ?? '') !== '') {
		set_style(wp, render_slug, { selector: '.et_pb_social_media_follow li%%order_class%% a', declaration: 'width: auto; height: auto;' });
	}
	// Icon Color.
	await generate_styles(wp, el, { base_attr_name: 'icon_color', selector: '.et_pb_social_media_follow %%order_class%%.et_pb_social_icon .icon:before',
		hover_selector: '.et_pb_social_media_follow %%order_class%%.et_pb_social_icon:hover .icon:before', sticky_pseudo_selector_location: 'prefix', css_property: 'color', render_slug,
		type: 'color', is_sticky_module: !!social_media_follow_globals(wp).et_pb_social_media_follow_sticky });
	// Icon Size.
	if (el.props.use_icon_font_size !== 'off') {
		// Calculate icon size + its wrapper dimension.
		await generate_styles(wp, el, {
			base_attr_name: 'icon_font_size', selector: '.et_pb_social_media_follow %%order_class%% .icon:before', selector_wrapper: '.et_pb_social_media_follow %%order_class%% .icon',
			hover_pseudo_selector_location: 'suffix', sticky_pseudo_selector_location: 'prefix', render_slug, type: 'range', css_property: 'right',
			is_sticky_module: !!social_media_follow_globals(wp).et_pb_social_media_follow_sticky,
			// Processor required is 100% identical to social media follow module's. Thus it is being re-used.
			processor: 'process_social_media_icon_font_size',
		});
	}
	const video = await video_background(wp, el);
	const parallax_image_background = await get_parallax_image_background(wp, el);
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
		social_network: ['', ...Object.keys(NETWORKS)], url: null, skype_url: null, skype_action: ['call', 'chat'], follow_button: ['on', 'off'],
		url_new_window: ['on', 'off'], icon_color: null, use_icon_font_size: ['on', 'off'], icon_font_size: null,
	}, // (background_color, every variant: the background processor's)
	responsive: ['icon_color', 'icon_font_size'], hover: ['icon_color', 'icon_font_size'], sticky: ['icon_color', 'icon_font_size'],
	defaults: {
		social_network: '', url: '#', skype_url: '', skype_action: 'call', icon_color: '', use_icon_font_size: 'off', icon_font_size: '', background_color: '', follow_button: '',
		url_new_window: '', module_id: '',
	},
}), THEME);
