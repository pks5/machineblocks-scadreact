// Downloads the official, unmodified OpenSCAD WebAssembly build for local development and tests.
// The files are GPL-licensed and are never committed or published with this package.
//
// Usage: node scripts/fetch-openscad.mjs [--from <directory containing openscad.js and openscad.wasm>]
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { unzipSync } from 'fflate';

const VERSION = '2025.03.25.wasm24456';
const ARCHIVE_URL = `https://files.openscad.org/playground/OpenSCAD-${VERSION}-WebAssembly-web.zip`;
const TARGET = resolve(import.meta.dirname, '../demo/public/openscad-runtime');
const FILES = ['openscad.js', 'openscad.wasm'];

const NOTICE = `OpenSCAD ${VERSION} (official WebAssembly build, unmodified)
Source archive: ${ARCHIVE_URL}

OpenSCAD is free software licensed under the GNU General Public License v2 or later,
with linking exceptions. The WebAssembly build links CGAL (GPL-3.0-or-later) and other
libraries (LGPL, Apache-2.0, MPL-2.0, BSL-1.0, BSD, MIT); the combined binary is distributed
under GPL-3.0. Corresponding source: https://github.com/openscad/openscad

These files are used for local development of @machineblocks/scad-react only. They are not
part of the @machineblocks/scad-react package.
`;

async function main() {
  const fromIndex = process.argv.indexOf('--from');
  const files = fromIndex > 0 ? await readLocal(process.argv[fromIndex + 1]) : await download();
  await mkdir(TARGET, { recursive: true });
  for (const name of FILES) await writeFile(join(TARGET, name), files[name]);
  await writeFile(join(TARGET, 'NOTICE.txt'), NOTICE);
  console.log(`OpenSCAD ${VERSION} written to ${TARGET}`);
}

async function download() {
  console.log(`Downloading ${ARCHIVE_URL}`);
  const response = await fetch(ARCHIVE_URL);
  if (!response.ok) throw new Error(`Download failed: HTTP ${response.status}`);
  const entries = unzipSync(new Uint8Array(await response.arrayBuffer()));
  const files = {};
  for (const name of FILES) {
    if (!entries[name]) throw new Error(`${name} missing in archive`);
    files[name] = entries[name];
  }
  return files;
}

async function readLocal(directory) {
  if (!directory) throw new Error('--from requires a directory');
  const files = {};
  for (const name of FILES) files[name] = await readFile(join(resolve(directory), name));
  return files;
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
