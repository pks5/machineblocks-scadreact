import type { MeshModel } from '../types';

export type Rgba = readonly [number, number, number, number];

/** Accumulates non-indexed triangles with flat normals and optional per-triangle colors. */
export class MeshBuilder {
  private positions: Float32Array;
  private normals: Float32Array;
  private colors: Float32Array | null = null;
  private count = 0;

  constructor(expectedTriangles: number, private readonly defaultColor: Rgba) {
    const capacity = Math.max(expectedTriangles, 16) * 9;
    this.positions = new Float32Array(capacity);
    this.normals = new Float32Array(capacity);
  }

  addTriangle(
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    color?: Rgba,
  ): void {
    this.ensureCapacity();
    const o = this.count * 9;
    const p = this.positions;
    p[o] = ax; p[o + 1] = ay; p[o + 2] = az;
    p[o + 3] = bx; p[o + 4] = by; p[o + 5] = bz;
    p[o + 6] = cx; p[o + 7] = cy; p[o + 8] = cz;

    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len > 0) { nx /= len; ny /= len; nz /= len; }
    const n = this.normals;
    n[o] = n[o + 3] = n[o + 6] = nx;
    n[o + 1] = n[o + 4] = n[o + 7] = ny;
    n[o + 2] = n[o + 5] = n[o + 8] = nz;

    if (color && !this.colors) this.colors = this.createColors();
    if (this.colors) this.writeColor(this.count, color ?? this.defaultColor);
    this.count++;
  }

  build(): MeshModel {
    const length = this.count * 9;
    return {
      positions: this.positions.slice(0, length),
      normals: this.normals.slice(0, length),
      colors: this.colors ? this.colors.slice(0, this.count * 12) : undefined,
    };
  }

  private createColors(): Float32Array {
    const colors = new Float32Array((this.positions.length / 9) * 12);
    for (let i = 0; i < this.count; i++) this.writeColorInto(colors, i, this.defaultColor);
    return colors;
  }

  private writeColor(triangle: number, color: Rgba): void {
    this.writeColorInto(this.colors!, triangle, color);
  }

  private writeColorInto(target: Float32Array, triangle: number, [r, g, b, a]: Rgba): void {
    const o = triangle * 12;
    for (let v = 0; v < 12; v += 4) {
      target[o + v] = r; target[o + v + 1] = g; target[o + v + 2] = b; target[o + v + 3] = a;
    }
  }

  private ensureCapacity(): void {
    if ((this.count + 1) * 9 <= this.positions.length) return;
    const grow = (array: Float32Array) => {
      const next = new Float32Array(array.length * 2);
      next.set(array);
      return next;
    };
    this.positions = grow(this.positions);
    this.normals = grow(this.normals);
    if (this.colors) this.colors = grow(this.colors);
  }
}
