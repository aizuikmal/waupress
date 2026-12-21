// ← wp-content/themes/Divi/includes/functions/sidebars.php
import { register_sidebar } from '../../../../../wp-includes/widgets';

// @ports wp-content/themes/Divi/includes/functions/sidebars.php et_widgets_init 4.27.6 (the theme's areas; the ones a
// site adds in the widgets screen, et_pb_widgets, come later)
register_sidebar('Divi', { name: 'Sidebar', id: 'sidebar-1', before_widget: '<div id="%1$s" class="et_pb_widget %2$s">', after_widget: '</div>', before_title: '<h4 class="widgettitle">', after_title: '</h4>' });
for (let n = 1; n <= 6; n++) {
	register_sidebar('Divi', { name: `Footer Area #${n}`, id: `sidebar-${n + 1}`, before_widget: '<div id="%1$s" class="fwidget et_pb_widget %2$s">', after_widget: '</div>', before_title: '<h4 class="title">', after_title: '</h4>' });
}
