import { forwardRef, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  toScadRenderError,
  type MeshModel,
  type RenderRequest,
  type RenderResult,
  type ScadRenderError,
  type ScadRenderer,
} from '@machineblocks/scad-renderer';
import { ModelViewer, type ModelViewerHandle, type ModelViewerProps } from '../viewer/ModelViewer';
import { RenderScheduler } from './RenderScheduler';
import { requestKey } from './requestKey';

export type ScadPreviewStatus = 'idle' | 'rendering' | 'success' | 'error';

export interface ScadPreviewProps extends RenderRequest {
  /**
   * The engine to use. An instance stays owned by the caller; a factory is called once per
   * mounted component and the resulting renderer is disposed on unmount.
   */
  renderer: ScadRenderer | (() => ScadRenderer);
  /** Delay between the last input change and the start of a render. Default: 300. */
  debounceMs?: number;
  viewerProps?: Omit<ModelViewerProps, 'model' | 'children' | 'className' | 'style'>;
  className?: string;
  style?: CSSProperties;
  /** Rendered on top of the view, e.g. host-provided status indicators. */
  children?: ReactNode;
  onRenderStart?(request: RenderRequest): void;
  onRenderComplete?(result: RenderResult): void;
  onError?(error: ScadRenderError): void;
  onStatusChange?(status: ScadPreviewStatus): void;
}

export const ScadPreview = forwardRef<ModelViewerHandle, ScadPreviewProps>(function ScadPreview(props, ref) {
  const { renderer, debounceMs = 300, viewerProps, className, style, children } = props;
  const request: RenderRequest = {
    source: props.source,
    mainPath: props.mainPath,
    files: props.files,
    presetFile: props.presetFile,
    presetName: props.presetName,
    defines: props.defines,
    preview: props.preview,
  };
  const key = requestKey(request);

  const [model, setModel] = useState<MeshModel | null>(null);
  const [status, setStatus] = useState<ScadPreviewStatus>('idle');
  const activeRenderer = useRendererLifecycle(renderer);

  const latest = useRef({ request, props, debounceMs });
  latest.current = { request, props, debounceMs };
  const scheduler = useRef<RenderScheduler | null>(null);
  const hasSubmitted = useRef(false);

  useEffect(() => {
    if (!activeRenderer) return;
    const created = new RenderScheduler(activeRenderer, {
      onStart(started) {
        setStatus('rendering');
        latest.current.props.onRenderStart?.(started);
      },
      onResult(result) {
        setModel(result.model);
        setStatus('success');
        latest.current.props.onRenderComplete?.(result);
      },
      onError(error) {
        setStatus('error');
        latest.current.props.onError?.(toScadRenderError(error));
      },
    });
    scheduler.current = created;
    return () => {
      created.dispose();
      scheduler.current = null;
      hasSubmitted.current = false;
    };
  }, [activeRenderer]);

  useEffect(() => {
    const current = scheduler.current;
    if (!current) return;
    const { request: submitted, debounceMs: delay } = latest.current;
    if (submitted.source.trim() === '') {
      current.clear();
      setModel(null);
      setStatus('idle');
      return;
    }
    const timer = setTimeout(() => {
      hasSubmitted.current = true;
      current.submit(submitted);
    }, hasSubmitted.current ? delay : 0);
    return () => clearTimeout(timer);
  }, [activeRenderer, key]);

  useEffect(() => {
    latest.current.props.onStatusChange?.(status);
  }, [status]);

  return (
    <ModelViewer ref={ref} {...viewerProps} model={model} className={className} style={style}>
      {children}
    </ModelViewer>
  );
});

function useRendererLifecycle(renderer: ScadRenderer | (() => ScadRenderer)): ScadRenderer | null {
  const isFactory = typeof renderer === 'function';
  const factory = useRef(isFactory ? renderer : null);
  const [owned, setOwned] = useState<ScadRenderer | null>(null);

  useEffect(() => {
    if (!isFactory) return;
    const created = factory.current!();
    setOwned(created);
    return () => {
      created.dispose();
      setOwned(null);
    };
  }, [isFactory]);

  return isFactory ? owned : renderer;
}
