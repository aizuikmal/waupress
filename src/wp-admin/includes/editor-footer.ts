// ← wp-includes/class-wp-editor.php: what an editor prints after the footer scripts —
// _WP_Editors::editor_js (TinyMCE/quicktags init) and wp_link_dialog (the Insert/edit link modal).
import type { WP } from '../../wp-settings';
import { wp_create_nonce } from '../../wp-includes/pluggable';

// @ports wp-includes/class-wp-editor.php _WP_Editors::editor_js 7.2 (quicktags-only editors: the reply box, a media description)
export const EDITOR_FOOTER = (wp: WP, ids = ['replycontent']) => `
${editor_js(wp, ids.map(id => ({ id })))}${wp_link_dialog(wp)}`;

// The editors' quicktags settings: the post's editor (the `content` id, given the full-height editor) adds More and
// Distraction-free buttons (_WP_Editors::parse_settings, editor_settings).
export const editor_js = (wp: WP, editors: { id: string; dfw?: boolean }[], drag_drop_upload = false) => `		<script>
		tinyMCEPreInit = {
			baseURL: "${wp.siteurl}/wp-includes/js/tinymce",
			suffix: ".min",
			${drag_drop_upload ? 'dragDropUpload: true,' : ''}			mceInit: {},
			qtInit: {${editors.map(({ id, dfw }) => `'${id}':{id:"${id}",buttons:"strong,em,link,block,del,ins,img,ul,ol,li,code,${id === 'content' ? 'more,' : ''}close${dfw ? ',dfw' : ''}"}`).join(',')}},
			ref: {plugins:"",theme:"modern",language:""},
			load_ext: function(url,lang){var sl=tinymce.ScriptLoader;sl.markDone(url+'/langs/'+lang+'.js');sl.markDone(url+'/langs/'+lang+'_dlg.js');}
		};
		</script>
				<script>
		
		( function() {
			var initialized = [];
			var initialize  = function() {
				var init, id, inPostbox, $wrap;
				var readyState = document.readyState;

				if ( readyState !== 'complete' && readyState !== 'interactive' ) {
					return;
				}

				for ( id in tinyMCEPreInit.mceInit ) {
					if ( initialized.indexOf( id ) > -1 ) {
						continue;
					}

					init      = tinyMCEPreInit.mceInit[id];
					$wrap     = tinymce.$( '#wp-' + id + '-wrap' );
					inPostbox = $wrap.parents( '.postbox' ).length > 0;

					if (
						! init.wp_skip_init &&
						( $wrap.hasClass( 'tmce-active' ) || ! tinyMCEPreInit.qtInit.hasOwnProperty( id ) ) &&
						( readyState === 'complete' || ( ! inPostbox && readyState === 'interactive' ) )
					) {
						tinymce.init( init );
						initialized.push( id );

						if ( ! window.wpActiveEditor ) {
							window.wpActiveEditor = id;
						}
					}
				}
			}

			if ( typeof tinymce !== 'undefined' ) {
				if ( tinymce.Env.ie && tinymce.Env.ie < 11 ) {
					tinymce.$( '.wp-editor-wrap ' ).removeClass( 'tmce-active' ).addClass( 'html-active' );
				} else {
					if ( document.readyState === 'complete' ) {
						initialize();
					} else {
						document.addEventListener( 'readystatechange', initialize );
					}
				}
			}

			if ( typeof quicktags !== 'undefined' ) {
				for ( id in tinyMCEPreInit.qtInit ) {
					quicktags( tinyMCEPreInit.qtInit[id] );

					if ( ! window.wpActiveEditor ) {
						window.wpActiveEditor = id;
					}
				}
			}
		}());
		</script>
`;

