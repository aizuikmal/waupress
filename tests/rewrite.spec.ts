// Feature 5: the rewrite rules we build from the permalink structure are WordPress's, in order.
import { expect, test } from '@playwright/test';
import { rewrite_rules } from '../src/wp-includes/class-wp-rewrite';
import type { WP } from '../src/wp-settings';
import { wpcli } from './sites';

test('rewrite rules match WordPress', () => {
	const theirs = JSON.parse(wpcli('eval', 'global $wp_rewrite; echo json_encode(array_map(null, array_keys($wp_rewrite->wp_rewrite_rules()), array_values($wp_rewrite->wp_rewrite_rules())));'));
	const options = new Map([['permalink_structure', wpcli('option', 'get', 'permalink_structure')], ['page_on_front', '0']]);
	expect(rewrite_rules({ options } as unknown as WP)).toEqual(theirs);
});
