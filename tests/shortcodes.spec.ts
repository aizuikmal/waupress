// The Shortcode API against WordPress: the same content through do_shortcode, shortcode_parse_atts and shortcode_unautop,
// with a test shortcode that prints what it was given (tests/fixtures/shortcodes, npm run upstream shortcodes).
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { add_shortcode, do_shortcode, shortcode_parse_atts, shortcode_unautop, type ShortcodeAtts } from '../src/wp-includes/shortcodes';
import type { WP } from '../src/wp-settings';

const dir = `${process.cwd()}/tests/fixtures/shortcodes`;
const cases = JSON.parse(readFileSync(`${dir}/cases.json`, 'utf8')) as string[];
const expected = JSON.parse(readFileSync(`${dir}/php.json`, 'utf8')) as { do_shortcode: string; shortcode_parse_atts: [string, string][]; shortcode_unautop: string }[];
const wp = { options: new Map([['stylesheet', 'ipsum']]) } as unknown as WP;

// wp_json_encode() of what the shortcode got: an ordered array printed as an object (or [] when empty), slashes escaped.
const enc = (s: string) => JSON.stringify(s).replace(/\//g, '\\/').replace(/[\u007f-￿]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
const php_array = (m: ShortcodeAtts) => {
	const list = [...m.keys()].every((k, i) => k === String(i));
	if (!m.size) return '[]';
	return list ? `[${[...m.values()].map(enc).join(',')}]` : `{${[...m].map(([k, v]) => `${enc(k)}:${enc(v)}`).join(',')}}`;
};
add_shortcode('echo', (_wp, atts, content, tag) => `{[${php_array(atts)},${content === null ? 'null' : enc(content)},${enc(tag)}]}`);

test('shortcodes: as WordPress parses and runs them', async () => {
	for (const [i, text] of cases.entries()) {
		const want = expected[i];
		expect(await do_shortcode(wp, text), `do_shortcode ${JSON.stringify(text)}`).toBe(want.do_shortcode);
		expect([...shortcode_parse_atts(text)], `shortcode_parse_atts ${JSON.stringify(text)}`).toEqual(want.shortcode_parse_atts);
		expect(shortcode_unautop(wp, `<p>${text}</p>`), `shortcode_unautop ${JSON.stringify(text)}`).toBe(want.shortcode_unautop);
	}
});
