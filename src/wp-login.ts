// ← wp-login.php: log in and out, lost and reset password, registration, admin email check,
// and the interim (session expired) login.
import { wp_site_icon } from './wp-includes/general-template';
import type { Context } from 'hono';
import { brand } from './brand';
import { esc_html, html, raw, type Html } from './html';
import { user_can } from './wp-includes/capabilities';
import { wp_nonce_ays, wp_get_referer } from './wp-includes/functions';
import { get_option, update_option } from './wp-includes/option';
import { COOKIEHASH, getCookie, phpass_hash, TEST_COOKIE, wp_check_password, wp_create_nonce, wp_generate_password, wp_logout, wp_set_auth_cookie, wp_verify_nonce, wp_clear_auth_cookie } from './wp-includes/pluggable';
import { check_password_reset_key, register_new_user, reset_password, retrieve_password, wp_authenticate, type LoginError } from './wp-includes/user';
import { admin_url, home_url, nocache_headers, site_url, type WP } from './wp-settings';

const DAY_IN_SECONDS = 86400, MONTH_IN_SECONDS = 30 * DAY_IN_SECONDS;
const time = () => Math.floor(Date.now() / 1000);

type Interim = false | 'form' | 'success';
type Header = { top?: string; errors?: LoginError[]; head?: Html; interim?: Interim };

const js = (wp: WP, id: string, src: string, ver: string) => html`<script id="${id}-js" src="${site_url(wp, src)}?ver=${ver}"></script>\n`;
const inline = (id: string, code: string) => raw(`<script id="${id}">\n${code}\n</script>\n`);
const zxcvbn = (wp: WP) => html`${inline('zxcvbn-async-js-extra', `var _zxcvbnSettings = ${JSON.stringify({ src: site_url(wp, 'wp-includes/js/zxcvbn.min.js') })};`)}${js(wp, 'zxcvbn-async', 'wp-includes/js/zxcvbn-async.min.js', '1.0')}`;
const jquery = (wp: WP) => html`${js(wp, 'jquery-core', 'wp-includes/js/jquery/jquery.min.js', '3.7.1')}${js(wp, 'jquery-migrate', 'wp-includes/js/jquery/jquery-migrate.min.js', '3.6.0')}`;

// user-profile.js and what it needs: the show-password button and the strength meter.
const userProfile = (wp: WP) => html`${js(wp, 'wp-hooks', 'wp-includes/js/dist/hooks.min.js', 'f0f188028580e8dc1255')}${js(wp, 'wp-i18n', 'wp-includes/js/dist/i18n.min.js', '1dfe7db3940c23ea9216')}${inline('wp-i18n-js-after', "wp.i18n.setLocaleData( { 'text direction\\u0004ltr': [ 'ltr' ] } );")}${inline('password-strength-meter-js-extra', 'var pwsL10n = {"unknown":"Password strength unknown","short":"Very weak","bad":"Weak","good":"Medium","strong":"Strong","mismatch":"Mismatch"};')}${js(wp, 'password-strength-meter', 'wp-admin/js/password-strength-meter.min.js', '7.2')}${js(wp, 'underscore', 'wp-includes/js/underscore.min.js', '1.13.8')}${inline('wp-util-js-extra', 'var _wpUtilSettings = {"ajax":{"url":"/wp-admin/admin-ajax.php"}};')}${js(wp, 'wp-util', 'wp-includes/js/wp-util.min.js', '7.2')}${js(wp, 'wp-dom-ready', 'wp-includes/js/dist/dom-ready.min.js', '3fe927cab37bf38d6a23')}${js(wp, 'wp-a11y', 'wp-includes/js/dist/a11y.min.js', '31c6cec5a4ff7aff483d')}${inline('user-profile-js-extra', `var userProfileL10n = ${JSON.stringify({ user_id: '0', nonce: wp_create_nonce(wp, 'reset_password_for_0') })};`)}${js(wp, 'user-profile', 'wp-admin/js/user-profile.min.js', '7.2')}`;

