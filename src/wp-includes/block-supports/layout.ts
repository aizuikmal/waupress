// ← wp-includes/block-supports/layout.php
// Layout classes on a block's wrapper (is-layout-flex, wp-container-…-is-layout-<hash>) and the CSS
// for them in the block-supports store. The theme sets no viewports, so per-viewport layouts are left out.
import type { WP } from '../../wp-settings';
import type { BlockAttrs, ParsedBlock } from '../class-wp-block-parser';
import { block_has_support, get_registered } from '../class-wp-block-type-registry';
import { sanitize_title } from '../formatting';
import { _wp_to_kebab_case, wp_unique_id_from_values } from '../functions';
import { WP_HTML_Tag_Processor } from '../html-api/class-wp-html-tag-processor';
import { safecss_filter_attr } from '../kses';
import { wp_style_engine_get_styles, wp_style_engine_get_stylesheet_from_css_rules, type CSSRuleInput, type Declarations } from '../style-engine';
import { wp_should_skip_block_supports_serialization } from './utils';
import { wp_get_global_settings, wp_get_global_styles } from '../global-styles-and-settings';

type Gap = string | Record<string, string> | null;
const VOID = new Set(['AREA', 'BASE', 'BASEFONT', 'BGSOUND', 'BR', 'COL', 'EMBED', 'FRAME', 'HR', 'IMG', 'INPUT', 'KEYGEN', 'LINK', 'META', 'PARAM', 'SOURCE', 'TRACK', 'WBR']);
const CLASS_NAMES: Record<string, string> = { default: 'is-layout-flow', constrained: 'is-layout-constrained', flex: 'is-layout-flex', grid: 'is-layout-grid' };
const CHILD_KEYS = ['selfStretch', 'flexSize', 'columnStart', 'columnSpan', 'rowStart', 'rowSpan'];

// @ports wp-includes/block-supports/layout.php wp_get_layout_child_values 7.2
const wp_get_layout_child_values = (layout: unknown): BlockAttrs =>
	layout && typeof layout === 'object' ? Object.fromEntries(Object.entries(layout).filter(([k]) => CHILD_KEYS.includes(k))) : {};

// @ports wp-includes/block-supports/layout.php wp_sanitize_block_gap_value 7.2
export function wp_sanitize_block_gap_value(gap: unknown): Gap {
	if (gap && typeof gap === 'object') {
		const out: Record<string, string> = {};
		for (const [k, v] of Object.entries(gap)) { const s = wp_sanitize_block_gap_value(v); if (typeof s === 'string') out[k] = s; }
		return Object.keys(out).length ? out : null;
	}
	if (typeof gap === 'number' && gap === 0) return '0';
	if (typeof gap !== 'string' || gap.trim() === '') return null;
	if (/^var\(--[a-zA-Z0-9_-]+\)$/.test(gap)) return gap;
	return /[\\(&=}]|\/\*/.test(gap) ? null : gap;
}

const preset_spacing = (v: string) => (v.includes('var:preset|spacing|') ? `var(--wp--preset--spacing--${_wp_to_kebab_case(v.slice(v.lastIndexOf('|') + 1))})` : v);

