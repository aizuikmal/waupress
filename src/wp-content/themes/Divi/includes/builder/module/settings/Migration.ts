// ← wp-content/themes/Divi/includes/builder/module/settings/Migration.php: ET_Builder_Module_Settings_Migration, how the
// settings saved by an older builder (its _builder_version) are brought up to date when an element renders. Each migration
// (module/settings/migration/<Name>.ts) names the modules it applies to and its fields: a field it writes, with the saved
// attributes ("affected fields") its value comes from, per module. maybe_override_shortcode_attributes() runs every migration
// newer than the element's version over its props (the 'et_pb_module_shortcode_attributes' filter in _render, and on the
// global presets), maybe_override_content() over its content (the 'et_pb_module_content' filter).
//
// The field name migrations (maybe_override_processed_fields, handle_field_name_migrations): the old attribute names they add
// as skip fields are already in module-fields.json's default_props (it was dumped with the filter on); the field name changes
// they record ($migrated, which only the builders read) are kept for the portability's import, which answers them. The name
// and value changes of older content are not recorded.
import type { WP } from '../../../../../../../wp-settings';
import type { Php } from '../../../../../../../php';
import { module_slugs } from '../../class-et-builder-element';
import BackgroundUI from './migration/BackgroundUI';
import Animation from './migration/Animation';
import OptionsHarmony from './migration/OptionsHarmony';
import FullwidthHeader from './migration/FullwidthHeader';
import BorderOptions from './migration/BorderOptions';
import FilterOptions from './migration/FilterOptions';
import ShopModuleSlugs from './migration/ShopModuleSlugs';
import DropShadowToBoxShadow from './migration/DropShadowToBoxShadow';
import InnerShadowToBoxShadow from './migration/InnerShadowToBoxShadow';
import FullwidthHeader2 from './migration/FullwidthHeader2';
import UIImprovements from './migration/UIImprovements';
import EmailOptinContent from './migration/EmailOptinContent';
import ContactFormItemOptionsSerialization from './migration/ContactFormItemOptionsSerialization';
import TeamMemberIconHover from './migration/TeamMemberIconHover';
import HoverOptions from './migration/HoverOptions';
import DiscontinueHtmlEncoding from './migration/DiscontinueHtmlEncoding';
import RowCustomWidthToSizing from './migration/RowCustomWidthToSizing';
import RowZeroGutter from './migration/RowZeroGutter';
import OptionsHarmony2 from './migration/OptionsHarmony2';
import DividerHeight from './migration/DividerHeight';
import ColumnOptions from './migration/ColumnOptions';
import ShopOrderByDefault from './migration/ShopOrderByDefault';
import TextAlignment from './migration/TextAlignment';
import IconManager from './migration/IconManager';
import ContactFormUniqueID from './migration/ContactFormUniqueID';
import WooTextOG from './migration/WooTextOG';
import BackgroundGradientOverlaysImage from './migration/BackgroundGradientOverlaysImage';
import BackgroundGradientStops from './migration/BackgroundGradientStops';
import SocialMediaFollowNetworkTwitterToX from './migration/SocialMediaFollowNetworkTwitterToX';

// Element attributes as the migrations read them (a missing key is PHP's unset / null).
export type Attrs = Record<string, string | undefined>;
// A field the migration writes: the attributes its value comes from, each with the modules that use that name.
export type MigrationField = { affected_fields: Record<string, string[]> } & Record<string, unknown>;
export type MigrationFields = Record<string, MigrationField>;

// A migration (an ET_Builder_Module_Settings_Migration subclass, as the object its file returns).
export type Migration = {
	name: string;                 // get_class()
	version: string | null;       // $version (null: a migration that does not set it)
	add_missing_fields?: boolean; // $add_missing_fields: run for an affected field the attributes do not have
	get_fields(wp: WP): MigrationFields;
	get_modules(): string[];
	// migrate(): the field's new value (null: leave the attribute as it is).
	migrate(wp: WP, field_name: string, current_value: string, module_slug: string, saved_value: string, saved_field_name: string, attrs: Attrs, content: string, module_address: string): Promise<string | null> | string | null;
	get_content_migration_modules?(): string[];
	migrate_content?(wp: WP, module_slug: string, attrs: Attrs, content: string): Promise<string> | string;
};

