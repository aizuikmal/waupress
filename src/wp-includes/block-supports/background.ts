// ← wp-includes/block-supports/background.php
import type { WP } from '../../wp-settings';
import type { ParsedBlock } from '../class-wp-block-parser';
import { block_has_support, get_registered } from '../class-wp-block-type-registry';
import { WP_HTML_Tag_Processor } from '../html-api/class-wp-html-tag-processor';
import { wp_style_engine_get_styles } from '../style-engine';
import { wp_should_skip_block_supports_serialization as skip } from './utils';

// @ports wp-includes/block-supports/background.php wp_render_background_support 7.2
export function wp_render_background_support(wp: WP, content: string, block: ParsedBlock): string {
	const t = get_registered(block.blockName);
	if (!t) return content;
	const bg = block.attrs?.style?.background;
	const has_image = block_has_support(t, ['background', 'backgroundImage']), has_gradient = block_has_support(t, ['background', 'gradient']), has_clip = block_has_support(t, ['background', 'backgroundClip']);
	if ((!has_image && !has_gradient && !has_clip) || bg == null) return content;
	const skip_image = !has_image || skip(t, 'background', 'backgroundImage'), skip_gradient = !has_gradient || skip(t, 'background', 'gradient'), skip_clip = !has_clip || skip(t, 'background', 'backgroundClip');
	if (skip_image && skip_gradient && skip_clip) return content;
	const s: Record<string, unknown> = {};
	if (!skip_image) {
		for (const k of ['backgroundImage', 'backgroundSize', 'backgroundPosition', 'backgroundRepeat', 'backgroundAttachment']) s[k] = bg[k] ?? null;
		if (s.backgroundImage) { s.backgroundSize ??= 'cover'; if (s.backgroundSize === 'contain' && !s.backgroundPosition) s.backgroundPosition = '50% 50%'; }
	}
	if (!skip_gradient) s.gradient = bg.gradient ?? null;
	if (!skip_clip) s.backgroundClip = bg.backgroundClip ?? null;
	const out = wp_style_engine_get_styles(wp, { background: s });
	if (!out.css) return content;
	const tags = new WP_HTML_Tag_Processor(content);
	if (tags.next_tag()) {
		const existing = tags.get_attribute('style');
		tags.set_attribute('style', typeof existing === 'string' && existing ? `${existing}${existing.endsWith(';') ? '' : ';'}${out.css}` : out.css);
		if ((s.backgroundImage || s.gradient) && s.backgroundClip !== 'text') tags.add_class('has-background');
	}
	return tags.get_updated_html();
}
