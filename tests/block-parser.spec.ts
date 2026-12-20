// Feature 5: parse_blocks gives the same tree as WordPress for every theme template, part and pattern,
// and for some hand-made edge cases. No browser: both parsers get the same documents.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { parse_blocks } from '../src/wp-includes/class-wp-block-parser';

const THEME = 'public/wp-content/themes/ipsum';
const files = (dir: string) => readdirSync(`${THEME}/${dir}`).map(f => readFileSync(`${THEME}/${dir}/${f}`, 'utf8'));
const registered = JSON.parse(readFileSync('src/wp-includes/rest-api/registered.json', 'utf8'));
const patterns = (registered['/wp/v2/block-patterns/patterns'] as { body: { content: string }[] }).body.map(p => p.content);
const EDGE = [
	'', 'plain <p>html</p>', '<!-- wp:paragraph --><p>a</p><!-- /wp:paragraph -->',
	'before<!-- wp:separator /-->after', '<!-- wp:group --><div><!-- wp:paragraph --><p>x</p><!-- /wp:paragraph --></div>',
	'<!-- /wp:paragraph -->stray closer', '<!-- wp:my-plugin/thing {"a":{"b":[1,2]},"c":"}"} /-->',
	'<!-- wp:paragraph {"broken": } --><p>bad json</p><!-- /wp:paragraph -->', '<!--wp:paragraph--><p>no spaces</p>',
	'<!-- wp:columns --><!-- wp:column --><p>1</p><!-- /wp:column --><!-- wp:column /--><!-- /wp:columns -->', 'ünïcödé <!-- wp:quote -->“q”<!-- /wp:quote -->',
];

// PHP's json_encode writes an empty attrs array as [], ours is {}.
const normal = (v: unknown) => JSON.parse(JSON.stringify(v).replace(/"attrs":\{\}/g, '"attrs":[]'));

test('parse_blocks matches WordPress', () => {
	const docs = [...files('templates'), ...files('parts'), ...patterns, ...EDGE];
	const php = execFileSync('docker', ['compose', '-f', 'reference/compose.yml', 'run', '--rm', '-T', 'cli', 'wp', 'eval',
		'echo json_encode(array_map("parse_blocks", json_decode(file_get_contents("php://stdin"), true)));'],
	{ input: JSON.stringify(docs), encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['pipe', 'pipe', 'ignore'] });
	const theirs = JSON.parse(php) as unknown[];
	docs.forEach((doc, i) => expect(normal(parse_blocks(doc)), doc.slice(0, 80)).toEqual(normal(theirs[i])));
});
