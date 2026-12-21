// ← wp-content/themes/Divi/includes/builder/module/field/BoxShadow.php: the elements whose box shadow needs an overlay,
// for the front-end script.
import type { WP } from '../../../../../../../wp-settings';
import { wp_localize_script } from '../../../../../../../wp-includes/class-wp-scripts';
import { add_action } from '../../../../../../../wp-includes/plugin';
import { THEME } from '../../../../theme';
import { COMBINED_SCRIPT_HANDLE } from '../../framework';

// ET_Builder_Module_Field_BoxShadow::$elements: filled as modules render (no builder modules are ported yet).
const elements = new WeakMap<WP, unknown[]>();
export const box_shadow_elements = (wp: WP) => elements.get(wp) ?? elements.set(wp, []).get(wp)!;

// @ports wp-content/themes/Divi/includes/builder/module/field/BoxShadow.php _action_et_pb_box_shadow_overlay 4.27.6
add_action('wp_footer', '_action_et_pb_box_shadow_overlay', (wp: WP) => {
	wp_localize_script(wp, COMBINED_SCRIPT_HANDLE, 'et_pb_box_shadow_elements', box_shadow_elements(wp));
}, 10, THEME);
