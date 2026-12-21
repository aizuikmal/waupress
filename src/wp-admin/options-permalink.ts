// ← wp-admin/options-permalink.php: Permalink Settings (posts to itself; no .htaccess to write).
import { esc_attr, esc_html, html as h } from '../html';
import { current_user_can } from '../wp-includes/capabilities';
import { esc_url, sanitize_option } from '../wp-includes/formatting';
import { wp_die, wp_nonce_ays } from '../wp-includes/functions';
import { get_option, update_option } from '../wp-includes/option';
import { wp_create_nonce, wp_verify_nonce } from '../wp-includes/pluggable';
import { admin_url, home_url, type WP } from '../wp-settings';
import { add_settings_error, get_settings_errors_now, options_page, save_settings_errors } from './includes/options';
import { wp_redirect } from './post';

const TAGS: [string, string][] = [
	['year', '%s (The year of the post, four digits, for example 2004.)'], ['monthnum', '%s (Month of the year, for example 05.)'], ['day', '%s (Day of the month, for example 28.)'],
	['hour', '%s (Hour of the day, for example 15.)'], ['minute', '%s (Minute of the hour, for example 43.)'], ['second', '%s (Second of the minute, for example 33.)'],
	['post_id', '%s (The unique ID of the post, for example 423.)'], ['postname', '%s (The sanitized post title (slug).)'],
	['category', '%s (Category slug. Nested sub-categories appear as nested directories in the URL.)'], ['author', '%s (A sanitized version of the author name.)'],
];

// "/topics/" from what the user typed: one leading slash, no "#", no doubled slashes.
const base_of = (v: string) => (v ? `/${v.replace(/#/g, '')}`.replace(/\/+/g, '/') : '');

