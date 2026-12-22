import { useEffect, useMemo, useState } from 'react';
import { ModelViewer, parseStl, type MeshModel } from '@machineblocks/scad-react';
import { PreviewPanel } from './PreviewPanel';
import { resources } from './resourceMonitor';

export function SimpleModel() {
  return (
    <PreviewPanel
      source={`difference() {
  color("steelblue") cube(20, center = true);
  color("orange") sphere(13, $fn = 64);
}`}
    />
  );
}

export function LiveEditing() {
  const [source, setSource] = useState(`radius = 8;
height = 30;
twist = 120;
linear_extrude(height, twist = twist, slices = 60)
  square(radius * 2, center = true);`);
  return (
    <div className="split">
      <textarea value={source} onChange={(e) => setSource(e.target.value)} spellCheck={false} />
      <PreviewPanel source={source} />
    </div>
  );
}

// The preset file lives in a different "directory" and has a different name than the source.
const brickSource = `// Simplified brick
studsX = 2; // [1:8]
studsY = 4; // [1:8]
height = 9.6;
pitch = 8;
color("crimson") {
  cube([studsX * pitch - 0.2, studsY * pitch - 0.2, height]);
  for (x = [0:studsX - 1], y = [0:studsY - 1])
    translate([(x + 0.5) * pitch, (y + 0.5) * pitch, height]) cylinder(d = 4.8, h = 1.7, $fn = 32);
}`;

const presetJson = JSON.stringify({
  fileFormatVersion: '1',
  parameterSets: {
    Brick1x1: { studsX: '1', studsY: '1' },
    Brick2x4: { studsX: '2', studsY: '4' },
    Plate4x6: { studsX: '4', studsY: '6', height: '3.2' },
  },
}, null, 2);

export function Presets() {
  const names = Object.keys(JSON.parse(presetJson).parameterSets);
  const [presetName, setPresetName] = useState(names[1]);
  return (
    <div className="split">
      <div className="controls">
        <label>
          Parameter set{' '}
          <select value={presetName} onChange={(e) => setPresetName(e.target.value)}>
            {[...names, 'DoesNotExist'].map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <pre>{presetJson}</pre>
      </div>
      <PreviewPanel source={brickSource} mainPath="/models/brick.scad" presetFile={presetJson} presetName={presetName} />
    </div>
  );
}

export function AdditionalFiles() {
  const files = [
    { path: '/project/lib/shapes.scad', content: 'module rounded_box(size, r) {\n  minkowski() { cube([size.x - 2*r, size.y - 2*r, size.z / 2]); sphere(r, $fn = 24); }\n}' },
    { path: '/shared/dimensions.scad', content: 'BOX = [30, 20, 12];\nRADIUS = 3;' },
  ];
  const source = 'use <lib/shapes.scad>\ninclude <../shared/dimensions.scad>\n\nrounded_box(BOX, RADIUS);';
  return (
    <div className="split">
      <div className="controls">
        {files.map((f) => <div key={f.path}><b>{f.path}</b><pre>{f.content}</pre></div>)}
        <b>/project/main.scad</b><pre>{source}</pre>
      </div>
      <PreviewPanel source={source} mainPath="/project/main.scad" files={files} />
    </div>
  );
}

export function InvalidSource() {
  const [source, setSource] = useState('cube(10);\nsphere(5;\n');
  return (
    <div className="split">
      <textarea value={source} onChange={(e) => setSource(e.target.value)} spellCheck={false} />
      <PreviewPanel source={source} />
    </div>
  );
}

export function MultipleInstances() {
  const shapes = ['cube(10);', 'sphere(8, $fn = 48);', 'cylinder(h = 12, r1 = 6, r2 = 0, $fn = 48);', 'rotate_extrude($fn = 64) translate([8, 0]) circle(3, $fn = 32);'];
  return (
    <div className="grid">
      {shapes.map((source) => <PreviewPanel key={source} source={source} height={240} />)}
    </div>
  );
}

const asciiStl = `solid tetrahedron
facet normal 0 0 0
outer loop
vertex 0 0 0
vertex 10 0 0
vertex 0 10 0
endloop
endfacet
facet normal 0 0 0
outer loop
vertex 0 0 0
vertex 0 0 10
vertex 10 0 0
endloop
endfacet
facet normal 0 0 0
outer loop
vertex 0 0 0
vertex 0 10 0
vertex 0 0 10
endloop
endfacet
facet normal 0 0 0
outer loop
vertex 10 0 0
vertex 0 0 10
vertex 0 10 0
endloop
endfacet
endsolid tetrahedron`;

function wavySurface(phase: number): MeshModel {
  const n = 40, size = 20;
  const z = (i: number, j: number) => Math.sin(i / 4 + phase) * Math.cos(j / 5) * 2;
  const positions: number[] = [];
  const colors: number[] = [];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const p = (a: number, b: number) => [(a / n) * size, (b / n) * size, z(a, b)];
      const quad = [p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j), p(i + 1, j + 1), p(i, j + 1)];
      for (const v of quad) {
        positions.push(...v);
        colors.push(0.3 + v[2] / 6, 0.5, 0.9 - v[2] / 6, 1);
      }
    }
  }
  return { positions: new Float32Array(positions), colors: new Float32Array(colors) };
}

export function StandaloneViewer() {
  const stl = useMemo(() => parseStl(asciiStl), []);
  const [phase, setPhase] = useState(0);
  const surface = useMemo(() => wavySurface(phase), [phase]);
  return (
    <div className="grid">
      <div className="panel"><div className="viewport" style={{ height: 300 }}><ModelViewer model={stl} color="#6cc644" /></div><div className="statusbar">ASCII STL via parseStl</div></div>
      <div className="panel">
        <div className="viewport" style={{ height: 300 }}><ModelViewer model={surface} background="#f4f4f4" /></div>
        <div className="statusbar">
          Generated mesh with vertex colors
          <input type="range" min={0} max={6.28} step={0.05} value={phase} onChange={(e) => setPhase(Number(e.target.value))} />
        </div>
      </div>
    </div>
  );
}

export function StressTest() {
  const [running, setRunning] = useState(false);
  const [iteration, setIteration] = useState(0);
  const [snapshot, setSnapshot] = useState({ ...resources });
  const [completed, setCompleted] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setSnapshot({ ...resources }), 250);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setIteration((i) => i + 1), 120);
    return () => clearInterval(timer);
  }, [running]);

  return (
    <div className="split">
      <div className="controls">
        <p>Changes the source every 120 ms with a 0 ms debounce. Changes made during a render are coalesced: the running render finishes, then only the newest source is rendered. Results never go back in time.</p>
        <button onClick={() => setRunning((r) => !r)}>{running ? 'Stop' : 'Start'}</button>
        <table>
          <tbody>
            <tr><td>Source revisions</td><td>{iteration}</td></tr>
            <tr><td>Renders completed</td><td>{completed}</td></tr>
            <tr><td>Workers created / live</td><td>{snapshot.workersCreated} / {snapshot.workersLive}</td></tr>
            <tr><td>WebGL contexts created / live</td><td>{snapshot.contextsCreated} / {snapshot.contextsLive}</td></tr>
          </tbody>
        </table>
      </div>
      <PreviewPanel
        source={`rotate([0, 0, ${(iteration * 7) % 360}]) cube([${10 + (iteration % 10)}, 6, 4]);\nsphere(${3 + (iteration % 5)}, $fn = 96);`}
        debounceMs={0}
        onRenderComplete={() => setCompleted((c) => c + 1)}
      />
    </div>
  );
}
