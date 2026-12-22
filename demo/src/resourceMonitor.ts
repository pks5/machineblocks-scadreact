// Demo-only instrumentation: counts live workers and WebGL contexts to verify cleanup.
export const resources = { workersCreated: 0, workersLive: 0, contextsCreated: 0, contextsLive: 0 };
(window as unknown as { scadReactResources: typeof resources }).scadReactResources = resources;

const NativeWorker = window.Worker;
window.Worker = class extends NativeWorker {
  private alive = true;
  constructor(url: string | URL, options?: WorkerOptions) {
    super(url, options);
    resources.workersCreated++;
    resources.workersLive++;
  }
  terminate(): void {
    if (this.alive) {
      this.alive = false;
      resources.workersLive--;
    }
    super.terminate();
  }
};

const getContext = HTMLCanvasElement.prototype.getContext;
const tracked = new WeakSet<object>();
HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...args: unknown[]) {
  const context = (getContext as (...a: unknown[]) => RenderingContext | null).call(this, type, ...args);
  if (context && type.startsWith('webgl') && !tracked.has(context)) {
    tracked.add(context);
    resources.contextsCreated++;
    resources.contextsLive++;
    this.addEventListener('webglcontextlost', () => resources.contextsLive--, { once: true });
  }
  return context;
} as typeof HTMLCanvasElement.prototype.getContext;
