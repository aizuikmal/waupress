<?php
/*
 * Plugin Name: No calls home
 * Description: The reference's Divi asks Elegant Themes for updates and gets an answer (a newer Divi). WauPress never
 * calls home, so that answer is dropped here and both sites report the same updates. Divi's own update check (its
 * et_update_themes transient: the Visual Builder's "outdated version of the theme" warning; et_account_status set from
 * the answer) is not made at all, and a stored answer is dropped the same way.
 */
add_filter( 'pre_http_request', function ( $response, $args, $url ) {
	return false !== strpos( (string) wp_parse_url( $url, PHP_URL_HOST ), 'elegantthemes.com' ) ? new WP_Error( 'http_request_failed', 'No calls home.' ) : $response;
}, 10, 3 );
add_filter( 'site_transient_et_update_themes', function ( $transient ) {
	if ( is_object( $transient ) && isset( $transient->response['Divi'] ) ) {
		unset( $transient->response['Divi'] );
	}
	return $transient;
} );
add_filter( 'site_transient_update_themes', function ( $transient ) {
	if ( is_object( $transient ) && isset( $transient->response['Divi'] ) ) {
		unset( $transient->response['Divi'] );
	}
	return $transient;
} );
