// ← wp-admin/options-general.php: General Settings.
import { esc_attr, esc_html, html as h } from '../html';
import { current_user_can } from '../wp-includes/capabilities';
import { current_time_mysql, mysql2date, timezone_identifiers, timezone_offset, wp_die } from '../wp-includes/functions';
import { esc_url } from '../wp-includes/formatting';
import { wp_enqueue_media, wp_print_media_templates } from '../wp-includes/media';
import { get_site_icon_url } from '../wp-includes/general-template';
import { get_option } from '../wp-includes/option';
import { get_post_meta } from '../wp-includes/post';
import { wp_create_nonce } from '../wp-includes/pluggable';
import { wp_enqueue_script } from '../wp-includes/class-wp-scripts';
import { get_editable_roles } from '../wp-includes/user';
import { admin_url, home_url, type WP } from '../wp-settings';
import { options_page, settings_fields } from './includes/options';
import { wp_dropdown_languages } from './user-edit';
import settings from './settings.json' with { type: 'json' };

// @ports wp-includes/functions.php wp_timezone_choice 7.2 (the dumped list, with the current zone selected)
const wp_timezone_choice = (selected: string) => settings.timezones.replace(`<option value="${selected}" dir="auto">`, `<option selected="selected" value="${selected}" dir="auto">`);

// @ports wp-admin/options-general.php 7.2 (the DST note: the zone's next transition, from Intl)
function dst_info(zone: string): string {
	const now = Date.now(), offset = timezone_offset(zone, now);
	const jan = timezone_offset(zone, Date.UTC(new Date().getUTCFullYear(), 0, 1)), jul = timezone_offset(zone, Date.UTC(new Date().getUTCFullYear(), 6, 1));
	const dst = jan !== jul && offset === Math.max(jan, jul);
	let html = dst ? 'This timezone is currently in daylight saving time.' : 'This timezone is currently in standard time.';
	html += '\n\t<br />\n\t';
	// The next change of offset within two years, to the minute.
	let lo = now, hi = 0;
	for (let t = now + 86_400_000; t < now + 2 * 366 * 86_400_000; t += 86_400_000) if (timezone_offset(zone, t) !== offset) { hi = t; lo = t - 86_400_000; break; }
	if (!hi) return html + 'This timezone does not observe daylight saving time.';
	while (hi - lo > 1000) { const mid = Math.floor((lo + hi) / 2); if (timezone_offset(zone, mid) !== offset) hi = mid; else lo = mid; }
	const ts = Math.ceil(hi / 1000) * 1000, next = timezone_offset(zone, ts);
	const next_is_dst = jan !== jul && next === Math.max(jan, jul);
	const at_change = new Date(ts + next * 3600_000).toISOString().slice(0, 19).replace('T', ' ');
	return `${html} ${(next_is_dst ? 'Daylight saving time begins on: %s.' : 'Standard time begins on: %s.').replace('%s', `<code>${mysql2date('F j, Y g:i a', at_change)}</code>`)}`;
}