// @ports wp-includes/class-wp-editor.php _WP_Editors::wp_link_dialog 7.2
export const wp_link_dialog = (wp: WP) => `				<div id="wp-link-backdrop" style="display: none"></div>
		<div id="wp-link-wrap" class="wp-core-ui" style="display: none" role="dialog" aria-modal="true" aria-labelledby="link-modal-title">
		<form id="wp-link" tabindex="-1">
		<input type="hidden" id="_ajax_linking_nonce" name="_ajax_linking_nonce" value="${wp_create_nonce(wp, 'internal-linking')}" />		<h1 id="link-modal-title">Insert/edit link</h1>
		<button type="button" id="wp-link-close"><span class="screen-reader-text">
			Close		</span></button>
		<div id="link-selector">
			<div id="link-options">
				<p class="howto" id="wplink-enter-url">Enter the destination URL</p>
				<div>
					<label><span>URL</span>
					<input id="wp-link-url" type="text" aria-describedby="wplink-enter-url" /></label>
				</div>
				<div class="wp-link-text-field">
					<label><span>Link Text</span>
					<input id="wp-link-text" type="text" /></label>
				</div>
				<div class="link-target">
					<label><span></span>
					<input type="checkbox" id="wp-link-target" /> Open link in a new tab</label>
				</div>
			</div>
			<p class="howto" id="wplink-link-existing-content">Or link to existing content</p>
			<div id="search-panel">
				<div class="link-search-wrapper">
					<label>
						<span class="search-label">Search</span>
						<input type="search" id="wp-link-search" class="link-search-field" autocomplete="off" aria-describedby="wplink-link-existing-content" />
						<span class="spinner"></span>
					</label>
				</div>
				<div id="search-results" class="query-results" tabindex="0">
					<ul></ul>
					<div class="river-waiting">
						<span class="spinner"></span>
					</div>
				</div>
				<div id="most-recent-results" class="query-results" tabindex="0">
					<div class="query-notice" id="query-notice-message">
						<em class="query-notice-default">No search term specified. Showing recent items.</em>
						<em class="query-notice-hint screen-reader-text">
							Search or use up and down arrow keys to select an item.						</em>
					</div>
					<ul></ul>
					<div class="river-waiting">
						<span class="spinner"></span>
					</div>
				</div>
			</div>
		</div>
		<div class="submitbox">
			<div id="wp-link-cancel">
				<button type="button" class="button">Cancel</button>
			</div>
			<div id="wp-link-update">
				<input type="submit" value="Add Link" class="button button-primary" id="wp-link-submit" name="wp-link-submit">
			</div>
		</div>
		</form>
		</div>
		
`;

// @ports wp-includes/class-wp-editor.php _WP_Editors::print_default_editor_scripts 7.2 (no TinyMCE settings: the block editor's page)
export const print_default_editor_scripts = () => `		<script>
		window.wp = window.wp || {};
		window.wp.editor = window.wp.editor || {};
		window.wp.editor.getDefaultSettings = function() {
			return {
				tinymce: {},
				quicktags: {
					buttons: 'strong,em,link,ul,ol,li,code'
				}
			};
		};

				</script>
`;

// The rich (TinyMCE) editors' footer for the active theme, as the reference prints it with that theme (its filters shape
// TinyMCE's settings): _WP_Editors::print_default_editor_scripts (the default settings, TinyMCE's scripts and the link
// dialog), then _WP_Editors::editor_js for the post's editor and the comment reply box, with the post's body classes as
// {{body_class}}, and wpautop ({{wpautop}}, {{indent}}: ! has_blocks() of the post's content). A theme gives it from its dump;
// without one, rich editing throws.
// `plain_editor_js`: _WP_Editors::editor_js alone, where nothing called wp_enqueue_editor() (no default editor scripts: TinyMCE's
// scripts and the link dialog print in it).
type RichEditorDump = { default_scripts: string; editor_js: string; plain_editor_js?: string };
const theme_rich_editor = new Map<string, RichEditorDump>();
export function register_theme_rich_editor(theme: string, dumped: RichEditorDump) {
	theme_rich_editor.set(theme, dumped);
}
// `reply`: the comment reply box's editor is on the screen (a post type with comments); without it, its quicktags settings go.
// `default_enqueued`: wp_enqueue_editor() was called (its default editor scripts print first).
export function rich_editor_footer(wp: WP, body_class: string, wpautop: boolean, reply = true, default_enqueued = true): string {
	const dumped = theme_rich_editor.get(wp.options.get('stylesheet') ?? '');
	if (!dumped) throw new Error(`WordPress's Visual (TinyMCE) editor with the theme ${wp.options.get('stylesheet')} is not dumped yet.`);
	if (!default_enqueued && dumped.plain_editor_js === undefined) throw new Error(`WordPress's Visual (TinyMCE) editor without wp_enqueue_editor() with the theme ${wp.options.get('stylesheet')} is not dumped yet.`);
	const fill = (t: string) => t.replaceAll('{{siteurl_json}}', wp.siteurl.replaceAll('/', '\\/')).replaceAll('{{siteurl}}', wp.siteurl).replace(/\{\{nonce:([^}]+)\}\}/g, (_m, action: string) => wp_create_nonce(wp, action));
	let editor_js = fill(default_enqueued ? dumped.editor_js : dumped.plain_editor_js!).replace('{{body_class}}', body_class).replace('{{wpautop}}', String(wpautop)).replace('{{indent}}', String(!wpautop));
	if (!reply) {
		const reply_qt = `,'replycontent':{id:"replycontent",buttons:"strong,em,link,block,del,ins,img,ul,ol,li,code,close"}`;
		if (!editor_js.includes(reply_qt)) throw new Error("The dumped editors' settings have no comment reply box to leave out.");
		editor_js = editor_js.replace(reply_qt, '');
	}
	return (default_enqueued ? fill(dumped.default_scripts) : '') + editor_js;
}
