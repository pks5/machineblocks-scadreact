import type { LogEntry, ScadFile } from '@machineblocks/scad-renderer';
import type { Invocation } from '@machineblocks/scad-renderer/cli';

/** The parts of the Emscripten module interface this library uses. */
interface OpenScadInstance {
  FS: {
    mkdirTree(path: string): void;
    writeFile(path: string, data: string | Uint8Array): void;
    readFile(path: string, options: { encoding: 'utf8' }): string;
    analyzePath(path: string): { exists: boolean };
    chdir(path: string): void;
  };
  callMain(args: string[]): number;
}

export type OpenScadFactory = (moduleOptions: Record<string, unknown>) => Promise<OpenScadInstance>;

export interface RunOutcome {
  exitCode: number | null;
  log: LogEntry[];
  /** Content of the output file, if OpenSCAD produced one. */
  output: string | null;
  /** Set when the runtime itself failed (as opposed to OpenSCAD reporting an error). */
  failure?: string;
}

const IGNORED_LINES = /^Could not initialize localization/;

/**
 * Runs OpenSCAD once, the way a command-line invocation would: fresh filesystem,
 * input files, arguments in; output file, console lines and exit code out.
 */
export async function runOpenScad(
  factory: OpenScadFactory,
  wasmModule: WebAssembly.Module,
  baseFiles: readonly ScadFile[],
  invocation: Invocation,
): Promise<RunOutcome> {
  const log: LogEntry[] = [];
  const capture = (stream: LogEntry['stream']) => (text: string) => {
    if (!IGNORED_LINES.test(text)) log.push({ stream, text });
  };

  let instance: OpenScadInstance;
  try {
    instance = await factory({
      noInitialRun: true,
      print: capture('stdout'),
      printErr: capture('stderr'),
      locateFile: (path: string) => path,
      instantiateWasm(
        imports: WebAssembly.Imports,
        receive: (instance: WebAssembly.Instance, module: WebAssembly.Module) => void,
      ) {
        WebAssembly.instantiate(wasmModule, imports).then((wasmInstance) => receive(wasmInstance, wasmModule));
        return {};
      },
    });
  } catch (error) {
    return { exitCode: null, log, output: null, failure: `Failed to start OpenSCAD: ${describe(error)}` };
  }

  try {
    for (const file of [...baseFiles, ...invocation.files]) writeFile(instance, file);
    instance.FS.mkdirTree(parentDirectory(invocation.outputPath));
    instance.FS.chdir('/');
  } catch (error) {
    return { exitCode: null, log, output: null, failure: `Failed to write input files: ${describe(error)}` };
  }

  let exitCode: number;
  try {
    exitCode = instance.callMain(invocation.args);
  } catch (error) {
    return { exitCode: null, log, output: null, failure: `OpenSCAD terminated abnormally: ${describe(error)}` };
  }

  const output = exitCode === 0 && instance.FS.analyzePath(invocation.outputPath).exists
    ? instance.FS.readFile(invocation.outputPath, { encoding: 'utf8' })
    : null;
  return { exitCode, log, output };
}

function writeFile(instance: OpenScadInstance, file: ScadFile): void {
  const directory = parentDirectory(file.path);
  if (directory) instance.FS.mkdirTree(directory);
  instance.FS.writeFile(file.path, file.content);
}

function parentDirectory(path: string): string {
  return path.slice(0, path.lastIndexOf('/'));
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
