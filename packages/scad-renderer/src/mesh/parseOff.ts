import type { MeshModel } from '../types';
import { MeshBuilder, type Rgba } from './MeshBuilder';

/** OpenSCAD's default face color (#f9d72c). */
export const DEFAULT_MESH_COLOR: Rgba = [0xf9 / 255, 0xd7 / 255, 0x2c / 255, 1];

export interface ParseOffOptions {
  /** Color of faces without a color when other faces have one. */
  defaultColor?: Rgba;
}

/**
 * Parses an OFF (Object File Format) mesh. Polygons are triangulated as fans.
 * Per-face colors (RGB or RGBA, as integers 0..255 or floats 0..1) become per-vertex colors.
 */
export function parseOff(text: string, options: ParseOffOptions = {}): MeshModel {
  const lines = text.split('\n');
  let lineIndex = 0;
  const nextTokens = (): string[] => {
    while (lineIndex < lines.length) {
      let line = lines[lineIndex++];
      const comment = line.indexOf('#');
      if (comment >= 0) line = line.slice(0, comment);
      line = line.trim();
      if (line) return line.split(/\s+/);
    }
    throw new Error('Invalid OFF data: unexpected end of file');
  };

  let tokens = nextTokens();
  if (tokens[0] !== 'OFF') throw new Error('Invalid OFF data: missing OFF header');
  tokens = tokens.length > 1 ? tokens.slice(1) : nextTokens();
  const vertexCount = Number(tokens[0]);
  const faceCount = Number(tokens[1]);
  if (!Number.isInteger(vertexCount) || !Number.isInteger(faceCount) || vertexCount < 0 || faceCount < 0) {
    throw new Error('Invalid OFF data: bad vertex or face count');
  }

  const vertices = new Float64Array(vertexCount * 3);
  for (let i = 0; i < vertexCount; i++) {
    const t = nextTokens();
    vertices[i * 3] = Number(t[0]);
    vertices[i * 3 + 1] = Number(t[1]);
    vertices[i * 3 + 2] = Number(t[2]);
  }

  const builder = new MeshBuilder(faceCount, options.defaultColor ?? DEFAULT_MESH_COLOR);
  for (let f = 0; f < faceCount; f++) {
    const t = nextTokens();
    const n = Number(t[0]);
    if (!Number.isInteger(n) || n < 3 || t.length < n + 1) {
      throw new Error(`Invalid OFF data: bad face ${f}`);
    }
    const color = parseColor(t, n + 1);
    const a = vertexOffset(t[1], vertexCount);
    for (let k = 2; k < n; k++) {
      const b = vertexOffset(t[k], vertexCount);
      const c = vertexOffset(t[k + 1], vertexCount);
      builder.addTriangle(
        vertices[a], vertices[a + 1], vertices[a + 2],
        vertices[b], vertices[b + 1], vertices[b + 2],
        vertices[c], vertices[c + 1], vertices[c + 2],
        color,
      );
    }
  }
  return builder.build();
}

function vertexOffset(token: string, vertexCount: number): number {
  const index = Number(token);
  if (!Number.isInteger(index) || index < 0 || index >= vertexCount) {
    throw new Error(`Invalid OFF data: vertex index ${token} out of range`);
  }
  return index * 3;
}

function parseColor(tokens: string[], start: number): Rgba | undefined {
  const count = tokens.length - start;
  if (count < 3) return undefined;
  const values = tokens.slice(start, start + 4).map(Number);
  const isInteger = tokens.slice(start, start + 4).every((token) => !token.includes('.'));
  const scale = isInteger ? 1 / 255 : 1;
  return [values[0] * scale, values[1] * scale, values[2] * scale, count >= 4 ? values[3] * scale : 1];
}