// What a migration keeps per request: the static $_maybe_global_presets_migration, and the ColumnOptions migration's
// columnSettingsFromRow (the object is a singleton for the request in PHP).
type State = { maybe_global_presets_migration: boolean; column_settings_from_row: Record<string, Record<string, string>> };
const states = new WeakMap<WP, State>();
export function migration_state(wp: WP): State {
	let s = states.get(wp);
	if (!s) states.set(wp, s = { maybe_global_presets_migration: false, column_settings_from_row: {} });
	return s;
}

// version_compare( $a, $b ): PHP's ordering of version strings (-1, 0, 1).
const SPECIAL_FORMS: Record<string, number> = { dev: 0, alpha: 1, a: 1, beta: 2, b: 2, RC: 3, rc: 3, '#': 4, pl: 5, p: 5 };
const special_form = (s: string) => { for (const [form, order] of Object.entries(SPECIAL_FORMS)) if (s.startsWith(form)) return order; return -6; };
const canonical_version = (v: string) => v.replace(/[-_+]/g, '.').replace(/(\d)(?=[^\d.])/g, '$1.').replace(/([^\d.])(?=\d)/g, '$1.').split('.').filter(p => p !== '');
export function version_compare(a: string, b: string): number {
	const x = canonical_version(a), y = canonical_version(b);
	const sign = (n: number) => (n < 0 ? -1 : n > 0 ? 1 : 0);
	for (let i = 0; i < Math.max(x.length, y.length); i++) {
		const p = x[i], q = y[i];
		if (p === undefined) return /^\d/.test(q) ? -1 : sign(special_form('#') - special_form(q));
		if (q === undefined) return /^\d/.test(p) ? 1 : sign(special_form(p) - special_form('#'));
		const pn = /^\d/.test(p), qn = /^\d/.test(q);
		const c = pn && qn ? sign(Number(p) - Number(q)) : sign(special_form(pn ? '#' : p) - special_form(qn ? '#' : q));
		if (c) return c;
	}
	return 0;
}

// public static $max_version: the largest version of the migrations.
export const max_version = '4.22.2';

// public static $migrations: the migrations by the version they bring the settings to, in the order they run.
const migrations: [string, Migration][] = [
	['3.0.48', BackgroundUI],
	['3.0.72', Animation],
	['3.0.74', OptionsHarmony],
	['3.0.84', FullwidthHeader],
	['3.0.87', BorderOptions],
	['3.0.91', FilterOptions],
	['3.0.92', ShopModuleSlugs],
	['3.0.94', DropShadowToBoxShadow],
	['3.0.99', InnerShadowToBoxShadow],
	['3.0.102', FullwidthHeader2],
	['3.2', UIImprovements],
	['3.4', EmailOptinContent],
	['3.6', ContactFormItemOptionsSerialization],
	['3.12.3', TeamMemberIconHover],
	['3.16', HoverOptions],
	['3.17.3', DiscontinueHtmlEncoding],
	['3.22', RowCustomWidthToSizing],
	['3.22.3', RowZeroGutter],
	['3.23', OptionsHarmony2],
	['3.23.4', DividerHeight],
	['3.25', ColumnOptions],
	['3.25.3', ShopOrderByDefault],
	['3.27.4', TextAlignment],
	['4.13.0', IconManager],
	['4.13.1', ContactFormUniqueID],
	['4.14.0', WooTextOG],
	['4.15', BackgroundGradientOverlaysImage],
	['4.16', BackgroundGradientStops],
	['4.22.2', SocialMediaFollowNetworkTwitterToX],
];

// public static $migrations_by_version.
const migrations_by_version = new Map<string, Migration[]>();

// @ports wp-content/themes/Divi/includes/builder/module/settings/Migration.php ET_Builder_Module_Settings_Migration::get_migrations 4.27.6
export function get_migrations(module_version: string): Migration[] {
	const cached = migrations_by_version.get(module_version);
	if (cached) return cached;
	const list: Migration[] = [];
	migrations_by_version.set(module_version, list);
	if (module_version !== 'all' && version_compare(module_version, max_version) >= 0) return list;
	for (const [version, migration] of migrations) {
		if (module_version !== 'all' && version_compare(module_version, version) >= 0) continue;
		list.push(migration);
	}
	return list;
}

