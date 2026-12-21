// ← wp-content/themes/Divi/core/components/data/Utils.php: the CSS minifier Divi runs on the CSS it generates.

// @ports wp-content/themes/Divi/core/components/data/Utils.php et_core_data_utils_minify_css 4.27.6 (PCRE's possessive
// quantifiers and atomic groups written as plain ones: they match the same here)
export function et_core_data_utils_minify_css(css: string): string {
	// Comments go; quoted strings stay as they are.
	css = css.replace(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|\/\*[\s\S]*?\*\//g, (_m, quoted?: string) => quoted ?? '');
	return css.replace(new RegExp([
		/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/.source, // quoted strings: unchanged
		/\s*;\s*(})\s*/.source,                         // spaces before and after ; and }
		/\s*([*$~^|]?=|[{};,>~]|!important\b)\s*/.source, // spaces around meta chars and operators (not + and -)
		/\s*([+-])\s*(?=[^}]*{)/.source,                // spaces around + and - (in selectors only)
		/([[(:])\s+/.source,                            // spaces right of ( [ :
		/\s+([\])])/.source,                            // spaces left of ) ]
		/\s+(:)(?![^}]*{)/.source,                      // spaces left of : (not in selectors)
		/^\s+|\s+$/.source,                             // spaces at the start and end
		/(\s)\s+/.source,                               // double spaces to single
	].join('|'), 'gi'), (_m, ...groups: (string | undefined)[]) => groups.slice(0, 8).map(g => g ?? '').join(''));
}
