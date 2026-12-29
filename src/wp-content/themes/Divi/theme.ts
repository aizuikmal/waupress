// The theme's slug, for the hooks Divi's files add (they run only while Divi is the active theme). Not a PHP file:
// in PHP the hooks are added only when Divi's files load.
export const THEME = 'Divi';

// What Divi's admin pages answer until they are ported (Feature 10g).
export const not_ported = (name: string) => (): Response => { throw new Error(`Divi's ${name} screen is not ported yet.`); };

