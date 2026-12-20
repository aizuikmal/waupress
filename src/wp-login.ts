// ← wp-login.php: log in, log out, lost password (screen).
import type { Context } from 'hono';
import { brand } from './brand';
import { html, raw, type Html } from './html';
import { wp_check_password, getCookie, TEST_COOKIE, wp_set_auth_cookie, wp_logout, wp_verify_nonce, wp_create_nonce } from './wp-includes/pluggable';
import { wp_authenticate, type LoginError } from './wp-includes/user';
import { admin_url, home_url, nocache_headers, site_url, type WP } from './wp-settings';
import { wp_nonce_ays } from './wp-includes/functions';

type Notice = { errors?: LoginError[]; message?: string };

// @ports wp-login.php login_header 7.2
function login_header(wp: WP, title: string, action: string, notice: Notice): Html {
	const blogname = wp.options.get('blogname') ?? '';
	const { errors = [], message } = notice;
	const errorBox = errors.length === 1
		? html`<div class="notice notice-error" id="login_error"><p>${raw(errors[0].message)}</p></div>`
		: errors.length > 1
			? html`<div class="notice notice-error" id="login_error"><ul class="login-error-list">${errors.map(e => html`<li>${raw(e.message)}</li>`)}</ul></div>`
			: '';
	const messageBox = message ? html`<div class="notice notice-info message"${action === 'login' ? raw(' id="login-message"') : ''}><p>${raw(message)}</p></div>` : '';
	const css: [string, string][] = [['dashicons', 'wp-includes/css/dashicons.min.css'], ['buttons', 'wp-includes/css/buttons.min.css'],
		['forms', 'wp-admin/css/forms.min.css'], ['l10n', 'wp-admin/css/l10n.min.css'],
		['wp-base-styles', 'wp-includes/css/dist/base-styles/admin-schemes.min.css'], ['wp-tooltip', 'wp-admin/css/wp-tooltip.min.css'],
		['login', 'wp-admin/css/login.min.css']];
	return html`<!DOCTYPE html>
	<html lang="en-US">
	<head>
	<meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
	<title>${raw(title)} &lsaquo; ${blogname} &#8212; ${brand.name}</title>
	<meta name='robots' content='max-image-preview:large, noindex, noarchive' />
${css.map(([id, href]) => html`<link rel='stylesheet' id='${id}-css' href='${site_url(wp, href)}?ver=7.2' media='all' />\n`)}	<style>.login h1 a{background-image:url("${raw(brand.logo)}");}</style>
	<meta name='referrer' content='strict-origin-when-cross-origin' />
		<meta name="viewport" content="width=device-width, initial-scale=1.0" />
		</head>
	<body class="login no-js login-action-${action} wp-core-ui admin-color-modern locale-en-us">
	<script>
document.body.className = document.body.className.replace('no-js','js');
</script>

				<h1 class="screen-reader-text">${raw(title)}</h1>
			<div id="login">
		<h1 role="presentation" class="wp-login-logo"><a href="${brand.url}">Powered by ${brand.name}</a></h1>
	${errorBox}${messageBox}
`;
}

