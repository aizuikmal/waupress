// The theme's slug, for the hooks Divi's files add (they run only while Divi is the active theme). Not a PHP file:
// in PHP the hooks are added only when Divi's files load.
export const THEME = 'Divi';

// What Divi's admin pages answer until they are ported (Feature 10g).
export const not_ported = (name: string) => (): Response => { throw new Error(`Divi's ${name} screen is not ported yet.`); };

// A Divi callback on init that PHP runs before check_theme_switched (init 99), run here at the end of after_setup_theme (see
// core/functions.ts): its priority there. Here, in a file that imports nothing, so files that import each other can use it as
// they load.
export const ET_INIT = (priority: number) => 1e9 + priority;
export const PHP_INT_MIN_PRIORITY = -1e6; // init PHP_INT_MIN (et_setup_builder_based_on_priority)
