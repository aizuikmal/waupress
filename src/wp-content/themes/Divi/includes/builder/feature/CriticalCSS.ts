// ← wp-content/themes/Divi/includes/builder/feature/CriticalCSS.php: ET_Builder_Critical_CSS, which estimates which builder
// sections are above the fold (each module counts 100px, the threshold is the theme option's height) so their assets go
// inline and the rest is deferred. The styles the modules set while an above-the-fold section renders are critical
// (check_section_start/end), the others deferred.
import type { WP } from '../../../../../../wp-settings';
import { add_filter } from '../../../../../../wp-includes/plugin';
import { get_shortcode_regex, shortcode_parse_atts } from '../../../../../../wp-includes/shortcodes';
import { et_get_option } from '../../../epanel/custom_functions';
import { THEME } from '../../../theme';
import { builder_state } from '../class-et-builder-element';
import { et_builder_is_critical_enabled } from '../framework';

// The content split at the fold ($this->_content).
export type FoldContent = { atf: string; btf: string };
type Node = { tag: string; height: number; count?: number; children: Node[] };

// @ports wp-content/themes/Divi/includes/builder/feature/CriticalCSS.php ET_Builder_Critical_CSS::parse_shortcode 4.27.6
// The shortcodes in the content (with the pricing table's items), or false without a [.
function parse_shortcode(wp: WP, content: string): RegExpExecArray[] | false {
	if (!content.includes('[')) return false;
	const regex = get_shortcode_regex(wp).replace('et_pb_pricing_tables', 'et_pb_pricing_tables|et_pb_pricing_item');
	return [...content.matchAll(new RegExp(regex, 'g'))] as RegExpExecArray[];
}

// @ports wp-content/themes/Divi/includes/builder/feature/CriticalCSS.php ET_Builder_Critical_CSS::__construct 4.27.6 (the threshold)
async function above_the_fold_height(wp: WP): Promise<number> {
	const height = await et_get_option(wp, 'divi_critical_threshold_height', 'Medium');
	return height === 'High' ? 1500 : height === 'Medium' ? 1000 : 500;
}

