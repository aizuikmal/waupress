// ← wp-admin/includes/image-edit.php: the Edit Image tool (crop, rotate, flip, scale, restore) behind
// admin-ajax image-editor and imgedit-preview.
import type { PhpValue } from '../../php';
import type { WP } from '../../wp-settings';
import { WP_Image_Editor } from '../../wp-includes/class-wp-image-editor';
import type { Post } from '../../wp-includes/class-wp-query';
import { wp_get_attachment_image_src, wp_get_registered_image_subsizes } from '../../wp-includes/media';
import { get_attached_file, get_post_meta, update_attached_file, update_post_meta, wp_get_attachment_metadata, wp_get_attachment_url, wp_update_attachment_metadata, type AttachmentMetadata } from '../../wp-includes/post';
import { wp_create_nonce } from '../../wp-includes/pluggable';

export type EditMessage = { error?: string; msg?: string; fw?: number; fh?: number; thumbnail?: string };
type Backup = Record<string, { file: string; width: number; height: number; filesize?: number; 'mime-type'?: string }>;

// @ports wp-admin/includes/image-edit.php wp_image_editor 7.2 (thumbnails are not edited separately)
export async function wp_image_editor(wp: WP, post: Post, msg: EditMessage | false = false): Promise<string> {
	const id = post.ID;
	const nonce = wp_create_nonce(wp, `image_editor-${id}`);
	const meta = await wp_get_attachment_metadata(wp, id);
	if (!meta || meta.width === undefined || meta.height === undefined) return 'Image data does not exist. Please re-upload the image.';
	const [w, h] = [meta.width, meta.height];
	const big = Math.max(w, h);
	const sizer = big > 600 ? 600 / big : 1;
	const backup = (await get_post_meta(wp, id, '_wp_attachment_backup_sizes')) as Backup | '';
	const can_restore = !!backup && !!backup['full-orig'] && !!meta.file && String(meta.file).slice(String(meta.file).lastIndexOf('/') + 1) !== backup['full-orig'].file;
	const note = msg ? (msg.error ? `<div class='notice notice-error' role='alert'><p>${msg.error}</p></div>` : msg.msg ? `<div class='notice notice-success' role='alert'><p>${msg.msg}</p></div>` : '') : '';
	const rand = 1 + Math.floor(Math.random() * 99999);
	const restore = can_restore ? `						<div class="imgedit-group">
				<div class="imgedit-group-top">
					<h2><button type="button" onclick="imageEdit.toggleHelp(this);" class="button-link" aria-expanded="false">Restore original image <span class="dashicons dashicons-arrow-down imgedit-help-toggle"></span></button></h2>
					<div class="imgedit-help imgedit-restore">
					<p>
					Discard any changes and restore the original image. Previously edited copies of the image will not be deleted.					</p>
					<div class="imgedit-submit">
						<input type="button" onclick="imageEdit.action(${id}, '${nonce}', 'restore')" class="button button-primary" value="Restore image" 1 />
					</div>
				</div>
			</div>
` : '';
	return `	<div class="imgedit-wrap wp-clearfix">
	<div id="imgedit-panel-${id}">
	${note}	<div class="imgedit-panel-content imgedit-panel-tools wp-clearfix">
		<div class="imgedit-menu wp-clearfix">
			<button type="button" onclick="imageEdit.toggleCropTool( ${id}, '${nonce}', this );" aria-expanded="false" aria-controls="imgedit-crop" class="imgedit-crop button disabled" disabled>Crop</button>
			<button type="button" class="imgedit-scale button" onclick="imageEdit.toggleControls(this);" aria-expanded="false" aria-controls="imgedit-scale">Scale</button>
			<div class="imgedit-rotate-menu-container">
				<button type="button" aria-controls="imgedit-rotate-menu" class="imgedit-rotate button" aria-expanded="false" onclick="imageEdit.togglePopup(this)" onblur="imageEdit.monitorPopup()">Image Rotation</button>
				<div id="imgedit-rotate-menu" class="imgedit-popup-menu">
								<button type="button" class="imgedit-rleft button" onkeydown="imageEdit.browsePopup(event, this)" onclick="imageEdit.rotate( 90, ${id}, '${nonce}', this)" onblur="imageEdit.monitorPopup()">Rotate 90&deg; left</button>
					<button type="button" class="imgedit-rright button" onkeydown="imageEdit.browsePopup(event, this)" onclick="imageEdit.rotate(-90, ${id}, '${nonce}', this)" onblur="imageEdit.monitorPopup()">Rotate 90&deg; right</button>
					<button type="button" class="imgedit-rfull button" onkeydown="imageEdit.browsePopup(event, this)" onclick="imageEdit.rotate(180, ${id}, '${nonce}', this)" onblur="imageEdit.monitorPopup()">Rotate 180&deg;</button>
									<hr />
					<button type="button" onkeydown="imageEdit.browsePopup(event, this)" onclick="imageEdit.flip(1, ${id}, '${nonce}', this)" onblur="imageEdit.monitorPopup()" class="imgedit-flipv button">Flip vertical</button>
					<button type="button" onkeydown="imageEdit.browsePopup(event, this)" onclick="imageEdit.flip(2, ${id}, '${nonce}', this)" onblur="imageEdit.monitorPopup()" class="imgedit-fliph button">Flip horizontal</button>
									</div>
			</div>
		</div>
		<div class="imgedit-submit imgedit-menu">
			<button type="button" id="image-undo-${id}" onclick="imageEdit.undo(${id}, '${nonce}', this)" class="imgedit-undo button disabled" disabled>Undo</button>
			<button type="button" id="image-redo-${id}" onclick="imageEdit.redo(${id}, '${nonce}', this)" class="imgedit-redo button disabled" disabled>Redo</button>
			<button type="button" onclick="imageEdit.close(${id}, 1)" class="button imgedit-cancel-btn">Cancel Editing</button>
			<button type="button" onclick="imageEdit.save(${id}, '${nonce}')" disabled="disabled" class="button button-primary imgedit-submit-btn">Save Edits</button>
		</div>
	</div>

	<div class="imgedit-panel-content wp-clearfix">
		<div class="imgedit-tools">
			<input type="hidden" id="imgedit-nonce-${id}" value="${nonce}" />
			<input type="hidden" id="imgedit-sizer-${id}" value="${Number(sizer.toPrecision(14))}" />
			<input type="hidden" id="imgedit-history-${id}" value="" />
			<input type="hidden" id="imgedit-undone-${id}" value="0" />
			<input type="hidden" id="imgedit-selection-${id}" value="" />
			<input type="hidden" id="imgedit-x-${id}" value="${w}" />
			<input type="hidden" id="imgedit-y-${id}" value="${h}" />

			<div id="imgedit-crop-${id}" class="imgedit-crop-wrap">
			<div class="imgedit-crop-grid"></div>
			<img id="image-preview-${id}" onload="imageEdit.imgLoaded('${id}')"
				src="/wp-admin/admin-ajax.php?action=imgedit-preview&amp;_ajax_nonce=${nonce}&amp;postid=${id}&amp;rand=${rand}" alt="" />
			</div>
		</div>
		<div class="imgedit-settings">
			<div class="imgedit-tool-active">
				<div class="imgedit-group">
				<div id="imgedit-scale" tabindex="-1" class="imgedit-group-controls">
					<div class="imgedit-group-top">
						<h2>Scale Image</h2>
						<button type="button" class="dashicons dashicons-editor-help imgedit-help-toggle" onclick="imageEdit.toggleHelp(this);" aria-expanded="false"><span class="screen-reader-text">
						Scale Image Help						</span></button>
						<div class="imgedit-help">
						<p>You can proportionally scale the original image. For best results, scaling should be done before you crop, flip, or rotate. Images can only be scaled down, not up.</p>
						</div>
												<p>
							Original dimensions <span class="imgedit-original-dimensions">${w} &times; ${h}</span>						</p>
												<div class="imgedit-submit">
						<fieldset class="imgedit-scale-controls">
							<legend>New dimensions:</legend>
							<div class="nowrap">
							<label for="imgedit-scale-width-${id}" class="screen-reader-text">
							Width							</label>
							<input type="number" step="1" min="0" max="${w}" aria-describedby="imgedit-scale-warn-${id}"  id="imgedit-scale-width-${id}" onkeyup="imageEdit.scaleChanged(${id}, 1, this)" onblur="imageEdit.scaleChanged(${id}, 1, this)" value="${w}" />
							<span class="imgedit-separator" aria-hidden="true">&times;</span>
							<label for="imgedit-scale-height-${id}" class="screen-reader-text">
							Height							</label>
							<input type="number" step="1" min="0" max="${h}" aria-describedby="imgedit-scale-warn-${id}" id="imgedit-scale-height-${id}" onkeyup="imageEdit.scaleChanged(${id}, 0, this)" onblur="imageEdit.scaleChanged(${id}, 0, this)" value="${h}" />
							<button id="imgedit-scale-button" type="button" onclick="imageEdit.action(${id}, '${nonce}', 'scale')" class="button button-primary">Scale</button>
							</div>
							<span class="imgedit-scale-warn" id="imgedit-scale-warn-${id}"><span class="dashicons dashicons-warning" aria-hidden="true"></span>Images cannot be scaled to a size larger than the original.</span>
						</fieldset>
						</div>
					</div>
				</div>
			</div>

${restore}			</div>
					<div class="imgedit-group">
				<div id="imgedit-crop" tabindex="-1" class="imgedit-group-controls">
				<div class="imgedit-group-top">
					<h2>Crop Image</h2>
					<button type="button" class="dashicons dashicons-editor-help imgedit-help-toggle" onclick="imageEdit.toggleHelp(this);" aria-expanded="false"><span class="screen-reader-text">
					Image Crop Help					</span></button>
					<div class="imgedit-help">
						<p>To crop the image, click on it and drag to make your selection.</p>
						<p><strong>Crop Aspect Ratio</strong><br />
						The aspect ratio is the relationship between the width and height. You can preserve the aspect ratio by holding down the shift key while resizing your selection. Use the input box to specify the aspect ratio, e.g. 1:1 (square), 4:3, 16:9, etc.</p>

						<p><strong>Crop Selection</strong><br />
						Once you have made your selection, you can adjust it by entering the size in pixels. The minimum selection size is the thumbnail size as set in the Media settings.</p>
					</div>
				</div>
				<fieldset class="imgedit-crop-ratio">
					<legend>Aspect ratio:</legend>
					<div class="nowrap">
					<label for="imgedit-crop-width-${id}" class="screen-reader-text">
					crop ratio width					</label>
					<input type="number" step="1" min="1" id="imgedit-crop-width-${id}" onkeyup="imageEdit.setRatioSelection(${id}, 0, this)" onblur="imageEdit.setRatioSelection(${id}, 0, this)" />
					<span class="imgedit-separator" aria-hidden="true">:</span>
					<label for="imgedit-crop-height-${id}" class="screen-reader-text">
					crop ratio height					</label>
					<input  type="number" step="1" min="0" id="imgedit-crop-height-${id}" onkeyup="imageEdit.setRatioSelection(${id}, 1, this)" onblur="imageEdit.setRatioSelection(${id}, 1, this)" />
					</div>
				</fieldset>
				<fieldset id="imgedit-crop-sel-${id}" class="imgedit-crop-sel">
					<legend>Selection:</legend>
					<div class="nowrap">
					<label for="imgedit-sel-width-${id}" class="screen-reader-text">
					selection width					</label>
					<input  type="number" step="1" min="0" id="imgedit-sel-width-${id}" onkeyup="imageEdit.setNumSelection(${id}, this)" onblur="imageEdit.setNumSelection(${id}, this)" />
					<span class="imgedit-separator" aria-hidden="true">&times;</span>
					<label for="imgedit-sel-height-${id}" class="screen-reader-text">
					selection height					</label>
					<input  type="number" step="1" min="0" id="imgedit-sel-height-${id}" onkeyup="imageEdit.setNumSelection(${id}, this)" onblur="imageEdit.setNumSelection(${id}, this)" />
					</div>
				</fieldset>
				<fieldset id="imgedit-crop-sel-${id}" class="imgedit-crop-sel">
					<legend>Starting Coordinates:</legend>
					<div class="nowrap">
					<label for="imgedit-start-x-${id}" class="screen-reader-text">
					horizontal start position					</label>
					<input  type="number" step="1" min="0" id="imgedit-start-x-${id}" onkeyup="imageEdit.setNumSelection(${id}, this)" onblur="imageEdit.setNumSelection(${id}, this)" value="0" />
					<span class="imgedit-separator" aria-hidden="true">&times;</span>
					<label for="imgedit-start-y-${id}" class="screen-reader-text">
					vertical start position					</label>
					<input  type="number" step="1" min="0" id="imgedit-start-y-${id}" onkeyup="imageEdit.setNumSelection(${id}, this)" onblur="imageEdit.setNumSelection(${id}, this)" value="0" />
					</div>
				</fieldset>
				<div class="imgedit-crop-apply imgedit-menu container">
					<button class="button button-primary" type="button" onclick="imageEdit.handleCropToolClick( ${id}, '${nonce}', this );" class="imgedit-crop-apply button">Apply Crop</button> <button type="button" onclick="imageEdit.handleCropToolClick( ${id}, '${nonce}', this );" class="imgedit-crop-clear button" disabled="disabled">Clear Crop</button>
				</div>
			</div>
		</div>
	</div>

			</div>
	</div>

	</div>

	<div class="imgedit-wait" id="imgedit-wait-${id}"></div>
	<div class="hidden" id="imgedit-leaving-${id}">There are unsaved changes that will be lost. 'OK' to continue, 'Cancel' to return to the Image Editor.</div>
	</div>
	`;
}

