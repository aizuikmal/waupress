// themes.php's underscore templates (tmpl-theme, tmpl-theme-single), as WordPress 7.2 prints them.
// {{siteurl}} is filled in by the screen.
export const THEME_TEMPLATES = `<script id="tmpl-theme" type="text/template">
	<# if ( data.screenshot[0] ) { #>
		<div class="theme-screenshot">
			<img src="{{ data.screenshot[0] }}?ver={{ data.version }}" alt="" />
		</div>
	<# } else { #>
		<div class="theme-screenshot blank"></div>
	<# } #>

	<# if ( data.hasUpdate ) { #>
		<# if ( data.updateResponse.compatibleWP && data.updateResponse.compatiblePHP ) { #>
			<div class="update-message notice inline notice-warning notice-alt"><p>
				<# if ( data.hasPackage ) { #>
					New version available. <button class="button-link" type="button">Update now</button>				<# } else { #>
					New version available.				<# } #>
			</p></div>
		<# } else { #>
			<div class="update-message notice inline notice-error notice-alt"><p>
				<# if ( ! data.updateResponse.compatibleWP && ! data.updateResponse.compatiblePHP ) { #>
					There is a new version of {{{ data.name }}} available, but it does not work with your versions of WordPress and PHP. <a href="{{siteurl}}/wp-admin/update-core.php">Please update WordPress</a>, and then <a href="https://wordpress.org/support/update-php/">learn more about updating PHP</a>.				<# } else if ( ! data.updateResponse.compatibleWP ) { #>
					There is a new version of {{{ data.name }}} available, but it does not work with your version of WordPress. <a href="{{siteurl}}/wp-admin/update-core.php">Please update WordPress</a>.				<# } else if ( ! data.updateResponse.compatiblePHP ) { #>
					There is a new version of {{{ data.name }}} available, but it does not work with your version of PHP. <a href="https://wordpress.org/support/update-php/">Learn more about updating PHP</a>.				<# } #>
			</p></div>
		<# } #>
	<# } #>

	<# if ( ! data.compatibleWP || ! data.compatiblePHP ) { #>
		<div class="notice notice-error notice-alt"><p>
			<# if ( ! data.compatibleWP && ! data.compatiblePHP ) { #>
				This theme does not work with your versions of WordPress and PHP. <a href="{{siteurl}}/wp-admin/update-core.php">Please update WordPress</a>, and then <a href="https://wordpress.org/support/update-php/">learn more about updating PHP</a>.			<# } else if ( ! data.compatibleWP ) { #>
				This theme does not work with your version of WordPress. <a href="{{siteurl}}/wp-admin/update-core.php">Please update WordPress</a>.			<# } else if ( ! data.compatiblePHP ) { #>
				This theme does not work with your version of PHP. <a href="https://wordpress.org/support/update-php/">Learn more about updating PHP</a>.			<# } #>
		</p></div>
	<# } #>

		<button type="button" class="more-details" id="{{ data.id }}-action"
		aria-label="View Theme Details for {{ data.name }}"
	>Theme Details</button>
	<div class="theme-author">
		By {{{ data.author }}}	</div>

	<div class="theme-id-container">
		<# if ( data.active ) { #>
			<h2 class="theme-name" id="{{ data.id }}-name">
				<span>Active:</span> {{{ data.name }}}
			</h2>
		<# } else { #>
			<h2 class="theme-name" id="{{ data.id }}-name">{{{ data.name }}}</h2>
		<# } #>

		<div class="theme-actions">
			<# if ( data.active ) { #>
				<# if ( data.actions.customize ) { #>
										<a class="button button-compact button-primary customize load-customize hide-if-no-customize"
						href="{{{ data.actions.customize }}}"
						aria-label="Customize {{ data.name }}"
					>Customize</a>
				<# } #>
			<# } else { #>
				<# if ( data.compatibleWP && data.compatiblePHP ) { #>
										<a class="button button-compact activate"
						href="{{{ data.actions.activate }}}"
						aria-label="Activate {{ data.name }}"
					>Activate</a>

										<a class="button button-compact button-primary load-customize hide-if-no-customize"
						href="{{{ data.actions.customize }}}"
						aria-label="Live Preview {{ data.name }}"
					>Live Preview</a>
				<# } else { #>
										<a class="button button-compact disabled"
						aria-label="Cannot Activate {{ data.name }}"
					>Cannot Activate</a>

										<a class="button button-compact button-primary hide-if-no-customize disabled"
						aria-label="Live Preview {{ data.name }}"
					>Live Preview</a>
				<# } #>
			<# } #>
		</div>
	</div>
</script>

<script id="tmpl-theme-single" type="text/template">
	<div class="theme-backdrop"></div>
	<div class="theme-wrap wp-clearfix" role="document">
		<div class="theme-header">
			<button class="left dashicons dashicons-no"><span class="screen-reader-text">
				Previous			</span></button>
			<button class="right dashicons dashicons-no"><span class="screen-reader-text">
				Next			</span></button>
			<button class="close dashicons dashicons-no"><span class="screen-reader-text">
				Close			</span></button>
		</div>
		<div class="theme-about wp-clearfix">
			<div class="theme-screenshots">
			<# if ( data.screenshot[0] ) { #>
				<div class="screenshot"><img src="{{ data.screenshot[0] }}?ver={{ data.version }}" alt="" /></div>
			<# } else { #>
				<div class="screenshot blank"></div>
			<# } #>
			</div>

			<div class="theme-info">
				<# if ( data.active ) { #>
					<span class="current-label">Active Theme</span>
				<# } #>
				<h2 class="theme-name">{{{ data.name }}}<span class="theme-version">
					Version: {{ data.version }}				</span></h2>
				<p class="theme-author">
					By {{{ data.authorAndUri }}}				</p>

				<# if ( ! data.compatibleWP || ! data.compatiblePHP ) { #>
					<div class="notice notice-error notice-alt notice-large"><p>
						<# if ( ! data.compatibleWP && ! data.compatiblePHP ) { #>
							This theme does not work with your versions of WordPress and PHP. <a href="{{siteurl}}/wp-admin/update-core.php">Please update WordPress</a>, and then <a href="https://wordpress.org/support/update-php/">learn more about updating PHP</a>.						<# } else if ( ! data.compatibleWP ) { #>
							This theme does not work with your version of WordPress. <a href="{{siteurl}}/wp-admin/update-core.php">Please update WordPress</a>.						<# } else if ( ! data.compatiblePHP ) { #>
							This theme does not work with your version of PHP. <a href="https://wordpress.org/support/update-php/">Learn more about updating PHP</a>.						<# } #>
					</p></div>
				<# } #>

				<# if ( data.hasUpdate ) { #>
					<# if ( data.updateResponse.compatibleWP && data.updateResponse.compatiblePHP ) { #>
						<div class="notice notice-warning notice-alt notice-large">
							<h3 class="notice-title">Update Available</h3>
							{{{ data.update }}}
						</div>
					<# } else { #>
						<div class="notice notice-error notice-alt notice-large">
							<h3 class="notice-title">Update Incompatible</h3>
							<p>
								<# if ( ! data.updateResponse.compatibleWP && ! data.updateResponse.compatiblePHP ) { #>
									There is a new version of {{{ data.name }}} available, but it does not work with your versions of WordPress and PHP. <a href="{{siteurl}}/wp-admin/update-core.php">Please update WordPress</a>, and then <a href="https://wordpress.org/support/update-php/">learn more about updating PHP</a>.								<# } else if ( ! data.updateResponse.compatibleWP ) { #>
									There is a new version of {{{ data.name }}} available, but it does not work with your version of WordPress. <a href="{{siteurl}}/wp-admin/update-core.php">Please update WordPress</a>.								<# } else if ( ! data.updateResponse.compatiblePHP ) { #>
									There is a new version of {{{ data.name }}} available, but it does not work with your version of PHP. <a href="https://wordpress.org/support/update-php/">Learn more about updating PHP</a>.								<# } #>
							</p>
						</div>
					<# } #>
				<# } #>

				<# if ( data.actions.autoupdate ) { #>
					
		<div class="theme-autoupdate">
			<# if ( data.autoupdate.supported ) { #>
				<# if ( data.autoupdate.forced === false ) { #>
					Auto-updates disabled
				<# } else if ( data.autoupdate.forced ) { #>
					Auto-updates enabled
				<# } else if ( data.autoupdate.enabled ) { #>
					<button type="button" class="toggle-auto-update button-link" data-slug="{{ data.id }}" data-wp-action="disable">
						<span class="dashicons dashicons-update spin hidden" aria-hidden="true"></span><span class="label">Disable auto-updates</span>
					</button>
				<# } else { #>
					<button type="button" class="toggle-auto-update button-link" data-slug="{{ data.id }}" data-wp-action="enable">
						<span class="dashicons dashicons-update spin hidden" aria-hidden="true"></span><span class="label">Enable auto-updates</span>
					</button>
				<# } #>
			<# } #>
			<# if ( data.hasUpdate ) { #>
				<# if ( data.autoupdate.supported && data.autoupdate.enabled ) { #>
					<span class="auto-update-time">
				<# } else { #>
					<span class="auto-update-time hidden">
				<# } #>
				<br />{{auto_update_message}}</span>
			<# } #>
			<div class="notice notice-error notice-alt inline hidden"><p></p></div>
		</div>
					<# } #>

				<p class="theme-description">{{{ data.description }}}</p>

				<# if ( data.parent ) { #>
					<p class="parent-theme">
						This is a child theme of <strong>{{{ data.parent }}}</strong>.					</p>
				<# } #>

				<# if ( data.tags ) { #>
					<p class="theme-tags"><span>Tags:</span> {{{ data.tags }}}</p>
				<# } #>
			</div>
		</div>

		<div class="theme-actions">
			<div class="active-theme">
				<a class="button button-compact button-primary customize load-customize hide-if-no-customize"
					href="{{{ data.actions.customize }}}"
				>Customize</a>
				<a class='button button-compact' href='theme-install.php'>Add Theme</a> <a class='button button-compact' href='font-library.php'>Fonts</a>			</div>

			<div class="inactive-theme">
				<# if ( data.compatibleWP && data.compatiblePHP ) { #>
										<a class="button button-compact button-primary load-customize hide-if-no-customize"
						href="{{{ data.actions.customize }}}"
						aria-label="Live Preview {{ data.name }}"
					>Live Preview</a>

					<# if ( data.actions.activate ) { #>
												<a class="button button-compact activate"
							href="{{{ data.actions.activate }}}"
							aria-label="Activate {{ data.name }}"
						>Activate</a>
					<# } #>
				<# } else { #>
										<a class="button button-compact button-primary hide-if-no-customize disabled"
						aria-label="Live Preview {{ data.name }}"
					>Live Preview</a>

					<# if ( data.actions.activate ) { #>
												<a class="button button-compact disabled"
							aria-label="Cannot Activate {{ data.name }}"
						>Cannot Activate</a>
					<# } #>
				<# } #>
			</div>

			<# if ( ! data.active && data.actions['delete'] ) { #>
								<a class="button button-compact delete-theme"
					href="{{{ data.actions['delete'] }}}"
					aria-label="Delete {{ data.name }}"
				>Delete</a>
			<# } #>
		</div>
	</div>
</script>

	<script id="tmpl-wp-updates-admin-notice" type="text/html">
		<div <# if ( data.id ) { #>id="{{ data.id }}"<# } #> class="notice {{ data.className }}"><p>{{{ data.message }}}</p></div>
	</script>
	<script id="tmpl-wp-bulk-updates-admin-notice" type="text/html">
		<div id="{{ data.id }}" class="{{ data.className }} notice <# if ( data.errorMessage ) { #>notice-error<# } else { #>notice-success<# } #>">
			<p>
				<# if ( data.successMessage ) { #>
					{{{ data.successMessage }}}
				<# } #>
				<# if ( data.errorMessage ) { #>
					<button class="button-link bulk-action-errors-collapsed" aria-expanded="false">
						{{{ data.errorMessage }}}
						<span class="screen-reader-text">
							Show more details						</span>
						<span class="toggle-indicator" aria-hidden="true"></span>
					</button>
				<# } #>
			</p>
			<# if ( data.errorMessages ) { #>
				<ul class="bulk-action-errors hidden">
					<# _.each( data.errorMessages, function( errorMessage ) { #>
						<li>{{ errorMessage }}</li>
					<# } ); #>
				</ul>
			<# } #>
		</div>
	</script>
		<script id="tmpl-item-update-row" type="text/template">
		<tr class="plugin-update-tr update" id="{{ data.slug }}-update" data-slug="{{ data.slug }}" <# if ( data.plugin ) { #>data-plugin="{{ data.plugin }}"<# } #>>
			<td colspan="{{ data.colspan }}" class="plugin-update colspanchange">
				{{{ data.content }}}
			</td>
		</tr>
	</script>
	<script id="tmpl-item-deleted-row" type="text/template">
		<tr class="plugin-deleted-tr inactive deleted" id="{{ data.slug }}-deleted" data-slug="{{ data.slug }}" <# if ( data.plugin ) { #>data-plugin="{{ data.plugin }}"<# } #>>
			<td colspan="{{ data.colspan }}" class="plugin-update colspanchange">
				<# if ( data.plugin ) { #>
					<strong>{{{ data.name }}}</strong> was successfully deleted.				<# } else { #>
					<strong>{{{ data.name }}}</strong> was successfully deleted.				<# } #>
			</td>
		</tr>
	</script>
	
`;