// The login form's footer scripts; the reset form loads jQuery, utils and zxcvbn in the head instead.
const LOGIN_SCRIPTS = (wp: WP) => html`${js(wp, 'clipboard', 'wp-includes/js/clipboard.min.js', '2.0.11')}${jquery(wp)}${zxcvbn(wp)}${userProfile(wp)}${js(wp, 'wp-tooltip', 'wp-includes/js/wp-tooltip.js', '7.2')}`;
const RP_HEAD = (wp: WP) => html`${inline('utils-js-extra', `var userSettings = ${JSON.stringify({ url: '/', uid: '0', time: String(time()), secure: '' })};`)}${js(wp, 'utils', 'wp-includes/js/utils.min.js', '7.2')}${jquery(wp)}${zxcvbn(wp)}`;
const RP_SCRIPTS = (wp: WP) => html`${js(wp, 'clipboard', 'wp-includes/js/clipboard.min.js', '2.0.11')}${userProfile(wp)}`;

// Errors that make the form shake (wp_shake_js).
const SHAKE = ['empty_password', 'empty_email', 'invalid_email', 'invalidcombo', 'empty_username', 'invalid_username', 'incorrect_password', 'retrieve_password_email_failure'];
const shakes = (errors: LoginError[]) => errors.some(e => SHAKE.includes(e.code));

// A notice box as wp_get_admin_notice() prints it.
const notice = (text: string, classes = 'message') => `<div class="notice notice-info ${classes}"><p>${text}</p></div>`;

// @ports wp-login.php login_header 7.2
function login_header(wp: WP, title: string, action: string, { top, errors = [], head, interim = false }: Header): Html {
	const blogname = wp.options.get('blogname') ?? '';
	const list = errors.filter(e => e.data !== 'message'), messages = errors.filter(e => e.data === 'message');
	const errorBox = list.length === 1 ? `<div class="notice notice-error" id="login_error"><p>${list[0].message}</p></div>`
		: list.length > 1 ? `<div class="notice notice-error" id="login_error"><ul class="login-error-list">${list.map(e => `<li>${e.message}</li>`).join('')}</ul></div>` : '';
	const messageBox = messages.length ? `<div class="notice notice-info message" id="login-message">${messages.map(e => `<p>${e.message}</p>`).join('')}</div>` : '';
	const css: [string, string][] = [['dashicons', 'wp-includes/css/dashicons.min.css'], ['buttons', 'wp-includes/css/buttons.min.css'],
		['forms', 'wp-admin/css/forms.min.css'], ['l10n', 'wp-admin/css/l10n.min.css'],
		['wp-base-styles', 'wp-includes/css/dist/base-styles/admin-schemes.min.css'], ['wp-tooltip', 'wp-admin/css/wp-tooltip.min.css'],
		['login', 'wp-admin/css/login.min.css']];
	const classes = ['login-action-' + action, 'wp-core-ui', 'admin-color-modern', ...(interim ? ['interim-login'] : []), ...(interim === 'success' ? ['interim-login-success'] : []), 'locale-en-us'];
	return html`<!DOCTYPE html>
	<html lang="en-US">
	<head>
	<meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
	<title>${raw(title)} &lsaquo; ${blogname} &#8212; ${brand.name}</title>
	<meta name='robots' content='max-image-preview:large, noindex, noarchive' />
${head ?? ''}${css.map(([id, href]) => html`<link rel='stylesheet' id='${id}-css' href='${site_url(wp, href)}?ver=7.2' media='all' />\n`)}	<style>.login h1 a{background-image:url("${raw(brand.logo)}");}</style>
	<meta name='referrer' content='strict-origin-when-cross-origin' />
		<meta name="viewport" content="width=device-width, initial-scale=1.0" />
		${raw(wp.globals.site_icon)}${interim ? raw('	<style>html{background-color: transparent;}</style>\n			') : ''}</head>
	<body class="login no-js ${classes.join(' ')}">
	<script>
document.body.className = document.body.className.replace('no-js','js');
</script>

	${title && action !== 'confirm_admin_email' ? html`			<h1 class="screen-reader-text">${raw(title)}</h1>\n` : ''}			<div id="login">
		<h1 role="presentation" class="wp-login-logo"><a href="${brand.url}">Powered by ${brand.name}</a></h1>
	${raw(top ? top + '\n' : '')}${raw(errorBox)}${raw(messageBox)}`;
}

type Footer = { focus?: string; shake?: boolean; scripts?: Html; interim?: boolean };

