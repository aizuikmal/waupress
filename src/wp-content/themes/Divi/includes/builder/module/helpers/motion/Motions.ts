// ← wp-content/themes/Divi/includes/builder/module/helpers/motion/Motions.php: ET_Builder_Module_Helper_Motion_Motions, a scroll
// effect's saved value (start limit | start middle | end middle | end limit | start value | middle value | end value). (The
// setters and merge() are the Visual Builder's.)

const LENGTH = 7;

// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiValue.php ET_Builder_Module_Helper_Multi_Value::split 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/helpers/MultiValue.php ET_Builder_Module_Helper_Multi_Value::parse 4.27.6
function split(value: string): string[] {
	const parts = value.split('|');
	return parts.length === LENGTH ? parts : Array.from({ length: LENGTH }, (_, i) => parts[i] ?? '');
}

// is_numeric() then (int)
const to_int = (value: string | undefined, d: number) => (value !== undefined && /^\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?\s*$/.test(value) ? Math.trunc(Number(value)) : d);

// @ports wp-content/themes/Divi/includes/builder/module/helpers/motion/Motions.php ET_Builder_Module_Helper_Motion_Motions::parse 4.27.6
function parse(value: string[]): (number | string)[] {
	const arr = [...value];
	const range = [to_int(arr.shift(), 0), to_int(arr.shift(), 50), to_int(arr.shift(), 50), to_int(arr.shift(), 100)].sort((a, b) => a - b);
	range[0] = Math.max(range[0], 0);
	range[3] = Math.min(range[3], 100);
	range[1] = Math.max(range[1], range[0]);
	range[2] = Math.min(range[3], range[2]);
	return [...range, ...arr];
}
// @ports wp-content/themes/Divi/includes/builder/module/helpers/motion/Motions.php ET_Builder_Module_Helper_Motion_Motions::get 4.27.6
const get = (key: number, value: string) => parse(split(value))[key];

// @ports wp-content/themes/Divi/includes/builder/module/helpers/motion/Motions.php ET_Builder_Module_Helper_Motion_Motions::getValue 4.27.6
// @ports wp-content/themes/Divi/includes/builder/module/helpers/motion/Motions.php ET_Builder_Module_Helper_Motion_Motions::getNonEmpty 4.27.6
export function getValue(saved_value: string, default_value: string): string {
	if (saved_value === default_value) return saved_value;
	const saved = saved_value.split('|'), defaults = default_value.split('|');
	if (saved.length !== defaults.length) return saved_value;
	return saved.map((v, i) => (v === '' ? defaults[i] : v)).join('|');
}

// @ports wp-content/themes/Divi/includes/builder/module/helpers/motion/Motions.php ET_Builder_Module_Helper_Motion_Motions::getStartLimit 4.27.6
export const getStartLimit = (value: string) => get(0, value) as number;
// @ports wp-content/themes/Divi/includes/builder/module/helpers/motion/Motions.php ET_Builder_Module_Helper_Motion_Motions::getStartMiddle 4.27.6
export const getStartMiddle = (value: string) => get(1, value) as number;
// @ports wp-content/themes/Divi/includes/builder/module/helpers/motion/Motions.php ET_Builder_Module_Helper_Motion_Motions::getEndMiddle 4.27.6
export const getEndMiddle = (value: string) => get(2, value) as number;
// @ports wp-content/themes/Divi/includes/builder/module/helpers/motion/Motions.php ET_Builder_Module_Helper_Motion_Motions::getEndLimit 4.27.6
export const getEndLimit = (value: string) => get(3, value) as number;
// @ports wp-content/themes/Divi/includes/builder/module/helpers/motion/Motions.php ET_Builder_Module_Helper_Motion_Motions::getStartValue 4.27.6
export const getStartValue = (value: string) => String(get(4, value));
// @ports wp-content/themes/Divi/includes/builder/module/helpers/motion/Motions.php ET_Builder_Module_Helper_Motion_Motions::getMiddleValue 4.27.6
export const getMiddleValue = (value: string) => String(get(5, value));
// @ports wp-content/themes/Divi/includes/builder/module/helpers/motion/Motions.php ET_Builder_Module_Helper_Motion_Motions::getEndValue 4.27.6
export const getEndValue = (value: string) => String(get(6, value));
