// ← wp-includes/blocks/navigation-overlay-close.php
import type { WP } from '../../wp-settings';
import type { BlockAttrs } from '../class-wp-block-parser';
import { register_block_type } from '../class-wp-block-type-registry';
import { get_block_wrapper_attributes } from '../class-wp-block-supports';

// @ports wp-includes/blocks/navigation-overlay-close.php render_block_core_navigation_overlay_close 7.2
export function render_block_core_navigation_overlay_close(wp: WP, attributes: BlockAttrs): string {
	const text = attributes.text ? attributes.text : 'Close';
	const mode = attributes.displayMode ? attributes.displayMode : 'icon';
	const show_icon = mode === 'both' || mode === 'icon', show_text = mode === 'both' || mode === 'text';
	let inner = '';
	if (show_icon) inner += '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path d="M13 11.8l6.1-6.3-1.1-1-6.1 6.2-6.1-6.2-1.1 1 6.1 6.3-6.5 6.7 1.1 1 6.5-6.6 6.5 6.6 1.1-1z" /></svg>';
	if (show_text) inner += `<span class="wp-block-navigation-overlay-close__text">${text}</span>`;
	return `<button ${get_block_wrapper_attributes(wp)} type="button" ${!show_text ? 'aria-label="Close"' : ''} >${inner}</button>`;
}
register_block_type('core/navigation-overlay-close', { render_callback: render_block_core_navigation_overlay_close });