// @ports wp-login.php login_footer 7.2
function login_footer(wp: WP, shake: boolean, afterLogin: Html | '' = ''): Html {
	const blogname = wp.options.get('blogname') ?? '';
	const js = (id: string, src: string, ver: string) => html`<script id="${id}-js" src="${site_url(wp, src)}?ver=${ver}"></script>\n`;
	return html`		<p id="backtoblog">
			<a href="${home_url(wp)}">&larr; Go to ${blogname}</a>		</p>
			</div>
		${afterLogin}${shake ? raw(`
	<script>
document.querySelector('form').classList.add('shake');
</script>`) : ''}
	${js('clipboard', 'wp-includes/js/clipboard.min.js', '2.0.11')}${js('jquery-core', 'wp-includes/js/jquery/jquery.min.js', '3.7.1')}${js('jquery-migrate', 'wp-includes/js/jquery/jquery-migrate.min.js', '3.6.0')}<script id="zxcvbn-async-js-extra">var _zxcvbnSettings = ${raw(JSON.stringify({ src: site_url(wp, 'wp-includes/js/zxcvbn.min.js') }))};</script>
${js('zxcvbn-async', 'wp-includes/js/zxcvbn-async.min.js', '1.0')}${js('wp-hooks', 'wp-includes/js/dist/hooks.min.js', 'f0f188028580e8dc1255')}${js('wp-i18n', 'wp-includes/js/dist/i18n.min.js', '1dfe7db3940c23ea9216')}<script id="wp-i18n-js-after">wp.i18n.setLocaleData( { 'text direction\\u0004ltr': [ 'ltr' ] } );</script>
<script id="password-strength-meter-js-extra">var pwsL10n = {"unknown":"Password strength unknown","short":"Very weak","bad":"Weak","good":"Medium","strong":"Strong","mismatch":"Mismatch"};</script>
${js('password-strength-meter', 'wp-admin/js/password-strength-meter.min.js', '7.2')}${js('underscore', 'wp-includes/js/underscore.min.js', '1.13.8')}<script id="wp-util-js-extra">var _wpUtilSettings = {"ajax":{"url":"/wp-admin/admin-ajax.php"}};</script>
${js('wp-util', 'wp-includes/js/wp-util.min.js', '7.2')}${js('wp-dom-ready', 'wp-includes/js/dist/dom-ready.min.js', '3fe927cab37bf38d6a23')}${js('wp-a11y', 'wp-includes/js/dist/a11y.min.js', '31c6cec5a4ff7aff483d')}<script id="user-profile-js-extra">var userProfileL10n = ${raw(JSON.stringify({ user_id: '0', nonce: wp_create_nonce(wp, 'reset_password_for_0') }))};</script>
${js('user-profile', 'wp-admin/js/user-profile.min.js', '7.2')}${js('wp-tooltip', 'wp-includes/js/wp-tooltip.js', '7.2')}
	</body>
	</html>`;
}

function respond(c: Context, wp: WP, body: Html, status = 200) {
	const headers = new Headers({ ...nocache_headers, 'Content-Type': 'text/html; charset=UTF-8', 'X-Frame-Options': 'SAMEORIGIN' });
	headers.append('Set-Cookie', `${TEST_COOKIE}=WP%20Cookie%20check; Path=/; HttpOnly`);
	for (const ck of wp.cookies) headers.append('Set-Cookie', ck);
	return new Response(body.value, { status, headers });
}

// @ports wp-includes/pluggable.php wp_safe_redirect 7.2
export function wp_safe_redirect(wp: WP, location: string, fallback = admin_url(wp)): Response {
	let target = fallback;
	try { if (new URL(location, wp.siteurl).origin === new URL(wp.siteurl).origin) target = new URL(location, wp.siteurl).href; } catch { /* keep fallback */ }
	const headers = new Headers({ ...nocache_headers, Location: target });
	for (const ck of wp.cookies) headers.append('Set-Cookie', ck);
	return new Response(null, { status: 302, headers });
}

