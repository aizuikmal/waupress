// ← wp-content/themes/Divi/includes/builder/module/settings/migration/SocialMediaFollowNetworkTwitterToX.php:
// ET_Builder_Migration_SocialMediaFollowNetworkTwitterToX (4.22.2), Twitter's old default icon color (#00aced) as X's black.
import type { Migration, MigrationFields } from '../Migration';

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/SocialMediaFollowNetworkTwitterToX.php ET_Builder_Migration_SocialMediaFollowNetworkTwitterToX::get_modules 4.27.6
const get_modules = () => ['et_pb_social_media_follow_network'];

// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/SocialMediaFollowNetworkTwitterToX.php ET_Builder_Migration_SocialMediaFollowNetworkTwitterToX::get_fields 4.27.6
const get_fields = (): MigrationFields => ({
	// Return fields to migrate social icon background color.
	background_color: { affected_fields: { background_color: get_modules() } },
});

const migration: Migration = {
	name: 'ET_Builder_Migration_SocialMediaFollowNetworkTwitterToX',
	version: '4.22.2',
	get_fields,
	get_modules,
	// @ports wp-content/themes/Divi/includes/builder/module/settings/migration/SocialMediaFollowNetworkTwitterToX.php ET_Builder_Migration_SocialMediaFollowNetworkTwitterToX::migrate 4.27.6
	migrate(_wp, _field_name, _current_value, _module_slug, saved_value, saved_field_name, attrs) {
		if (attrs.social_network === 'twitter' && saved_field_name === 'background_color' && saved_value === '#00aced') return '#000000';
		return saved_value;
	},
};
export default migration;
