// ← wp-content/themes/Divi/includes/builder/module/helpers/Slider.php: ET_Builder_Module_Helper_Slider, the slider modules' arrows
// and dots selectors (reapply_module_background_on_slide lives with the background styles, helpers/Background.ts).

// @ports wp-content/themes/Divi/includes/builder/module/helpers/Slider.php ET_Builder_Module_Helper_Slider::get_arrows_selector 4.27.6
export const get_arrows_selector = (prefix = '%%order_class%%') => [`${prefix} .et-pb-slider-arrows .et-pb-arrow-prev`, `${prefix} .et-pb-slider-arrows .et-pb-arrow-next`].join(',');

// @ports wp-content/themes/Divi/includes/builder/module/helpers/Slider.php ET_Builder_Module_Helper_Slider::get_dots_selector 4.27.6
export const get_dots_selector = (prefix = '%%order_class%%') => `${prefix} .et-pb-controllers a, ${prefix} .et-pb-controllers .et-pb-active-control`;
