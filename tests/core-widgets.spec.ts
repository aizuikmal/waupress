// WordPress's media widgets (Image, Gallery, Audio, Video) in Divi's sidebars, side by side with the reference, as a site made
// before the block widget editor has them: the pages that show them (HTML), each one's form and preview for the Legacy Widget
// block (widget-types/<id>/encode, with an instance and with its form posted), and widgets saved from their classic forms
// (/wp/v2/widgets with form_data: the answer and the option rows). The [caption] shortcode the Image widget's captions use, in a
// post, too. The data is made on the reference through WordPress's own functions and cloned into ours (tools/clone-ref.ts);
// the run's starting data is put back after.
import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { OURS, REF } from './compare';
import { getRawOption, wpcli } from './sites';
import globalSetup from './global-setup';

test.setTimeout(900_000);

const WIDGETS = `
$w = fn($base, $instances) => update_option("widget_$base", $instances + ['_multiwidget' => 1]);
$w('media_image', [
	2 => ['title' => 'Harbour & sea', 'attachment_id' => 32, 'size' => 'medium', 'caption' => 'At <em>dusk</em>', 'alt' => 'Boats', 'link_type' => 'file', 'image_classes' => 'round shadow', 'url' => 'x'],
	3 => ['title' => '', 'url' => 'https://example.com/pic.png', 'width' => 300, 'height' => 0, 'link_type' => 'custom', 'link_url' => 'https://example.com/', 'link_target_blank' => true, 'link_rel' => 'nofollow noopener', 'link_classes' => 'lnk', 'alt' => 'A picture', 'caption' => 'From afar'],
	4 => ['title' => 'Hill', 'attachment_id' => 34, 'size' => 'custom', 'width' => 200, 'height' => 150, 'link_type' => 'post', 'caption' => '', 'image_title' => 'The hill'],
	5 => ['title' => 'Full', 'attachment_id' => 34, 'size' => 'full', 'link_type' => 'none'],
	6 => ['title' => 'Nothing', 'attachment_id' => 0, 'url' => ''],
]);
$w('media_gallery', [2 => ['title' => 'Gallery', 'ids' => [32, 34], 'columns' => 2, 'size' => 'thumbnail', 'link_type' => 'file', 'orderby_random' => false],
	3 => ['title' => '', 'ids' => [34], 'columns' => 3, 'size' => 'medium', 'link_type' => 'post', 'orderby_random' => true]]);
$w('media_audio', [2 => ['title' => 'Listen', 'url' => 'https://example.com/media/core-widgets.mp3', 'loop' => true, 'preload' => 'auto']]);
$w('media_video', [2 => ['title' => 'Watch', 'url' => 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'],
	3 => ['title' => '', 'url' => 'https://example.com/media/core-widgets.mp4', 'content' => '<track srclang="en" label="English" kind="subtitles" src="https://example.com/en.vtt">', 'loop' => true],
	4 => ['title' => 'Elsewhere', 'url' => 'https://videos.example.invalid/clip']]);
$s = get_option('sidebars_widgets');
$s['sidebar-1'] = ['media_image-2', 'media_image-3', 'media_image-4', 'media_image-5', 'media_image-6', 'media_gallery-2', 'media_gallery-3', 'media_audio-2', 'media_video-2', 'media_video-3', 'media_video-4'];
update_option('sidebars_widgets', $s);
wp_insert_post(['post_title' => 'Captioned', 'post_name' => 'captioned', 'post_status' => 'publish', 'post_author' => 1, 'post_date' => '2026-12-22 10:00:00', 'post_date_gmt' => '2026-12-22 10:00:00',
	'post_content' => '[caption id="attachment_32" align="aligncenter" width="300"]<img class="size-medium wp-image-32" src="' . wp_get_attachment_url(32) . '" alt="" width="300" height="200" /> The harbour[/caption]

[caption width="150" caption="Old style &amp; <b>bold</b>" class="extra"]<a href="https://example.com/"><img src="https://example.com/a.png" width="150" height="100" /></a>[/caption] [caption width="0"]<img src="https://example.com/b.png" /> none[/caption]']);
// The Widgets screen's save clears Divi's et-cache files (widget_update_callback); update_option() does not.
ET_Core_PageResource::remove_static_resources('all', 'all', true);
`;

