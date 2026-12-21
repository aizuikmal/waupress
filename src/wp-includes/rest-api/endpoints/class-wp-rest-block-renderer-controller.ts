// ← wp-includes/rest-api/endpoints/class-wp-rest-block-renderer-controller.php: /wp/v2/block-renderer/<name> renders a
// dynamic block with the given attributes (the editors show server-rendered blocks with it).
import type { WP } from '../../../wp-settings';
import { render_block } from '../../blocks';
import { can_post, current_user_can } from '../../capabilities';
import { get_registered, is_dynamic } from '../../class-wp-block-type-registry';
import { get_post } from '../../post';
import { CREATABLE, READABLE, rest_authorization_required_code, rest_ensure_response, rest_error, route, type WP_REST_Request } from '../../rest-api';

type Schema = { type?: string | string[]; enum?: unknown[]; items?: Schema; properties?: Record<string, Schema> };
type Invalid = { code: string; message: string; data: { param: string } | null };

// rest_is_boolean() / is_numeric() as rest_validate_value_from_schema uses them.
const is_boolean = (v: unknown) => typeof v === 'boolean' || ['true', 'false', '0', '1', ''].includes(String(v).toLowerCase()) && typeof v !== 'object';
const is_numeric = (v: unknown) => (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && /^\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?\s*$/.test(v));

// @ports wp-includes/rest-api.php rest_validate_value_from_schema 7.2 (the types and enums of block attributes)
function validate(value: unknown, schema: Schema, param: string): Invalid | null {
	const types = Array.isArray(schema.type) ? schema.type : schema.type ? [schema.type] : [];
	const ok = (t: string) => ({
		boolean: () => is_boolean(value), integer: () => is_numeric(value) && Number.isInteger(Number(value)), number: () => is_numeric(value),
		string: () => typeof value === 'string', array: () => Array.isArray(value) || (typeof value === 'object' && value !== null), object: () => typeof value === 'object' && value !== null,
		null: () => value === null || value === '',
	} as Record<string, () => boolean>)[t]?.() ?? true;
	if (types.length && !types.some(ok)) return { code: 'rest_invalid_type', message: `${param} is not of type ${types.join(',')}.`, data: { param } };
	if (schema.enum && !schema.enum.some(e => String(e) === String(value))) return { code: 'rest_not_in_enum', message: `${param} is not one of ${schema.enum.join(', ')}.`, data: null };
	return null;
}
// @ports wp-includes/rest-api.php rest_sanitize_value_from_schema 7.2 (scalars by type)
function sanitize(value: unknown, schema: Schema): unknown {
	const type = Array.isArray(schema.type) ? schema.type[0] : schema.type;
	if (type === 'boolean') return !['false', '0', ''].includes(String(value).toLowerCase()) && value !== false;
	if (type === 'integer') return Math.trunc(Number(value));
	if (type === 'number') return Number(value);
	if (type === 'string' && typeof value !== 'object') return String(value);
	return value;
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-block-renderer-controller.php WP_REST_Block_Renderer_Controller::get_item_permissions_check 7.2
async function permission(wp: WP, req: WP_REST_Request) {
	const post_id = Number(req.params.post_id ?? 0);
	if (post_id > 0) {
		const post = await get_post(wp, post_id);
		if (!post || !(await can_post(wp, post, 'edit'))) return rest_error('block_cannot_read', 'Sorry, you are not allowed to read blocks of this post.', rest_authorization_required_code(wp));
		wp.globals.post = post;
	} else if (!(await current_user_can(wp, 'edit_posts'))) return rest_error('block_cannot_read', 'Sorry, you are not allowed to read blocks as this user.', rest_authorization_required_code(wp));
	return true as const;
}

// @ports wp-includes/rest-api/endpoints/class-wp-rest-block-renderer-controller.php WP_REST_Block_Renderer_Controller::get_item 7.2
async function get_item(wp: WP, req: WP_REST_Request) {
	const name = String(req.params.name);
	const type = get_registered(name);
	const given = (req.params.attributes ?? {}) as Record<string, unknown>;
	if (type) {
		// The attributes are checked against the block's (additionalProperties: false), and the first problem reported.
		for (const [key, value] of Object.entries(given)) {
			const schema = type.attributes[key] as Schema | undefined;
			const problem = schema ? validate(value, schema, `[${key}]`) : { code: 'rest_additional_properties_forbidden', message: `${key} is not a valid property of Object.`, data: null };
			if (problem) return rest_error('rest_invalid_param', 'Invalid parameter(s): attributes', 400, { params: { attributes: problem.message }, details: { attributes: problem } });
		}
	}
	if (!type || !is_dynamic(type)) return rest_error('block_invalid', 'Invalid block.', 404);
	const attrs = Object.fromEntries(Object.entries(given).map(([k, v]) => [k, sanitize(v, type.attributes[k] as Schema)]));
	return rest_ensure_response({ rendered: await render_block(wp, { blockName: name, attrs, innerBlocks: [], innerHTML: '', innerContent: [] }) });
}

export const routes = [
	route('/wp/v2/block-renderer/(?P<name>[a-z0-9-]+/[a-z0-9-]+)', { methods: [...READABLE, ...CREATABLE], callback: get_item, permission }),
];
