import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPhotoFormData } from '../src/utils/media.ts';

test('browser captures and selected photos are sent as binary multipart files', async () => {
  const original = new Blob(['photo'], { type: 'image/png' });
  const blobUri = URL.createObjectURL(original);
  try {
    for (const uri of [blobUri, 'data:image/png;base64,cGhvdG8=']) {
      const form = await buildPhotoFormData(uri, 'photo.jpg', true);
      const file = form.get('file');
      assert.ok(file instanceof File);
      assert.equal(file.type, 'image/png');
      assert.equal(await file.text(), 'photo');
    }
  } finally {
    URL.revokeObjectURL(blobUri);
  }
});
