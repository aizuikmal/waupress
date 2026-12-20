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

export default function globalSetup() {
	if (process.env.SKIP_RESET) return;
	wp('db', 'reset', '--yes');
	run('sh', ['reference/install.sh']);
	wp('eval', FIXTURES);
	// The editor: admin has closed the Welcome Guide (its own test opens it), and the user styles post
	// exists, so new posts get the same IDs on both sites whatever the editor creates on first load.
	wp('--user=admin', 'eval', `update_user_meta(1, 'wp_persisted_preferences', ['core/edit-post' => ['welcomeGuide' => false], '_modified' => '2026-12-20T00:00:00.000Z']); WP_Theme_JSON_Resolver::get_user_global_styles_post_id();`);
	// The public site: the first page view creates the Navigation block's fallback menu (a wp_navigation
	// post). Create it now, so it is cloned and later posts keep the same IDs on both sites.
	wp('eval', `WP_Navigation_Fallback::get_fallback();`);
	run('npx', ['tsx', 'tools/install.ts', '--reset']);
	run('npx', ['tsx', 'tools/clone-ref.ts']);
}
