// ← wp-content/themes/Divi/includes/builder/ab-testing.php: the split test's tracking shortcode (the rest of A/B testing is
// not in this port).
import { esc_attr } from '../../../../../html';
import { add_shortcode, shortcode_atts } from '../../../../../wp-includes/shortcodes';
import { THEME } from '../../theme';

// @ports wp-content/themes/Divi/includes/builder/ab-testing.php et_pb_split_track 4.27.6
add_shortcode('et_pb_split_track', (_wp, atts) => {
	const settings = shortcode_atts({ id: '' }, atts);
	return `<div class="et_pb_ab_split_track" style="display:none;" data-test_id="${esc_attr(settings.id)}"></div>`;
}, THEME);