type Change = { r?: number; f?: number; c?: { x: number; y: number; w: number; h: number; r?: number } };

// @ports wp-admin/includes/image-edit.php _image_get_preview_ratio 7.2
const _image_get_preview_ratio = (w: number, h: number) => { const max = Math.max(w, h); return max > 600 ? 600 / max : 1; };

// @ports wp-admin/includes/image-edit.php image_edit_apply_changes 7.2
export function image_edit_apply_changes(image: WP_Image_Editor, history: Change[]) {
	type Op = { type: 'rotate'; angle: number } | { type: 'flip'; axis: number } | { type: 'crop'; sel: NonNullable<Change['c']> };
	const changes: Op[] = history.map(o => o.r !== undefined ? { type: 'rotate', angle: Number(o.r) } : o.f !== undefined ? { type: 'flip', axis: Number(o.f) } : { type: 'crop', sel: o.c! });
	// Neighbouring rotations add up, neighbouring flips cancel out.
	const filtered: Op[] = [];
	for (const op of changes) {
		const last = filtered[filtered.length - 1];
		if (last && last.type === 'rotate' && op.type === 'rotate') last.angle += op.angle;
		else if (last && last.type === 'flip' && op.type === 'flip') last.axis ^= op.axis;
		else filtered.push({ ...op });
	}
	for (const op of filtered) {
		if (op.type === 'rotate' && op.angle !== 0) image.rotate(op.angle);
		else if (op.type === 'flip' && op.axis !== 0) image.flip((op.axis & 1) !== 0, (op.axis & 2) !== 0);
		else if (op.type === 'crop') {
			const { width, height } = image.size;
			const scale = op.sel.r ?? 1 / _image_get_preview_ratio(width, height); // discard the preview's scaling
			image.crop(Math.trunc(op.sel.x * scale), Math.trunc(op.sel.y * scale), Math.trunc(op.sel.w * scale), Math.trunc(op.sel.h * scale));
		}
	}
	return image;
}

