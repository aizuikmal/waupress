// ← wp-includes/class-wp-block-parser.php (+ the delimiter grammar of class-wp-block-processor.php)
// Turns post content into blocks: <!-- wp:name {"attrs"} --> … <!-- /wp:name -->, <!-- wp:name /-->.
// HTML between delimiters is kept byte for byte (innerHTML, innerContent), so rendering reproduces it.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type BlockAttrs = Record<string, any>;
export type ParsedBlock = {
	blockName: string | null;
	attrs: BlockAttrs;
	innerBlocks: ParsedBlock[];
	innerHTML: string;
	innerContent: (string | null)[];
};

type Frame = { block: ParsedBlock; token_start: number; token_length: number; prev_offset: number; leading_html_start: number | null };

const DELIMITER = /<!--\s+(\/)?wp:([a-z][a-z0-9_-]*\/)?([a-z][a-z0-9_-]*)\s+(\{(?:(?:[^}]+|\}+(?=\})|(?!\}\s+\/?-->)[^])*)?\}\s+)?(\/)?-->/g;

const block = (blockName: string | null, attrs: BlockAttrs, innerHTML = ''): ParsedBlock =>
	({ blockName, attrs, innerBlocks: [], innerHTML, innerContent: innerHTML ? [innerHTML] : [] });

// @ports wp-includes/class-wp-block-parser.php WP_Block_Parser::parse 7.2
export function parse_blocks(document: string): ParsedBlock[] {
	const output: ParsedBlock[] = [];
	const stack: Frame[] = [];
	let offset = 0;
	const freeform = (html: string) => block(null, {}, html);
	const add_freeform = (length = document.length - offset) => { if (length) output.push(freeform(document.substr(offset, length))); };

	// @ports wp-includes/class-wp-block-parser.php WP_Block_Parser::add_inner_block 7.2
	const add_inner_block = (b: ParsedBlock, token_start: number, token_length: number, last_offset?: number) => {
		const parent = stack[stack.length - 1];
		parent.block.innerBlocks.push(b);
		const html = document.slice(parent.prev_offset, token_start);
		if (html) { parent.block.innerHTML += html; parent.block.innerContent.push(html); }
		parent.block.innerContent.push(null);
		parent.prev_offset = last_offset ?? token_start + token_length;
	};
	// @ports wp-includes/class-wp-block-parser.php WP_Block_Parser::add_block_from_stack 7.2
	const add_block_from_stack = (end_offset?: number) => {
		const top = stack.pop()!;
		const html = end_offset !== undefined ? document.slice(top.prev_offset, end_offset) : document.slice(top.prev_offset);
		if (html) { top.block.innerHTML += html; top.block.innerContent.push(html); }
		if (top.leading_html_start !== null) output.push(freeform(document.slice(top.leading_html_start, top.token_start)));
		output.push(top.block);
	};
	// @ports wp-includes/class-wp-block-parser.php WP_Block_Parser::implicitly_close_and_add_all_open_blocks 7.2
	const implicitly_close_and_add_all_open_blocks = () => {
		let last_closed: ParsedBlock | null = null, last_opener_at = document.length, last_leading: number | null = null;
		for (let top = stack.pop(); top; top = stack.pop()) {
			const html = document.slice(top.prev_offset, last_opener_at);
			if (html) { top.block.innerHTML += html; top.block.innerContent.push(html); }
			if (last_closed) { top.block.innerContent.push(null); top.block.innerBlocks.push(last_closed); }
			last_closed = top.block; last_opener_at = top.token_start; last_leading = top.leading_html_start;
		}
		if (last_leading !== null && last_opener_at > last_leading) output.push(freeform(document.slice(last_leading, last_opener_at)));
		if (last_closed) output.push(last_closed);
		offset = document.length;
	};

	const re = new RegExp(DELIMITER.source, 'g');
	for (;;) {
		re.lastIndex = offset;
		const m = re.exec(document);
		if (!m) {
			if (!stack.length) add_freeform(); else implicitly_close_and_add_all_open_blocks();
			return output;
		}
		const [token, closer, ns, name, json, voidMark] = m;
		const start = m.index, length = token.length;
		const blockName = (ns ?? 'core/') + name;
		let attrs: BlockAttrs = {};
		if (json) { try { attrs = JSON.parse(json); } catch { attrs = null as unknown as BlockAttrs; } }
		const leading = start > offset ? offset : null;

		if (closer && voidMark) { add_freeform(); return output; } // </wp:x /--> is an error
		if (voidMark) {
			if (!stack.length) {
				if (leading !== null) output.push(freeform(document.slice(leading, start)));
				output.push(block(blockName, attrs));
			} else add_inner_block(block(blockName, attrs), start, length);
			offset = start + length;
		} else if (!closer) {
			stack.push({ block: block(blockName, attrs), token_start: start, token_length: length, prev_offset: start + length, leading_html_start: leading });
			offset = start + length;
		} else {
			if (!stack.length) { add_freeform(); return output; }
			if (stack.length === 1) { add_block_from_stack(start); offset = start + length; continue; }
			const top = stack.pop()!;
			const html = document.slice(top.prev_offset, start);
			top.prev_offset = start + length;
			if (html) { top.block.innerHTML += html; top.block.innerContent.push(html); }
			add_inner_block(top.block, top.token_start, top.token_length, start + length);
			offset = start + length;
		}
	}
}

// @ports wp-includes/blocks.php has_blocks 7.2
export const has_blocks = (content: string) => content.includes('<!-- wp:');
