#!/usr/bin/env bash
# Publish all @machineblocks/scad-* workspace packages to npm in dependency order.
# Prerequisites: npm login, versions already bumped.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

PACKAGES=(
  "@machineblocks/scad-renderer"
  "@machineblocks/scad-react"
  "@machineblocks/scad-renderer-wasm"
)

echo "Building all packages..."
npm run build

for pkg in "${PACKAGES[@]}"; do
  echo "Publishing ${pkg}..."
  npm publish -w "$pkg" --access public
done

echo "Done. Published ${#PACKAGES[@]} packages."
