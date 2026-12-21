// Before every test run: both LOCAL dev sites start from the same fresh install and the same posts.
// The reference is reset and reinstalled, gets the fixture posts through WordPress's own functions,
// then its tables are copied into our D1 (tools/clone-ref.ts). Aizu agreed to this wipe (2026-12-20);
// it only ever touches the two local dev databases.
import { execFileSync } from 'node:child_process';

const run = (cmd: string, args: string[]) => execFileSync(cmd, args, { stdio: ['ignore', 'ignore', 'inherit'] });
const wp = (...args: string[]) => run('docker', ['compose', '-f', 'reference/compose.yml', 'run', '--rm', '-T', 'cli', 'wp', ...args]);

// Posts for the list screens: fixed dates, two authors, categories and tags, every status.
const FIXTURES = `
$cat = fn($name, $parent = 0) => wp_insert_term($name, 'category', ['parent' => $parent])['term_id'];
$news = $cat('News'); $reviews = $cat('Reviews'); $updates = $cat('Updates', $news);
$eddie = wp_insert_user(['user_login' => 'eddie', 'user_pass' => 'eddie-Pass-1', 'user_email' => 'eddie@example.com', 'display_name' => 'Eddie Editor', 'role' => 'editor']);
$titles = ['Morning light', 'A walk in the park', 'Notes on coffee', 'Rainy season', 'The old bridge', 'Quiet mornings', 'Market day',
	'Bread and butter', 'Long drive home', 'Garden diary', 'Letters from Ipoh', 'Night market', 'First snow', 'Paper boats',
	'Kite festival', 'River stories', 'Tea at four', 'Lantern walk', 'Hill station', 'Monsoon notes', 'Harbour lights', 'Old photographs'];
foreach ($titles as $i => $title) {
	$day = sprintf('2026-%02d-%02d %02d:%02d:00', 10 + intdiv($i, 10), 1 + ($i % 10) * 3, 8 + $i % 9, ($i * 7) % 60);
	wp_insert_post([
		'post_title' => $title, 'post_content' => "<!-- wp:paragraph --><p>About $title.</p><!-- /wp:paragraph -->", 'post_status' => 'publish',
		'post_date' => $day, 'post_date_gmt' => $day, 'post_author' => $i % 4 === 3 ? $eddie : 1,
		'post_category' => [[$news, $reviews, $updates, 1][$i % 4]], 'tags_input' => [['coffee'], ['travel', 'food'], [], ['travel']][$i % 4],
	]);
}
$special = [
	['Draft about kites', 'draft', '2026-12-10 09:00:00'], ['Waiting for review', 'pending', '2026-12-11 10:00:00'],
	['Private thoughts', 'private', '2026-12-12 11:00:00'], ['Coming in January', 'future', '2027-01-15 08:30:00'],
	['Old announcement', 'trash', '2026-09-20 12:00:00'],
];
foreach ($special as [$title, $status, $day]) wp_insert_post(['post_title' => $title, 'post_status' => $status, 'post_date' => $day, 'post_date_gmt' => $day, 'post_author' => 1, 'post_category' => [$news]]);
$locked = wp_insert_post(['post_title' => 'Members only', 'post_status' => 'publish', 'post_password' => 'secret', 'post_date' => '2026-12-14 15:00:00', 'post_date_gmt' => '2026-12-14 15:00:00', 'post_author' => 1]);
$sticky = get_page_by_path('notes-on-coffee', OBJECT, 'post'); stick_post($sticky->ID);
$walk = get_page_by_path('a-walk-in-the-park', OBJECT, 'post');
foreach ([['Aminah', '1'], ['Ben', '1'], ['Chen', '0']] as $n => [$who, $ok]) {
	wp_insert_comment(['comment_post_ID' => $walk->ID, 'comment_author' => $who, 'comment_author_email' => strtolower($who) . '@example.com',
		'comment_content' => "Lovely, says $who.", 'comment_approved' => $ok, 'comment_date' => "2026-12-15 0$n:00:00", 'comment_date_gmt' => "2026-12-15 0$n:00:00"]);
}
`;

