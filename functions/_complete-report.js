// The publisher accepts 5 MiB of source HTML. Leave room for the public shell.
const REPORT_HTML_LIMIT = 6 * 1024 * 1024;

/**
 * Only release the status and headers after the HTML transform has completed.
 * A runtime termination before this point cannot send this response's 200.
 */
export async function completeReportResponse(response, complete = () => true, { noStore = false } = {}) {
  if (!response.body) throw new Error('Report body missing');
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > REPORT_HTML_LIMIT) throw new Error('Report HTML exceeds response limit');
      chunks.push(value);
    }
    if (!size || !complete()) throw new Error('Report HTML ended before the document was complete');
  } catch (error) {
    // A read failure can already have errored the stream.
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
  const headers = new Headers(response.headers);
  headers.delete('content-length');
  headers.delete('content-encoding');
  if (noStore) headers.set('cache-control', 'no-store');
  let next = 0;
  const body = new ReadableStream({ pull(controller) {
    if (next === chunks.length) {
      controller.close();
      return;
    }
    controller.enqueue(chunks[next]);
    chunks[next++] = null;
  } });
  return new Response(body, { status: response.status, statusText: response.statusText, headers });
}
