// ← wp-admin/includes/class-wp-site-icon.php: the sizes a Site Icon is made in.
import type { SizeData } from '../../wp-includes/class-wp-image-editor';

// @ports wp-admin/includes/class-wp-site-icon.php WP_Site_Icon 7.2
export const WP_Site_Icon = {
	min_size: 512,
	page_crop: 512,
	// 270 (Microsoft tiles), 192 (Android/Chrome), 180 (Apple touch), 64 (the toolbar at 2x), 32 (the favicon).
	site_icon_sizes: [270, 192, 180, 64, 32],

	// @ports wp-admin/includes/class-wp-site-icon.php WP_Site_Icon::additional_sizes 7.2
	// The sizes that allow cropping (every registered size says whether it crops), then the icon sizes, largest first.
	additional_sizes<T>(sizes: Record<string, T>): Record<string, T | SizeData> {
		const out: Record<string, T | SizeData> = {};
		for (const [name, size] of Object.entries(sizes)) if (size && typeof size === 'object' && 'crop' in size) out[name] = size;
		for (const size of [...this.site_icon_sizes].sort((a, b) => b - a)) {
			if (size < this.min_size) out[`site_icon-${size}`] = { width: size, height: size, crop: true };
		}
		return out;
	},
};