// Media from tests/fixtures (mounted at /fixtures), made by WordPress's own upload code: sub-sizes, the
// -scaled copy of the big one, metadata. Two are featured images, one is also inside a post.
const MEDIA = `
require_once ABSPATH . 'wp-admin/includes/image.php'; require_once ABSPATH . 'wp-admin/includes/file.php'; require_once ABSPATH . 'wp-admin/includes/media.php';
$add = function ($file, $parent, $date, $title, $alt = '', $caption = '', $description = '') {
	$tmp = wp_tempnam($file); copy("/fixtures/$file", $tmp);
	$id = media_handle_sideload(['name' => $file, 'tmp_name' => $tmp], $parent, null, ['post_title' => $title, 'post_excerpt' => $caption, 'post_content' => $description, 'post_date' => $date, 'post_date_gmt' => $date]);
	if (is_wp_error($id)) throw new Exception($id->get_error_message());
	if ($alt) update_post_meta($id, '_wp_attachment_image_alt', $alt);
	return $id;
};
$post = fn($slug) => get_page_by_path($slug, OBJECT, 'post')->ID;
$harbour = $add('harbour.jpg', $post('harbour-lights'), '2026-11-21 09:00:00', 'Harbour at dusk', 'Hills and a calm sea at dusk', 'The harbour, just before the lights come on.');
set_post_thumbnail($post('harbour-lights'), $harbour);
$src = wp_get_attachment_image_url($harbour, 'large');
wp_update_post(['ID' => $post('harbour-lights'), 'post_content' => "<!-- wp:paragraph --><p>About Harbour lights.</p><!-- /wp:paragraph -->\\n\\n<!-- wp:image {\\"id\\":$harbour,\\"sizeSlug\\":\\"large\\",\\"linkDestination\\":\\"none\\"} -->\\n<figure class=\\"wp-block-image size-large\\"><img src=\\"$src\\" alt=\\"Hills and a calm sea at dusk\\" class=\\"wp-image-$harbour\\"/><figcaption class=\\"wp-element-caption\\">The harbour, just before the lights come on.</figcaption></figure>\\n<!-- /wp:image -->"]);
$hill = $add('mountain.jpg', $post('hill-station'), '2026-11-15 10:00:00', 'Hill station morning', 'A blue sky over green hills', '', 'Taken on the way up.');
set_post_thumbnail($post('hill-station'), $hill);
$add('menu.pdf', $post('market-day'), '2026-10-19 12:00:00', 'Market day menu');
$add('logo.png', 0, '2026-12-01 08:00:00', 'Site logo', 'Blue ring with a yellow bar');
`;

// Pages and terms for Feature 7: a three-level page tree with an order, every status, a custom
// template; a category with a description, an empty category and an unused tag. Added last, so the
// media and editor fixtures above keep their IDs.
const PAGES = `
$page = fn($title, $day, $extra = []) => wp_insert_post($extra + ['post_type' => 'page', 'post_title' => $title, 'post_status' => 'publish',
	'post_content' => "<!-- wp:paragraph --><p>About $title.</p><!-- /wp:paragraph -->", 'post_date' => $day, 'post_date_gmt' => $day, 'post_author' => 1]);
$about = $page('About', '2026-11-02 09:00:00', ['menu_order' => 1]);
$team = $page('Team', '2026-11-03 09:00:00', ['post_parent' => $about]);
$page('Alumni', '2026-11-04 09:00:00', ['post_parent' => $team, 'post_author' => get_user_by('login', 'eddie')->ID]);
$page('Contact', '2026-11-05 09:00:00', ['menu_order' => 2]);
$page('Opening hours', '2026-11-06 09:00:00', ['post_status' => 'draft']);
$page('Staff notes', '2026-11-07 09:00:00', ['post_status' => 'private', 'post_parent' => $about]);
$page('Welcome', '2026-11-08 09:00:00', ['page_template' => 'page-no-title']);
wp_update_term(get_cat_ID('News'), 'category', ['description' => 'Announcements and changes.']);
wp_insert_term('Events', 'category');
wp_insert_term('sunrise', 'post_tag');
`;

export default function globalSetup() {
	if (process.env.SKIP_RESET) return;
	wp('db', 'reset', '--yes');
	run('sh', ['reference/install.sh']);
	wp('eval', FIXTURES);
	// Uploads start empty on both sites, or WordPress would name new files photo-1.jpg (Aizu said yes to
	// this delete, 2026-12-21; only the reference's local uploads folder, ours is emptied by clone-ref).
	run('docker', ['compose', '-f', 'reference/compose.yml', 'exec', '-T', 'wp', 'sh', '-c', 'rm -rf /var/www/html/wp-content/uploads/*']);
	wp('--user=admin', 'eval', MEDIA);
	// The editor: admin has closed the Welcome Guide (its own test opens it), and the user styles post
	// exists, so new posts get the same IDs on both sites whatever the editor creates on first load.
	wp('--user=admin', 'eval', `update_user_meta(1, 'wp_persisted_preferences', ['core/edit-post' => ['welcomeGuide' => false], '_modified' => '2026-12-20T00:00:00.000Z']); WP_Theme_JSON_Resolver::get_user_global_styles_post_id();`);
	// The public site: the first page view creates the Navigation block's fallback menu (a wp_navigation
	// post). Create it now, so it is cloned and later posts keep the same IDs on both sites.
	wp('eval', `WP_Navigation_Fallback::get_fallback();`);
	wp('eval', PAGES);
	run('npx', ['tsx', 'tools/install.ts', '--reset']);
	run('npx', ['tsx', 'tools/clone-ref.ts']);
}
