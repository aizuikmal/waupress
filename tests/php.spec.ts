// PHP's built-ins ported in src/php.ts against PHP itself (the reference's wp-cli, PHP 8.3, under WordPress's UTC time zone):
// strtotime() of the dates a Countdown Timer can be typed with, intval() and is_numeric() of the counts the modules cast.
// No browser: both get the same strings.
import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { intval, is_numeric, strtotime } from '../src/php';

const php = (code: string, input: unknown) => JSON.parse(execFileSync('docker', ['compose', '-f', 'reference/compose.yml', 'run', '--rm', '-T', 'cli', 'wp', 'eval', code],
	{ input: JSON.stringify(input), encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['pipe', 'pipe', 'ignore'] }));

// The date picker's format, then dates typed by hand: other separators, American and European orders, month names, 12-hour
// times, two-digit years, days and months out of range (they roll over), a date or a time given twice (false), and strings
// that are not ported (they throw: a time without a date, relative dates, words, time zones).
const DATES = [
	'', '2027-01-31 18:30', '2020-02-29 12:30', '2027-01-31 18:30:45', '2027-01-31T18:30:00', '2027-01-31t18:30', '  2027-01-31   18:30  ', '2027-1-5 7:05',
	'2027-01-31', '2027/01/31', '2027/01/31/', '2027-01', '27-01-31', '0-1-1', '99-12-31', '69-01-01', '70-01-01', '01/31/2027', '1/5/27', '12/31/99',
	'31.01.2027', '31-01-2027', '1.2.2027 10.30', '31 January 2027', '31-Jan-2027', '31Jan2027', '1 jan 27', 'January 31, 2027', 'January 31st, 2027 6:30 pm',
	'Jan 31 2027 12am', 'jan 1 2027 12 pm', 'Sept 3, 2027 9:15:30 a.m.', 'May 5 2027 11:59pm', 'December 2027', 'dec-2027', 'January 31, 2027, 18:30',
	'2027-02-30', '2027-13-01', '2027-00-00', '2027-12-32', '2027-01-31 24:00', '2027-01-31 23:59:60', '2027-01-31 18:30:00.5', '2027-01-31 6:30pm',
	'2027-01-31 2027-02-01', '2027-01-31 10:00 11:00', '18:30 2027-01-31', '2027.01.31', '2027-01-31, 18:30', '2027-01-31\n18:30',
	'18:30', 'now', 'tomorrow', '+1 week', '2027-01-31 +1 day', 'next monday', 'Jan 31', 'Jan 31 18:30', '31/01/2027', '20270131', '2027-01-31 18:30 UTC',
	'2027-01-31T18:30:00+08:00', 'not a date', '2027-01-31 18:30pm', 'Jan-31-2027', '@1800000000', '12.01.27', '10.30.2027', '2027', 'Monday, Jan 31 2027',
];

test('strtotime() as PHP reads the dates it is ported for', () => {
	const theirs = php('echo json_encode(array_map("strtotime", json_decode(file_get_contents("php://stdin"), true)));', DATES) as (number | false)[];
	let ported = 0;
	DATES.forEach((date, i) => {
		let ours: number | false | undefined;
		try { ours = strtotime(date); } catch (e) { expect((e as Error).message, JSON.stringify(date)).toMatch(/is not ported yet/); return; }
		ported++;
		expect(ours, `strtotime(${JSON.stringify(date)})`).toBe(theirs[i]);
	});
	console.log(`strtotime: ${ported} of ${DATES.length} strings ported and as PHP reads them, the others not ported`);
	// (the formats these tests rely on are ported)
	expect(ported).toBeGreaterThan(40);
});

// The counts a module reads with (int) or intval(), and is_numeric() where it checks one.
const NUMBERS = ['10', '0', '', ' 4', "\t\n7", '4 ', '+3', '-2', '2.7', '-2.7', '1e3', '1.5e1', '.5', '5.', '12abc', '3 posts', 'abc', '0x1A', '1e', ' ', '007', '1_000'];

test('intval() and is_numeric() as PHP casts the counts', () => {
	const theirs = php('echo json_encode(array_map(fn($s) => [intval($s), is_numeric($s)], json_decode(file_get_contents("php://stdin"), true)));', NUMBERS) as [number, boolean][];
	NUMBERS.forEach((n, i) => expect([intval(n), is_numeric(n)], JSON.stringify(n)).toEqual(theirs[i]));
	// What truncate_post() does with a count that is not numeric (a Blog module's excerpt length, which BINA throws for):
	// a leading number warns, anything else stops with a TypeError.
	const added = php(`$out = []; foreach (json_decode(file_get_contents("php://stdin"), true) as $s) { set_error_handler(function () use (&$warned) { $warned = true; return true; }); $warned = false;
		try { $v = $s + 1; $out[] = [$v, $warned]; } catch (TypeError $e) { $out[] = 'TypeError'; } restore_error_handler(); } echo json_encode($out);`, ['12abc', 'abc', '', '12']) as unknown[];
	expect(added).toEqual([[13, true], 'TypeError', 'TypeError', [13, false]]);
});
