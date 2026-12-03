import { publicationRunnerRpc } from './_publication-queue.js';

export async function onRequestPost({ request, env }) {
  return publicationRunnerRpc(request, env);
}
