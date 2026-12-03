import { requireAdmin } from '../_auth.js';
import { isAdminHost } from '../_host-policy.js';
import { publicationRunnerEnabled, publicationStatus } from './_publication-queue.js';

export async function onRequestGet({ request, env }) {
  const headers = { 'cache-control': 'no-store' };
  if (!isAdminHost(request) || !publicationRunnerEnabled(env)) return new Response(null, { status: 404, headers });
  const auth = await requireAdmin(request, env);
  if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status, headers });
  return publicationStatus(env.PUBLICATION_DB, auth.user.id, new URL(request.url).searchParams.get('id') || '');
}