function restore() {
	if (!process.env.SKIP_RESET) globalSetup();
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'ipsum'], { stdio: 'inherit' });
}
// The page's HTML on both sites, on its second view (Divi writes a page's Critical CSS file on the first).
function sameHtml(path: string) {
	execFileSync('npx', ['tsx', 'tools/htmldiff.ts', path], { encoding: 'utf8' });
	const out = execFileSync('npx', ['tsx', 'tools/htmldiff.ts', path, '--all'], { encoding: 'utf8' });
	expect.soft(out.startsWith('identical:'), out).toBe(true);
}
// (each answer checked, the test failing at the end with every difference)
function sameRest(path: string, data: unknown, method = 'POST') {
	const out = execFileSync('npx', ['tsx', 'tools/restdiff.ts', path, '--all', `--method=${method}`, `--data=${JSON.stringify(data)}`], { encoding: 'utf8' });
	expect.soft(out.startsWith('identical:'), out).toBe(true);
}
// A logged-in admin's REST session on a site.
async function session(base: string): Promise<{ cookie: string; nonce: string }> {
	const body = new URLSearchParams({ log: 'admin', pwd: 'admin', 'wp-submit': 'Log In', testcookie: '1' });
	const res = await fetch(`${base}/wp-login.php`, { method: 'POST', body, redirect: 'manual', headers: { cookie: 'wordpress_test_cookie=WP%20Cookie%20check' } });
	const cookie = (res.headers as unknown as { getSetCookie(): string[] }).getSetCookie().map(c => c.split(';')[0]).join('; ');
	return { cookie, nonce: await (await fetch(`${base}/wp-admin/admin-ajax.php?action=rest-nonce`, { headers: { cookie } })).text() };
}
// The Legacy Widget block's preview as the block widget editor asks for it: the instance encoded by the site (encode), then its
// preview page (render), on both sites; the answers with the hosts and the random ids the page draws put aside.
async function sameRender(id_base: string, raw: Record<string, unknown> | null) {
	const answers: string[] = [];
	for (const base of [REF, OURS]) {
		const { cookie, nonce } = await session(base);
		const post = async (path: string, data: unknown) => fetch(`${base}/wp-json${path}`, { method: 'POST', headers: { cookie, 'X-WP-Nonce': nonce, 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
		const instance = raw === null ? undefined : ((await (await post(`/wp/v2/widget-types/${id_base}/encode`, { instance: { raw }, number: 1 })).json()) as { instance: unknown }).instance;
		const res = await post(`/wp/v2/widget-types/${id_base}/render`, instance === undefined ? {} : { instance });
		const host = base.replace(/^https?:\/\//, '');
		answers.push(`${res.status} ${((await res.json()) as { preview?: string }).preview ?? ''}`.replaceAll(host, 'HOST').replace(/(nonce|_wpnonce)(["']?[:=]\s*["']?)[0-9a-f]{10}/gi, '$1$2NONCE'));
	}
	if (answers[0] !== answers[1]) writeFileSync(`tests/out/core-widgets-render-${id_base}.json`, JSON.stringify({ ref: answers[0], ours: answers[1] }, null, 1));
	expect.soft(answers[1], `${id_base} render`).toBe(answers[0]);
}
const permalink = (slug: string) => new URL(wpcli('eval', `echo get_permalink(get_page_by_path('${slug}', OBJECT, 'post'));`)).pathname;
const form = (id: string, number: number, fields: Record<string, string>) => new URLSearchParams(Object.entries(fields).map(([k, v]) => [`widget-${id}[${number}][${k}]`, v] as [string, string])).toString();

test('Core widgets: the media widgets in Divi\'s sidebars, their forms, previews and classic saves; [caption]', async () => {
	execFileSync('npx', ['tsx', 'tools/activate-theme.ts', 'Divi'], { stdio: 'inherit' });
	try {
		wpcli('--user=admin', 'eval', WIDGETS);
		execFileSync('npx', ['tsx', 'tools/clone-ref.ts'], { stdio: 'inherit' });
		for (const path of [permalink('a-walk-in-the-park'), permalink('captioned'), '/2026/11/']) sameHtml(path);
		// The Legacy Widget block: each widget's form and preview, for an instance and for its form posted.
		const instances: Record<string, Record<string, unknown>[]> = {
			media_image: [{ attachment_id: 32, size: 'large', caption: 'Hi', link_type: 'post' }, { url: 'https://example.com/x.jpg', width: 40, height: 30, link_type: 'none' }, {}],
			media_gallery: [{ ids: [34, 32], columns: 4, link_type: 'none' }, { ids: [] }],
			media_audio: [{ url: 'https://example.com/a.ogg', preload: 'metadata' }],
			media_video: [{ url: 'https://vimeo.com/76979871', loop: true }, { url: 'https://example.com/v.webm', preload: 'none' }],
		};
		for (const [id, list] of Object.entries(instances)) for (const raw of list) sameRest(`/wp/v2/widget-types/${id}/encode`, { instance: { raw }, number: 2 });
		const forms: Record<string, Record<string, string>[]> = {
			media_image: [{ title: 'A & B', attachment_id: '32', size: 'thumbnail', width: 'abc', height: '-5', link_type: 'bogus', link_target_blank: '', link_url: 'javascript:alert(1)', image_classes: 'a  b!c', caption: '<script>x</script><b>ok</b>' },
				{ title: '', url: 'https://example.com/y.png', size: 'custom', width: '120', height: '80', link_target_blank: '1', link_rel: 'me' }],
			media_gallery: [{ title: 'G', ids: '34,32,x', columns: '12', size: 'medium', orderby_random: 'false' }, { ids: '32', columns: '1', orderby_random: '' }],
			media_audio: [{ url: 'https://example.com/b.mp3', loop: 'true', preload: 'sometimes', mp3: 'https://example.com/c.mp3' }],
			media_video: [{ url: 'https://www.youtube.com/watch?v=abc', content: '<track src="x.vtt"><p>p</p>', loop: '0' }],
		};
		for (const [id, list] of Object.entries(forms)) for (const fields of list) sameRest(`/wp/v2/widget-types/${id}/encode`, { instance: {}, number: 2, form_data: form(id, 2, fields) });
		// Widgets saved from their classic forms (form_data): a new one and an existing one, then the rows both sites keep.
		sameRest('/wp/v2/widgets', { id_base: 'media_image', sidebar: 'sidebar-1', form_data: form('media_image', 7, { title: 'New one', url: 'https://example.com/new.png', alt: 'New' }) });
		sameRest('/wp/v2/widgets/media_image-3', { form_data: form('media_image', 3, { title: 'Changed', link_type: 'none' }) }, 'PUT');
		sameRest('/wp/v2/widgets/media_gallery-2', { form_data: 'id_base=media_gallery&widget_number=2&multi_number=' }, 'PUT');
		sameRest('/wp/v2/widgets/media_video-2', { form_data: 'nothing=here' }, 'PUT');
		for (const option of ['widget_media_image', 'widget_media_gallery', 'widget_media_video', 'sidebars_widgets']) {
			expect.soft(getRawOption(OURS, option), option).toBe(getRawOption(REF, option));
		}
		sameHtml(permalink('a-walk-in-the-park'));
		// The Legacy Widget block's previews: a media widget, a classic one with a dropdown (its ids), Divi's own, none given.
		await sameRender('media_image', { url: 'https://example.com/r.png', alt: 'R', title: 'Rendered' });
		await sameRender('archives', { title: 'Months', dropdown: 1, count: 1 });
		await sameRender('aboutmewidget', { title: 'Me', aboutText: 'Hello' });
		await sameRender('meta', null);
	} finally {
		restore();
	}
});
