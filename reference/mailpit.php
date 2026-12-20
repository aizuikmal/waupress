<?php
// Reference only: send every email to Mailpit (http://localhost:8025).
// PHPMailer rejects the default wordpress@localhost, so use an address with a dot.
add_filter( 'wp_mail_from', fn() => 'wordpress@localhost.test' );
add_action( 'phpmailer_init', function ( $mailer ) {
	$mailer->isSMTP();
	$mailer->Host = 'mailpit';
	$mailer->Port = 1025;
} );
