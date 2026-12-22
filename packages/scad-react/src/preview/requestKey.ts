import type { RenderRequest } from '@machineblocks/scad-renderer';

const binaryIds = new WeakMap<Uint8Array, number>();
let nextBinaryId = 1;

/**
 * A string that changes exactly when the request's content changes, so hosts may pass
 * freshly created arrays and objects on every React render. Binary file contents are
 * compared by identity.
 */
export function requestKey(request: RenderRequest): string {
  return JSON.stringify([
    request.source,
    request.mainPath ?? null,
    (request.files ?? []).map((file) => [file.path, typeof file.content === 'string' ? file.content : binaryId(file.content)]),
    request.presetFile ?? null,
    request.presetName ?? null,
    request.defines ?? null,
    request.preview ?? false,
  ]);
}

function binaryId(content: Uint8Array): number {
  let id = binaryIds.get(content);
  if (id === undefined) {
    id = nextBinaryId++;
    binaryIds.set(content, id);
  }
  return id;
}
