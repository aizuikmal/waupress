// ← wp-includes/pluggable.php
import bcrypt from 'bcryptjs';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const preHash = (password: string) => createHmac('sha384', 'wp-sha384').update(password).digest('base64');

// @ports wp-includes/pluggable.php wp_hash_password 7.2
export async function wp_hash_password(password: string): Promise<string> {
	if (password.length > 4096) return '*';
	// PHP writes $2y$; bcryptjs writes $2b$. Same algorithm, so store what PHP stores.
	const hash = await bcrypt.hash(preHash(password.trim()), 10);
	return '$wp' + hash.replace(/^\$2b\$/, '$2y$');
}

// @ports wp-includes/pluggable.php wp_check_password 7.2
export async function wp_check_password(password: string, hash: string): Promise<boolean> {
	if (hash.length <= 32) return safeEqual(hash, createHash('md5').update(password).digest('hex'));
	if (password.length > 4096) return false;
	if (hash.startsWith('$wp')) return bcrypt.compare(preHash(password), toBcryptjs(hash.slice(3)));
	if (hash.startsWith('$P$')) return safeEqual(hash, phpassCrypt(password, hash));
	return bcrypt.compare(password, toBcryptjs(hash));
}

const toBcryptjs = (h: string) => h.replace(/^\$2y\$/, '$2b$');

function safeEqual(a: string, b: string) {
	const x = Buffer.from(a), y = Buffer.from(b);
	return x.length === y.length && timingSafeEqual(x, y);
}

// @ports wp-includes/class-phpass.php PasswordHash::crypt_private 7.2
// Old WordPress sites store "$P$" hashes; they keep working after import.
const ITOA64 = './0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
function phpassCrypt(password: string, setting: string): string {
	const count = 1 << ITOA64.indexOf(setting[3]);
	const salt = setting.slice(4, 12);
	if (salt.length !== 8) return '*0';
	const pw = Buffer.from(password);
	let hash = createHash('md5').update(Buffer.concat([Buffer.from(salt), pw])).digest();
	for (let i = 0; i < count; i++) hash = createHash('md5').update(Buffer.concat([hash, pw])).digest();
	return setting.slice(0, 12) + encode64(hash, 16);
}

// @ports wp-includes/class-phpass.php PasswordHash::encode64 7.2
function encode64(input: Buffer, count: number): string {
	let out = '', i = 0;
	do {
		let value = input[i++];
		out += ITOA64[value & 0x3f];
		if (i < count) value |= input[i] << 8;
		out += ITOA64[(value >> 6) & 0x3f];
		if (i++ >= count) break;
		if (i < count) value |= input[i] << 16;
		out += ITOA64[(value >> 12) & 0x3f];
		if (i++ >= count) break;
		out += ITOA64[(value >> 18) & 0x3f];
	} while (i < count);
	return out;
}