// @ports wp-includes/block-supports/layout.php wp_get_child_layout_style_rules 7.2 (no viewport overrides)
function wp_get_child_layout_style_rules(selector: string, child: BlockAttrs, parent: BlockAttrs = {}): CSSRuleInput[] {
	const decl: Declarations = {};
	const styles: CSSRuleInput[] = [];
	const stretch = child.selfStretch;
	if (['fixed', 'fixedNoShrink'].includes(stretch) && child.flexSize != null) {
		decl['flex-basis'] = child.flexSize;
		if (stretch === 'fixedNoShrink') decl['flex-shrink'] = '0';
		decl['box-sizing'] = 'border-box';
	} else if (stretch === 'fill') decl['flex-grow'] = '1';
	const int = (v: unknown) => (v !== null && v !== undefined && v !== '' && !isNaN(Number(v)) ? Math.trunc(Number(v)) : null);
	const cs = int(child.columnStart), cspan = int(child.columnSpan), rs = int(child.rowStart), rspan = int(child.rowSpan);
	if (cs && cspan) decl['grid-column'] = `${cs} / span ${cspan}`; else if (cs) decl['grid-column'] = `${cs}`; else if (cspan) decl['grid-column'] = `span ${cspan}`;
	if (rs && rspan) decl['grid-row'] = `${rs} / span ${rspan}`; else if (rs) decl['grid-row'] = `${rs}`; else if (rspan) decl['grid-row'] = `span ${rspan}`;
	if (Object.keys(decl).length) styles.push({ selector, declarations: decl });
	const min_width = typeof parent.minimumColumnWidth === 'string' ? parent.minimumColumnWidth : null;
	if ((cspan || cs) && (min_width || !parent.columnCount)) {
		const span = cspan ?? 0, start = cs ?? 0;
		const width = min_width || '12rem';
		let value = parseFloat(width);
		const unit_parts = width.split(String(value));
		const cols = span && start ? start + span - 1 : span ? span : start;
		let unit: string;
		if (unit_parts.length <= 1) { unit = 'rem'; value = 12; } else { unit = unit_parts[1]; if (!['px', 'rem', 'em'].includes(unit)) unit = 'rem'; }
		const gap = unit === 'px' ? 24 : 1.5;
		const query = Math.max(cols * value + (cols - 1) * gap, value * 2 + gap - 1) + unit;
		styles.push({ rules_group: `@container (max-width: ${query} )`, selector, declarations: { 'grid-column': cspan && cspan > 1 ? '1/-1' : 'auto', 'grid-row': 'auto' } });
	}
	return styles;
}