// @ports wp-login.php login_footer 7.2
function login_footer(wp: WP, { focus, shake = false, scripts, interim = false }: Footer = {}): Html {
	const blogname = wp.options.get('blogname') ?? '';
	return html`${interim ? '' : html`		<p id="backtoblog">
			<a href="${home_url(wp)}">&larr; Go to ${blogname}</a>		</p>
`}			</div>
		${focus ? raw(`
	<script>
		try{document.getElementById('${focus}').focus();}catch(e){}
		if(typeof wpOnload==='function')wpOnload();

</script>
`) : ''}${shake ? raw(`
	<script>
document.querySelector('form').classList.add('shake');
</script>`) : ''}
	${scripts ?? ''}
	</body>
	</html>`;
}

// The links under each form: "Log in", "Register" (when anyone can register), "Lost your password?".
function nav(wp: WP, links: ('login' | 'register' | 'lost')[]): Html {
	const canRegister = wp.options.get('users_can_register') === '1';
	const a = {
		login: html`<a class="wp-login-log-in" href="${site_url(wp, 'wp-login.php')}">Log in</a>`,
		register: html`<a class="wp-login-register" href="${site_url(wp, 'wp-login.php?action=register')}">Register</a>`,
		lost: html`<a class="wp-login-lost-password" href="${site_url(wp, 'wp-login.php?action=lostpassword')}">Lost your password?</a>`,
	};
	const shown = links.filter(l => l !== 'register' || canRegister).map(l => a[l]);
	return html`<p id="nav">
			${shown.map((l, i) => html`${i ? '\n\t\t\t | ' : ''}${l}`)}${shown.length > 1 ? '\t\t' : '\n\t\t\t\t\t'}</p>
`;
}

function respond(wp: WP, body: Html, status = 200) {
	const headers = new Headers({ ...nocache_headers, 'Content-Type': 'text/html; charset=UTF-8', 'X-Frame-Options': 'SAMEORIGIN' });
	headers.append('Set-Cookie', `${TEST_COOKIE}=WP%20Cookie%20check; Path=/; HttpOnly`);
	for (const ck of wp.cookies) headers.append('Set-Cookie', ck);
	return new Response(body.value, { status, headers });
}

// @ports wp-includes/pluggable.php wp_safe_redirect 7.2
export function wp_safe_redirect(wp: WP, location: string, fallback = admin_url(wp)): Response {
	let target = fallback;
	try { if (new URL(location, wp.siteurl + '/').origin === new URL(wp.siteurl).origin) target = new URL(location, wp.siteurl + '/').href; } catch { /* keep fallback */ }
	const headers = new Headers({ ...nocache_headers, Location: target });
	for (const ck of wp.cookies) headers.append('Set-Cookie', ck);
	return new Response(null, { status: 302, headers });
}

// @ports wp-includes/general-template.php wp_login_url 7.2
const wp_login_url = (wp: WP, redirect = '') => site_url(wp, 'wp-login.php') + (redirect ? `?redirect_to=${encodeURIComponent(redirect)}` : '');

