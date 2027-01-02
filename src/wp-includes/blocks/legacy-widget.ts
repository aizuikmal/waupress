// ← wp-includes/blocks/legacy-widget.php: the Legacy Widget block, a classic widget shown by its id (one in a sidebar) or by its
// type and an instance (the block widget editor's preview of a classic widget).
import { Buffer } from 'node:buffer';
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import { register_block_type } from '../class-wp-block-type-registry';
import { unserialize, type PhpValue } from '../../php';
import { wp_hash } from '../pluggable';
import { get_widget_object, the_widget, widget_object_id, wp_find_widgets_sidebar, wp_render_widget, type Instance } from '../widgets';

// @ports wp-includes/blocks/legacy-widget.php render_block_core_legacy_widget 7.2
export async function render_block_core_legacy_widget(wp: WP, attributes: BlockAttrs): Promise<string> {
	if (attributes.id !== undefined && attributes.id !== null) {
		const sidebar_id = await wp_find_widgets_sidebar(wp, String(attributes.id));
		return wp_render_widget(wp, String(attributes.id), sidebar_id ?? '');
	}
	if (attributes.idBase === undefined || attributes.idBase === null) return '';
	const id_base = String(attributes.idBase);
	const widget_object = get_widget_object(wp, id_base);
	if (!widget_object) return '';
	const given = attributes.instance as Record<string, PhpValue> | undefined | null;
	let instance: Instance = {};
	if (given && typeof given === 'object' && given.encoded !== undefined && given.encoded !== null && given.hash !== undefined && given.hash !== null) {
		const serialized_instance = Buffer.from(String(given.encoded), 'base64').toString('utf8');
		if (wp_hash(wp, serialized_instance) !== String(given.hash)) return '';
		const v = unserialize(serialized_instance);
		instance = v && typeof v === 'object' && !Array.isArray(v) ? v as Instance : {};
	}
	return the_widget(wp, widget_object, instance, { widget_id: await widget_object_id(wp, widget_object), widget_name: widget_object.name });
}
register_block_type('core/legacy-widget', { render_callback: render_block_core_legacy_widget });
