// ← wp-content/themes/Divi/epanel/shortcodes/shortcodes.php: Elegant Themes' old content shortcodes ([box], [tabs],
// [one_half], …), which Divi still registers on init (et_divi_activate_features), with the legacy shortcode CSS and JS each
// enqueues (et_do_legacy_shortcode). Images resized through et_new_thumb_resize ([imagetab], a [testimonial] or
// [author_image] image) need et_resize_image, not ported yet.
import { add_shortcode, do_shortcode, shortcode_atts, shortcode_unautop, type ShortcodeAtts } from '../../../../../wp-includes/shortcodes';
import type { WP } from '../../../../../wp-settings';
import { add_action, do_action } from '../../../../../wp-includes/plugin';
import { esc_attr, esc_html } from '../../../../../html';
import { esc_url } from '../../../../../wp-includes/formatting';
import { get_permalink } from '../../../../../wp-includes/link-template';
import { THEME } from '../../theme';

// et_new_thumb_resize( $thumbnail, … ) of an image: et_resize_image, not ported yet ('' stays '').
const et_new_thumb_resize = (thumbnail: string) => {
	if (thumbnail !== '') throw new Error("Divi's et_new_thumb_resize of an image in a legacy shortcode (et_resize_image) is not ported yet.");
	return '';
};

// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_paragraph_br_fix 4.27.6
const et_paragraph_br_fix = (content: string, paragraph_tag = false) => {
	content = content.replace(/^<\/p>|^<br \/>|<p>$/g, '').replace(/<br \/>/g, '');
	if (paragraph_tag) content = content.replace(/<p>|<\/p>/g, '');
	return content.trim();
};
// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_content_helper 4.27.6
const et_content_helper = async (wp: WP, content: string | null) => et_paragraph_br_fix(await do_shortcode(wp, shortcode_unautop(wp, content ?? '')));

// " id='…'" when one is given; the class with a leading space, escaped.
const id_attr = (id: string) => (id !== '' ? ` id='${esc_attr(id)}'` : '');
const class_attr = (cls: string) => (cls !== '' ? esc_attr(` ${cls}`) : '');
// Each shortcode first fires et_do_legacy_shortcode (the legacy CSS and JS).
const legacy = (callback: (wp: WP, atts: ShortcodeAtts, content: string | null, tag: string) => Promise<string> | string) =>
	async (wp: WP, atts: ShortcodeAtts, content: string | null, tag: string) => { await do_action(wp, 'et_do_legacy_shortcode'); return callback(wp, atts, content, tag); };

