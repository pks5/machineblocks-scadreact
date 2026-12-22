import { useState, type ComponentType } from 'react';
import {
  AdditionalFiles,
  InvalidSource,
  LiveEditing,
  MultipleInstances,
  Presets,
  SimpleModel,
  StandaloneViewer,
  StressTest,
} from './examples';

const examples: [string, ComponentType][] = [
  ['Simple model', SimpleModel],
  ['Live editing', LiveEditing],
  ['Presets', Presets],
  ['Additional files', AdditionalFiles],
  ['Invalid source', InvalidSource],
  ['Multiple instances', MultipleInstances],
  ['ModelViewer only', StandaloneViewer],
  ['Stress test', StressTest],
];

export function App() {
  const [index, setIndex] = useState(() => Math.max(0, examples.findIndex(([name]) => slug(name) === location.hash.slice(1))));
  const [, Example] = examples[index];
  return (
    <main>
      <nav>
        <strong>scad-react</strong>
        {examples.map(([name], i) => (
          <a key={name} href={`#${slug(name)}`} className={i === index ? 'active' : ''} onClick={() => setIndex(i)}>
            {name}
          </a>
        ))}
      </nav>
      <section>
        <Example />
      </section>
    </main>
  );
}

function slug(name: string) {
  return name.toLowerCase().replace(/\s+/g, '-');
}
