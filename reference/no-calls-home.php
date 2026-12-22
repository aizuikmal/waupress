<?php
/*
 * Plugin Name: No calls home
 * Description: The reference's Divi asks Elegant Themes for updates and gets an answer (a newer Divi). WauPress never
 * calls home, so that answer is dropped here and both sites report the same updates.
 */
add_filter( 'site_transient_update_themes', function ( $transient ) {
	if ( is_object( $transient ) && isset( $transient->response['Divi'] ) ) {
		unset( $transient->response['Divi'] );
	}
	return $transient;
} );
