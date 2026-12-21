// ← wp-admin/async-upload.php: where plupload and the browser uploader send files.
import type { WP } from '../wp-settings';
export async function media_new_html_upload(_wp: WP, _form: FormData, _post_id: number): Promise<Response> { return new Response('', { status: 501 }); }
