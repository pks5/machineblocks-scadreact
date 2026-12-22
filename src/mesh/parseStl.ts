import type { MeshModel } from '../types';
import { MeshBuilder } from './MeshBuilder';
import { DEFAULT_MESH_COLOR } from './parseOff';

/** Parses a binary or ASCII STL file. Normals are recomputed from the vertex winding. */
export function parseStl(data: ArrayBuffer | Uint8Array | string): MeshModel {
  if (typeof data === 'string') return parseAsciiStl(data);
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (isBinaryStl(bytes)) return parseBinaryStl(bytes);
  return parseAsciiStl(new TextDecoder().decode(bytes));
}

function isBinaryStl(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 84) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return 84 + view.getUint32(80, true) * 50 === bytes.byteLength;
}

function parseBinaryStl(bytes: Uint8Array): MeshModel {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint32(80, true);
  const builder = new MeshBuilder(count, DEFAULT_MESH_COLOR);
  for (let i = 0; i < count; i++) {
    const o = 84 + i * 50 + 12;
    const f = (k: number) => view.getFloat32(o + k * 4, true);
    builder.addTriangle(f(0), f(1), f(2), f(3), f(4), f(5), f(6), f(7), f(8));
  }
  return builder.build();
}

function parseAsciiStl(text: string): MeshModel {
  if (!/^\s*solid/.test(text)) throw new Error('Invalid STL data');
  const coordinates: number[] = [];
  const vertexPattern = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g;
  for (let match; (match = vertexPattern.exec(text)); ) {
    coordinates.push(Number(match[1]), Number(match[2]), Number(match[3]));
  }
  if (coordinates.length % 9 !== 0) throw new Error('Invalid STL data: incomplete facet');
  const builder = new MeshBuilder(coordinates.length / 9, DEFAULT_MESH_COLOR);
  for (let i = 0; i < coordinates.length; i += 9) {
    const c = coordinates;
    builder.addTriangle(c[i], c[i + 1], c[i + 2], c[i + 3], c[i + 4], c[i + 5], c[i + 6], c[i + 7], c[i + 8]);
  }
  return builder.build();
}
