// What the reference's Theme Builder page registers and prints that the port takes as it is: theme-builder.json, written by
// `npm run upstream theme-builder` (the steps, the data blob with its per-request markers, the footer the Library, Cloud and AI
// apps print, et_common_data). This module only reads it: no hooks, so any module can import it.
import type { DumpedAssets } from '../../../../core/dumped-assets';
import TB_JSON from './theme-builder.json' with { type: 'json' };

export type ThemeBuilderDump = {
	version: string;
	hook: string;
	setting_ids: string[];
	code_snippets: DumpedAssets;
	pre: DumpedAssets;
	bundle: DumpedAssets;
	footer: string;
	common_data: string;
	admin_enqueue_scripts: string[];
	portabilities: [string, boolean, string][];
	queue: Record<'scripts' | 'styles', string[]>;
};

// The dump, once made; throws until `npm run upstream theme-builder` has written it.
export function tb_dump(): ThemeBuilderDump {
	const d = TB_JSON as unknown as Partial<ThemeBuilderDump>;
	if (!d.version || !d.bundle) throw new Error("BINA's Theme Builder page is not dumped yet (npm run upstream theme-builder).");
	return d as ThemeBuilderDump;
}