// $this->fields and $this->modules: what the constructor computed, once per migration.
const fields_cache = new Map<Migration, MigrationFields>();
const modules_cache = new Map<Migration, string[]>();
const fields_of = (wp: WP, migration: Migration) => { let f = fields_cache.get(migration); if (!f) fields_cache.set(migration, f = migration.get_fields(wp)); return f; };
export const modules_of = (migration: Migration) => { let m = modules_cache.get(migration); if (!m) modules_cache.set(migration, m = migration.get_modules()); return m; };

// @ports wp-content/themes/Divi/includes/builder/module/settings/Migration.php ET_Builder_Module_Settings_Migration::maybe_override_shortcode_attributes 4.27.6
// (no field name changes or value changes recorded in $migrated: only the builders read them.) `consumed`, BINA's: the saved
// attributes a migration read a value from under another name (what the settings check leaves to the field it migrated to).
export async function maybe_override_shortcode_attributes(wp: WP, attrs: Attrs, unprocessed_attrs: Attrs, module_slug: string, module_address: string, content = '', maybe_global_presets_migration = false, consumed?: Set<string>): Promise<Attrs> {
	attrs = { ...attrs };
	if (!attrs._builder_version) attrs._builder_version = '3.0.47'; // empty()
	if (!_should_handle_render(module_slug)) return attrs;
	unprocessed_attrs = { ...unprocessed_attrs };
	migration_state(wp).maybe_global_presets_migration = maybe_global_presets_migration;
	const list = get_migrations(attrs._builder_version);
	for (const migration of list) {
		let migrated_attrs_count = 0;
		if (!modules_of(migration).includes(module_slug)) continue;
		// It needs for IconManager's wpunit tests when it is necessary to test the migration of module posts attributes
		// and migration of global presets within the same test session
		// ( because migration fields array is depending on self::$_maybe_global_presets_migration variable ).
		const classes_requiring_presets_migration = ['ET_Builder_Module_Settings_Migration_IconManager', 'ET_Builder_Module_Settings_Migration_BackgroundGradientStops'];
		const migration_fields = classes_requiring_presets_migration.includes(migration.name) ? migration.get_fields(wp) : fields_of(wp, migration);
		// Each "migration field" is an object with a field name (key) and field info (property/value pairs).
		for (const [field_name, field_info] of Object.entries(migration_fields)) {
			// Each "affected field" is a field name (key) with a list of modules that use that field name.
			for (const [affected_field, affected_modules] of Object.entries(field_info.affected_fields)) {
				// Skip if either:
				// * there is no instruction to add missing fields AND the "affected field" is missing
				// * this module isn't in the list of matching modules that use the field name.
				if ((!migration.add_missing_fields && attrs[affected_field] === undefined) || !affected_modules.includes(module_slug)) continue;
				// If the "migration field" name and the "affected field" name are different,
				// then add the affected field name to the "unprocessed_attrs" list.
				if (affected_field !== field_name) {
					// Field name changed.
					unprocessed_attrs[field_name] = attrs[affected_field];
					consumed?.add(affected_field);
				}
				// If a value is set in the "unprocessed_attrs" list for the current field we're
				// looking at (field_name), then inherit that value as the "before" state.
				const current_value = unprocessed_attrs[field_name] ?? '';
				const saved_value = attrs[field_name] ?? '';
				const new_value = await migration.migrate(wp, field_name, current_value, module_slug, saved_value, affected_field, attrs, content, module_address);
				// If a null value was returned, then we want to unset this attribute.
				if (new_value === null) continue;
				if (new_value !== saved_value || (affected_field !== field_name && new_value !== current_value)) {
					attrs[field_name] = new_value;
					migrated_attrs_count++;
				}
			}
		}
		// (a migration without a version sets it to null: '' here, which nothing reads before a later migration sets it again)
		if (migrated_attrs_count > 0) attrs._builder_version = migration.version ?? '';
	}
	return attrs;
}

