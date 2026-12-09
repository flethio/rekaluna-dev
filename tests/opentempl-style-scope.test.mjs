import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import postcss from 'postcss';

const styleFiles = [
  'src/features/editor/opentempl/styles/app.css',
  'src/features/editor/opentempl/styles/night.css',
  'src/features/editor/opentempl/home/home.css',
  'src/features/editor/opentempl/start/start.css',
];

function isInsideKeyframes(rule) {
  for (let parent = rule.parent; parent; parent = parent.parent) {
    if (parent.type === 'atrule' && /keyframes/i.test(parent.name)) return true;
  }
  return false;
}

function isEditorScoped(selector) {
  return /^\.editor-app-frame(?:\s|[.#:[>+~]|$)/.test(selector) ||
    /^html\[data-theme=['"](?:dark|light)['"]\]\s+\.editor-app-frame(?:\s|[.#:[>+~]|$)/.test(selector);
}

test('OpenTempl route styles stay inside the editor shell, including portalled popovers', () => {
  for (const file of styleFiles) {
    const root = postcss.parse(fs.readFileSync(file, 'utf8'), { from: file });
    root.walkRules((rule) => {
      if (isInsideKeyframes(rule)) return;
      for (const selector of rule.selectors) {
        assert.ok(isEditorScoped(selector), `${file} has an unscoped selector: ${selector}`);
      }
    });
    root.walkAtRules(/^keyframes$/i, (rule) => {
      assert.ok(rule.params.startsWith('opentempl-'), `${file} has a non-namespaced keyframe: ${rule.params}`);
    });
  }

  const popover = fs.readFileSync('src/features/editor/opentempl/ui/Popover.tsx', 'utf8');
  assert.match(popover, /querySelector<HTMLElement>\('\.editor-app-frame'\)/);
});