const parse_history = (v: PhpValue | null | undefined): Change[] | null => {
	try { const h = JSON.parse(String(v ?? '')); return Array.isArray(h) && h.length ? h : null; } catch { return null; }
};

// @ports wp-admin/includes/image-edit.php stream_preview_image 7.2
// @ports wp-admin/includes/image-edit.php wp_stream_image 7.2
export async function stream_preview_image(wp: WP, post: Post, history: PhpValue | null): Promise<Response | false> {
	const file = await get_attached_file(wp, post.ID);
	const img = file ? await WP_Image_Editor.load(wp, file) : null;
	if (!img) return false;
	const changes = parse_history(history);
	if (changes) image_edit_apply_changes(img, changes);
	const ratio = _image_get_preview_ratio(img.size.width, img.size.height);
	img.resize(Math.max(1, img.size.width * ratio), Math.max(1, img.size.height * ratio));
	const mime = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif'].includes(post.post_mime_type) ? post.post_mime_type : 'image/jpeg';
	return new Response(await img.stream_bytes(mime), { headers: { 'Content-Type': mime } });
}

const basename = (s: string) => s.slice(s.lastIndexOf('/') + 1);

// @ports wp-admin/includes/image-edit.php wp_save_image 7.2 (no IMAGE_EDIT_OVERWRITE; every size edited together)
export async function wp_save_image(wp: WP, post: Post, req: Record<string, PhpValue>): Promise<EditMessage> {
	const ret: EditMessage = {};
	const path = await get_attached_file(wp, post.ID);
	const img = path ? await WP_Image_Editor.load(wp, path) : null;
	if (!img || !path) return { error: 'Unable to create new image.' };
	const full_width = Number(req.fwidth) || 0, full_height = Number(req.fheight) || 0;
	const target = String(req.target ?? '').replace(/[^a-z0-9_-]+/gi, '');
	const scale = req.do === 'scale';
	let scaled = false;
	if (scale) {
		const { width, height } = img.size;
		if (full_width > width || full_height > height) return { error: 'Images cannot be scaled to a size larger than the original.' };
		if (full_width > 0 && full_height > 0) {
			const diff = Math.round(width / height * 100) / 100 - Math.round(full_width / full_height * 100) / 100;
			if (-0.1 < diff && diff < 0.1 && img.resize(full_width, full_height)) scaled = true;
			if (!scaled) return { error: 'Error while saving the scaled image. Please reload the page and try again.' };
		}
	} else {
		const changes = parse_history(req.history);
		if (!req.history) return { error: 'Nothing to save, the image has not changed.' };
		if (changes) image_edit_apply_changes(img, changes);
	}
	const meta = await wp_get_attachment_metadata(wp, post.ID);
	if (!meta) return { error: 'Image data does not exist. Please re-upload the image.' };
	meta.sizes ??= {};
	const stored = await get_post_meta(wp, post.ID, '_wp_attachment_backup_sizes');
	const backup_sizes: Backup = stored && typeof stored === 'object' && !Array.isArray(stored) ? stored as Backup : {};
	const name = basename(path), dir = path.slice(0, path.lastIndexOf('/'));
	const ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1) : '';
	let filename = name.includes('.') ? name.slice(0, name.lastIndexOf('.')) : name;
	let suffix = Math.floor(Date.now() / 1000) * 1000 + 100 + Math.floor(Math.random() * 900);
	let new_path: string;
	for (;;) {
		filename = filename.replace(/-e([0-9]+)$/, '') + `-e${suffix}`;
		new_path = `${dir}/${filename}.${ext}`;
		if (await wp.env.UPLOADS.head(new_path)) suffix++; else break;
	}
	let saved;
	try { saved = await img.save(new_path, post.post_mime_type); } catch { return { error: 'Unable to save the image.' }; }
	let success = false;
	let sizes: string[] | undefined;
	if (['nothumb', 'all', 'full'].includes(target) || scaled) {
		const tag = backup_sizes['full-orig'] ? (backup_sizes['full-orig'].file !== name ? `full-${suffix}` : false) : 'full-orig';
		if (tag) backup_sizes[tag] = { width: meta.width!, height: meta.height!, filesize: meta.filesize as number, file: name };
		success = path === new_path || (await update_attached_file(wp, post.ID, new_path), true);
		meta.file = new_path.replace(/^wp-content\/uploads\//, '');
		meta.width = img.size.width; meta.height = img.size.height; meta.filesize = saved.filesize;
		if (success && (target === 'nothumb' || target === 'all')) sizes = ['thumbnail', 'medium', 'medium_large', 'large', ...Object.keys(wp_get_registered_image_subsizes(wp)).filter(n => !['thumbnail', 'medium', 'medium_large', 'large'].includes(n))];
		ret.fw = meta.width; ret.fh = meta.height;
	}
	if (sizes) {
		const registered = wp_get_registered_image_subsizes(wp);
		for (const size of sizes) {
			if (meta.sizes[size]) {
				const tag = backup_sizes[`${size}-orig`] ? (backup_sizes[`${size}-orig`].file !== meta.sizes[size].file ? `${size}-${suffix}` : false) : `${size}-orig`;
				if (tag) backup_sizes[tag] = meta.sizes[size];
			}
		}
		for (const size of sizes) {
			const data = registered[size];
			if (!data) continue;
			const made = await img.make_subsize(data);
			if (made) meta.sizes[size] = { file: made.file, width: made.width, height: made.height, 'mime-type': made['mime-type'], filesize: made.filesize };
		}
	}
	if (success) {
		await wp_update_attachment_metadata(wp, post.ID, meta);
		await update_post_meta(wp, post.ID, '_wp_attachment_backup_sizes', backup_sizes as PhpValue);
		if (['thumbnail', 'all', 'full'].includes(target)) {
			if (req.context === 'edit-attachment') {
				const fresh = { ...post };
				const thumb = await wp_get_attachment_image_src(wp, fresh, [900, 600], true);
				ret.thumbnail = thumb ? thumb[0] : '';
			} else {
				const url = await wp_get_attachment_url(wp, post) || '';
				ret.thumbnail = meta.sizes.thumbnail ? `${url.slice(0, url.lastIndexOf('/'))}/${meta.sizes.thumbnail.file}` : `${url}?w=128&h=128`;
			}
		}
	} else await wp.env.UPLOADS.delete(new_path);
	ret.msg = 'Image saved';
	return ret;
}