// @ports wp-includes/block-supports/layout.php wp_get_layout_style 7.2 (no viewport overrides)
export function wp_get_layout_style(wp: WP, selector: string, layout: BlockAttrs, has_gap = false, gap_in: unknown = null, skip_gap = false, fallback_in: unknown = '0.5em', block_spacing: unknown = null): string {
	let gap: Gap = wp_sanitize_block_gap_value(gap_in);
	const fallback: Gap = wp_sanitize_block_gap_value(fallback_in) ?? '0.5em';
	const type = layout?.type ?? 'default';
	const styles: CSSRuleInput[] = [];
	const flow_gap = () => {
		if (!has_gap) return;
		let g = gap && typeof gap === 'object' ? gap.top ?? null : gap;
		if (g !== null && !skip_gap) {
			g = preset_spacing(g);
			styles.push({ selector: `${selector} > *`, declarations: { 'margin-block-start': '0', 'margin-block-end': '0' } },
				{ selector: `${selector} > * + *`, declarations: { 'margin-block-start': g, 'margin-block-end': '0' } });
		}
	};
	if (type === 'default') flow_gap();
	else if (type === 'constrained') {
		const content = typeof layout.contentSize === 'string' ? layout.contentSize : '';
		const wide = typeof layout.wideSize === 'string' ? layout.wideSize : '';
		const justify = typeof layout.justifyContent === 'string' ? layout.justifyContent : 'center';
		const all_max = safecss_filter_attr((content || wide || 'var(--wp--style--global--content-size, none)').split(';')[0]);
		const wide_max = safecss_filter_attr((wide || content || 'var(--wp--style--global--wide-size, none)').split(';')[0]);
		const ml = justify === 'left' ? '0 !important' : 'auto !important', mr = justify === 'right' ? '0 !important' : 'auto !important';
		if (content || wide) {
			styles.push({ selector: `${selector} > :where(:not(.alignleft):not(.alignright):not(.alignfull))`, declarations: { 'max-width': all_max, 'margin-left': ml, 'margin-right': mr } },
				{ selector: `${selector} > .alignwide`, declarations: { 'max-width': wide_max } },
				{ selector: `${selector} .alignfull`, declarations: { 'max-width': 'none' } });
		}
		if (block_spacing != null) {
			const d = wp_style_engine_get_styles(wp, { spacing: block_spacing }).declarations ?? {};
			if (d['padding-right'] !== undefined) styles.push({ selector: `${selector} > .alignfull`, declarations: { 'margin-right': `calc(${d['padding-right'] === '0' ? '0px' : d['padding-right']} * -1)` } });
			if (d['padding-left'] !== undefined) styles.push({ selector: `${selector} > .alignfull`, declarations: { 'margin-left': `calc(${d['padding-left'] === '0' ? '0px' : d['padding-left']} * -1)` } });
		}
		if (justify === 'left') styles.push({ selector: `${selector} > :where(:not(.alignleft):not(.alignright):not(.alignfull))`, declarations: { 'margin-left': '0 !important' } });
		if (justify === 'right') styles.push({ selector: `${selector} > :where(:not(.alignleft):not(.alignright):not(.alignfull))`, declarations: { 'margin-right': '0 !important' } });
		flow_gap();
	} else if (type === 'flex') {
		const orientation = layout.orientation ?? 'horizontal';
		const justify_options: Record<string, string> = { left: 'flex-start', right: 'flex-end', center: 'center' };
		const align_options: Record<string, string> = { top: 'flex-start', center: 'center', bottom: 'flex-end' };
		if (orientation === 'horizontal') { justify_options['space-between'] = 'space-between'; align_options.stretch = 'stretch'; }
		else { justify_options.stretch = 'stretch'; align_options['space-between'] = 'space-between'; }
		if (layout.flexWrap === 'nowrap') styles.push({ selector, declarations: { 'flex-wrap': 'nowrap' } });
		if (has_gap && gap !== null) {
			const sides = typeof gap === 'object' ? ['top', 'left'] : ['top'];
			let combined = '';
			for (const side of sides) {
				let v: string = typeof gap === 'object' ? gap[side] ?? (typeof fallback === 'object' ? fallback[side] ?? Object.values(fallback)[0] : fallback) : gap;
				v = preset_spacing(v);
				combined += `${v} `;
			}
			const g = combined.trim();
			if (g !== '' && !skip_gap) styles.push({ selector, declarations: { gap: g } });
		}
		const jc = layout.justifyContent, va = layout.verticalAlignment;
		if (orientation === 'horizontal') {
			if (jc && typeof jc === 'string' && jc in justify_options) styles.push({ selector, declarations: { 'justify-content': justify_options[jc] } });
			if (va && typeof va === 'string' && va in align_options) styles.push({ selector, declarations: { 'align-items': align_options[va] } });
		} else {
			styles.push({ selector, declarations: { 'flex-direction': 'column' } });
			if (jc && typeof jc === 'string' && jc in justify_options) styles.push({ selector, declarations: { 'align-items': justify_options[jc] } });
			else styles.push({ selector, declarations: { 'align-items': 'flex-start' } });
			if (va && typeof va === 'string' && va in align_options) styles.push({ selector, declarations: { 'justify-content': align_options[va] } });
		}
	} else if (type === 'grid') {
		const int = (v: unknown) => (v !== null && v !== undefined && v !== '' && !isNaN(Number(v)) ? Math.trunc(Number(v)) : null);
		const columns = int(layout.columnCount), rows = int(layout.rowCount);
		let responsive_gap: string = typeof fallback === 'object' ? fallback.left ?? Object.values(fallback)[0] : fallback;
		let gap_str: string | null = null;
		if (has_gap && gap !== null) {
			const sides = typeof gap === 'object' ? ['top', 'left'] : ['top'];
			let combined = '';
			for (const side of sides) {
				let v: string = typeof gap === 'object' ? gap[side] ?? (typeof fallback === 'object' ? fallback[side] ?? Object.values(fallback)[0] : fallback) : gap;
				v = preset_spacing(v);
				if (typeof gap !== 'object' || side === 'left') responsive_gap = v;
				combined += `${v} `;
			}
			gap_str = combined.trim();
		}
		if (responsive_gap === '0') responsive_gap = '0px';
		const decl: Declarations = {};
		const placement = layout.autoFit ? 'auto-fit' : 'auto-fill';
		if (columns && layout.minimumColumnWidth) decl['grid-template-columns'] = `repeat(${placement}, minmax(max(min(${layout.minimumColumnWidth}, 100%), (100% - (${responsive_gap} * (${columns} - 1))) /${columns}), 1fr))`;
		else if (columns) decl['grid-template-columns'] = `repeat(${columns}, minmax(0, 1fr))`;
		else decl['grid-template-columns'] = `repeat(${placement}, minmax(min(${layout.minimumColumnWidth || '12rem'}, 100%), 1fr))`;
		if (!columns || layout.minimumColumnWidth) decl['container-type'] = 'inline-size';
		styles.push({ selector, declarations: decl });
		if (columns && rows) styles.push({ selector, declarations: { 'grid-template-rows': `repeat(${rows}, minmax(1rem, auto))` } });
		if (has_gap && gap_str !== null && !skip_gap) styles.push({ selector, declarations: { gap: gap_str } });
	}
	return styles.length ? wp_style_engine_get_stylesheet_from_css_rules(wp, styles, { context: 'block-supports' }) : '';
}

