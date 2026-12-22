// Public Chrome Web Store item ID, never a user-supplied URL.
export function listing(id?: string) {
  return id && /^[a-p]{32}$/.test(id) ? 'https://chromewebstore.google.com/detail/' + id : null;
}
export interface ExtensionRuntime {
  lastError?: { message?: string };
  sendMessage(id: string, request: { type: 'dispatch.impact.version' }, done: (reply: unknown) => void): void;
}
export function probe(id: string, runtime?: ExtensionRuntime): Promise<string | null> {
  if (!listing(id) || !runtime?.sendMessage) return Promise.resolve(null);
  return new Promise(resolve => {
    const timer = setTimeout(() => resolve(null), 1800);
    const finish = (v: string | null) => { clearTimeout(timer); resolve(v); };
    try {
      runtime.sendMessage(id, { type: 'dispatch.impact.version' }, reply => {
        // Reading lastError here consumes Chrome's missing-extension error.
        const version = (reply as { version?: unknown } | null)?.version;
        finish(!runtime.lastError && typeof version === 'string' && /^\d{1,5}(?:\.\d{1,5}){0,3}$/.test(version) ? version : null);
      });
    } catch { finish(null); }
  });
}
