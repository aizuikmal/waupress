// ← wp-includes/kses.php: the CSS filter WordPress runs on every style="" it builds.

const ALLOWED = new Set(('background background-color background-image background-position background-repeat background-size background-attachment ' +
	'background-blend-mode background-clip -webkit-background-clip -webkit-text-fill-color border border-radius border-width border-color border-style ' +
	'border-right border-right-color border-right-style border-right-width border-bottom border-bottom-color border-bottom-left-radius ' +
	'border-bottom-right-radius border-bottom-style border-bottom-width border-left border-left-color border-left-style border-left-width border-top ' +
	'border-top-color border-top-left-radius border-top-right-radius border-top-style border-top-width border-spacing border-collapse caption-side ' +
	'columns column-count column-fill column-gap column-rule column-span column-width display color filter font font-family font-size font-style ' +
	'font-variant font-weight letter-spacing line-height text-align text-decoration text-indent text-shadow text-transform white-space height ' +
	'min-height max-height width min-width max-width margin margin-right margin-bottom margin-left margin-top margin-block-start margin-block-end ' +
	'margin-inline-start margin-inline-end padding padding-right padding-bottom padding-left padding-top padding-block-start padding-block-end ' +
	'padding-inline-start padding-inline-end flex flex-basis flex-direction flex-flow flex-grow flex-shrink flex-wrap gap row-gap ' +
	'grid-template-columns grid-auto-columns grid-column-start grid-column-end grid-column grid-column-gap grid-template-rows grid-auto-rows ' +
	'grid-row-start grid-row-end grid-row grid-row-gap grid-gap justify-content justify-items justify-self align-content align-items align-self clear ' +
	'cursor direction float list-style-type object-fit object-position opacity overflow vertical-align writing-mode position top right bottom left ' +
	'z-index box-shadow aspect-ratio container-type fill fill-opacity fill-rule stroke stroke-dasharray stroke-dashoffset stroke-linecap ' +
	'stroke-linejoin stroke-miterlimit stroke-opacity stroke-width color-interpolation color-interpolation-filters paint-order stop-color ' +
	'stop-opacity flood-color flood-opacity lighting-color marker marker-end marker-mid marker-start clip-path clip-rule mask mask-type cx cy r rx ry ' +
	'x y d alignment-baseline baseline-shift dominant-baseline glyph-orientation-horizontal glyph-orientation-vertical text-anchor unicode-bidi ' +
	'word-spacing font-size-adjust font-stretch color-rendering image-rendering shape-rendering text-rendering vector-effect transform ' +
	'transform-origin pointer-events visibility anchor-name anchor-scope position-anchor position-area position-try position-try-fallbacks ' +
	'position-try-order position-visibility').split(' '));
const URL_TYPES = new Set('background background-image cursor filter list-style list-style-image clip-path fill marker marker-end marker-mid marker-start mask stroke'.split(' '));
const GRADIENT_TYPES = new Set(['background', 'background-image']);
const FUNCTIONS = /\b(?:var|calc|min|max|minmax|clamp|repeat|matrix|matrix3d|perspective|rotate|rotate3d|rotateX|rotateY|rotateZ|scale|scale3d|scaleX|scaleY|scaleZ|skew|skewX|skewY|translate|translate3d|translateX|translateY|translateZ|circle|ellipse|inset|path|polygon|rect|shape|xywh)\(/g;

// Removes name(...) calls with balanced parentheses (PHP uses a recursive pattern).
function strip_functions(s: string): string {
	for (let m = FUNCTIONS.exec(s); m; m = FUNCTIONS.exec(s)) {
		let depth = 0, i = m.index + m[0].length - 1;
		for (; i < s.length; i++) { if (s[i] === '(') depth++; else if (s[i] === ')' && --depth === 0) break; }
		if (depth) { FUNCTIONS.lastIndex = 0; return s; }
		s = s.slice(0, m.index) + s.slice(i + 1);
		FUNCTIONS.lastIndex = m.index;
	}
	FUNCTIONS.lastIndex = 0;
	return s;
}

// @ports wp-includes/kses.php safecss_filter_attr 7.2 (url() protocols: http, https, relative)
export function safecss_filter_attr(css: string): string {
	const items = css.replace(/\0/g, '').replace(/[\n\r\t]/g, '').trim().split(';');
	const out: string[] = [];
	for (let item of items) {
		if (item === '') continue;
		item = item.trim();
		let test = item, found = false, url_attr = false, gradient_attr = false, value = '';
		if (!item.includes(':')) found = true;
		else {
			const at = item.indexOf(':');
			const prop = item.slice(0, at).trim();
			value = item.slice(at + 1);
			const custom = /^--[a-zA-Z0-9-_]+$/.test(prop);
			if (custom || ALLOWED.has(prop)) { found = true; url_attr = URL_TYPES.has(prop); gradient_attr = GRADIENT_TYPES.has(prop); }
			if (custom) { const v = value.trim(); url_attr = v.startsWith('url('); gradient_attr = v.includes('-gradient('); }
		}
		if (found && url_attr) {
			for (const u of value.match(/url\([^)]+\)/g) ?? []) {
				const url = u.match(/^url\(\s*(['"]?)(.*)(\1)\s*\)$/)?.[2]?.trim();
				if (!url || /^(javascript|data|vbscript):/i.test(url)) { found = false; break; }
				test = test.replace(u, '');
			}
		}
		if (found && gradient_attr) for (const g of test.match(/(?:repeating-)?(?:linear|radial|conic)-gradient\((?:[^()]|\([^()]*\))*\)/g) ?? []) test = test.replace(g, '');
		if (found) test = strip_functions(test);
		if (found && !/[\\(&=}]|\/\*/.test(test)) out.push(item);
	}
	return out.join(';');
}
