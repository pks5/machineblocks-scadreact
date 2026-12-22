export interface OpenScadRuntime {
  script: string;
  wasmModule: WebAssembly.Module;
}

const scripts = new Map<string, Promise<string>>();
const modules = new Map<string, Promise<WebAssembly.Module>>();

/**
 * Fetches the OpenSCAD loader and compiles the WebAssembly binary on the main thread.
 * Results are cached per URL and shared by all renderer instances; failures are not cached.
 */
export async function loadOpenScadRuntime(scriptUrl: string | URL, wasmUrl: string | URL): Promise<OpenScadRuntime> {
  const [script, wasmModule] = await Promise.all([
    cached(scripts, resolveUrl(scriptUrl), fetchText),
    cached(modules, resolveUrl(wasmUrl), compileWasm),
  ]);
  return { script, wasmModule };
}

function cached<T>(cache: Map<string, Promise<T>>, url: string, load: (url: string) => Promise<T>): Promise<T> {
  let entry = cache.get(url);
  if (!entry) {
    entry = load(url);
    cache.set(url, entry);
    entry.catch(() => cache.delete(url));
  }
  return entry;
}

function resolveUrl(url: string | URL): string {
  return new URL(url, globalThis.document?.baseURI ?? globalThis.location?.href).href;
}

async function fetchOk(url: string): Promise<Response> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Failed to load ${url}: HTTP ${response.status}`);
  return response;
}

async function fetchText(url: string): Promise<string> {
  return (await fetchOk(url)).text();
}

async function compileWasm(url: string): Promise<WebAssembly.Module> {
  const response = await fetchOk(url);
  if (typeof WebAssembly.compileStreaming === 'function' && response.headers.get('Content-Type')?.startsWith('application/wasm')) {
    return WebAssembly.compileStreaming(response);
  }
  return WebAssembly.compile(await response.arrayBuffer());
}
