// ← wp-content/themes/Divi/epanel/shortcodes/shortcodes.php: Elegant Themes' old content shortcodes ([box], [tabs],
// [one_half], …), which Divi still registers on init. Registered here under their names (the editors list them);
// what they print is not ported yet, so content using one fails loudly instead of showing the raw tag.
import { add_shortcode } from '../../../../../wp-includes/shortcodes';
import { THEME } from '../../theme';

const TAGS = ['digg', 'stumble', 'facebook', 'twitter', 'feedburner', 'retweet', 'protected', 'box', 'tooltip', 'learn_more', 'button', 'slide', 'tabs',
	'tabcontainer', 'imagetabcontainer', 'imagetabtext', 'tabtext', 'tabcontent', 'tab', 'imagetab', 'author', 'author_image', 'author_info', 'pricing_table',
	'custom_list', 'pricing', 'feature', 'dropcap', 'testimonial', 'quote', 'one_half', 'one_half_last', 'one_third', 'one_third_last', 'one_fourth',
	'one_fourth_last', 'two_third', 'two_third_last', 'three_fourth', 'three_fourth_last'];

// @ports wp-content/themes/Divi/functions.php et_divi_activate_features 4.27.6 (the names; the callbacks are not ported)
for (const tag of TAGS) add_shortcode(tag, () => { throw new Error(`Divi's [${tag}] shortcode is not ported yet.`); }, THEME);
