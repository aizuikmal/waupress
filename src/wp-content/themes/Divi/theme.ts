// The theme's slug, for the hooks Divi's files add (they run only while Divi is the active theme). Not a PHP file:
// in PHP the hooks are added only when Divi's files load.
export const THEME = 'Divi';
// The hooks of the builder's files that framework.php's et_builder_load_framework() loads (builder/functions.php,
// BlockEditorIntegration.php, frontend-builder/init.php): not on an admin-ajax request framework.php returns before it
// (et_setup_builder turns the group off: plugin.ts hook_group).
export const BUILDER_FRAMEWORK = `${THEME}#et_builder_load_framework`;

// What Divi's admin pages answer until they are ported (Feature 10g).
export const not_ported = (name: string) => (): Response => { throw new Error(`Divi's ${name} screen is not ported yet.`); };

