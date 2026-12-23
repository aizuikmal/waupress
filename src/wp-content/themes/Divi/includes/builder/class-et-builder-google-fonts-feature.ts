// ← wp-content/themes/Divi/includes/builder/class-et-builder-google-fonts-feature.php: Google Fonts CSS fetched once
// (for each browser's font format) and kept in the _et_builder_gf_feature_cache option, so pages print it inline.
import type { WP } from '../../../../../wp-settings';
import type { PhpValue } from '../../../../../php';
import { delete_option } from '../../../../../wp-includes/option';
import { get_transient, set_transient } from '../../../../../wp-includes/option';
import { apply_filters } from '../../../../../wp-includes/plugin';
import { esc_url } from '../../../../../wp-includes/formatting';
import { et_get_option, strval } from '../../epanel/custom_functions';
import { ET_Builder_Global_Feature_Base } from './class-et-builder-global-feature-base';

const CACHE_META_KEY = '_et_builder_gf_feature_cache';

export class ET_Builder_Google_Fonts_Feature extends ET_Builder_Global_Feature_Base {
	protected override async cache_index_items(): Promise<Record<string, PhpValue>> {
		const items = await super.cache_index_items();
		// cache_index_items(): added by this feature's et_global_feature_cache_index_items filter.
		items.enable_all_character_sets = strval(await et_get_option(this.wp, 'divi_gf_enable_all_character_sets', 'false'));
		return items;
	}

	// @ports wp-content/themes/Divi/includes/builder/class-et-builder-google-fonts-feature.php ET_Builder_Google_Fonts_Feature::is_option_enabled 4.27.6
	// @ports wp-content/themes/Divi/includes/builder/class-et-builder-global-feature-base.php ET_Builder_Global_Feature_Base::enabled 4.27.6
	// @ports wp-content/themes/Divi/includes/builder/conditions.php et_builder_is_frontend 4.27.6 (not the builder, wp-admin or a
	// layout block preview; ajax and cron requests do not print fonts)
	async is_option_enabled(sub_option = ''): Promise<boolean> {
		const q = this.wp.url.searchParams;
		if (q.has('et_fb') || q.has('et_bfb') || q.has('et_block_layout_preview') || this.wp.url.pathname.startsWith('/wp-admin/')) return false;
		return apply_filters(this.wp, 'et_builder_google_fonts_is_enabled', (await et_get_option(this.wp, `divi_${sub_option}`, 'on')) === 'on', sub_option);
	}

	// @ports wp-content/themes/Divi/includes/builder/class-et-builder-google-fonts-feature.php ET_Builder_Google_Fonts_Feature::_get_user_agents 4.27.6
	private async user_agents(): Promise<string[]> {
		const uas: Record<string, string> = {};
		if (!(await this.is_option_enabled('limit_google_fonts_support_for_legacy_browsers'))) {
			uas.eot = 'Mozilla/5.0 (compatible; MSIE 8.0; Windows NT 6.1; Trident/4.0)';
			uas.svg = 'Mozilla/4.0 (iPad; CPU OS 4_0_1 like Mac OS X) AppleWebKit/534.46 (KHTML, like Gecko) Version/4.1 Mobile/9A405 Safari/7534.48.3';
		}
		uas.ttf = 'Mozilla/5.0 (Unknown; Linux x86_64) AppleWebKit/538.1 (KHTML, like Gecko) Safari/538.1 Daum/4.1';
		uas.woff = 'Mozilla/5.0 (Windows NT 6.1; WOW64; rv:27.0) Gecko/20100101 Firefox/27.0';
		uas.woff2 = 'Mozilla/5.0 (Windows NT 6.3; rv:39.0) Gecko/20100101 Firefox/39.0';
		return Object.values(await apply_filters(this.wp, 'et_builder_google_fonts_user_agents', uas));
	}

	// @ports wp-content/themes/Divi/includes/builder/class-et-builder-google-fonts-feature.php ET_Builder_Google_Fonts_Feature::fetch 4.27.6
	async fetch(url: string): Promise<string | false> {
		let all = `/* Original: ${esc_url(url)} */`;
		for (const ua of await this.user_agents()) {
			let body: string;
			try {
				const res = await fetch(url, { headers: { 'user-agent': ua } });
				body = await res.text();
			} catch { return false; }
			all += `\n\n/* User Agent: ${ua} */\n${body}`;
		}
		all = await apply_filters(this.wp, 'et_builder_google_fonts_fetch_content', all, url);
		// minify()
		return all.trim().replace(/\n/g, '').replace(/\s\s/g, '');
	}
}

const instances = new WeakMap<WP, Promise<ET_Builder_Google_Fonts_Feature>>();
// @ports wp-content/themes/Divi/includes/builder/class-et-builder-google-fonts-feature.php ET_Builder_Google_Fonts_Feature::instance 4.27.6
// (the public site, where the feature cache is on; setup_transient() drops the cache once a day)
export function google_fonts_feature(wp: WP): Promise<ET_Builder_Google_Fonts_Feature> {
	if (!instances.has(wp)) instances.set(wp, (async () => {
		const feature = new ET_Builder_Google_Fonts_Feature(wp, CACHE_META_KEY);
		await feature.cache_prime();
		if (!(await get_transient(wp, CACHE_META_KEY))) {
			await delete_option(wp, CACHE_META_KEY); // purge_cache(): this request still uses what cache_prime() read
			await set_transient(wp, CACHE_META_KEY, '1', 86400);
		}
		return feature;
	})());
	return instances.get(wp)!;
}
