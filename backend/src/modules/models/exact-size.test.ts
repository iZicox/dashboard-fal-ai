import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { EXACT_4_5, exactOutputSize } from './exact-size.js';
import { createModelRegistry } from './model.registry.js';
import { buildModelInput, resolveParams } from './param-resolver.js';
import { estimateCost } from './pricing.js';

const registry = createModelRegistry();
const input = (modelId: string, params: Record<string, unknown>) => {
  const { mode } = registry.getMode(modelId, 'text-to-image');
  return buildModelInput(mode, { prompt: 'x', params: resolveParams(mode.params, params), imageUrls: [] });
};

describe('4:5 de 1080×1350', () => {
  it('pide a fal un tamaño 4:5 válido y marca el ajuste final', () => {
    assert.deepEqual(input('gpt-image-2.6-flare', { image_size: EXACT_4_5 }).image_size, { width: 1088, height: 1360 });
    assert.equal(input('nano-banana-2.1', { aspect_ratio: EXACT_4_5 }).aspect_ratio, '4:5');
    assert.deepEqual(exactOutputSize({ image_size: EXACT_4_5 }), { width: 1080, height: 1350 });
    assert.equal(exactOutputSize({ aspect_ratio: '4:5' }), null);
  });
});

describe('GPT Image 2.6', () => {
  it('ofrece los dos modos con sus endpoints y estima el coste', () => {
    for (const variant of ['flare', 'sunburst']) {
      const id = `gpt-image-2.6-${variant}`;
      assert.equal(registry.getMode(id, 'text-to-image').mode.endpointId, `openai/gpt-image-2.6/${variant}/text-to-image`);
      assert.equal(registry.getMode(id, 'image-to-image').mode.endpointId, `openai/gpt-image-2.6/${variant}/edit`);
    }
    const { mode } = registry.getMode('gpt-image-2.6-flare', 'text-to-image');
    const params = resolveParams(mode.params, { image_size: 'square_hd' });
    assert.equal(estimateCost(mode, { params, prompt: 'x', inputs: [] })?.totalUsd, 0.05268);
  });
});
