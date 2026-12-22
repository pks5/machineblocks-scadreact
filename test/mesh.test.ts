import { describe, expect, it } from 'vitest';
import { parseOff } from '../src/mesh/parseOff';
import { parseStl } from '../src/mesh/parseStl';

describe('parseOff', () => {
  it('triangulates polygons and computes flat normals', () => {
    const model = parseOff(`OFF
# a unit square in the XY plane
4 1 0
0 0 0
1 0 0
1 1 0
0 1 0
4 0 1 2 3
`);
    expect(model.positions).toHaveLength(18);
    expect(model.colors).toBeUndefined();
    expect(Array.from(model.normals!.slice(0, 3))).toEqual([0, 0, 1]);
  });

  it('reads integer and float face colors and fills uncolored faces', () => {
    const model = parseOff(`OFF 3 3 0
0 0 0
1 0 0
0 1 0
3 0 1 2 255 0 0 127
3 0 1 2 0 0.5 1
3 0 1 2
`, { defaultColor: [1, 1, 1, 1] });
    const c = Array.from(model.colors!);
    expect(c.slice(0, 4)).toEqual([1, 0, 0, expect.closeTo(127 / 255, 5)]);
    expect(c.slice(12, 16)).toEqual([0, 0.5, 1, 1]);
    expect(c.slice(24, 28)).toEqual([1, 1, 1, 1]);
  });

  it('rejects malformed data', () => {
    expect(() => parseOff('PLY')).toThrow(/OFF header/);
    expect(() => parseOff('OFF\n1 1 0\n0 0 0\n3 0 1 2')).toThrow(/out of range/);
  });
});

describe('parseStl', () => {
  it('parses ASCII STL', () => {
    const model = parseStl(`solid t
facet normal 0 0 1
outer loop
vertex 0 0 0
vertex 1 0 0
vertex 0 1 0
endloop
endfacet
endsolid t`);
    expect(Array.from(model.positions)).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  });

  it('parses binary STL', () => {
    const buffer = new ArrayBuffer(84 + 50);
    const view = new DataView(buffer);
    view.setUint32(80, 1, true);
    [0, 0, 0, 1, 0, 0, 0, 1, 0].forEach((value, i) => view.setFloat32(84 + 12 + i * 4, value, true));
    const model = parseStl(buffer);
    expect(Array.from(model.positions)).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    expect(Array.from(model.normals!.slice(0, 3))).toEqual([0, 0, 1]);
  });
});
