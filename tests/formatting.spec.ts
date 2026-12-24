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

// esc_url / esc_url_raw, wp_kses( 'strip' ) and wp_kses_post (7.2: the HTML API sanitizer), wp_kses_bad_protocol: each sample
// through PHP's own function (a closure over the sample), compared with ours.
import { esc_url, sanitize_url } from '../src/wp-includes/formatting';
import { wp_kses, wp_kses_bad_protocol, wp_kses_post } from '../src/wp-includes/kses';

const php_map = (closure: string, samples: string[]) => JSON.parse(execFileSync('docker', ['compose', '-f', 'reference/compose.yml', 'run', '--rm', '-T', 'cli', 'wp', 'eval',
	`echo json_encode(array_map(${closure}, json_decode(file_get_contents("php://stdin"), true)));`],
{ input: JSON.stringify(samples), encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] })) as string[];

const URLS = [
	'', 'http://example.com/', 'vimeo.com/123', 'example.com/a.mp3', 'http://a.com/?x=1&y=2', 'http://a.com/?x=1&amp;y=2', 'javascript:alert(1)', 'JaVaScRiPt:alert(1)',
	'&#106;avascript:x', 'data:text/html,x', '/x?a[]=1', 'http://user:pw@h.com:8080/p[1]?q[2]', 'http://example.com/a b', "http://x.com/it's", 'admin.php?page=a',
	'users.php?role=editor', '<script>', 'http://x.com/%0d%0aSet', 'mailto:a@b.com?subject=%0Ahi', '#top', '?s=a', 'http://ex.com/ünï/中', 'http://x.com/?a=1&foo;',
	'ftp://files.example.com/f.zip', 'tel:+60123', ' http://lead.example.com', 'feed:http://example.com/feed', 'http://x.com/"onmouseover="a', '//cdn.example.com/x.js',
];

test('esc_url and esc_url_raw match WordPress', () => {
	const display = php_map('"esc_url"', URLS), raw = php_map('"esc_url_raw"', URLS);
	URLS.forEach((u, i) => {
		expect(esc_url(u), JSON.stringify(u)).toBe(display[i]);
		expect(sanitize_url(u), JSON.stringify(u)).toBe(raw[i]);
	});
});

test('wp_kses_bad_protocol matches WordPress', () => {
	const samples = ['javascript:alert(1)', 'java&#115;cript:x', 'feed:javascript:x', 'http://a', 'mailto:a@b', 'foo/bar?x:y', ' javascript :x', 'https://ok', 'irc6://x', 'a&colon;b'];
	const theirs = php_map('fn($s) => wp_kses_bad_protocol($s, wp_allowed_protocols())', samples);
	samples.forEach((s, i) => expect(wp_kses_bad_protocol(s), JSON.stringify(s)).toBe(theirs[i]));
});

// Inputs within what our HTML API sanitizer reads (no foreign content, templates, doctypes, bogus comments or block delimiters).
const KSES = [
	'AT&T', 'a < b > c', '&foo; &amp; &copy &copyright &#039; &#x27; &#X41; &#0065; &#65; &#0; &#xD800; &#65533;', 'Hello <b>bold</b> <script>alert(1)</script> end',
	'x <!-- note <a> --> y', '<a href="javascript:alert(1)" title=\'t&amp;"\' onclick="x">link</a>', '<img src=x.png alt>', '<a download href="https://e.com/?a=1&b=2">d</a>',
	'<a download="x">d</a>', '<p style="color:red;behavior:url(x)">p</p>', 'line1\r\nline2', '<p CLASS="a" class="b" id=x>dup</p>', '<br/><hr class="x" />', '<a href="http://x.com/?a=1&copy=2">c</a>',
	'<span data-x="1" data-Y="2" aria-label="l">s</span>', 'Tab\tand\x01control', '<ul><li value="3">i</li></ul>', '<div><style>p{}</style>x</div>', '<!-- a --!> b', '<!--> c',
];

test('wp_kses strip and wp_kses_post match WordPress', () => {
	const strip = php_map('fn($s) => wp_kses($s, "strip")', KSES), post = php_map('"wp_kses_post"', KSES);
	KSES.forEach((s, i) => {
		expect(wp_kses(s, 'strip'), JSON.stringify(s)).toBe(strip[i]);
		expect(wp_kses_post(s), JSON.stringify(s)).toBe(post[i]);
	});
});