export async function wpLogin(c: Context, wp: WP): Promise<Response> {
	wp.globals.site_icon = await wp_site_icon(wp); // login_head, priority 99
	const action = wp.url.searchParams.get('action') ?? (wp.url.searchParams.has('checkemail') ? 'checkemail' : 'login');
	const form = c.req.method === 'POST' ? await c.req.parseBody() : {};
	const post = (k: string) => (typeof form[k] === 'string' ? (form[k] as string) : undefined);
	const get = (k: string) => wp.url.searchParams.get(k);
	const request = (k: string) => post(k) ?? get(k) ?? undefined;
	const http_post = c.req.method === 'POST';

	switch (action) {
		// @ports wp-login.php postpass 7.2
		// The password of a protected post, kept 10 days in a cookie as a phpass hash.
		case 'postpass': {
			const redirect_to = post('redirect_to') ?? wp_get_referer(wp);
			const password = post('post_password');
			if (password === undefined) return wp_safe_redirect(wp, redirect_to);
			const expires = new Date(Date.now() + 10 * 86400_000).toUTCString().replace(/ /g, ' ');
			wp.cookies.push(`wp-postpass_${COOKIEHASH(wp)}=${encodeURIComponent(phpass_hash(password))}; Expires=${expires}; Path=/${redirect_to.startsWith('https:') ? '; Secure' : ''}`);
			return wp_safe_redirect(wp, redirect_to);
		}

		case 'logout':
			if (!wp_verify_nonce(wp, get('_wpnonce'), 'log-out')) return wp_nonce_ays(wp, 'log-out');
			await wp_logout(wp);
			return wp_safe_redirect(wp, 'wp-login.php?loggedout=true&wp_lang=en_US');

		case 'lostpassword':
		case 'retrievepassword': {
			let errors: LoginError[] = [];
			if (http_post) {
				errors = await retrieve_password(wp, post('user_login') ?? '');
				if (!errors.length) return wp_safe_redirect(wp, request('redirect_to') || 'wp-login.php?checkemail=confirm');
			}
			if (get('error') === 'invalidkey') errors.push({ code: 'invalidkey', message: '<strong>Error:</strong> Your password reset link appears to be invalid. Please request a new link below.' });
			else if (get('error') === 'expiredkey') errors.push({ code: 'expiredkey', message: '<strong>Error:</strong> Your password reset link has expired. Please request a new link below.' });
			const top = notice('Please enter your username or email address. You will receive an email message with instructions on how to reset your password.');
			return respond(wp, html`${login_header(wp, 'Lost Password', 'lostpassword', { top, errors })}
		<form name="lostpasswordform" id="lostpasswordform" action="${site_url(wp, 'wp-login.php?action=lostpassword')}" method="post">
			<p>
				<label for="user_login">Username or Email Address</label>
				<input type="text" name="user_login" id="user_login" class="input ltr" value="${post('user_login') ?? ''}" size="20" autocapitalize="off" autocomplete="username" required="required" />
			</p>
						<input type="hidden" name="redirect_to" value="${request('redirect_to') ?? ''}" />
			<p class="submit">
				<input type="submit" name="wp-submit" id="wp-submit" class="button button-primary button-large" value="Get New Password" />
			</p>
		</form>

		${nav(wp, ['login', 'register'])}		${login_footer(wp, { focus: 'user_login', shake: shakes(errors) })}`);
		}

		case 'resetpass':
		case 'rp': {
			const rp_cookie = `wp-resetpass-${COOKIEHASH(wp)}`;
			const rp_path = wp.url.pathname;
			if (get('key') !== null && get('login') !== null) {
				wp.cookies.push(`${rp_cookie}=${encodeURIComponent(`${get('login')}:${get('key')}`)}; Path=${rp_path}; HttpOnly`);
				const url = new URL(wp.url);
				url.searchParams.delete('key'); url.searchParams.delete('login');
				return wp_safe_redirect(wp, url.pathname + url.search);
			}
			const cookie = getCookie(wp, rp_cookie) ?? '';
			let rp_login = '', rp_key = '';
			let user: Awaited<ReturnType<typeof check_password_reset_key>> | false = false;
			if (cookie.indexOf(':') > 0) {
				[rp_login, rp_key] = [cookie.slice(0, cookie.indexOf(':')), cookie.slice(cookie.indexOf(':') + 1)];
				user = await check_password_reset_key(wp, rp_key, rp_login);
				if (post('pass1') !== undefined && post('rp_key') !== rp_key) user = false;
			}
			if (!user || typeof user === 'string') {
				wp.cookies.push(`${rp_cookie}=%20; Path=${rp_path}; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly`);
				return wp_safe_redirect(wp, site_url(wp, `wp-login.php?action=lostpassword&error=${user === 'expired_key' ? 'expiredkey' : 'invalidkey'}`));
			}
			const errors: LoginError[] = [];
			let pass1 = post('pass1') ?? '';
			if (pass1) {
				pass1 = pass1.trim();
				if (!pass1) errors.push({ code: 'password_reset_empty_space', message: 'The password cannot be a space or all spaces.' });
			}
			if (pass1 && (post('pass2') ?? '').trim() !== pass1) errors.push({ code: 'password_reset_mismatch', message: '<strong>Error:</strong> The passwords do not match.' });
			if (!errors.length && pass1) {
				await reset_password(wp, user, pass1);
				return respond(wp, html`${login_header(wp, 'Password Reset', 'resetpass', { top: notice(`Your password has been reset. <a href="${wp_login_url(wp)}">Log in</a>`, 'message reset-pass') })}	${login_footer(wp)}`);
			}
			return respond(wp, html`${login_header(wp, 'Reset Password', action, { top: notice('Enter your new password below or generate one.', 'message reset-pass'), errors, head: RP_HEAD(wp) })}		<form name="resetpassform" id="resetpassform" action="${site_url(wp, 'wp-login.php?action=resetpass')}" method="post" autocomplete="off">
			<input type="hidden" id="user_login" value="${rp_login}" autocomplete="off" />

			<div class="user-pass1-wrap">
				<p>
					<label for="pass1">New password</label>
				</p>

				<div class="wp-pwd">
					<input type="password" name="pass1" id="pass1" class="input password-input ltr" size="24" value="" autocomplete="new-password" spellcheck="false" data-reveal="1" data-pw="${wp_generate_password(16)}" aria-describedby="pass-strength-result" />

					<button type="button" class="button button-secondary wp-hide-pw hide-if-no-js" data-toggle="0" aria-label="Hide password">
						<span class="dashicons dashicons-hidden" aria-hidden="true"></span>
					</button>
					<div id="pass-strength-result" class="hide-if-no-js" aria-live="polite">Strength indicator</div>
				</div>
				<div class="pw-weak">
					<input type="checkbox" name="pw_weak" id="pw-weak" class="pw-checkbox" />
					<label for="pw-weak">Confirm use of weak password</label>
				</div>
			</div>

			<p class="user-pass2-wrap">
				<label for="pass2">Confirm new password</label>
				<input type="password" name="pass2" id="pass2" class="input" size="20" value="" autocomplete="new-password" spellcheck="false" />
			</p>

			<p class="description indicator-hint">Hint: The password should be at least twelve characters long. To make it stronger, use upper and lower case letters, numbers, and symbols like ! " ? $ % ^ &amp; ).</p>

						<input type="hidden" name="rp_key" value="${rp_key}" />
			<p class="submit reset-pass-submit">
				<button type="button" class="button wp-generate-pw hide-if-no-js skip-aria-expanded">Generate Password</button>
				<input type="submit" name="wp-submit" id="wp-submit" class="button button-primary button-large" value="Save Password" />
			</p>
		</form>

		${nav(wp, ['login', 'register'])}		${login_footer(wp, { focus: 'pass1', scripts: RP_SCRIPTS(wp), shake: shakes(errors) })}`);
		}

		case 'register': {
			if (wp.options.get('users_can_register') !== '1') return wp_safe_redirect(wp, site_url(wp, 'wp-login.php?registration=disabled'));
			const user_login = post('user_login') ?? '', user_email = post('user_email') ?? '';
			let errors: LoginError[] = [];
			if (http_post) {
				const result = await register_new_user(wp, user_login, user_email);
				if (!Array.isArray(result)) return wp_safe_redirect(wp, post('redirect_to') || 'wp-login.php?checkemail=registered');
				errors = result;
			}
			return respond(wp, html`${login_header(wp, 'Registration Form', 'register', { top: notice('Register For This Site', 'message register'), errors })}		<form name="registerform" id="registerform" action="${site_url(wp, 'wp-login.php?action=register')}" method="post" novalidate="novalidate">
			<p>
				<label for="user_login">Username</label>
				<input type="text" name="user_login" id="user_login" class="input ltr" value="${user_login}" size="20" autocapitalize="off" autocomplete="username" required="required" />
			</p>
			<p>
				<label for="user_email">Email</label>
				<input type="email" name="user_email" id="user_email" class="input" value="${user_email}" size="25" autocomplete="email" required="required" />
			</p>
						<p id="reg_passmail">
				Registration confirmation will be emailed to you.			</p>
			<input type="hidden" name="redirect_to" value="${request('redirect_to') ?? ''}" />
			<p class="submit">
				<input type="submit" name="wp-submit" id="wp-submit" class="button button-primary button-large" value="Register" />
			</p>
		</form>

		${nav(wp, ['login', 'lost'])}		${login_footer(wp, { focus: 'user_login', shake: shakes(errors) })}`);
		}

		case 'checkemail': {
			const which = get('checkemail');
			const errors: LoginError[] = which === 'confirm'
				? [{ code: 'confirm', data: 'message', message: `Check your email for the confirmation link, then visit the <a href="${wp_login_url(wp)}">login page</a>.` }]
				: which === 'registered'
					? [{ code: 'registered', data: 'message', message: `Registration complete. Please check your email, then visit the <a href="${wp_login_url(wp)}">login page</a>.` }]
					: [];
			return respond(wp, html`${login_header(wp, 'Check your email', 'checkemail', { errors })}		${login_footer(wp)}`);
		}

		case 'confirm_admin_email':
			return confirmAdminEmail(wp, request('redirect_to') || admin_url(wp), post, get);

		default:
			return login(wp, http_post, post, get, request);
	}
}

