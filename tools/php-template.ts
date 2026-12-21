// Dev aid for porting a PHP template by hand: prints a TypeScript skeleton where the template's literal HTML is
// already in place, byte for byte (PHP drops one newline right after "?>"), and each PHP block is a comment to port.
//   npx tsx tools/php-template.ts vendor/themes/Divi/index.php > /tmp/index.ts
// The logic is never translated: every `// PHP:` comment is ported by hand.
import { readFileSync } from 'node:fs';

const file = process.argv[2];
if (!file) throw new Error('usage: php-template.ts <file.php>');
const src = readFileSync(file, 'utf8');
const lit = (s: string) => '`' + s.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${') + '`';
const out: string[] = [];
let at = 0;
while (at < src.length) {
	const open = src.indexOf('<?php', at), short = src.indexOf('<?=', at);
	const start = [open, short].filter(i => i >= 0).sort((a, b) => a - b)[0] ?? -1;
	if (start < 0) { if (at < src.length) out.push(`\tout += ${lit(src.slice(at))};`); break; }
	if (start > at) out.push(`\tout += ${lit(src.slice(at, start))};`);
	let end = src.indexOf('?>', start);
	const code = src.slice(start + (start === short ? 3 : 5), end < 0 ? src.length : end).trim();
	for (const line of code.split('\n')) out.push(`\t// PHP: ${start === short ? 'echo ' : ''}${line.replace(/^\t+/, '')}`);
	if (end < 0) break;
	end += 2;
	if (src.startsWith('\r\n', end)) end += 2; else if (src[end] === '\n') end += 1; // the newline PHP drops after ?>
	at = end;
}
console.log(`\tlet out = '';\n${out.join('\n')}\n\treturn out;`);
