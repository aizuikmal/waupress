// Feature 5: the text filters WordPress runs on the public site give the same output as PHP.
// No browser: both sides get the same strings.
import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { wpautop, wptexturize } from '../src/wp-includes/formatting';

const SAMPLES = [
	'', 'Hello world', "Don't stop", '"Quoted" text', "'Single' quotes", 'It\'s 5\' 10" tall', 'Wait... what?', 'A -- B --- C - D', '1990s and \'90s',
	'(tm) mark', "Rock 'n' roll", '<p class="x">Don\'t "touch" <code>"this"</code></p>', '<pre>"raw" -- text</pre> after "it"', '3x4 grid', 'Lovely, says Ana.',
	'<a href="?a=1&b=2">Tom & Jerry</a>', 'He said, "It\'s mine."', '"Nested \'quotes\' here"', 'Line one\nLine two\n\nNew para', '<ul><li>a</li>\n<li>b</li></ul>\ntail',
	'<form action="x"><input type="hidden" /><p>Text</p></form>', '<div>one</div>\n\n<div>two</div>', 'Use <br> <br /> breaks', '<blockquote>Quote</blockquote>', '<script>var a = "x";\nvar b;</script>\nok',
];

const php = (fn: string) => JSON.parse(execFileSync('docker', ['compose', '-f', 'reference/compose.yml', 'run', '--rm', '-T', 'cli', 'wp', 'eval',
	`echo json_encode(array_map("${fn}", json_decode(file_get_contents("php://stdin"), true)));`],
{ input: JSON.stringify(SAMPLES), encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] })) as string[];

test('wptexturize matches WordPress', () => {
	const theirs = php('wptexturize');
	SAMPLES.forEach((s, i) => expect(wptexturize(s), JSON.stringify(s)).toBe(theirs[i]));
});

test('wpautop matches WordPress', () => {
	const theirs = php('wpautop');
	SAMPLES.forEach((s, i) => expect(wpautop(s), JSON.stringify(s)).toBe(theirs[i]));
});