async function login(wp: WP, http_post: boolean, post: (k: string) => string | undefined, get: (k: string) => string | null, request: (k: string) => string | undefined): Promise<Response> {
	const interim: Interim = request('interim-login') !== undefined ? 'form' : false;
	const reauth = !!request('reauth');
	let redirect_to = request('redirect_to') ?? admin_url(wp);
	let errors: LoginError[] = [];
	let user_login = '';
	if (http_post) {
		const result = await wp_authenticate(wp.db, post('log') ?? '', post('pwd') ?? '', site_url(wp, 'wp-login.php?action=lostpassword'), wp_check_password);
		if (post('testcookie') && !getCookie(wp, TEST_COOKIE)) {
			errors = [{ code: 'test_cookie', message: `<strong>Error:</strong> Cookies are blocked or not supported by your browser. You must <a href="https://developer.wordpress.org/advanced-administration/wordpress/cookies/#enable-cookies-in-your-browser">enable cookies</a> to use ${brand.name}.` }];
		} else if (Array.isArray(result)) {
			errors = result;
			if (['incorrect_password', 'empty_password'].includes(result[0].code)) user_login = post('log') ?? '';
		} else {
			await wp_set_auth_cookie(wp, result, post('rememberme') === 'forever');
			if (interim) {
				return respond(wp, html`${login_header(wp, '', 'login', { top: '<p class="message">You have logged in successfully.</p>', interim: 'success' })}			</div>
</body></html>`);
			}
			if (await user_can(wp, result, 'manage_options') && time() > Number(await get_option(wp, 'admin_email_lifespan', 0))) {
				redirect_to = `${wp_login_url(wp, redirect_to)}&action=confirm_admin_email&wp_lang=en_US`;
			}
			if (!redirect_to || redirect_to === 'wp-admin/' || redirect_to === admin_url(wp)) {
				if (!(await user_can(wp, result, 'edit_posts'))) redirect_to = (await user_can(wp, result, 'read')) ? admin_url(wp, 'profile.php') : home_url(wp);
			}
			return wp_safe_redirect(wp, redirect_to);
		}
	}
	if (get('loggedout') || reauth) errors = [];
	if (interim) {
		if (!errors.length) errors.push({ code: 'expired', data: 'message', message: 'Your session has expired. Please log in to continue where you left off.' });
	} else if (get('loggedout')) {
		errors.push({ code: 'loggedout', data: 'message', message: 'You are now logged out.' });
	} else if (get('registration') === 'disabled') {
		errors.push({ code: 'registerdisabled', message: '<strong>Error:</strong> User registration is currently not allowed.' });
	} else if (redirect_to.includes('about.php?updated')) {
		errors.push({ code: 'updated', data: 'message', message: `<strong>You have successfully updated ${brand.name}!</strong> Please log back in to see what&#8217;s new.` });
	} else if (get('redirect_to')?.includes('wp-admin/authorize-application.php')) {
		const app = new URL(get('redirect_to')!, wp.siteurl + '/').searchParams.get('app_name');
		const blog = wp.options.get('blogname') ?? '';
		errors.push({ code: 'authorize_application', data: 'message', message: app
			? `Please log in to ${blog} to authorize <strong>${esc_html(app)}</strong> to connect to your account.`
			: `Please log in to ${blog} to proceed with authorization.` });
	}
	if (reauth) wp_clear_auth_cookie(wp);
	const describedBy = errors.some(e => e.data !== 'message') ? 'login_error' : errors.length ? 'login-message' : '';
	const described = describedBy ? raw(` aria-describedby="${describedBy}"`) : '';

	return respond(wp, html`${login_header(wp, 'Log In', 'login', { errors, interim })}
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
${interim ? html`									<input type="hidden" name="interim-login" value="1" />\n` : html`									<input type="hidden" name="redirect_to" value="${redirect_to}" />\n`}									<input type="hidden" name="testcookie" value="1" />
			</p>
		</form>

${interim ? '' : html`					<p id="nav">
				${wp.options.get('users_can_register') === '1' ? html`<a class="wp-login-register" href="${site_url(wp, 'wp-login.php?action=register')}">Register</a> | ` : ''}<a class="wp-login-lost-password" href="${site_url(wp, 'wp-login.php?action=lostpassword')}">Lost your password?</a>			</p>
`}			<script>
function wp_attempt_focus() {setTimeout( function() {try {${raw(user_login ? 'd = document.getElementById( "user_pass" ); d.value = "";' : 'd = document.getElementById( "user_login" );')}d.focus(); d.select();} catch( er ) {}}, 200);}
wp_attempt_focus();
if ( typeof wpOnload === 'function' ) { wpOnload() }
</script>
${interim ? raw(`<script>
			( function() {
				try {
					var i, links = document.getElementsByTagName( 'a' );
					for ( i in links ) {
						if ( links[i].href ) {
							links[i].target = '_blank';
						}
					}
				} catch( er ) {}
			}());

</script>
`) : ''}${login_footer(wp, { shake: shakes(errors), scripts: LOGIN_SCRIPTS(wp), interim: !!interim })}`);
}

