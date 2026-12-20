// ← wp-includes/class-wp-block.php
// One parsed block being rendered: its attributes (with defaults), the context it receives from its
// parents, its inner blocks. render() concatenates inner HTML and inner blocks, runs the render
// callback of a dynamic block, enqueues the block's assets and applies the render_block filters.
import type { WP } from '../wp-settings';
import type { BlockAttrs, ParsedBlock } from './class-wp-block-parser';
import { get_registered, is_dynamic, prepare_attributes_for_render, type WP_Block_Type } from './class-wp-block-type-registry';
import { apply_render_block, apply_render_block_context, apply_render_block_data } from './blocks';
import { wp_enqueue_script, wp_enqueue_script_module, wp_enqueue_style, wp_dequeue } from './class-wp-scripts';
import { process_block_bindings, replace_html } from './block-bindings';
import { block_starts_interactivity, wp_interactivity_process_directives } from './interactivity-api/interactivity-api';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type BlockContext = Record<string, any>;

export class WP_Block {
	parsed_block: ParsedBlock;
	name: string | null;
	block_type: WP_Block_Type | null;
	available_context: BlockContext;
	context: BlockContext = {};
	inner_html = '';
	inner_content: (string | null)[] = [];
	private _attributes: BlockAttrs | null = null;
	private _inner: (WP_Block | undefined)[] = [];
	private child_context: BlockContext = {};

	// @ports wp-includes/class-wp-block.php WP_Block::__construct 7.2
	constructor(readonly wp: WP, block: ParsedBlock, available_context: BlockContext = {}) {
		this.parsed_block = block;
		this.name = block.blockName;
		this.block_type = get_registered(this.name);
		this.available_context = available_context;
		this.refresh_context_dependents();
	}

	// @ports wp-includes/class-wp-block.php WP_Block::__get 7.2 (attributes, prepared on first use)
	get attributes(): BlockAttrs {
		if (!this._attributes) {
			const attrs = this.parsed_block.attrs ?? {};
			this._attributes = this.block_type ? prepare_attributes_for_render(this.block_type, attrs) : attrs;
		}
		return this._attributes;
	}
	set attributes(v: BlockAttrs) { this._attributes = v; }

	// WP_Block_List: inner blocks are built when first used.
	get inner_blocks(): WP_Block[] {
		const blocks = this.parsed_block.innerBlocks ?? [];
		return blocks.map((b, i) => (this._inner[i] ??= new WP_Block(this.wp, b, this.child_context)));
	}
	inner_block(i: number): WP_Block {
		return (this._inner[i] ??= new WP_Block(this.wp, this.parsed_block.innerBlocks[i], this.child_context));
	}

	// @ports wp-includes/class-wp-block.php WP_Block::refresh_context_dependents 7.2
	refresh_context_dependents() {
		this.available_context = { ...this.available_context, ...this.context };
		for (const name of this.block_type?.uses_context ?? []) if (name in this.available_context) this.context[name] = this.available_context[name];
		this.refresh_parsed_block_dependents();
	}

	// @ports wp-includes/class-wp-block.php WP_Block::refresh_parsed_block_dependents 7.2
	refresh_parsed_block_dependents() {
		if (this.parsed_block.innerBlocks?.length) {
			const child: BlockContext = { ...this.available_context };
			for (const [ctx, attr] of Object.entries(this.block_type?.provides_context ?? {})) if (attr in this.attributes) child[ctx] = this.attributes[attr];
			this.child_context = child;
			this._inner = [];
		}
		if (this.parsed_block.innerHTML) this.inner_html = this.parsed_block.innerHTML;
		if (this.parsed_block.innerContent?.length) this.inner_content = this.parsed_block.innerContent;
	}

	// @ports wp-includes/class-wp-block.php WP_Block::render 7.2
	async render(options: { dynamic?: boolean } = {}): Promise<string> {
		const wp = this.wp, g = wp.globals;
		const before = { styles: [...wp.assets.styles.queue], scripts: [...wp.assets.scripts.queue], modules: [...wp.assets.modules] };
		const starts_interactivity = block_starts_interactivity(wp, this);
		const dynamic = options.dynamic ?? true;
		const computed = await process_block_bindings(wp, this);
		if (Object.keys(computed).length) this.attributes = { ...this.attributes, ...computed };
		const run_callback = dynamic && !!this.name && is_dynamic(this.block_type);
		let content = '';
		const offsets: number[] = [];
		if (!dynamic || !this.block_type?.skip_inner_blocks) {
			let index = 0;
			for (const chunk of this.inner_content) {
				if (typeof chunk === 'string') { content += chunk; continue; }
				if (Object.keys(computed).length) offsets.push(content.length);
				const inner = this.inner_block(index);
				const source = inner.parsed_block, source_context = inner.context;
				inner.parsed_block = apply_render_block_data(wp, inner.parsed_block, this);
				inner.context = apply_render_block_context(wp, inner.context);
				if (inner.context !== source_context) inner.refresh_context_dependents();
				else if (inner.parsed_block !== source) inner.refresh_parsed_block_dependents();
				content += await inner.render();
				index++;
			}
		}
		for (const [name, value] of Object.entries(computed)) if (content) content = replace_html(this, content, name, value, offsets);
		if (run_callback) {
			const global_post = g.post, parent = g.block_to_render;
			g.block_to_render = this.parsed_block;
			content = String(await this.block_type!.render_callback!(wp, this.attributes, content, this));
			g.block_to_render = parent;
			g.post = global_post;
		}
		const t = this.block_type;
		if (t) {
			wp_enqueue_script(wp, ...t.script_handles, ...t.view_script_handles);
			for (const id of t.view_script_module_ids) wp_enqueue_script_module(wp, id);
			wp_enqueue_style(wp, ...t.style_handles, ...t.view_style_handles);
		}
		content = apply_render_block(wp, content, this.parsed_block, this);
		if (starts_interactivity) content = wp_interactivity_process_directives(wp, content);
		// An empty block leaves no assets behind.
		if (content.trim() === '') {
			wp_dequeue(wp, 'styles', wp.assets.styles.queue.filter(h => !before.styles.includes(h)));
			wp_dequeue(wp, 'scripts', wp.assets.scripts.queue.filter(h => !before.scripts.includes(h)));
			wp.assets.modules = wp.assets.modules.filter(id => before.modules.includes(id));
		}
		return content;
	}
}
