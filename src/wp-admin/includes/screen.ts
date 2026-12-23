// ← wp-admin/includes/class-wp-screen.php: the Help and Screen Options tabs above each admin page.
import { esc_attr } from '../../html';

export type HelpTab = { id: string; title: string; content: string };
export type ScreenMeta = { help_tabs: HelpTab[]; help_sidebar: string; options?: string; nonce: string };

// @ports wp-admin/includes/class-wp-screen.php WP_Screen::render_screen_meta 7.2
export function render_screen_meta({ help_tabs, help_sidebar, options, nonce }: ScreenMeta): string {
	const tabs = help_tabs.map((t, i) => `
							<li id="tab-link-${esc_attr(t.id)}"${i === 0 ? ' class="active"' : ''}>
								<a href="#tab-panel-${esc_attr(t.id)}" aria-controls="tab-panel-${esc_attr(t.id)}">
									${t.title}								</a>
							</li>
							`).join('');
	const panels = help_tabs.map((t, i) => `
							<div id="tab-panel-${esc_attr(t.id)}" class="help-tab-content${i === 0 ? ' active' : ''}">
								${t.content}							</div>
							`).join('');
	const optionsWrap = options === undefined ? '' : `		<div id="screen-options-wrap" class="hidden" tabindex="-1" aria-label="Screen Options Tab">
<form id='adv-settings' method='post'>
${options}<input type="hidden" id="screenoptionnonce" name="screenoptionnonce" value="${nonce}" />
</form>
</div>`;
	return `		<div id="screen-meta" class="metabox-prefs">

			<div id="contextual-help-wrap" class="hidden${help_sidebar ? '' : ' no-sidebar'}" tabindex="-1" aria-label="Contextual Help Tab">
				<div id="contextual-help-back"></div>
				<div id="contextual-help-columns">
					<div class="contextual-help-tabs">
						<ul>
						${tabs}							</ul>
					</div>

					${help_sidebar ? `					<div class="contextual-help-sidebar">
						${help_sidebar}					</div>
` : ''}
					<div class="contextual-help-tabs-wrap">
						${panels}							</div>
				</div>
			</div>
${optionsWrap}		</div>
${!help_tabs.length && options === undefined ? '' : `				<div id="screen-meta-links">
		${options === undefined ? '' : `			<div id="screen-options-link-wrap" class="hide-if-no-js screen-meta-toggle">
			<button type="button" id="show-settings-link" class="button button-compact show-settings" aria-controls="screen-options-wrap" aria-expanded="false">Screen Options</button>
			</div>
`}			${!help_tabs.length ? '' : `			<div id="contextual-help-link-wrap" class="hide-if-no-js screen-meta-toggle">
			<button type="button" id="contextual-help-link" class="button button-compact show-settings" aria-controls="contextual-help-wrap" aria-expanded="false">Help</button>
			</div>
		`}		</div>
		`}`;
}