// themes.php's help tabs.
export const THEMES_HELP = {
	"tabs": [
		{
			"id": "overview",
			"title": "Overview",
			"content": "<p>This screen is used for managing your installed themes. Aside from the default theme(s) included with your WordPress installation, themes are designed and developed by third parties.</p><p>From this screen you can:</p><ul><li>Hover or tap to see Activate and Live Preview buttons.</li><li>Click Customize for the active theme or Live Preview for any other theme to see a live preview.</li><li>Click on a theme to open the Theme Details dialog and see the theme name, version, author, description, tags, and the Delete link.</li><li>Use the buttons at the top of the dialog, or <code>alt</code>/<code>option</code> plus the left or right arrow keys on your keyboard, to navigate between themes quickly.</li></ul><p>The active theme is displayed highlighted as the first theme.</p><p>The search for installed themes will search for terms in their name, description, author, or tag. <span id=\"live-search-desc\">The search results will be updated as you type.</span></p>"
		},
		{
			"id": "adding-themes",
			"title": "Adding Themes",
			"content": "<p>If you would like to see more themes to choose from, click on the &#8220;Add Theme&#8221; button and you will be able to browse or search for additional themes from the <a href=\"https://wordpress.org/themes/\">WordPress Theme Directory</a>. Themes in the WordPress Theme Directory are designed and developed by third parties, and are compatible with the license WordPress uses. Oh, and they are free!</p>"
		},
		{
			"id": "customize-preview-themes",
			"title": "Previewing and Customizing",
			"content": "<p>Tap or hover on any theme then click the Live Preview button to see a live preview of that theme and change theme options in a separate, full-screen view. You can also find a Live Preview button at the bottom of the theme details screen. Any installed theme can be previewed and customized in this way.</p><p>The theme being previewed is fully interactive &mdash; navigate to different pages to see how the theme handles posts, archives, and other page templates. The settings may differ depending on what theme features the theme being previewed supports. To accept the new settings and activate the theme all in one step, click the Activate &amp; Publish button above the menu.</p><p>When previewing on smaller monitors, you can use the collapse icon at the bottom of the left-hand pane. This will hide the pane, giving you more room to preview your site in the new theme. To bring the pane back, click on the collapse icon again.</p>"
		},
		{
			"id": "plugins-themes-auto-updates",
			"title": "Auto-updates",
			"content": "<p>Auto-updates can be enabled or disabled for each individual theme. Themes with auto-updates enabled will display the estimated date of the next auto-update. Auto-updates depends on the WP-Cron task scheduling system.</p><p>Please note: Third-party themes and plugins, or custom code, may override WordPress scheduling.</p>"
		}
	],
	"sidebar": "<p><strong>For more information:</strong></p><p><a href=\"https://wordpress.org/documentation/article/work-with-themes/\">Documentation on Using Themes</a></p><p><a href=\"https://wordpress.org/documentation/article/appearance-themes-screen/\">Documentation on Managing Themes</a></p><p><a href=\"https://wordpress.org/documentation/article/plugins-themes-auto-updates/\">Documentation on Auto-updates</a></p><p><a href=\"https://wordpress.org/support/forums/\">Support forums</a></p>"
};
