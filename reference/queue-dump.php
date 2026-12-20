<?php
// Reference only, for porting a screen: with the cookie waupress_queue=1, wp-admin pages end with an
// HTML comment listing the scripts and styles they enqueued, in order. No effect otherwise.
add_action( 'admin_print_footer_scripts', function () {
	if ( empty( $_COOKIE['waupress_queue'] ) ) {
		return;
	}
	echo "\n<!-- waupress-queue " . wp_json_encode( array( 'scripts' => wp_scripts()->queue, 'styles' => wp_styles()->queue ) ) . " -->\n";
}, 1 );
