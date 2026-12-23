// ← wp-content/themes/Divi/core/components/Portability.php: Divi's import/export dialogs. Here the builder layout's
// (et_builder): its assets and its dialog on the admin pages that load the builder; the Theme Options' (epanel,
// epanel_temp: epanel/core_functions.ts registers them), the Divi Library's (et_builder_layouts). Import and export themselves,
// and the Role Editor's dialog, come later.
import type { WP } from '../../../../../wp-settings';
import { esc_attr, esc_html } from '../../../../../html';
import { current_user_can } from '../../../../../wp-includes/capabilities';
import { wp_enqueue_script, wp_enqueue_style, wp_localize_script, wp_register_script, wp_register_style } from '../../../../../wp-includes/class-wp-scripts';
import { esc_url } from '../../../../../wp-includes/formatting';
import { wp_create_nonce } from '../../../../../wp-includes/pluggable';
import { add_action } from '../../../../../wp-includes/plugin';
import { admin_url } from '../../../../../wp-settings';
import { et_builder_should_load_framework, et_pb_is_allowed } from '../../includes/builder/core';
import { THEME } from '../../theme';
import { brand_theme } from '../../../../../brand';
import { ET_CORE_URL, ET_CORE_VERSION } from '../functions';

export type Portability = { context: string; title: string; name: string; type: 'post' | 'post_type' | 'options' };
const ET_BUILDER: Portability = { context: 'et_builder', title: 'Import & Export Layouts', name: 'Divi Builder Layout', type: 'post' };

// @ports wp-content/themes/Divi/includes/builder/core.php et_pb_register_builder_portabilities 4.27.6 (et_builder: shown
// where the builder framework loads)
// @ports wp-content/themes/Divi/core/components/Portability.php et_core_portability_register 4.27.6
async function et_builder_portability_view(wp: WP): Promise<boolean> {
	if (!(await current_user_can(wp, 'edit_posts'))) return false;
	if (!(await et_pb_is_allowed(wp, ['portability', 'et_builder_portability']))) return false;
	return et_builder_should_load_framework(wp, true);
}