// @ports wp-content/themes/Divi/includes/builder/functions.php et_pb_get_value_unit 4.27.6
function et_pb_get_value_unit(value: string = '', default_unit = 'px'): string {
	if (value === '' || /^[ \t\n\r\v\f]*[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?[ \t\n\r\v\f]*$/.test(value)) return default_unit;
	if (value.endsWith('!important')) value = value.slice(0, -'!important'.length).trim();
	if (['deg', 'rem'].includes(value.slice(-3))) return value.slice(-3);
	if (['em', 'px', 'cm', 'mm', 'in', 'pt', 'pc', 'ex', 'vh', 'vw', 'ms'].includes(value.slice(-2))) return value.slice(-2);
	if (['%', 'x'].includes(value.slice(-1))) return value.slice(-1);
	return default_unit;
}

// @ports wp-content/themes/Divi/includes/builder/feature/CriticalCSS.php ET_Builder_Critical_CSS::get_margin_padding_height 4.27.6
// A custom margin or padding's top + bottom, in px (em/rem at 16px a line, vh of a 1000px viewport, other units count 0).
function get_margin_padding_height(value: string): number {
	const values = value.split('|');
	let total = 0;
	// Only top/bottom values are needed.
	for (let v of [values[0], values[2] ?? ''].map(x => x.trim())) {
		if (v === '') continue;
		const unit = et_pb_get_value_unit(v);
		// Remove the unit, if present.
		if (v.includes(unit)) v = v.slice(0, -unit.length);
		let n = parseInt(v.trim(), 10) || 0; // ((int) cast)
		if (unit === 'rem' || unit === 'em') n *= 16;
		else if (unit === 'vh') n = (n * 1000) / 100;
		else if (unit !== 'px') n = 0;
		total += n;
	}
	return total;
}

// @ports wp-content/themes/Divi/includes/builder/feature/CriticalCSS.php ET_Builder_Critical_CSS::extract 4.27.6
// The shortcodes met before the fold (the tags, for the modules' assets) and the content split at the fold.
export async function extract(wp: WP, content: string): Promise<{ tags: string[]; content: FoldContent | null }> {
	const fold = await above_the_fold_height(wp);
	const found = parse_shortcode(wp, content);
	if (found === false) return { tags: [], content: null };
	const shortcodes = [...found].reverse();
	let is_above_the_fold = true;
	const root: Node = { tag: 'root', height: 0, count: shortcodes.length, children: [] };
	const stack: Node[] = [root];
	const tags: string[] = [];
	let atf_content = '', section_shortcode = '', section = '';
	const atf_sections = builder_state(wp).atf_sections; // $this->_atf_sections
	const structure_slugs = ['et_pb_section', 'et_pb_row', 'et_pb_row_inner', 'et_pb_column', 'et_pb_column_inner'];
	let shortcode: RegExpExecArray | undefined;
	while (is_above_the_fold && (shortcode = shortcodes.pop())) {
		const [raw, , tag, attrs = '', , inner = ''] = shortcode;
		tags.push(tag);
		let children = parse_shortcode(wp, inner);
		let element: Node = { tag, children: [], height: 0 };
		if (tag === 'et_pb_pricing_table') {
			// A table's lines are its items (array_filter(): the empty lines and "0" go).
			const lines = inner.replaceAll('<p>', '\n').replaceAll('</p>', '\n').replaceAll('<br />', '\n').split('\n').filter(line => line !== '' && line !== '0');
			children = parse_shortcode(wp, lines.map(line => `[et_pb_pricing_item]${line.replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, '')}[/et_pb_pricing_item]`).join(''));
		}
		if (tag === 'et_pb_section') { section = attrs; section_shortcode = raw; }
		const props = shortcode_parse_atts(attrs);
		for (const key of ['custom_margin', 'custom_padding']) {
			if (!props.has(key)) continue;
			const extra = get_margin_padding_height(String(props.get(key)));
			if (extra > 0) element.height += extra;
		}
		if (children !== false) {
			// Non empty structure element.
			element.count = children.length;
			stack.push(element);
			shortcodes.push(...[...children].reverse());
		} else {
			// Only add default content height for modules, not empty structure.
			if (!structure_slugs.includes(tag)) element.height += 100;
			let parent: Node;
			do {
				parent = stack[stack.length - 1];
				switch (element.tag) {
					case 'et_pb_column':
					case 'et_pb_column_inner':
						break;
					case 'et_pb_row':
					case 'et_pb_row_inner':
						// Row height is determined by its tallest column.
						element.height += Math.max(0, ...element.children.map(c => c.height));
						parent.height += element.height;
						break;
					case 'et_pb_section':
						// Update Above The Fold Sections.
						atf_sections.set(section, (atf_sections.get(section) ?? 0) + 1);
						atf_content += section_shortcode;
						root.height += element.height;
						if (root.height >= fold) is_above_the_fold = false;
						break;
					default:
						parent.height += element.height;
				}
				parent.children.push(element);
				if (--parent.count! !== 0) break;
				element = parent;
				stack.pop();
				if (!stack.length) break;
			} while (is_above_the_fold && --parent.count! !== 0);
		}
	}
	const btf_content = shortcodes.map(s => s[0]).join(''); // what is left, in the stack's (reversed) order
	return { tags: [...new Set(tags)], content: { atf: atf_content, btf: btf_content } };
}

// @ports wp-content/themes/Divi/includes/builder/feature/CriticalCSS.php ET_Builder_Critical_CSS::check_section_start 4.27.6
// (its set_style filter: a flag the builder's set_style reads)
// An above-the-fold section starts rendering: the styles set from now on are critical.
add_filter('pre_do_shortcode_tag', 'ET_Builder_Critical_CSS::check_section_start', async (wp: WP, value: string | false, tag: string, _attr: unknown, m: RegExpExecArray) => {
	if (tag !== 'et_pb_section' || !(await et_builder_is_critical_enabled(wp))) return value;
	const s = builder_state(wp);
	const attrs = m[3] ?? '';
	const count = s.atf_sections.get(attrs) ?? 0;
	if (count) {
		s.atf_sections.set(attrs, count - 1);
		s.critical_styles = true;
	}
	return value;
}, 99, THEME);

// @ports wp-content/themes/Divi/includes/builder/feature/CriticalCSS.php ET_Builder_Critical_CSS::check_section_end 4.27.6
add_filter('do_shortcode_tag', 'ET_Builder_Critical_CSS::check_section_end', async (wp: WP, output: string, tag: string) => {
	if (tag === 'et_pb_section') builder_state(wp).critical_styles = false;
	return output;
}, 99, THEME);