// @ports wp-admin/includes/image-edit.php wp_restore_image 7.2 (edited copies are kept, as without IMAGE_EDIT_OVERWRITE)
export async function wp_restore_image(wp: WP, post: Post): Promise<EditMessage> {
	const meta = await wp_get_attachment_metadata(wp, post.ID);
	const file = await get_attached_file(wp, post.ID);
	const stored = await get_post_meta(wp, post.ID, '_wp_attachment_backup_sizes');
	if (!meta || !file || !stored || typeof stored !== 'object' || Array.isArray(stored)) return { error: 'Cannot load image metadata.' };
	const backup_sizes = stored as Backup;
	meta.sizes ??= {};
	const suffix = Math.floor(Date.now() / 1000) * 1000 + 100 + Math.floor(Math.random() * 900);
	const name = basename(file), dir = file.slice(0, file.lastIndexOf('/'));
	let restored = false;
	const orig = backup_sizes['full-orig'];
	if (orig) {
		if (name !== orig.file && meta.width !== undefined && meta.height !== undefined) backup_sizes[`full-${suffix}`] = { width: meta.width, height: meta.height, filesize: meta.filesize as number, file: name };
		await update_attached_file(wp, post.ID, `${dir}/${orig.file}`);
		restored = true;
		meta.file = `${dir}/${orig.file}`.replace(/^wp-content\/uploads\//, '');
		meta.width = orig.width; meta.height = orig.height;
		if (orig.filesize !== undefined) meta.filesize = orig.filesize;
	}
	for (const size of ['thumbnail', 'medium', 'medium_large', 'large', '1536x1536', '2048x2048']) {
		const data = backup_sizes[`${size}-orig`];
		if (data) {
			if (meta.sizes[size] && meta.sizes[size].file !== data.file) backup_sizes[`${size}-${suffix}`] = meta.sizes[size];
			meta.sizes[size] = data as NonNullable<AttachmentMetadata['sizes']>[string];
		} else delete meta.sizes[size];
	}
	await wp_update_attachment_metadata(wp, post.ID, meta);
	await update_post_meta(wp, post.ID, '_wp_attachment_backup_sizes', backup_sizes as PhpValue);
	return restored ? { msg: 'Image restored successfully.' } : { error: 'Image metadata is inconsistent.' };
}