async function confirmAdminEmail(wp: WP, redirect_to: string, post: (k: string) => string | undefined, get: (k: string) => string | null): Promise<Response> {
	if (!wp.user) return wp_safe_redirect(wp, wp_login_url(wp));
	if (!(await user_can(wp, wp.user, 'manage_options'))) return wp_safe_redirect(wp, redirect_to);
	const remind_interval = 3 * DAY_IN_SECONDS;
	if (get('remind_me_later')) {
		if (!wp_verify_nonce(wp, get('remind_me_later'), 'remind_me_later_nonce')) return wp_safe_redirect(wp, wp_login_url(wp));
		await update_option(wp, 'admin_email_lifespan', time() + remind_interval);
		const url = new URL(redirect_to, wp.siteurl + '/');
		url.searchParams.set('admin_email_remind_later', '1');
		return wp_safe_redirect(wp, url.href);
	}
	if (post('correct-admin-email')) {
		if (!wp_verify_nonce(wp, post('confirm_admin_email_nonce') ?? null, 'confirm_admin_email')) return wp_safe_redirect(wp, wp_login_url(wp));
		await update_option(wp, 'admin_email_lifespan', time() + 6 * MONTH_IN_SECONDS);
		return wp_safe_redirect(wp, redirect_to);
	}
	const admin_email = String(await get_option(wp, 'admin_email', ''));
	const remind_me_link = `${wp_login_url(wp, redirect_to)}&action=confirm_admin_email&remind_me_later=${wp_create_nonce(wp, 'remind_me_later_nonce')}`;
	return respond(wp, html`${login_header(wp, 'Confirm your administration email', 'confirm_admin_email', {})}
		<form class="admin-email-confirm-form" name="admin-email-confirm-form" action="${site_url(wp, 'wp-login.php?action=confirm_admin_email')}" method="post">
			<input type="hidden" id="confirm_admin_email_nonce" name="confirm_admin_email_nonce" value="${wp_create_nonce(wp, 'confirm_admin_email')}" /><input type="hidden" name="_wp_http_referer" value="${wp.url.pathname + wp.url.search}" />			<input type="hidden" name="redirect_to" value="${redirect_to}" />

			<h1 class="admin-email__heading">
				Administration email verification			</h1>
			<p class="admin-email__details">
				Please verify that the <strong>administration email</strong> for this website is still correct.				<a href="https://wordpress.org/documentation/article/settings-general-screen/#email-address" target="_blank">Why is this important?<span class="screen-reader-text"> (opens in a new tab)</span></a>			</p>
			<p class="admin-email__details">
				Current administration email: <strong>${admin_email}</strong>			</p>
			<p class="admin-email__details">
				This email may be different from your personal email address.			</p>

			<div class="admin-email__actions">
				<div class="admin-email__actions-primary">
										<a class="button button-large" href="${admin_url(wp, 'options-general.php?highlight=confirm_admin_email')}">Update</a>
					<input type="submit" name="correct-admin-email" id="correct-admin-email" class="button button-primary button-large" value="The email is correct" />
				</div>
									<div class="admin-email__actions-secondary">
												<a href="${remind_me_link}">Remind me later</a>
					</div>
							</div>
		</form>

		${login_footer(wp)}`);
}
