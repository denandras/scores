// Reading API responses safely.
//
// Every route in this app answers JSON, but a dev server mid-recompile (or a
// network-level block) can answer HTML instead — and `res.json()` then throws
// `Unexpected token '<', "<!DOCTYPE" ...`, which tells nobody anything. This
// helper turns that into one readable sentence.
export async function readJson<T = any>(res: Response, what = 'The server'): Promise<T> {
  const text = await res.text();
  const trimmed = text.trimStart();
  if (trimmed.startsWith('<')) {
    throw new Error(
      `${what} answered with a web page instead of data (HTTP ${res.status}). ` +
      'Reload the page; if it repeats, the request was blocked or the server was restarting.'
    );
  }
  try {
    return (text ? JSON.parse(text) : {}) as T;
  } catch {
    throw new Error(`${what} sent a response that is not valid JSON (HTTP ${res.status}).`);
  }
}