// @ports wp-includes/block-supports/layout.php wp_get_block_style_variation_name_from_registered_style 7.2
function variation_name(class_name: string, registered: string[]): string | null {
	for (const c of class_name.split(' ')) {
		if (!c.startsWith('is-style-')) continue;
		const v = c.slice(9);
		if (v !== 'default' && registered.includes(v)) return v;
	}
	return null;
}

// @ports wp-includes/block-supports/layout.php wp_render_layout_support_flag 7.2 (no viewport overrides)
export function wp_render_layout_support_flag(wp: WP, content: string, block: ParsedBlock & { parentLayout?: BlockAttrs }): string {
	const t = get_registered(block.blockName);
	const supports_layout = block_has_support(t, 'layout') || block_has_support(t, '__experimentalLayout');
	const style = block.attrs?.style ?? {};
	if (!supports_layout && !Object.keys(style).length) return content;
	const settings = wp_get_global_settings(wp);
	const child_layout = style.layout ?? null;
	if (!supports_layout && !child_layout) return content;
	const outer: string[] = [];
	if (child_layout) {
		const base_child = wp_get_layout_child_values(child_layout);
		const parent = block.parentLayout ?? {};
		const parent_keys = Object.fromEntries(Object.entries(parent).filter(([k]) => ['minimumColumnWidth', 'columnCount'].includes(k)));
		const cls = wp_unique_id_from_values({ layout: base_child, parentLayout: parent_keys }, 'wp-container-content-');
		const css = wp_style_engine_get_stylesheet_from_css_rules(wp, wp_get_child_layout_style_rules(`.${cls}`, base_child, parent), { context: 'block-supports' });
		if (css) outer.push(cls);
	}
	const p = new WP_HTML_Tag_Processor(content);
	if (!p.next_tag()) return content;
	if (!supports_layout && outer.length) { for (const c of outer) p.add_class(c); return p.get_updated_html(); }
	if (!supports_layout) return content;

	const fallback = t!.supports.layout?.default ?? t!.supports.__experimentalLayout?.default ?? {};
	const used: BlockAttrs = { ...(block.attrs.layout ?? fallback) };
	const classes: string[] = [];
	if ((used.inherit) || (used.contentSize)) used.type = 'constrained';
	if (settings.useRootPaddingAwareAlignments && used.type === 'constrained') classes.push('has-global-padding');
	const orientation = block.attrs.layout?.orientation;
	if (orientation && typeof orientation === 'string') classes.push('is-' + sanitize_title(orientation));
	const justify = block.attrs.layout?.justifyContent;
	if (justify && typeof justify === 'string') classes.push('is-content-justification-' + sanitize_title(justify));
	if (block.attrs.layout?.flexWrap === 'nowrap') classes.push('is-nowrap');
	const layout_classname = typeof used.type === 'string' ? CLASS_NAMES[used.type] ?? '' : CLASS_NAMES.default;
	if (layout_classname) classes.push(sanitize_title(layout_classname));

	const gap = wp_sanitize_block_gap_value(style.spacing?.blockGap ?? null);
	let fallback_gap: Gap = wp_sanitize_block_gap_value(t!.supports.spacing?.blockGap?.__experimentalDefault ?? null) ?? '0.5em';
	const block_spacing = style.spacing ?? null;
	const skip_gap = wp_should_skip_block_supports_serialization(t, 'spacing', 'blockGap');
	const has_gap = settings.spacing?.blockGap != null;
	const name = block.blockName ?? '';
	const gs = wp_get_global_styles(wp);
	let variation_gap = null;
	const cls_attr = typeof block.attrs.className === 'string' ? block.attrs.className : '';
	if (cls_attr && cls_attr.includes('is-style-') && name) {
		const v = variation_name(cls_attr, Object.keys(wp.theme_json.env.block_styles[name] ?? {}));
		if (v) variation_gap = gs.blocks?.[name]?.variations?.[v]?.spacing?.blockGap ?? null;
	}
	for (const candidate of [variation_gap, gs.blocks?.[name]?.spacing?.blockGap ?? null, gs.spacing?.blockGap ?? null]) {
		const v = wp_sanitize_block_gap_value(candidate);
		if (v !== null) { fallback_gap = v; break; }
	}
	const container = wp_unique_id_from_values([used, has_gap, gap, skip_gap, fallback_gap, block_spacing], `wp-container-${sanitize_title(name)}-is-layout-`);
	const css = wp_get_layout_style(wp, `.${container}`, used, has_gap, gap, skip_gap, fallback_gap, block_spacing);
	if (css) classes.push(container);
	const [ns, ...rest] = name.split('/');
	classes.push(`wp-block-${ns === 'core' ? rest[rest.length - 1] : [ns, ...rest].join('-')}-${layout_classname}`);
	for (const c of outer) p.add_class(c);

	// The inner wrapper the layout classes belong on: the innermost element with a class still open
	// at the end of the first chunk of saved HTML (before the first inner block).
	let inner: string | null = null;
	const first = block.innerContent?.[0];
	if (typeof first === 'string' && block.innerContent.length > 1) {
		const fp = new WP_HTML_Tag_Processor(first);
		const stack: (string | true | null)[] = [];
		while (fp.next_tag({ tag_closers: 'visit' })) {
			if (fp.is_tag_closer()) stack.pop();
			else if (!VOID.has(fp.get_tag()!)) stack.push(fp.get_attribute('class'));
		}
		for (const c of stack.reverse()) if (typeof c === 'string' && c) { inner = c; break; }
	}
	do {
		if (!inner) break;
		const c = p.get_attribute('class');
		if (typeof c === 'string' && c.includes(inner)) break;
	} while (p.next_tag());
	for (const c of classes) p.add_class(c);
	return p.get_updated_html();
}

// @ports wp-includes/block-supports/layout.php wp_add_parent_layout_to_parsed_block 7.2
export function wp_add_parent_layout_to_parsed_block(block: ParsedBlock, parent: { parsed_block: ParsedBlock } | null): ParsedBlock {
	if (parent && parent.parsed_block.attrs?.layout !== undefined) return { ...block, parentLayout: parent.parsed_block.attrs.layout } as ParsedBlock;
	return block;
}
