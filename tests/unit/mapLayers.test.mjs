import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

test('Leaflet fica confinado abaixo do menu lateral', () => {
  const appStyles = read('src/styles/base.css');
  const mapStyles = read('src/styles/admin.css');
  const drawer = appStyles.match(/\.drawer-backdrop\s*\{([^}]+)\}/)?.[1] ?? '';
  const map = mapStyles.match(/\.leaflet-container-wrap\s*\{([^}]+)\}/)?.[1] ?? '';

  assert.match(drawer, /z-index:\s*1200/);
  assert.match(drawer, /isolation:\s*isolate/);
  assert.match(map, /position:\s*relative/);
  assert.match(map, /z-index:\s*0/);
  assert.match(map, /isolation:\s*isolate/);
});
