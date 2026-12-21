// ← wp-includes/class-wp-walker.php: walks a flat list of tree elements (pages, categories, menu items, comments) and
// prints them nested. A subclass prints each level and element (start_lvl / start_el / end_el / end_lvl). The methods
// are async: printing an element may read the database. `out.s` is PHP's &$output.
export type Out = { s: string };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Element = Record<string, any>;

// PHP's array key for a parent id: "5" and 5 are the same key.
const key = (v: unknown) => (typeof v === 'number' || (typeof v === 'string' && /^(0|-?[1-9]\d*)$/.test(v)) ? String(Number(v)) : String(v ?? ''));
// PHP's empty() of a parent field value.
const empty = (v: unknown) => v === undefined || v === null || v === false || v === 0 || v === '' || v === '0';

// @ports wp-includes/class-wp-walker.php Walker 7.2
export class Walker<E extends Element = Element, A extends unknown[] = unknown[]> {
	tree_type: string | string[] = '';
	db_fields: { parent: string; id: string } = { parent: '', id: '' };
	max_pages = 1;
	has_children = false;

	async start_lvl(_out: Out, _depth: number, ..._args: A): Promise<void> { /* a subclass prints the level's start */ }
	async end_lvl(_out: Out, _depth: number, ..._args: A): Promise<void> { /* a subclass prints the level's end */ }
	async start_el(_out: Out, _element: E, _depth: number, ..._args: A): Promise<void> { /* a subclass prints the element's start */ }
	async end_el(_out: Out, _element: E, _depth: number, ..._args: A): Promise<void> { /* a subclass prints the element's end */ }

	// @ports wp-includes/class-wp-walker.php Walker::display_element 7.2
	async display_element(element: E | null, children: Map<string, E[]>, max_depth: number, depth: number, args: A, out: Out): Promise<void> {
		if (!element) return;
		max_depth = Math.trunc(Number(max_depth)) || 0;
		depth = Math.trunc(Number(depth)) || 0;
		const id = key(element[this.db_fields.id]);
		this.has_children = (children.get(id)?.length ?? 0) > 0;
		// Back-compat: when the arguments are a PHP array (callers mark theirs with __array; wp_nav_menu's are an object),
		// they learn whether the element has children.
		if (args[0] && typeof args[0] === 'object' && (args[0] as Element).__array) (args[0] as Element).has_children = this.has_children;
		await this.start_el(out, element, depth, ...args);
		let newlevel = false;
		if ((max_depth === 0 || max_depth > depth + 1) && children.has(id)) {
			for (const child of children.get(id)!) {
				if (!newlevel) {
					newlevel = true;
					await this.start_lvl(out, depth, ...args);
				}
				await this.display_element(child, children, max_depth, depth + 1, args, out);
			}
			children.delete(id);
		}
		if (newlevel) await this.end_lvl(out, depth, ...args);
		await this.end_el(out, element, depth, ...args);
	}

	// Elements with no parent are the top level; the rest are grouped under their parent's id.
	private split(elements: E[]): { top: E[]; children: Map<string, E[]> } {
		const pf = this.db_fields.parent;
		const top: E[] = [], children = new Map<string, E[]>();
		for (const e of elements) {
			if (empty(e[pf])) top.push(e);
			else { const k = key(e[pf]); if (!children.has(k)) children.set(k, []); children.get(k)!.push(e); }
		}
		return { top, children };
	}

	// @ports wp-includes/class-wp-walker.php Walker::walk 7.2
	async walk(elements: E[], max_depth: number, ...args: A): Promise<string> {
		const out: Out = { s: '' };
		max_depth = Math.trunc(Number(max_depth)) || 0;
		if (max_depth < -1 || !elements.length) return out.s;
		const pf = this.db_fields.parent, idf = this.db_fields.id;
		// Flat display.
		if (max_depth === -1) {
			for (const e of elements) await this.display_element(e, new Map(), 1, 0, args, out);
			return out.s;
		}
		let { top, children } = this.split(elements);
		// No top level (a subtree): the first element whose parent is not in the list is the root.
		if (!top.length) {
			const ids = new Set(elements.map(e => key(e[idf])));
			let root = elements[0];
			for (const e of elements) if (!ids.has(key(e[pf]))) { root = e; break; }
			top = []; children = new Map();
			for (const e of elements) {
				if (key(root[pf]) === key(e[pf])) top.push(e);
				else { const k = key(e[pf]); if (!children.has(k)) children.set(k, []); children.get(k)!.push(e); }
			}
		}
		for (const e of top) await this.display_element(e, children, max_depth, 0, args, out);
		// Orphans (their parents were not in the list) are printed flat at the end.
		if (max_depth === 0 && children.size) {
			for (const orphans of children.values()) for (const op of orphans) await this.display_element(op, new Map(), 1, 0, args, out);
		}
		return out.s;
	}
}