// @ports wp-admin/options-permalink.php 7.2 (got_url_rewrite: no index.php prefix; no blog prefix)
export async function options_permalink_php(wp: WP, form: FormData | null): Promise<Response> {
	if (!(await current_user_can(wp, 'manage_options'))) return wp_die(h`<h1>You need a higher level of permission.</h1><p>Sorry, you are not allowed to manage options for this site.</p>`, '', 403);
	const opt = async (k: string) => String(await get_option(wp, k, '') ?? '');
	let structure = await opt('permalink_structure');
	if (form && (form.has('permalink_structure') || form.has('category_base'))) {
		if (!wp_verify_nonce(wp, String(form.get('_wpnonce') ?? ''), 'update-permalink')) return wp_nonce_ays(wp, 'update-permalink');
		let updated = false;
		if (form.has('permalink_structure')) {
			const selection = form.get('selection');
			let s = selection !== null && selection !== 'custom' ? String(selection) : String(form.get('permalink_structure'));
			if (s) s = `/${s.replace(/#/g, '')}`.replace(/\/+/g, '/');
			const old = structure;
			s = sanitize_option('permalink_structure', s, () => old, (code, message) => add_settings_error(wp, 'permalink_structure', code, message));
			// WP_Rewrite::set_permalink_structure
			if (s !== old) await update_option(wp, 'permalink_structure', s);
			structure = s;
			updated = true;
		}
		// WP_Rewrite::set_category_base / set_tag_base / set_random_base
		for (const name of ['category_base', 'tag_base', 'wp_random_base']) {
			if (!form.has(name)) continue;
			const value = base_of(String(form.get(name)));
			if (value !== (await opt(name))) await update_option(wp, name, value);
		}
		if (updated) {
			if (!get_settings_errors_now(wp).length) add_settings_error(wp, 'general', 'settings_updated', 'Permalink structure updated.', 'success');
			await save_settings_errors(wp, get_settings_errors_now(wp));
			return wp_redirect(wp, admin_url(wp, 'options-permalink.php?settings-updated=true'));
		}
	}
	const url_base = home_url(wp).replace(/\/$/, '');
	const today = new Date().toISOString();
	const structures = [
		{ id: 'plain', label: 'Plain', value: '', example: `${url_base}/?p=123` },
		{ id: 'day-name', label: 'Day and name', value: '/%year%/%monthnum%/%day%/%postname%/', example: `${url_base}/${today.slice(0, 10).replaceAll('-', '/')}/sample-post/` },
		{ id: 'month-name', label: 'Month and name', value: '/%year%/%monthnum%/%postname%/', example: `${url_base}/${today.slice(0, 7).replace('-', '/')}/sample-post/` },
		{ id: 'numeric', label: 'Numeric', value: '/archives/%post_id%', example: `${url_base}/archives/123` },
		{ id: 'post-name', label: 'Post name', value: '/%postname%/', example: `${url_base}/sample-post/` },
	];
	const rows = structures.map(s => `			<div class="row">
				<input id="permalink-input-${esc_attr(s.id)}"
					name="selection" aria-describedby="permalink-${esc_attr(s.id)}"
					type="radio" value="${esc_attr(s.value)}"
					${s.value === structure ? " checked='checked'" : ''}				/>
				<div>
					<label for="permalink-input-${esc_attr(s.id)}">
						${esc_html(s.label)}					</label>
					<p>
						<code id="permalink-${esc_attr(s.id)}">
							${esc_html(s.example)}						</code>
					</p>
				</div>
			</div><!-- .row -->
			`).join('');
	const custom = !structures.some(s => s.value === structure);
	const tags = TAGS.map(([tag, explanation]) => `								<li>
									<button type="button"
										class="button button-secondary"
										aria-label="${esc_attr(explanation.replace('%s', tag))}"
										data-added="${esc_attr(`${tag} added to permalink structure`)}"
										data-removed="${esc_attr(`${tag} removed from permalink structure`)}"
										data-used="${esc_attr(`${tag} (already used in permalink structure)`)}">
										%${esc_html(tag)}%									</button>
								</li>
							`).join('');
	const base_row = (name: string, label: string) => `		<td>
					<input name="${name}" id="${name}" type="text"
				value="${esc_attr(label)}" class="regular-text code"
			/>
				</td>`;
	const body = `		<div class="wrap">
<h1>Permalink Settings</h1>

<form name="form" action="options-permalink.php" method="post">
<input type="hidden" id="_wpnonce" name="_wpnonce" value="${wp_create_nonce(wp, 'update-permalink')}" /><input type="hidden" name="_wp_http_referer" value="${esc_url(wp.url.pathname + wp.url.search)}" />
<p>
WordPress offers you the ability to create a custom URL structure for your permalinks and archives. Custom URL structures can improve the aesthetics, usability, and forward-compatibility of your links. A <a href="https://wordpress.org/documentation/article/customize-permalinks/">number of tags are available</a>, and here are some examples to get you started.</p>

<h2 id="wp-settings-section-common-settings" class="title">Common Settings</h2>
<p>
Select the permalink structure for your website. Including the <code>%postname%</code> tag makes links easy to understand, and can help your posts rank higher in search engines.</p>
<table class="form-table permalink-structure" role="presentation">
<tbody>
<tr>
	<th scope="row">Permalink structure</th>
	<td>
		<fieldset class="structure-selection">
			<legend class="screen-reader-text">Permalink structure</legend>
			${rows}
			<div class="row">
				<input id="custom_selection"
					name="selection" type="radio" value="custom"
					${custom ? " checked='checked'" : ''}				/>
				<div>
					<label for="custom_selection">Custom Structure</label>
					<p>
						<label for="permalink_structure" class="screen-reader-text">
							Customize permalink structure by selecting available tags						</label>
						<span class="code">
							<code id="permalink-custom">${esc_url(url_base)}</code>
							<input name="permalink_structure" id="permalink_structure"
								type="text" value="${esc_attr(structure)}"
								aria-describedby="permalink-custom" class="regular-text code"
							/>
						</span>
					</p>

					<div class="available-structure-tags hide-if-no-js">
						<div id="custom_selection_updated" aria-live="assertive" class="screen-reader-text"></div>
												<fieldset>
							<legend>Available tags:</legend>
							<ul role="list">
							${tags}							</ul>
						</fieldset>
											</div><!-- .available-structure-tags -->
				</div>
			</div><!-- .row -->
		</fieldset><!-- .structure-selection -->
	</td>
</tr>
</tbody>
</table>

<h2 id="wp-settings-section-optional" class="title">Optional</h2>
<p class="permalink-structure-optional-description">
If you like, you may enter custom structures for your category and tag URLs here. For example, using <code>topics</code> as your category base would make your category links like <code>${url_base}/topics/uncategorized/</code>. If you leave these blank the defaults will be used.</p>

<table class="form-table" role="presentation">
	<tr>
		<th>
			<label for="category_base">
				Category base			</label>
		</th>
${base_row('category_base', await opt('category_base'))}
	</tr>
	<tr>
		<th>
			<label for="tag_base">Tag base</label>
		</th>
${base_row('tag_base', await opt('tag_base'))}
	</tr>
		<tr>
		<th>
			<label for="wp_random_base">
				Random base			</label>
		</th>
${base_row('wp_random_base', await opt('wp_random_base'))}
	</tr>
		</table>


<p class="submit"><input type="submit" name="submit" id="submit" class="button button-primary" value="Save Changes"  /></p></form>


</div><!-- .wrap -->

`;
	return options_page(wp, { key: 'permalink', title: 'Permalink Settings', hook_suffix: 'options-permalink.php', body });
}
