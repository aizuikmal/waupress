// ← wp-content/themes/Divi/includes/builder/module/field/Transform.php: ET_Builder_Module_Field_Transform, a module's transforms
// (scale, translate, rotate, skew, origin; per device, hover and sticky) and the animation keyframes that carry them.
// (get_fields() makes the fields: those come from the dump.)
import { esc_attr } from '../../../../../../../html';
import { php_float_string } from '../../functions';
import { get_any_value } from '../helpers/ResponsiveOptions';

type Props = Record<string, string>;
export type TransformElements = { transform: Record<string, string>; origin: string[] };

const ALL_TRANSFORMS = ['scaleX', 'scaleY', 'translateX', 'translateY', 'rotateX', 'rotateY', 'rotateZ', 'skewX', 'skewY', 'originX', 'originY'];

// @ports wp-content/themes/Divi/includes/builder/module/field/Transform.php ET_Builder_Module_Field_Transform::percent_to_unit 4.27.6
const percent_to_unit = (percent: string) => (!percent.includes('%') ? percent : php_float_string((Number.parseFloat(percent.replace('%', '').trim()) || 0) / 100));

// The props a module's transforms are made from (set_props(): with transforms_important).
export type TransformProps = Props & { transforms_important?: unknown };

// @ports wp-content/themes/Divi/includes/builder/module/field/Transform.php ET_Builder_Module_Field_Transform::get_setting 4.27.6
const get_setting = (props: TransformProps, value: string): string | false => (props[value] && props[value] !== '0' ? props[value] : false);

// @ports wp-content/themes/Divi/includes/builder/module/field/Transform.php ET_Builder_Module_Field_Transform::get_option 4.27.6
function get_option(props: TransformProps, type_axis: [string, string], type = 'desktop'): string {
	const setting = `transform_${type_axis[0]}`;
	const index = { X: 0, Y: 1, Z: 2 }[type_axis[1]] ?? 0;
	let default_value: string | false = false;
	let option_value = get_setting(props, setting);
	if (type === 'hover' || type === 'sticky' || type === 'tablet') {
		default_value = get_setting(props, setting);
		option_value = get_setting(props, `${setting}${type === 'hover' ? '__hover' : type === 'sticky' ? '__sticky' : '_tablet'}`);
	} else if (type === 'phone') {
		default_value = get_setting(props, `${setting}_tablet`);
		option_value = get_setting(props, `${setting}_phone`);
		if (default_value === false) default_value = get_setting(props, setting);
	}
	if (option_value === false && default_value !== false) option_value = default_value;
	if (option_value === false) return '';
	const value = option_value.split('|')[index] ?? '';
	return type_axis[0] === 'scale' ? percent_to_unit(value) : value;
}

// @ports wp-content/themes/Divi/includes/builder/module/field/Transform.php ET_Builder_Module_Field_Transform::get_elements 4.27.6
export function get_elements(props: TransformProps, type: string): TransformElements {
	const transform: Record<string, string> = {}, origin: string[] = [];
	for (const option of ALL_TRANSFORMS) {
		const type_axis: [string, string] = [option.slice(0, -1), option.slice(-1)];
		const value = esc_attr(get_option(props, type_axis, type));
		if (value === '' || value === '0') continue;
		if (type_axis[0] === 'origin') {
			if (option === 'originY' && !origin.length) origin.push('50%'); // default value of originX
			origin.push(value);
		} else transform[option] = value;
	}
	return { transform, origin };
}

