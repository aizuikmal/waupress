// ← wp-includes/formatting.php (esc_html / esc_attr live in src/html.ts)

// @ports wp-includes/formatting.php wp_strip_all_tags 7.2
export const wp_strip_all_tags = (s: string) =>
	s.replace(/<(script|style)[^>]*?>.*?<\/\1>/gis, '').replace(/<[^>]*>/g, '').trim();

// @ports wp-includes/formatting.php remove_accents 7.2 (Unicode decomposition, not WP's table)
export const remove_accents = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

// @ports wp-includes/formatting.php sanitize_user 7.2
export function sanitize_user(username: string, strict = false): string {
	username = remove_accents(wp_strip_all_tags(username))
		.replace(/%[a-fA-F0-9]{2}/g, '')
		.replace(/&.+?;/g, '');
	if (strict) username = username.replace(/[^a-z0-9 _.\-@]/gi, '');
	return username.trim().replace(/\s+/g, ' ');
}

// @ports wp-includes/formatting.php sanitize_title_with_dashes 7.2 (the "save" context, ASCII)
export function sanitize_title(title: string): string {
	return remove_accents(wp_strip_all_tags(title)).toLowerCase()
		.replace(/%[a-f0-9]{2}/g, '')
		.replace(/&.+?;/g, '')
		.replace(/\./g, '-')
		.replace(/[^%a-z0-9 _-]/g, '')
		.replace(/\s+/g, '-')
		.replace(/-+/g, '-')
		.replace(/^-|-$/g, '');
}

// @ports wp-includes/formatting.php is_email 7.2
export function is_email(email: string): boolean {
	if (email.length < 6) return false;
	const at = email.indexOf('@', 1);
	if (at < 1) return false;
	const [local, domain] = [email.slice(0, at), email.slice(at + 1)];
	if (!/^[a-zA-Z0-9!#$%&'*+/=?^_`{|}~.-]+$/.test(local)) return false;
	if (/\.{2,}/.test(domain)) return false;
	if (domain.replace(/^[ \t\n\r\0\x0B.]+|[ \t\n\r\0\x0B.]+$/g, '') !== domain) return false;
	const subs = domain.split('.');
	if (subs.length < 2) return false;
	return subs.every(sub => sub.replace(/^[ \t\n\r\0\x0B-]+|[ \t\n\r\0\x0B-]+$/g, '') === sub && /^[a-z0-9-]+$/i.test(sub));
}

// @ports wp-includes/formatting.php esc_url 7.2 (for URLs we built: & becomes &#038;)
export const esc_url = (url: string) => url.replace(/&(?!#038;)/g, '&#038;').replace(/ /g, '%20');