// The Role Editor's (et_pb_roles), registered first in et_pb_register_builder_portabilities: for a user who can
// edit_theme_options, shown on the Role Editor page. Its assets and its dialog come before et_builder's.
export const ET_PB_ROLES: Portability = { context: 'et_pb_roles', title: 'Import & Export Roles', name: 'Divi Role Editor Settings', type: 'options' };
export async function et_pb_roles_portability_view(wp: WP): Promise<boolean> {
	if (!(wp.url.pathname === '/wp-admin/admin.php' && wp.url.searchParams.get('page') === 'et_divi_role_editor')) return false;
	if (!(await current_user_can(wp, 'edit_theme_options'))) return false;
	return et_pb_is_allowed(wp, ['portability', 'et_pb_roles_portability']);
}
add_action('admin_enqueue_scripts', 'ET_Core_Portability::assets (et_pb_roles)', async (wp: WP) => {
	if (await et_pb_roles_portability_view(wp)) portability_assets(wp);
}, 5, THEME);
add_action('admin_footer', 'ET_Core_Portability::modal (et_pb_roles)', async (wp: WP) => ((await et_pb_roles_portability_view(wp)) ? modal(wp, ET_PB_ROLES) : ''), 10, THEME);

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::export 4.27.6 (not ported yet)
// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::import 4.27.6 (not ported yet)
for (const action of ['et_core_portability_export', 'et_core_portability_import']) {
	add_action(`wp_ajax_${action}`, `et_core_portability_ajax_${action.slice('et_core_portability_'.length)}`, (_wp: WP, r: { post: Record<string, unknown> }) => {
		throw new Error(`Divi's portability ${action.slice('et_core_portability_'.length)} (${String(r.post.context ?? '')}) is not ported yet.`);
	}, 10, THEME);
}

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::assets 4.27.6 (post_max_size and
// upload_max_filesize as the reference's PHP has them: 8M and 2M)
add_action('admin_enqueue_scripts', 'ET_Core_Portability::assets', async (wp: WP) => {
	if (await et_builder_portability_view(wp)) portability_assets(wp);
}, 5, THEME);
export function portability_assets(wp: WP) {
	const time = '<span>1</span>';
	wp_register_style(wp, 'et-core-portability', `${ET_CORE_URL(wp)}admin/css/portability.css`, ['et-core-admin'], ET_CORE_VERSION);
	wp_enqueue_style(wp, 'et-core-portability');
	wp_register_script(wp, 'et-core-portability', `${ET_CORE_URL(wp)}admin/js/portability.js`, ['jquery', 'jquery-ui-tabs', 'jquery-form', 'et-core-admin'], ET_CORE_VERSION, true);
	wp_enqueue_script(wp, 'et-core-portability');
	wp_localize_script(wp, 'et-core-portability', 'etCorePortability', {
		nonces: { import: wp_create_nonce(wp, 'et_core_portability_import'), export: wp_create_nonce(wp, 'et_core_portability_export'), cancel: wp_create_nonce(wp, 'et_core_portability_cancel'), presets: wp_create_nonce(wp, 'et_core_portability_import_default_presets') },
		postMaxSize: 8, uploadMaxSize: 2,
		text: {
			browserSupport: 'The browser version you are currently using is outdated. Please update to the newest version.',
			memoryExhausted: 'You reached your server memory limit. Please try increasing your PHP memory limit.',
			maxSizeExceeded: 'This file cannot be imported. It may be caused by file_uploads being disabled in your php.ini. It may also be caused by post_max_size or/and upload_max_filesize being smaller than file selected. Please increase it or transfer more substantial data at the time.',
			invalideFile: 'Invalid File format. You should be uploading a JSON file.',
			importContextFail: 'This file should not be imported in this context.',
			noItemsSelected: 'Please select at least one item to export or disable the &quot;Only export selected items&quot; option',
			noItemsToExport: 'There are no items to export.',
			importing: `Import estimated time remaining: ${time}min`, exporting: `Export estimated time remaining: ${time}min`, backuping: `Backup estimated time remaining: ${time}min`,
		},
	});
}

// @ports wp-content/themes/Divi/core/components/Portability.php ET_Core_Portability::modal 4.27.6 (no etdev plugin; the
// theme's names in it, its own text and the portability's name, through brand_theme)
export const modal = (wp: WP, p: Portability): string => brand_theme(wp, modal_html(wp, p));
function modal_html(wp: WP, p: Portability): string {
	const export_url = admin_url(wp, `?et_core_portability=1&context=${p.context}&name=${encodeURIComponent(p.name)}&nonce=${wp_create_nonce(wp, 'et_core_portability_export')}`);
	const import_text = p.type === 'post' ? `Importing a previously-exported ${esc_html(p.name)} file will overwrite all content currently on this page.`
		: p.type === 'post_type' ? 'Select a previously-exported Divi Builder Layouts file to begin importing items. Large collections of image-heavy exports may take several minutes to upload.'
			: `Importing a previously-exported ${esc_html(p.name)} file will overwrite all current data. Please proceed with caution!`;
	return `		<div class="et-core-modal-overlay et-core-form" data-et-core-portability="${esc_attr(p.context)}">
			<div class="et-core-modal">
				<div class="et-core-modal-header">
					<h3 class="et-core-modal-title">${esc_html(p.title)}</h3><a href="#" class="et-core-modal-close" data-et-core-modal="close"></a>
				</div>
				<div data-et-core-tabs class="et-core-modal-tabs-enabled">
					<ul class="et-core-tabs">
						<li><a href="#et-core-portability-export">Export</a></li>
						<li><a href="#et-core-portability-import">Import</a></li>
					</ul>
					<div id="et-core-portability-export">
						<div class="et-core-modal-content">
							Exporting your ${esc_html(p.name)} will create a JSON file that can be imported into a different website.							<h3>Export File Name</h3>
							<form class="et-core-portability-export-form">
								<input type="text" name="" value="${esc_attr(p.name)}">
${p.type === 'post_type' ? `																	<div class="et-core-clearfix"></div>
									<label><input type="checkbox" name="et-core-portability-posts"  />Only export selected items</label>
` : ''}																							</form>
						</div>
						<div class="et-core-action-buttons-container">
							<a class="et-core-modal-action et-core-button-primary" href="#" data-et-core-portability-export="${esc_url(export_url)}">Download Export</a>
${p.context === 'et_builder_layouts' ? `																<a class="et-core-modal-action et-core-button-secondary" href="#" data-et-core-portability-export-to-cloud="1">Export To Divi Cloud</a>
							` : ''}						</div>
						<div class="et-core-action-buttons-container__during_action">
							<a class="et-core-modal-action et-core-button-danger" href="#" data-et-core-portability-cancel>Cancel Export</a>
						</div>
					</div>
					<div id="et-core-portability-import">
						<div class="et-core-modal-content">
															${import_text}														<h3>Select File To Import</h3>
							<form class="et-core-portability-import-form">
								<span class="et-core-portability-import-placeholder">No File Selected</span>
								<button class="et-core-button">Choose File</button>
								<input type="file">
								<div class="et-core-clearfix"></div>
${p.type !== 'post_type' ? `																	<label><input type="checkbox" name="et-core-portability-import-backup" />Download Backup Before Importing</label>
` : `									<label><input type="checkbox" name="et-core-portability-import-include-global-presets" />Import Presets</label>
`}																							</form>
						</div>
						<a class="et-core-modal-action et-core-portability-import" href="#">Import ${esc_html(p.name)}</a>
						<a class="et-core-modal-action et-core-button-danger" href="#" data-et-core-portability-cancel>Cancel Import</a>
					</div>
				</div>
			</div>
		</div>
		`;
}
add_action('admin_footer', 'ET_Core_Portability::modal', async (wp: WP) => ((await et_builder_portability_view(wp)) ? modal(wp, ET_BUILDER) : ''), 10, THEME);

// @ports wp-content/themes/Divi/includes/builder/core.php et_pb_register_builder_portabilities 4.27.6 (et_builder_layouts: the
// Divi Library's, shown where post_type=et_pb_layout; registered on admin_init, so its assets and dialog come after the
// callbacks a theme adds as it loads: late)
const ET_BUILDER_LAYOUTS: Portability = { context: 'et_builder_layouts', title: 'Import & Export Layouts', name: 'Divi Builder Layouts', type: 'post_type' };
async function et_builder_layouts_portability_view(wp: WP): Promise<boolean> {
	if (!(await current_user_can(wp, 'edit_posts'))) return false;
	if (!(await et_pb_is_allowed(wp, ['portability', 'et_builder_layouts_portability']))) return false;
	return wp.url.searchParams.get('post_type') === 'et_pb_layout';
}
add_action('admin_enqueue_scripts', 'ET_Core_Portability::assets (et_builder_layouts)', async (wp: WP) => {
	if (await et_builder_layouts_portability_view(wp)) portability_assets(wp);
}, 5, THEME, true);
add_action('admin_footer', 'ET_Core_Portability::modal (et_builder_layouts)', async (wp: WP) =>
	((await et_builder_layouts_portability_view(wp)) ? modal(wp, ET_BUILDER_LAYOUTS) : ''), 10, THEME, true);

// @ports wp-content/themes/Divi/core/components/Portability.php et_core_portability_cap 4.27.6
export function et_core_portability_cap(context: string): string {
	if (['et_pb_roles', 'epanel', 'epanel_temp', 'et_divi_mods', 'et_extra_mods'].includes(context)) return 'edit_theme_options';
	if (['et_builder', 'et_theme_builder', 'et_code_snippets', 'et_builder_layouts'].includes(context)) return 'edit_posts';
	return '';
}

// @ports wp-content/themes/Divi/core/components/Portability.php et_core_portability_link 4.27.6 (`view`: whether the
// context's portability is shown on this page, as et_core_portability_register worked it out)
export async function et_core_portability_link(wp: WP, context: string, view: boolean, attributes: Record<string, string> = {}): Promise<string> {
	const capability = et_core_portability_cap(context);
	if (!capability) return '';
	if (!(await current_user_can(wp, capability)) || !view) return '';
	const attrs: Record<string, string> = { title: 'Import &amp; Export', ...attributes, href: '#', 'data-et-core-modal': `[data-et-core-portability='${esc_attr(context)}']` };
	const string = Object.entries(attrs).map(([k, v]) => `${esc_attr(k)}="${esc_attr(v)}" `).join('');
	return `<a ${string.trim()}><span>${esc_html(attrs.title)}</span></a>`;
}
