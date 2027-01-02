// ← wp-content/themes/Divi/core/components/data/init.php: et_core_fix_unclosed_html_tags, which the ePanel's code boxes
// (the Integration tab's head, body and single post code, the single post AdSense code) go through before they print.

import { createHash } from 'node:crypto';

// @ports wp-content/themes/Divi/core/components/data/init.php et_core_fix_unclosed_html_tags 4.27.6
// @ports wp-content/themes/Divi/core/components/data/ScriptReplacer.php ET_Core_Data_ScriptReplacer::replace 4.27.6
// (DOMDocument's loadHTML / saveHTML round trip is not ported: a content that still has a tag, an entity, a '>' or a carriage
// return once its scripts are out, or that starts or ends with whitespace, throws. Plain text in the body comes back as it was)
export function et_core_fix_unclosed_html_tags(content: string): string {
	// Exit if source has no HTML tags or we miss what we need to fix them anyway.
	if (!content.includes('<')) return content;
	const map = new Map<string, string>();
	if (content.includes('<script')) {
		// Replace scripts with placeholders so we don't mess with HTML included in JS strings.
		content = content.replace(/<script.*?>[\s\S]+?<\/script>/g, script => {
			const id = createHash('md5').update(script).digest('hex');
			map.set(id, script);
			return id;
		});
	}
	if (/[<>&\r]/.test(content) || /^\s|\s$/.test(content)) {
		throw new Error("BINA's et_core_fix_unclosed_html_tags on HTML (DOMDocument's loadHTML and saveHTML) is not ported yet.");
	}
	// Replace placeholders with scripts (strtr).
	if (map.size) content = content.replace(new RegExp([...map.keys()].join('|'), 'g'), id => map.get(id)!);
	return content;
}