// @ports wp-admin/includes/options.php options_general_add_js 7.2
const options_general_add_js = (wp: WP) => `<script>
	jQuery( function($) {
		var $siteName = $( '#wp-admin-bar-site-name' ).children( 'a' ).first(),
			$siteIconPreview = $('#site-icon-preview-site-title'),
			homeURL = ( ${JSON.stringify(home_url(wp).replace(/\/$/, ''))} || '' ).replace( /^(https?:\\/\\/)?(www\\.)?/, '' );

		$( '#blogname' ).on( 'input', function() {
			var title = $.trim( $( this ).val() ) || homeURL,
				$siteIcon = $siteName.children();

			// Truncate to 40 characters.
			if ( 40 < title.length ) {
				title = title.substring( 0, 40 ) + '\\u2026';
			}

			$siteName.text( title ).prepend( $siteIcon );
			$siteIconPreview.text( title );
		});

		$( 'input[name="date_format"]' ).on( 'click', function() {
			if ( 'date_format_custom_radio' !== $(this).attr( 'id' ) )
				$( 'input[name="date_format_custom"]' ).val( $( this ).val() ).closest( 'fieldset' ).find( '.example' ).text( $( this ).parent( 'label' ).children( '.format-i18n' ).text() );
		});

		$( 'input[name="date_format_custom"]' ).on( 'click input', function() {
			$( '#date_format_custom_radio' ).prop( 'checked', true );
		});

		$( 'input[name="time_format"]' ).on( 'click', function() {
			if ( 'time_format_custom_radio' !== $(this).attr( 'id' ) )
				$( 'input[name="time_format_custom"]' ).val( $( this ).val() ).closest( 'fieldset' ).find( '.example' ).text( $( this ).parent( 'label' ).children( '.format-i18n' ).text() );
		});

		$( 'input[name="time_format_custom"]' ).on( 'click input', function() {
			$( '#time_format_custom_radio' ).prop( 'checked', true );
		});

		$( 'input[name="date_format_custom"], input[name="time_format_custom"]' ).on( 'input', function() {
			var format = $( this ),
				fieldset = format.closest( 'fieldset' ),
				example = fieldset.find( '.example' ),
				spinner = fieldset.find( '.spinner' );

			// Debounce the event callback while users are typing.
			clearTimeout( $.data( this, 'timer' ) );
			$( this ).data( 'timer', setTimeout( function() {
				// If custom date is not empty.
				if ( format.val() ) {
					spinner.addClass( 'is-active' );

					$.post( ajaxurl, {
						action: 'date_format_custom' === format.attr( 'name' ) ? 'date_format' : 'time_format',
						date 	: format.val()
					}, function( d ) { spinner.removeClass( 'is-active' ); example.text( d ); } );
				}
			}, 500 ) );
		} );

		var languageSelect = $( '#WPLANG' );
		$( 'form' ).on( 'submit', function() {
			/*
			 * Don't show a spinner for English and installed languages,
			 * as there is nothing to download.
			 */
			if ( ! languageSelect.find( 'option:selected' ).data( 'installed' ) ) {
				$( '#submit', this ).after( '<span class="spinner language-install-spinner is-active" />' );
			}
		});
	} );
</script>
`;

// The radio list of date or time formats, then Custom (options-general.php).
function formats(name: 'date_format' | 'time_format', list: string[], current: string, now: string, label: string): string {
	let custom = true;
	let out = '';
	for (const format of list) {
		out += `\t<label><input type='radio' name='${name}' value='${esc_attr(format)}'`;
		if (current === format) { out += " checked='checked'"; custom = false; }
		out += ` /> <span class="date-time-text format-i18n">${mysql2date(format, now)}</span><code>${esc_html(format)}</code></label><br />\n`;
	}
	out += `<label><input type="radio" name="${name}" id="${name}_custom_radio" value="\\c\\u\\s\\t\\o\\m"${custom ? " checked='checked'" : ''}/> <span class="date-time-text date-time-custom-text">Custom:<span class="screen-reader-text"> enter a custom ${label} format in the following field</span></span></label>`
		+ `<label for="${name}_custom" class="screen-reader-text">Custom ${label} format:</label><input type="text" name="${name}_custom" id="${name}_custom" value="${esc_attr(current)}" class="small-text" /><br />`
		+ `<p><strong>Preview:</strong> <span class="example">${mysql2date(current, now)}</span><span class='spinner'></span>\n</p>`;
	return out;
}

