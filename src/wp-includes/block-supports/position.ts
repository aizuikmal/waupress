// ← wp-includes/block-supports/position.php (sticky and fixed; the theme sets no viewports)
import front from '../front-end.json';
import type { WP } from '../../wp-settings';
import type { ParsedBlock } from '../class-wp-block-parser';
import { block_has_support, get_registered } from '../class-wp-block-type-registry';
import { wp_unique_id } from '../functions';
import { WP_HTML_Tag_Processor } from '../html-api/class-wp-html-tag-processor';
import { wp_style_engine_get_stylesheet_from_css_rules, type CSSRuleInput } from '../style-engine';

// @ports wp-includes/block-supports/position.php wp_get_position_support_styles 7.2
function wp_get_position_support_styles(selector: string, position: Record<string, unknown> | null, allowed: string[]): CSSRuleInput[] {
	if (!position || typeof position.type !== 'string' || !allowed.includes(position.type)) return [];
	const styles: CSSRuleInput[] = [];
	for (const side of ['top', 'right', 'bottom', 'left']) {
		let v = position[side] as string | number | null | undefined;
		if (v == null) continue;
		if (side === 'top') { if (v === '0' || v === 0) v = '0px'; v = `calc(${v} + var(--wp-admin--admin-bar--position-offset, 0px))`; }
		styles.push({ selector, declarations: { [side]: String(v) } });
	}
	styles.push({ selector, declarations: { position: position.type, 'z-index': '10' } });
	return styles;
}

// @ports wp-includes/block-supports/position.php wp_render_position_support 7.2
export function wp_render_position_support(wp: WP, content: string, block: ParsedBlock): string {
	const style = block.attrs?.style;
	if (!block_has_support(get_registered(block.blockName), 'position') || !style || typeof style !== 'object' || !style.position) return content;
	const g = (front as { global_settings: { position?: { sticky?: boolean; fixed?: boolean } } }).global_settings.position ?? {};
	const allowed = [...(g.sticky === true ? ['sticky'] : []), ...(g.fixed === true ? ['fixed'] : [])];
	const class_name = wp_unique_id(wp, 'wp-container-');
	const styles = wp_get_position_support_styles(`.${class_name}`, style.position, allowed);
	if (!styles.length) return content;
	wp_style_engine_get_stylesheet_from_css_rules(wp, styles, { context: 'block-supports' });
	const p = new WP_HTML_Tag_Processor(content);
	p.next_tag();
	p.add_class(class_name);
	p.add_class('is-position-' + style.position.type);
	return p.get_updated_html();
}
