import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';

let server;
let navigation;

after(async () => {
  await server?.close();
});

async function loadNavigation() {
  if (!server) {
    server = await createServer({
      configFile: false,
      root: process.cwd(),
      appType: 'custom',
      logLevel: 'silent',
      server: { middlewareMode: true },
    });
  }
  navigation ??= await server.ssrLoadModule('/src/features/editor/opentempl/navigation.ts');
  return navigation;
}

test('OpenTempl routes stay inside Rekaluna /editor and round-trip design IDs', async () => {
  const { toRekalunaEditorUrl, fromRekalunaEditorUrl } = await loadNavigation();

  assert.equal(toRekalunaEditorUrl('/'), '/editor');
  assert.equal(toRekalunaEditorUrl('/d/design-123'), '/editor/design-123');
  assert.equal(fromRekalunaEditorUrl('/editor'), '/');
  assert.equal(fromRekalunaEditorUrl('/editor/design-123'), '/d/design-123');
  assert.equal(toRekalunaEditorUrl('/start'), '/editor/start');
  assert.equal(fromRekalunaEditorUrl('/editor/start'), '/start');
  assert.equal(toRekalunaEditorUrl('/templates'), '/editor/templates');
  assert.equal(fromRekalunaEditorUrl('/editor/templates'), '/templates');
});

test('format, template and presenter routes preserve query strings', async () => {
  const { toRekalunaEditorUrl, fromRekalunaEditorUrl } = await loadNavigation();

  assert.equal(toRekalunaEditorUrl('/new?format=a4'), '/editor/new?format=a4');
  assert.equal(fromRekalunaEditorUrl('/editor/new', '?format=a4'), '/new?format=a4');
  assert.equal(toRekalunaEditorUrl('/new?template=poster-1'), '/editor/new?template=poster-1');
  assert.equal(fromRekalunaEditorUrl('/editor/presenter/design-123', '?page=2'), '/presenter/design-123?page=2');
});

test('Quick Print image handoff is local, queued once, and staged for the created design', async () => {
  const transfer = await server.ssrLoadModule('/src/features/editor/io/transfer.ts');
  transfer.queueEditorTransfer([
    { src: 'data:image/png;base64,AA==', name: 'local.png' },
    { src: 'https://example.invalid/photo.jpg', name: 'remote.jpg' },
    { src: 'data:image/jpeg;base64,AA==', name: '' },
  ]);

  const queued = transfer.takeEditorTransfer();
  assert.deepEqual(queued, [{ src: 'data:image/png;base64,AA==', name: 'local.png' }]);
  assert.deepEqual(transfer.takeEditorTransfer(), []);

  transfer.stageEditorTransfer('design-123', queued);
  assert.deepEqual(transfer.takeEditorTransferForDesign('design-123'), queued);
  assert.deepEqual(transfer.takeEditorTransferForDesign('design-123'), []);
});