// @ports wp-admin/options-general.php 7.2 (single site; English only, so no language download)
export async function options_general_php(wp: WP): Promise<Response> {
	if (!(await current_user_can(wp, 'manage_options'))) return wp_die(h`<h1>You need a higher level of permission.</h1><p>Sorry, you are not allowed to manage options for this site.</p>`, '', 403);
	const opt = async (k: string, d = '') => String(await get_option(wp, k, d) ?? '');
	const q = wp.url.searchParams;
	const new_admin_email = await opt('new_admin_email');
	const pending = !!new_admin_email && (await opt('admin_email')) !== new_admin_email;
	let notices = '';
	if (q.has('admin_email_updated')) notices += '<div id="message" class="notice notice-success is-dismissible"><p><strong>Administration email updated.</strong></p></div>';
	const cancel = ` <a href="${esc_url(admin_url(wp, `options.php?dismiss=new_admin_email&_wpnonce=${wp_create_nonce(wp, 'dismiss-1-new_admin_email')}`))}">Cancel request</a>`;
	if (pending) {
		notices += `<div class="notice notice-info"><p>The administration email address has not been updated yet. Please check the inbox at <code>${esc_html(new_admin_email)}</code> for a confirmation email.${cancel}</p></div>`;
	}

	// Site Icon
	const site_icon_id = Number(await opt('site_icon', '0')) || 0;
	const site_icon_url = await get_site_icon_url(wp);
	const has_icon = !!site_icon_url;
	let app_alt = '', browser_alt = '';
	if (site_icon_id) {
		const alt = String(await get_post_meta(wp, site_icon_id, '_wp_attachment_image_alt') ?? '');
		const file = site_icon_url.slice(site_icon_url.lastIndexOf('/') + 1);
		app_alt = alt ? `App icon preview: Current image: ${alt}` : `App icon preview: The current image has no alternative text. The file name is: ${file}`;
		browser_alt = alt ? `Browser icon preview: Current image: ${alt}` : `Browser icon preview: The current image has no alternative text. The file name is: ${file}`;
	}
	const blogname = await opt('blogname');
	const site_icon = (await current_user_can(wp, 'upload_files')) ? `<tr class="hide-if-no-js site-icon-section">
<th scope="row">Site Icon</th>
<td>

	<style>
	:root {
		--site-icon-url: url( '${esc_url(site_icon_url)}' );
	}
	</style>

	<div id="site-icon-preview" class="site-icon-preview settings ${esc_attr(has_icon ? ' has-site-icon' : ' hidden')}">
		<div class="direction-wrap">
			<img id="app-icon-preview" src="${esc_url(site_icon_url)}" class="app-icon-preview" alt="${esc_attr(app_alt)}" />
			<div class="site-icon-preview-browser">
				<svg role="img" aria-hidden="true" fill="none" xmlns="http://www.w3.org/2000/svg" class="browser-buttons"><path fill-rule="evenodd" clip-rule="evenodd" d="M0 20a6 6 0 1 1 12 0 6 6 0 0 1-12 0Zm18 0a6 6 0 1 1 12 0 6 6 0 0 1-12 0Zm24-6a6 6 0 1 0 0 12 6 6 0 0 0 0-12Z" /></svg>
				<div class="site-icon-preview-tab">
					<img id="browser-icon-preview" src="${esc_url(site_icon_url)}" class="browser-icon-preview" alt="${esc_attr(browser_alt)}" />
					<div class="site-icon-preview-site-title" id="site-icon-preview-site-title" aria-hidden="true">${blogname}</div>
						<svg role="img" aria-hidden="true" fill="none" xmlns="http://www.w3.org/2000/svg" class="close-button">
							<path d="M12 13.0607L15.7123 16.773L16.773 15.7123L13.0607 12L16.773 8.28772L15.7123 7.22706L12 10.9394L8.28771 7.22705L7.22705 8.28771L10.9394 12L7.22706 15.7123L8.28772 16.773L12 13.0607Z" />
						</svg>
					</div>
				</div>
			</div>
		</div>
	</div>

	<input type="hidden" name="site_icon" id="site_icon_hidden_field" value="${esc_attr(String(site_icon_id))}" />
	<div class="site-icon-action-buttons">
		<button type="button"
			id="choose-from-library-button"
			class="${has_icon ? 'button' : 'upload-button button-hero button'}"
			data-alt-classes="${has_icon ? 'upload-button button-hero button' : 'button'}"
			data-size="512"
			data-choose-text="Choose a Site Icon"
			data-update-text="Change Site Icon"
			data-update="Set as Site Icon"
			data-state="${has_icon ? '1' : ''}"

		>
							${has_icon ? 'Change Site Icon' : 'Choose a Site Icon'}					</button>
		<button
			id="js-remove-site-icon"
			type="button"
			${has_icon ? 'class="button button-secondary reset remove-site-icon"' : 'class="button button-secondary reset remove-site-icon hidden"'}		>
			Remove Site Icon		</button>
	</div>

	<p class="description">
		The Site Icon is what you see in browser tabs, bookmark bars, and within the WordPress mobile apps. It should be square and at least <strong>512 by 512</strong> pixels.	</p>

</td>
</tr>

	` : '';

	// New User Default Role: administrator and editor are left out unless already chosen.
	const default_role = await opt('default_role', 'subscriber');
	const roles = Object.entries(await get_editable_roles(wp)).reverse().filter(([role]) => !['administrator', 'editor'].includes(role) || role === default_role);
	const role_options = roles.map(([role, { name }]) => `\n\t<option ${role === default_role ? "selected='selected' " : ''}value='${esc_attr(role)}'>${name}</option>`).join('');

	// Timezone
	const gmt_offset = await opt('gmt_offset', '0');
	let tzstring = await opt('timezone_string');
	let check_zone_info = true;
	if (tzstring.includes('Etc/GMT')) tzstring = '';
	if (!tzstring) {
		check_zone_info = false;
		const n = Number(gmt_offset) || 0;
		tzstring = n === 0 ? 'UTC+0' : n < 0 ? `UTC${gmt_offset}` : `UTC+${gmt_offset}`;
	}
	const offset_hours = (await opt('timezone_string')) ? timezone_offset(await opt('timezone_string')) : Number(gmt_offset) || 0;
	const timezone_format = 'Y-m-d H:i:s';
	const local_time = (await opt('timezone_string')) || Number(gmt_offset) ? `
	<span id="local-time">
	Local time is <code>${mysql2date(timezone_format, current_time_mysql(offset_hours))}</code>.	</span>
` : '';
	const zone_info = check_zone_info && timezone_identifiers().includes(tzstring) ? `<p class="timezone-info">
<span>
	${dst_info(tzstring)}	</span>
</p>
` : '';
	const now = current_time_mysql(offset_hours);
	const start_of_week = Number(await opt('start_of_week', '1'));
	const body = `<div class="wrap">
<h1>General Settings</h1>

${notices}
<form method="post" action="options.php" novalidate="novalidate">
${settings_fields(wp, 'general')}
<table class="form-table" role="presentation">

<tr>
<th scope="row"><label for="blogname">Site Title</label></th>
<td><input name="blogname" type="text" id="blogname" value="${esc_attr(blogname)}" class="regular-text" /></td>
</tr>

<tr>
<th scope="row"><label for="blogdescription">Tagline</label></th>
<td><input name="blogdescription" type="text" id="blogdescription" aria-describedby="tagline-description" value="${esc_attr(await opt('blogdescription'))}" class="regular-text" />
<p class="description" id="tagline-description">In a few words, explain what this site is about. Example: &#8220;Just another WordPress site.&#8221;</p></td>
</tr>

${site_icon}
<tr>
<th scope="row"><label for="siteurl">WordPress Address (URL)</label></th>
<td><input name="siteurl" type="url" id="siteurl" value="${esc_attr(await opt('siteurl'))}" class="regular-text code" /></td>
</tr>

<tr>
<th scope="row"><label for="home">Site Address (URL)</label></th>
<td><input name="home" type="url" id="home" aria-describedby="home-description" value="${esc_attr(await opt('home'))}" class="regular-text code" />
	<p class="description" id="home-description">
		Enter the same address here unless you <a href="https://developer.wordpress.org/advanced-administration/server/wordpress-in-directory/">want your site home page to be different from your WordPress installation directory</a>.</p>
</td>
</tr>


<tr>
<th scope="row"><label for="new_admin_email">Administration Email Address</label></th>
<td><input name="new_admin_email" type="email" id="new_admin_email" aria-describedby="new-admin-email-description" value="${esc_attr(await opt('admin_email'))}" class="regular-text ltr" />
<p class="description" id="new-admin-email-description">This address is used for admin purposes. If you change this, an email will be sent to your new address to confirm it. <strong>The new address will not become active until confirmed.</strong></p>
${pending ? `<div class="notice notice-info inline"><p>There is a pending change of the administration email to <code>${esc_html(new_admin_email)}</code>.${cancel}</p></div>` : ''}</td>
</tr>

<tr>
<th scope="row">Membership</th>
<td><fieldset><legend class="screen-reader-text"><span>Membership</span></legend><label for="users_can_register">
<input name="users_can_register" type="checkbox" id="users_can_register" value="1" ${(await opt('users_can_register', '0')) === '1' ? " checked='checked'" : ''} />
	Anyone can register</label>
</fieldset></td>
</tr>

<tr>
<th scope="row"><label for="default_role">New User Default Role</label></th>
<td>
		<select name="default_role" id="default_role">${role_options}</select>
</td>
</tr>

		<tr>
		<th scope="row"><label for="WPLANG">Site Language<span class="dashicons dashicons-translation" aria-hidden="true"></span></label></th>
		<td>
			${wp_dropdown_languages({ name: 'WPLANG', id: 'WPLANG', selected: '', show_available_translations: await current_user_can(wp, 'install_languages') })}		</td>
	</tr>
	<tr>
<th scope="row"><label for="timezone_string">Timezone</label></th>
<td>

<select id="timezone_string" name="timezone_string" aria-describedby="timezone-description">
	${wp_timezone_choice(tzstring)}</select>

<p class="description" id="timezone-description">
Choose either a city in the same timezone as you or a <abbr>UTC</abbr> (Coordinated Universal Time) time offset.</p>

<p class="timezone-info">
	<span id="utc-time">
	Universal time is <code>${mysql2date(timezone_format, current_time_mysql(0))}</code>.	</span>
${local_time}</p>

${zone_info}</td>
</tr>

<tr>
<th scope="row">Date Format</th>
<td>
	<fieldset><legend class="screen-reader-text"><span>Date Format</span></legend>
${formats('date_format', ['F j, Y', 'Y-m-d', 'm/d/Y', 'd/m/Y', 'd.m.Y'], await opt('date_format'), now, 'date')}	</fieldset>
</td>
</tr>

<tr>
<th scope="row">Time Format</th>
<td>
	<fieldset><legend class="screen-reader-text"><span>Time Format</span></legend>
${formats('time_format', ['g:i a', 'g:i A', 'H:i'], await opt('time_format'), now, 'time')}	<p class='date-time-doc'><a href="https://wordpress.org/documentation/article/customize-date-and-time-format/">Documentation on date and time formatting</a>.</p>
	</fieldset>
</td>
</tr>
<tr>
<th scope="row"><label for="start_of_week">Week Starts On</label></th>
<td><select name="start_of_week" id="start_of_week">

${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((day, i) => `\t<option value='${i}' ${i === start_of_week ? 'selected="selected"' : ''}>${day}</option>`).join('\n')}</select></td>
</tr>
</table>


<p class="submit"><input type="submit" name="submit" id="submit" class="button button-primary" value="Save Changes"  /></p></form>

</div>

`;
	return options_page(wp, {
		key: 'general', title: 'General Settings', hook_suffix: 'options-general.php', body, admin_head: options_general_add_js(wp),
		late: async () => {
			if (!(await current_user_can(wp, 'upload_files'))) return '';
			await wp_enqueue_media(wp);
			wp_enqueue_script(wp, 'site-icon');
			return wp_print_media_templates(wp);
		},
	});
}