// @ports wp-content/themes/Divi/includes/builder/module/settings/Migration.php ET_Builder_Module_Settings_Migration::maybe_override_content 4.27.6
export async function maybe_override_content(wp: WP, content: string, attrs: Attrs, _unprocessed_attrs: Attrs, module_slug: string, _module_address: string): Promise<string> {
	attrs = { ...attrs };
	if (!attrs._builder_version) attrs._builder_version = '3.0.47'; // empty()
	if (!_should_handle_render(module_slug)) return content;
	const list = get_migrations(attrs._builder_version);
	for (const migration of list) {
		let migrated_content = false;
		const content_modules = migration.get_content_migration_modules?.() ?? [];
		if (!content_modules.includes(module_slug)) continue;
		for (const _module of content_modules) {
			const new_content = migration.migrate_content ? await migration.migrate_content(wp, module_slug, attrs, content) : content;
			if (new_content !== content) migrated_content = true;
			content = new_content;
		}
		if (migrated_content) attrs._builder_version = migration.version ?? '';
	}
	return content;
}

// @ports wp-content/themes/Divi/includes/builder/module/settings/Migration.php ET_Builder_Module_Settings_Migration::_should_handle_render 4.27.6
// Only the builder's modules (ET_Builder_Element::get_all_module_slugs()). The hook check (no migration on a second
// the_content, admin_enqueue_scripts, … action) is always true here: on the public site the_content is a filter, which
// did_action() does not count.
export function _should_handle_render(slug: string): boolean {
	return module_slugs.includes(slug);
}

// ---- The field name changes the builders read: $migrated ----

// ET_Builder_Module_Settings_Migration::$migrated and $field_name_migrations, per request (PHP arrays: Maps in their order).
type FieldNameState = { migrated: Map<string, Php>; field_name_migrations: Map<string, Map<string, string[]>> };
const field_name_states = new WeakMap<WP, FieldNameState>();
function field_name_state(wp: WP): FieldNameState {
	let s = field_name_states.get(wp);
	if (!s) field_name_states.set(wp, s = { migrated: new Map(), field_name_migrations: new Map() });
	return s;
}
// @ports wp-content/themes/Divi/includes/builder/module/settings/Migration.php ET_Builder_Module_Settings_Migration::$migrated 4.27.6
// (its field_name_changes; the name and value changes of older content are not recorded)
export const settings_migrated = (wp: WP): Map<string, Php> => field_name_state(wp).migrated;

// $_bb_excluded_name_changes: what BorderOptions' and OptionsHarmony's constructors add (get_migrations( 'all' ) made them all).
const BB_EXCLUDED_NAME_CHANGES = ['use_border_color', 'use_focus_border_color', 'text_orientation'];

// @ports wp-content/themes/Divi/includes/builder/module/settings/Migration.php ET_Builder_Module_Settings_Migration::maybe_override_processed_fields 4.27.6
// (what it records as a module's fields are processed: the fields themselves are module-fields.json's)
// @ports wp-content/themes/Divi/includes/builder/module/settings/Migration.php ET_Builder_Module_Settings_Migration::handle_field_name_migrations 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/settings/Migration.php ET_Builder_Module_Settings_Migration::_migrate_field_names 4.27.6
export function maybe_override_processed_fields(wp: WP, module_slug: string) {
	const { migrated, field_name_migrations } = field_name_state(wp);
	for (const migration of get_migrations('all')) {
		if (!modules_of(migration).includes(module_slug)) continue;
		for (const [field_name, field_info] of Object.entries(fields_of(wp, migration))) {
			for (const [affected_field, affected_modules] of Object.entries(field_info.affected_fields)) {
				if (affected_field === field_name || !affected_modules.includes(module_slug)) continue;
				for (const affected_module of affected_modules) {
					if (!field_name_migrations.has(affected_module)) field_name_migrations.set(affected_module, new Map());
					const by_field = field_name_migrations.get(affected_module)!;
					if (!by_field.has(field_name)) by_field.set(field_name, []);
					by_field.get(field_name)!.push(affected_field);
				}
			}
		}
		const for_module = field_name_migrations.get(module_slug);
		if (!for_module) continue;
		for (const [new_name, old_names] of for_module) {
			for (const old_name of old_names) {
				// For the BB...
				if (BB_EXCLUDED_NAME_CHANGES.includes(old_name)) continue;
				if (!migrated.has('field_name_changes')) migrated.set('field_name_changes', new Map());
				const changes = migrated.get('field_name_changes') as Map<string, Php>;
				if (!changes.has(module_slug)) changes.set(module_slug, new Map());
				(changes.get(module_slug) as Map<string, Php>).set(old_name, new Map<string, Php>([['new_name', new_name], ['version', migration.version]]));
			}
		}
	}
}