export async function wpLogin(c: Context, wp: WP): Promise<Response> {
	const action = wp.url.searchParams.get('action') ?? 'login';
	const form = c.req.method === 'POST' ? await c.req.parseBody() : {};
	const post = (k: string) => (typeof form[k] === 'string' ? (form[k] as string) : undefined);

	if (action === 'logout') {
		if (!wp_verify_nonce(wp, wp.url.searchParams.get('_wpnonce'), 'log-out')) return wp_nonce_ays(wp, 'log-out');
		await wp_logout(wp);
		return wp_safe_redirect(wp, 'wp-login.php?loggedout=true&wp_lang=en_US');
	}

	if (action === 'lostpassword' || action === 'retrievepassword') {
		const message = 'Please enter your username or email address. You will receive an email message with instructions on how to reset your password.';
		return respond(c, wp, html`${login_header(wp, 'Lost Password', 'lostpassword', { message })}
		<form name="lostpasswordform" id="lostpasswordform" action="${site_url(wp, 'wp-login.php?action=lostpassword')}" method="post">
			<p>
				<label for="user_login">Username or Email Address</label>
				<input type="text" name="user_login" id="user_login" class="input ltr" value="" size="20" autocapitalize="off" autocomplete="username" required="required" />
			</p>
						<input type="hidden" name="redirect_to" value="" />
			<p class="submit">
				<input type="submit" name="wp-submit" id="wp-submit" class="button button-primary button-large" value="Get New Password" />
			</p>
		</form>

		<p id="nav">
			<a class="wp-login-log-in" href="${site_url(wp, 'wp-login.php')}">Log in</a>
					</p>
		${login_footer(wp, false, raw(`<script>
		try{document.getElementById('user_login').focus();}catch(e){}
</script>`))}`);
	}

	// action=login
	const redirect_to = post('redirect_to') ?? wp.url.searchParams.get('redirect_to') ?? admin_url(wp);
	let errors: LoginError[] = [];
	let user_login = '';
	if (c.req.method === 'POST') {
		const result = await wp_authenticate(wp.db, post('log') ?? '', post('pwd') ?? '', site_url(wp, 'wp-login.php?action=lostpassword'), wp_check_password);
		if (post('testcookie') && !getCookie(wp, TEST_COOKIE)) {
			errors = [{ code: 'test_cookie', message: `<strong>Error:</strong> Cookies are blocked or not supported by your browser. You must <a href="https://developer.wordpress.org/advanced-administration/wordpress/cookies/#enable-cookies-in-your-browser">enable cookies</a> to use ${brand.name}.` }];
		} else if (Array.isArray(result)) {
			errors = result;
			if (['incorrect_password', 'empty_password'].includes(result[0].code)) user_login = post('log') ?? '';
		} else {
			await wp_set_auth_cookie(wp, result, post('rememberme') === 'forever');
			return wp_safe_redirect(wp, redirect_to);
		}
	}
	const message = wp.url.searchParams.get('loggedout') === 'true' ? 'You are now logged out.' : undefined;
	const described = errors.length ? raw(' aria-describedby="login_error"') : message ? raw(' aria-describedby="login-message"') : '';

	return respond(c, wp, html`${login_header(wp, 'Log In', 'login', { errors, message })}
		<form name="loginform" id="loginform" action="${site_url(wp, 'wp-login.php')}" method="post">
			<p>
				<label for="user_login">Username or Email Address</label>
				<input type="text" name="log" id="user_login"${described} class="input ltr" value="${user_login}" size="20" autocapitalize="off" autocomplete="username" required="required" />
			</p>

			<div class="user-pass-wrap">
				<label for="user_pass">Password</label>
				<div class="wp-pwd">
					<input type="password" name="pwd" id="user_pass"${described} class="input password-input ltr" value="" size="20" autocomplete="current-password" spellcheck="false" required="required" />
					<button type="button" class="button button-secondary wp-hide-pw hide-if-no-js" data-toggle="0" aria-label="Show password">
						<span class="dashicons dashicons-visibility" aria-hidden="true"></span>
					</button>
				</div>
			</div>
									<p class="forgetmenot">
				<input name="rememberme" type="checkbox" id="rememberme" value="forever"  />
				<label for="rememberme">Remember Me</label>
				<span class="wp-tooltip wp-is-toggletip">
				<button aria-haspopup="dialog" aria-label="Help" class="wp-tooltip__toggle" popovertarget="rememberme-help-toggletip" type="button"><span aria-hidden="true" class="dashicons dashicons-editor-help"></span></button>
				<span popover="hint" id="rememberme-help-toggletip-hint" class="wp-tooltip__bubble wp-tooltip__hint" aria-hidden="true"><span class="wp-tooltip__text">Help</span></span><span popover="auto" id="rememberme-help-toggletip" class="wp-tooltip__bubble" role="dialog" aria-label="Help" tabindex="-1" autofocus><span id="rememberme-help-toggletip-text" class="wp-tooltip__text">Selecting &quot;Remember Me&quot; increases the length of time until you&#8217;re asked to log in again on this device. To keep your account secure, use this option only on your personal devices.</span><button type="button" class="wp-tooltip__close" popovertarget="rememberme-help-toggletip" popovertargetaction="hide" aria-label="Close"><span class="dashicons dashicons-no-alt" aria-hidden="true"></span></button></span></span>			</p>
			<p class="submit">
				<input type="submit" name="wp-submit" id="wp-submit" class="button button-primary button-large" value="Log In" />
									<input type="hidden" name="redirect_to" value="${redirect_to}" />
									<input type="hidden" name="testcookie" value="1" />
			</p>
		</form>

					<p id="nav">
				<a class="wp-login-lost-password" href="${site_url(wp, 'wp-login.php?action=lostpassword')}">Lost your password?</a>			</p>
			<script>
function wp_attempt_focus() {setTimeout( function() {try {${raw(user_login ? 'd = document.getElementById( "user_pass" ); d.value = "";' : 'd = document.getElementById( "user_login" );')}d.focus(); d.select();} catch( er ) {}}, 200);}
wp_attempt_focus();
if ( typeof wpOnload === 'function' ) { wpOnload() }
</script>
${login_footer(wp, errors.length > 0)}`);
}