// @ports wp-content/themes/Divi/includes/builder/module/field/Transform.php ET_Builder_Module_Field_Transform::getTransformDeclaration 4.27.6
export function getTransformDeclaration(props: TransformProps, elements: Record<string, string>, view = 'desktop'): string {
	const declaration: string[] = [];
	const filled = (v: string | undefined) => v !== undefined && v !== '' && v !== '0';
	// Perspective is included on when combining with some animations.
	if (filled(elements.perspective)) declaration.push(`perspective(${elements.perspective})`);
	// Transforms must maintain this order to blend correctly with animation rules.
	for (const option of ALL_TRANSFORMS) if (option !== 'originX' && option !== 'originY' && filled(elements[option])) declaration.push(`${option}(${elements[option]})`);
	if (!declaration.length) return '';
	if (props.transforms_important || view === 'hover' || view === 'sticky') declaration.push('!important');
	return `transform: ${declaration.join(' ')};`;
}

export type TransformedAnimation = { keyframe: { selector: string; declaration: string }; animationRules: { selector: string; declaration: string }; declaration: string };

// @ports wp-content/themes/Divi/includes/builder/module/field/Transform.php ET_Builder_Module_Field_Transform::transformedAnimation 4.27.6
// (animation_type's transforms combined with the module's, as the builder's processTransform does)
export function transformedAnimation(props: TransformProps, animation_type: string, elements: TransformElements, module_class: string, device: string): TransformedAnimation | null {
	if (device === 'hover' || device === 'sticky') return null;
	const f = php_float_string;
	const start: Record<string, string> = { ...elements.transform };
	const direction = get_any_value(props, 'animation_direction', 'center', true, device);
	const animation_intensity = props[`animation_intensity_${animation_type}`] ?? '50';
	const animation_name = `et_pb_${animation_type}_${direction}_${module_class}`;
	let new_animation_rules = `animation-name: ${animation_name};`;
	let rules = '';
	const transform_declaration = getTransformDeclaration(props, elements.transform);
	let origin_declaration = `transform-origin:${elements.origin.join(' ')};`;
	const stripped = animation_intensity.replace('%', '');
	const intensity = stripped.trim() === '' || Number.isNaN(Number(stripped)) ? 50 : Math.trunc(Number(stripped));
	const decl = (e: Record<string, string>) => getTransformDeclaration(props, e);
	const origin_or_direction = () => (elements.origin.length ? `transform-origin: ${elements.origin.join(' ')};` : `transform-origin: ${direction};`);
	const t = (key: string, d: string) => elements.transform[key] ?? d;
	const deg = (key: string) => Number.parseFloat(t(key, '0').replace('deg', '')) || 0;
	// slide animation direction center is the same animation as zoom center
	if (animation_type === 'slide' && direction === 'center') animation_type = 'zoom';
	switch (animation_type) {
		case 'zoom': {
			const scale = (100 - intensity) * 0.01;
			start.scaleX = f(scale * (Number.parseFloat(t('scaleX', '1')) || 0));
			start.scaleY = f(scale * (Number.parseFloat(t('scaleY', '1')) || 0));
			origin_declaration = origin_or_direction();
			rules = `0%{ ${decl(start)} }100%{opacity:1;${transform_declaration}}`;
			new_animation_rules += origin_declaration;
			break;
		}
		case 'slide': {
			const ty = t('translateY', '0%'), tx = t('translateX', '0%');
			if (direction === 'top') { start.translateY = `calc(${intensity * -2}% + ${ty})`; start.translateX = tx; }
			else if (direction === 'bottom') { start.translateY = `calc(${intensity * 2}% + ${ty})`; start.translateX = tx; }
			else if (direction === 'left') { start.translateX = `calc(${intensity * -2}% + ${tx})`; start.translateY = ty; }
			else if (direction === 'right') { start.translateX = `calc(${intensity * 2}% + ${tx})`; start.translateY = ty; }
			rules = `0%{ ${decl(start)} }100%{opacity:1;${transform_declaration}}`;
			break;
		}
		case 'bounce': {
			const tx = t('translateX', '0px'), ty = t('translateY', '0px');
			const timing = (stops: string) => `from, ${stops}, to {animation-timing-function: cubic-bezier(0.215, 0.610, 0.355, 1.000);}`;
			if (direction === 'center') {
				const sx = Number.parseFloat(t('scaleX', '1')) || 0, sy = Number.parseFloat(t('scaleY', '1')) || 0;
				rules = timing('20%, 40%, 60%, 80%');
				for (const [stop, k] of [['0%', 0.3], ['20%', 1.1], ['40%', 0.9], ['60%', 1.03], ['80%', 0.97]] as const) {
					start.scaleX = f(k * sx); start.scaleY = f(k * sy);
					rules += `${stop}{${decl(start)}}`;
				}
				rules += `100%{opacity: 1;${transform_declaration}}`;
			} else if (['top', 'bottom', 'left', 'right'].includes(direction)) {
				const axis = direction === 'top' || direction === 'bottom' ? 'translateY' : 'translateX';
				const base = axis === 'translateY' ? ty : tx;
				const sign = direction === 'top' || direction === 'left' ? 1 : -1;
				rules = timing('60%, 75%, 90%');
				for (const [stop, px] of [['0%', -200], ['60%', 25], ['75%', -10], ['90%', 5]] as const) {
					start[axis] = `calc(${px * sign}px + ${base})`;
					rules += `${stop}{${decl(start)}}`;
				}
				rules += `100%{opacity: 1;${transform_declaration}}`;
			}
			break;
		}
		case 'flip': {
			// (Divi builds the start transform in a new array here: only the rotation, not the module's other transforms)
			let angle = Math.ceil((90 / 100) * intensity);
			start.perspective = '2000px';
			const start_element: Record<string, string> = {};
			if (direction === 'bottom') start_element.rotateX = `${f(angle * -1 + deg('rotateX'))}deg`;
			else if (direction === 'left') start_element.rotateY = `${f(angle * -1 + deg('rotateY'))}deg`;
			else if (direction === 'right') start_element.rotateY = `${f(angle + deg('rotateY'))}deg`;
			else { angle += deg('rotateX'); start_element.rotateX = `${f(angle)}deg`; } // (top, and the default)
			rules = `0%{ ${decl(start_element)} }100%{opacity:1;${transform_declaration}}`;
			break;
		}
		case 'fold': {
			const angle = Math.ceil((90 / 100) * intensity);
			start.perspective = '2000px';
			if (direction === 'top') start.rotateX = `${f(angle * -1 + deg('rotateX'))}deg`;
			else if (direction === 'bottom') start.rotateX = `${f(angle + deg('rotateX'))}deg`;
			else if (direction === 'left') start.rotateY = `${f(angle + deg('rotateY'))}deg`;
			else start.rotateY = `${f(angle * -1 + deg('rotateY'))}deg`; // (right, and the default)
			rules = `0%{${decl(start)}}100%{opacity:1;${transform_declaration}}`;
			origin_declaration = origin_or_direction();
			new_animation_rules += origin_declaration;
			break;
		}
		case 'roll': {
			const angle = Math.ceil((360 / 100) * intensity);
			start.rotateZ = `${f((direction === 'bottom' || direction === 'right' ? angle * -1 : angle) + deg('rotateZ'))}deg`;
			rules = `0%{ ${decl(start)} }100%{opacity:1;${transform_declaration}}`;
			origin_declaration = origin_or_direction();
			new_animation_rules += origin_declaration;
			break;
		}
	}
	if (!rules) return null;
	return {
		keyframe: { selector: `@keyframes ${animation_name}`, declaration: rules },
		animationRules: { selector: `.${module_class}.et_animated.transformAnim`, declaration: new_animation_rules },
		declaration: transform_declaration + origin_declaration,
	};
}

// @ports wp-content/themes/Divi/includes/builder/module/field/Transform.php ET_Builder_Module_Field_Transform::is_used 4.27.6
export function is_used(attrs: Props, positions: Record<string, string>): boolean {
	if (Object.entries(attrs).some(([attr, value]) => !!value && value !== '0' && attr.startsWith('transform_'))) return true;
	return Object.values(positions).some(value => !value.includes('_is_default'));
}