const SHORTCODES: Record<string, (wp: WP, atts: ShortcodeAtts, content: string | null, tag: string) => Promise<string> | string> = {
	// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_digg 4.27.6
	digg: () => `<script type='text/javascript'>
(function() {
var s = document.createElement('SCRIPT'), s1 = document.getElementsByTagName('SCRIPT')[0];
s.type = 'text/javascript';
s.async = true;
s.src = 'http://widgets.digg.com/buttons.js';
s1.parentNode.insertBefore(s, s1);
})();
</script>
<a class='DiggThisButton DiggMedium'></a>`,
	// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_stumble 4.27.6
	stumble: () => "<script src='http://www.stumbleupon.com/hostedbadge.php?s=5' type='text/javascript'></script>",
	// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_facebook 4.27.6
	facebook: () => "<a name='fb_share' type='button_count' href='http://www.facebook.com/sharer.php'>Share</a><script src='http://static.ak.fbcdn.net/connect.php/js/FB.Share' type='text/javascript'></script>",
	// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_twitter 4.27.6
	twitter: (_wp, atts) => {
		const { name } = shortcode_atts({ name: 'name' }, atts);
		return `<script type='text/javascript' src='${esc_url(`http://twittercounter.com/embed/${name}/ffffff/111111`)}'></script>`;
	},
	// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_feedburner 4.27.6
	feedburner: (_wp, atts) => {
		const { name } = shortcode_atts({ name: 'name' }, atts);
		return `<a href='${esc_url(`http://feeds.feedburner.com/${name}`)}'><img src='${esc_url(`http://feeds.feedburner.com/~fc/${name}?bg=99CCFF&amp;fg=444444&amp;anim=0`)}' height='26' width='88' style='border:0' alt='' />
</a>`;
	},
	// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_retweet 4.27.6
	retweet: () => `<a href='http://twitter.com/share' class='twitter-share-button' data-count='vertical'>${esc_html('Tweet')}</a><script type='text/javascript' src='http://platform.twitter.com/widgets.js'></script>`,
	// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_protected 4.27.6 (no et_forms_scheme filters)
	protected: async (wp, _atts, content) => {
		if (wp.user) return et_content_helper(wp, content);
		const permalink = wp.globals.post ? get_permalink(wp, wp.globals.post) : '';
		return `<div class='et-protected'>
					<div class='et-protected-title'>${esc_html('Member Login')}</div>
					<div class='et-protected-form'>
						<form action='${esc_url(`${wp.siteurl}/wp-login.php`)}' method='post'>
							<p><label><span>${esc_html('Username: ')}</span><input type='text' name='log' id='log' value='' size='20' /><span class='et_protected_icon'></span></label></p>
							<p><label><span>${esc_html('Password: ')}</span><input type='password' name='pwd' id='pwd' size='20' /><span class='et_protected_icon et_protected_password'></span></label></p>
							<input type='submit' name='submit' value='${esc_html('Login')}' class='etlogin-button' />
							<input type='hidden' name='redirect_to' value='${esc_url(permalink)}'>
						</form>
					</div>
				</div>`;
	},
	// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_box 4.27.6
	box: async (wp, atts, content) => {
		const a = shortcode_atts({ type: 'shadow', id: '', class: '' }, atts);
		const inner = await et_content_helper(wp, content);
		const type = a.type !== '' ? esc_attr(`et-${a.type}`) : '';
		return `<div${id_attr(a.id)} class='et-box${class_attr(a.class)} ${type}'>
					<div class='et-box-content'>${await do_shortcode(wp, inner)}</div></div>`;
	},
	// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_tooltip 4.27.6
	tooltip: async (wp, atts, content) => {
		const a = shortcode_atts({ text: esc_html('Add a Tooltip Text'), id: '', class: '' }, atts);
		return `<span${id_attr(a.id)} class='et-tooltip${class_attr(a.class)}'>${await et_content_helper(wp, content)}<span class='et-tooltip-box'>${a.text}<span class='et-tooltip-arrow'></span></span></span>`;
	},
	// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_learnmore 4.27.6
	learn_more: async (wp, atts, content) => {
		const a = shortcode_atts({ caption: esc_html('Click here to learn more'), state: 'close', id: '', class: '' }, atts);
		const inner = await et_content_helper(wp, content);
		const divClass = `${a.state === 'close' ? 'et-learn-more' : 'et-learn-more et-open'} clearfix`;
		const hClass = a.state === 'close' ? 'heading-more' : 'heading-more open';
		return `<div${id_attr(a.id)} class='${divClass}${class_attr(a.class)}'>
					<h3 class='${hClass}'>${esc_html(a.caption)}<span class='et_learnmore_arrow'><span></span></span></h3>
					<div class='learn-more-content'>${inner}</div>
				</div>`;
	},
	// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_button 4.27.6
	button: async (wp, atts, content) => {
		const a = shortcode_atts({ link: '#', color: 'blue', type: 'small', icon: 'download', newwindow: 'no', id: '', class: '', br: 'no' }, atts);
		let output = '';
		const target = a.newwindow === 'yes' ? ' target="_blank"' : '';
		const inner = await et_content_helper(wp, content);
		const id = id_attr(a.id);
		if (a.type === 'small') output += `<a${id} href='${esc_url(a.link)}' class='${esc_attr(`small-button small${a.color}${a.class}`)}'${target}>${inner}</a>`;
		if (a.type === 'big') output += `<a${id} href='${esc_url(a.link)}' class='${esc_attr(`big-button big${a.color}${a.class}`)}'${target}>${inner}</a>`;
		if (a.type === 'icon') output += `<a${id} href='${esc_url(a.link)}' class='${esc_attr(`icon-button ${a.icon}-icon${a.class}`)}'${target}>${inner}<span class='et-icon'></span></a>`;
		if (a.br === 'yes') output += '<br class="clear"/>';
		return output;
	},
	// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_slide 4.27.6
	slide: async (wp, atts, content) => {
		const a = shortcode_atts({ id: '', class: '' }, atts);
		return `<div${id_attr(a.id)} class='et-slide${class_attr(a.class)}'>
					${await et_content_helper(wp, content)}
				</div>`;
	},
	// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_tabs 4.27.6
	tabs: async (wp, atts, content) => {
		const a = shortcode_atts({ fx: 'fade', auto: 'no', autospeed: '5000', id: '', slidertype: 'top tabs', class: '' }, atts);
		const auto = a.auto === 'no' ? 'false' : 'true';
		const inner = await et_content_helper(wp, content);
		const id = a.id !== '' ? ` id='${esc_attr(a.id)}'` : '';
		let cls = (a.class !== '' ? ` ${a.class}` : '') + ` et_sliderfx_${a.fx} et_sliderauto_${auto} et_sliderauto_speed_${a.autospeed}`;
		if (a.slidertype === 'top tabs') {
			cls += ' et_slidertype_top_tabs';
			return `
			<div class='${esc_attr(`et-tabs-container${cls}`)}'${id}>
				${inner}
			</div>`;
		}
		if (a.slidertype === 'left tabs') {
			cls += ' et_slidertype_left_tabs clearfix';
			return `
			<div class='${esc_attr(`tabs-left${cls}`)}'${id}>
				<div class='et_left_tabs_bg'></div>
				${inner}
			</div>`;
		}
		if (a.slidertype === 'simple') {
			cls += ' et_slidertype_simple';
			return `
		<div class='${esc_attr(`et-simple-slider${cls}`)}'${id}>
			<div class='et-simple-slides'>
				<div class='et-tabs-content-wrapper'>
					${inner}
				</div>
			</div>
		</div>
		`;
		}
		if (a.slidertype === 'images') {
			cls += ' et_slidertype_images';
			return `
		<div class='${esc_attr(`et-image-slider${cls}`)}'${id}>
			<div class='et-image-slides'>
				<div class='et-tabs-content-wrapper'>
					${inner}
				</div>
			</div>
		</div>
		`;
		}
		return ''; // ($output undefined: null)
	},
	// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_tabcontainer 4.27.6
	tabcontainer: async (wp, _atts, content) => `
		<ul class='et-tabs-control'>
			${await et_content_helper(wp, content)}
		</ul>`,
	// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_imagetabcontainer 4.27.6
	imagetabcontainer: async (wp, atts, content) => {
		const a = shortcode_atts({ id: '', class: '' }, atts);
		return `
		<div${id_attr(a.id)} class='controllers-wrapper${class_attr(a.class)}'>
			<div class='controllers'>
				<a class='left-arrow' href='#'>${esc_html('Previous')}</a>
				${await et_content_helper(wp, content)}
				<a class='right-arrow' href='#'>${esc_html('Next')}</a>
			</div>
			<div class='controllers-right'></div>
		</div>`;
	},
	// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_imagetabtext 4.27.6
	imagetabtext: async (wp, _atts, content) => `
		<a href='#' class='switch'>
			${await et_content_helper(wp, content)}
		</a>`,
	// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_tabtext 4.27.6
	tabtext: async (wp, atts, content) => {
		const a = shortcode_atts({ id: '', class: '' }, atts);
		return `
		<li${id_attr(a.id)}${a.class !== '' ? ` class='${esc_attr(a.class)}'` : ''}><a href='#'>
			${await et_content_helper(wp, content)}
		</a></li>`;
	},
	// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_tabcontent 4.27.6
	tabcontent: async (wp, atts, content) => {
		const a = shortcode_atts({ id: '', class: '' }, atts);
		return `
		<div${id_attr(a.id)} class='et-tabs-content${class_attr(a.class)}'>
			<div class='et-tabs-content-main-wrap'>
				<div class='et-tabs-content-wrapper'>
					${await et_content_helper(wp, content)}
				</div>
			</div>
		</div>`;
	},
	// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_tab 4.27.6
	tab: async (wp, atts, content) => {
		const a = shortcode_atts({ id: '', class: '' }, atts);
		return `
		<div${id_attr(a.id)} class='et_slidecontent${class_attr(a.class)}'>
			${await et_content_helper(wp, content)}
		</div>`;
	},
	// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_imagetab 4.27.6 (et_new_thumb_resize of its image: see above)
	imagetab: async (wp, atts, content) => {
		const a = shortcode_atts({ width: '', height: '', id: '', class: '', link: '', newwindow: '', alt: '' }, atts);
		const target = a.newwindow !== '' ? ' target="_blank"' : '';
		const inner = await et_content_helper(wp, content);
		return `
		<div${id_attr(a.id)} class='et_slidecontent et-image-slide${class_attr(a.class)}'>${a.link !== '' ? `<a href='${esc_url(a.link)}'${target}>` : ''}${et_new_thumb_resize(inner)}<span class='et-image-overlay'> </span>${a.link !== '' ? '</a>' : ''}</div>`;
	},
	// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_author 4.27.6
	author: async (wp, atts, content) => {
		const a = shortcode_atts({ id: '', class: '', name: '', description: '' }, atts);
		return `
		<div${id_attr(a.id)} class='author-shortcodes${class_attr(a.class)}'>
			<div class='author-inner'>
				${await et_content_helper(wp, content)}
			</div>
		</div>`;
	},
	// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_author_image 4.27.6 (et_new_thumb_resize of its image: see above)
	author_image: async (wp, atts, content) => {
		const a = shortcode_atts({ timthumb: 'on' }, atts);
		const inner = await et_content_helper(wp, content);
		const src = a.timthumb === 'on' ? et_new_thumb_resize(inner) : inner;
		return `
		<div class='author-image'>
			<img src='${esc_attr(src)}' alt='' />
			<div class='author-overlay'></div>
		</div>`;
	},
	// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_author_info 4.27.6
	author_info: async (wp, _atts, content) => `
		<div class='author-info'>
			${await et_content_helper(wp, content)}
		</div>`,
	// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_pricing_table 4.27.6
	pricing_table: async (wp, _atts, content) => `
		<div class='et-pricing clearfix'>
			${await et_content_helper(wp, content)}
		</div>`,
	// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_custom_list 4.27.6
	custom_list: async (wp, atts, content) => {
		const a = shortcode_atts({ type: 'checkmark' }, atts);
		const inner = await et_content_helper(wp, content);
		return `
		<div class='et-custom-list${a.type !== 'checkmark' ? ` etlist-${esc_attr(a.type)}` : ''}'>
			${inner}
		</div>`;
	},
	// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_pricing 4.27.6
	pricing: async (wp, atts, content) => {
		const a = shortcode_atts({ price: '19.95', title: 'professional', desc: '', url: '#', window: '', moretext: esc_html('Join Now'), type: 'small', currency: '$' }, atts);
		const inner = await et_content_helper(wp, content);
		const price_array = a.price.split(a.price.includes('.') ? '.' : ',');
		const link_target = a.window === 'new' ? ' target="_blank"' : '';
		const type = a.type === 'big' ? ' pricing-big' : '';
		return `
		<div class='${esc_attr(`pricing-table${type}`)}'>
			<div class='pricing-table-wrap'>
				<div class='pricing-heading'>
					<h2 class='pricing-title'>${esc_html(a.title)}</h2>
					<p>${esc_html(a.desc)}</p>
				</div>

				<div class='pricing-content'>
					<ul class='pricing'>
						${inner}
					</ul>
				</div>

				<div class='pricing-content-bottom'>
					<span class='et-price'><span class='dollar-sign'>${esc_html(a.currency)}</span>${esc_html(price_array[0])}<sup>${esc_html(price_array[1] ?? '')}</sup></span>
				</div>

				<a href='${esc_url(a.url)}' class='icon-button'${link_target}>${esc_html(a.moretext)}</a>
			</div>
		</div>`;
	},
	// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_pricing_feature 4.27.6
	feature: async (wp, atts, content) => {
		const a = shortcode_atts({ checkmark: 'normal' }, atts);
		return `<li${a.checkmark === 'x' ? ' class="x-mark"' : ''}>${await et_content_helper(wp, content)}<span class='pricing-mark'></span></li>`;
	},
	// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_dropcap 4.27.6
	dropcap: async (wp, atts, content) => {
		const a = shortcode_atts({ style: '', id: '', class: '' }, atts);
		const inner = await et_content_helper(wp, content);
		return `<span${id_attr(a.id)} class='et-dropcap${class_attr(a.class)}'${a.style !== '' ? ` style="${esc_attr(a.style)}"` : ''}>${inner}</span>`;
	},
	// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_testimonial 4.27.6 (et_new_thumb_resize of its image: see above)
	testimonial: async (wp, atts, content) => {
		const a = shortcode_atts({ style: '', id: '', class: '', author: '', company: '', image: '', timthumb: 'on' }, atts);
		const inner = await et_content_helper(wp, content);
		const style = a.style !== '' ? ` style="${esc_attr(a.style)}"` : '';
		const author = a.author !== '' ? `<span class='t-author'>${esc_html(a.author)}</span>` : '';
		const company = a.company !== '' ? `<span class='t-position'>${esc_html(a.company)}</span>` : '';
		let image_markup = '';
		if (a.image !== '') {
			const image = a.timthumb === 'on' ? et_new_thumb_resize(a.image) : a.image;
			image_markup = `
			<div class='t-img'>
				<img src='${esc_attr(image)}' alt='${esc_attr(a.author)}' />
				<span class='t-overlay'></span>
			</div>
		`;
		}
		return `
		<div${id_attr(a.id)} class='et-testimonial-box${class_attr(a.class)}'${style}>
			<div class='et-testimonial-author-info clearfix'>
				${image_markup}
				${author}
				${company}
			</div>

			<div class='et-testimonial clearfix'>
				${inner}
			</div>

		    <div class='t-bottom-arrow'></div>
		</div>`;
	},
	// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_quote 4.27.6 (no bbPress)
	quote: async (wp, atts, content) => {
		const a = shortcode_atts({ style: '', id: '', class: '', type: 'normal' }, atts);
		const inner = await et_content_helper(wp, content);
		const style = a.style !== '' ? ` style="${esc_attr(a.style)}"` : '';
		const cls = a.type === 'center' ? ' quote-center' : class_attr(a.class);
		return `
		<div${id_attr(a.id)} class='et_quote${cls}'${style}>
			<div class='et_right_quote'>
				${inner}
				${a.type === 'center' ? "<span class='et_quote_additional_sign'></span>" : ''}
			</div>
			<span class='et_quote_sign'></span>
		</div>
	`;
	},
};
// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_columns 4.27.6
const et_columns = async (wp: WP, atts: ShortcodeAtts, content: string | null, tag: string) => {
	const a = shortcode_atts({ id: '', class: '' }, atts);
	const inner = await et_content_helper(wp, content);
	const last = tag.includes('_last');
	const name = last ? tag.replace('_last', ' et_column_last') : tag;
	let output = `<div${id_attr(a.id)} class='${esc_attr(name + a.class)}'>
					${inner}
				</div>`;
	if (last) output += "<div class='clear'></div>";
	return output;
};
for (const tag of ['one_half', 'one_half_last', 'one_third', 'one_third_last', 'one_fourth', 'one_fourth_last', 'two_third', 'two_third_last', 'three_fourth', 'three_fourth_last']) SHORTCODES[tag] = et_columns;

// @ports wp-content/themes/Divi/functions.php et_divi_activate_features 4.27.6 (shortcodes.php's add_shortcode calls, in its order)
const TAGS = ['digg', 'stumble', 'facebook', 'twitter', 'feedburner', 'retweet', 'protected', 'box', 'tooltip', 'learn_more', 'button', 'slide', 'tabs',
	'tabcontainer', 'imagetabcontainer', 'imagetabtext', 'tabtext', 'tabcontent', 'tab', 'imagetab', 'author', 'author_image', 'author_info', 'pricing_table',
	'custom_list', 'pricing', 'feature', 'dropcap', 'testimonial', 'quote', 'one_half', 'one_half_last', 'one_third', 'one_third_last', 'one_fourth',
	'one_fourth_last', 'two_third', 'two_third_last', 'three_fourth', 'three_fourth_last'];
for (const tag of TAGS) add_shortcode(tag, legacy(SHORTCODES[tag]), THEME);

// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_init_shortcodes 4.27.6 (admin_head of the editing screens,
// the classic editor only; its TinyMCE buttons and plugin come with WordPress's Visual editor)
// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_add_simple_buttons 4.27.6 (wp_print_scripts( 'quicktags' ),
// then the quicktags buttons, as the reference prints them: classic-editor.json)
// @ports wp-content/themes/Divi/epanel/shortcodes/shortcodes.php et_advanced_buttons 4.27.6 (on edit_form_advanced / edit_page_form)
// (et_init_shortcodes' conditions; et_advanced_buttons asks them itself, as this port makes the page's body before its head)
async function shortcodes_on(wp: WP): Promise<boolean> {
	if (!['/wp-admin/post-new.php', '/wp-admin/page-new.php', '/wp-admin/post.php', '/wp-admin/page.php'].includes(wp.url.pathname)) return false;
	if (wp.globals.use_block_editor !== false) return false; // et_core_is_gutenberg_enabled()
	const { current_user_can } = await import('../../../../../wp-includes/capabilities');
	return (await current_user_can(wp, 'edit_posts')) && current_user_can(wp, 'edit_pages');
}
add_action('admin_head', 'et_init_shortcodes', async (wp: WP) => {
	if (!(await shortcodes_on(wp))) return '';
	const { default: CLASSIC } = await import('../../includes/builder/feature/classic-editor.json', { with: { type: 'json' } }); // (only here)
	if (!CLASSIC.version) throw new Error("BINA's classic screen is not dumped yet (npm run upstream divi-classic).");
	// wp_print_scripts() fires wp_print_scripts, so WordPress's just-in-time localizations are added again
	const { print_queue, wp_just_in_time_script_localization_again } = await import('../../../../../wp-includes/class-wp-scripts');
	wp_just_in_time_script_localization_again(wp);
	return print_queue(wp, 'scripts', 1, ['quicktags']) + CLASSIC.simple_buttons;
}, 10, THEME);
for (const hook of ['edit_form_advanced', 'edit_page_form']) {
	add_action(hook, 'et_advanced_buttons', async (wp: WP) => {
		if (!(await shortcodes_on(wp))) return '';
		const { default: CLASSIC } = await import('../../includes/builder/feature/classic-editor.json', { with: { type: 'json' } });
		return CLASSIC.advanced_buttons;
	}, 10, THEME);
}
