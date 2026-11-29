import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ValidationError } from '../../core/errors.js';
import { createModelRegistry } from './model.registry.js';
import { buildModelInput, resolveParams } from './param-resolver.js';

const registry = createModelRegistry();

describe('param-resolver', () => {
  it('aplica los valores por defecto del modelo', () => {
    const { mode } = registry.getMode('nano-banana-2.1', 'text-to-image');
    const params = resolveParams(mode.params, {});
    assert.equal(params.aspect_ratio, 'auto');
    assert.equal(params.resolution, '1K');
    assert.equal(params.num_images, 1);
    assert.equal('seed' in params, false);
  });

  it('convierte tipos y rechaza valores fuera de rango u opciones', () => {
    const { mode } = registry.getMode('z-image-turbo', 'image-to-image');
    assert.equal(resolveParams(mode.params, { strength: '0.3', num_images: '2' }).strength, 0.3);
    assert.throws(() => resolveParams(mode.params, { strength: 2 }), ValidationError);
    assert.throws(() => resolveParams(mode.params, { image_size: 'gigante' }), ValidationError);
  });

  it('descarta parámetros cuya condición no se cumple', () => {
    const { mode } = registry.getMode('gpt-image-2', 'text-to-image');
    assert.equal('output_compression' in resolveParams(mode.params, { output_format: 'png', output_compression: 50 }), false);
    assert.equal(resolveParams(mode.params, { output_format: 'jpeg', output_compression: 50 }).output_compression, 50);
  });

  it('envía una sola URL a los modelos con image_url y una lista al resto', () => {
    const z = registry.getMode('z-image-turbo', 'image-to-image').mode;
    const g = registry.getMode('gpt-image-2', 'image-to-image').mode;
    const ctx = { prompt: 'p', params: {}, imageUrls: ['https://a', 'https://b'] };
    assert.equal(buildModelInput(z, ctx).image_url, 'https://a');
    assert.deepEqual(buildModelInput(g, ctx).image_urls, ['https://a', 'https://b']);
  });

  it('todas las definiciones tienen endpoints y modos válidos', () => {
    for (const family of registry.toPublic()) {
      for (const model of family.models) {
        assert.ok(model.modes['text-to-image']?.endpointId, `${model.id} sin text-to-image`);
        assert.ok(model.modes['image-to-image']?.imageInput, `${model.id} sin image-to-image`);
      }
    }
  });
});
