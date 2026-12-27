// ← wp-includes/l10n.php: the site's locale.

// @ports wp-includes/l10n.php get_locale 7.2 (no WPLANG constant, no language packs installed: the default locale; no locale
// filters)
export const get_locale = (): string => 'en_US';
