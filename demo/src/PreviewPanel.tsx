import { useRef, useState } from 'react';
import {
  ScadPreview,
  type Diagnostic,
  type ModelViewerHandle,
  type ScadPreviewProps,
  type ScadPreviewStatus,
} from '@machineblocks/scad-react';
import { createRenderer } from './renderer';

type Props = Omit<ScadPreviewProps, 'renderer'> & { height?: number };

/** Demo host UI around ScadPreview: status, timing and diagnostics. */
export function PreviewPanel({ height = 360, onRenderComplete, ...props }: Props) {
  const viewer = useRef<ModelViewerHandle>(null);
  const [status, setStatus] = useState<ScadPreviewStatus>('idle');
  const [info, setInfo] = useState('');
  const [diagnostics, setDiagnostics] = useState<Diagnostic[]>([]);

  return (
    <div className="panel">
      <div className="viewport" style={{ height }}>
        <ScadPreview
          ref={viewer}
          renderer={createRenderer}
          viewerProps={{ background: '#20242c' }}
          onStatusChange={setStatus}
          onRenderComplete={(result) => {
            setInfo(`${(result.model.positions.length / 9).toLocaleString()} triangles in ${Math.round(result.elapsedMs)} ms`);
            setDiagnostics(result.diagnostics);
            onRenderComplete?.(result);
          }}
          onError={(error) => {
            setInfo(error.message);
            setDiagnostics(error.diagnostics);
          }}
          {...props}
        >
          <span className={`badge ${status}`}>{status}</span>
        </ScadPreview>
      </div>
      <div className="statusbar">
        <span>{info}</span>
        <button onClick={() => viewer.current?.resetCamera()}>Reset camera</button>
      </div>
      {diagnostics.length > 0 && (
        <ul className="diagnostics">
          {diagnostics.map((d, i) => (
            <li key={i} className={d.severity}>
              {d.severity}: {d.file ? `${d.file}:${d.line} ` : ''}{d.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
