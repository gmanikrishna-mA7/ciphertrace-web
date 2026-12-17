import { expect, it } from 'vitest';
import { createApiClient } from './client';

it.each([['PDF_MARK_SPACE', 'each third'], ['PDF_UNSUPPORTED', 'unsigned'], ['OTHER', 'Check the request']])(
  'shows safe owner guidance for %s', async (code, text) => {
    const request = createApiClient(() => ({}), async () =>
      Response.json({error:{code, message:'private diagnostic'}}, {status:422}));
    await expect(request('/documents', {method:'POST'})).rejects.toThrow(text);
    await expect(request('/sessions', {method:'POST'})).rejects.toThrow('Check the request');
  });
