// ← wp-admin/options-media.php: Media Settings.
import { esc_attr, html as h } from '../html';
import { current_user_can } from '../wp-includes/capabilities';
import { wp_die } from '../wp-includes/functions';
import { get_option } from '../wp-includes/option';
import type { WP } from '../wp-settings';
import { options_page, settings_fields } from './includes/options';

// @ports wp-admin/options-media.php 7.2 (single site; no custom upload_path)
export async function options_media_php(wp: WP): Promise<Response> {
	if (!(await current_user_can(wp, 'manage_options'))) return wp_die(h`<h1>You need a higher level of permission.</h1><p>Sorry, you are not allowed to manage options for this site.</p>`, '', 403);
	const opt = async (k: string) => esc_attr(String(await get_option(wp, k, '') ?? ''));
	const size = async (key: string, title: string, max: boolean) => `<tr>
<th scope="row">${title}</th>
<td><fieldset><legend class="screen-reader-text"><span>${title}</span></legend>
<label for="${key}_size_w">${max ? 'Max ' : ''}Width</label>
<input name="${key}_size_w" type="number" step="1" min="0" id="${key}_size_w" value="${await opt(`${key}_size_w`)}" class="small-text" />
<br />
<label for="${key}_size_h">${max ? 'Max ' : ''}Height</label>
<input name="${key}_size_h" type="number" step="1" min="0" id="${key}_size_h" value="${await opt(`${key}_size_h`)}" class="small-text" />
</fieldset>`;
	const body = `<div class="wrap">
<h1>Media Settings</h1>

<form action="options.php" method="post">
${settings_fields(wp, 'media')}
<h2 id="wp-settings-section-image-sizes" class="title">Image sizes</h2>
<p>The sizes listed below determine the maximum dimensions in pixels to use when adding an image to the Media Library.</p>

<table class="form-table" role="presentation">
${await size('thumbnail', 'Thumbnail size', false)}
<input name="thumbnail_crop" type="checkbox" id="thumbnail_crop" value="1" ${(await opt('thumbnail_crop')) === '1' ? "checked='checked' " : ''}/>
<label for="thumbnail_crop">Crop thumbnail to exact dimensions (normally thumbnails are proportional)</label>
</td>
</tr>

${await size('medium', 'Medium size', true)}</td>
</tr>

${await size('large', 'Large size', true)}</td>
</tr>

</table>


<h2 id="wp-settings-section-uploading-files" class="title">Uploading Files</h2>
<table class="form-table" role="presentation">
	<tr>
<td colspan="2" class="td-full">
<label for="uploads_use_yearmonth_folders">
<input name="uploads_use_yearmonth_folders" type="checkbox" id="uploads_use_yearmonth_folders" value="1"${(await opt('uploads_use_yearmonth_folders')) === '1' ? " checked='checked'" : ''} />
	Organize my uploads into month- and year-based folders</label>
</td>
</tr>

	</table>


<p class="submit"><input type="submit" name="submit" id="submit" class="button button-primary" value="Save Changes"  /></p>
</form>

</div>

`;
	return options_page(wp, { key: 'media', title: 'Media Settings', hook_suffix: 'options-media.php', body });
}
