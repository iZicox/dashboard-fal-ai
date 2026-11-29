import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createModelRegistry } from './model.registry.js';
import type { GenerationMode } from './model.types.js';
import { resolveParams } from './param-resolver.js';
import { estimateCost, formatUsd, type ImageDims } from './pricing.js';

const registry = createModelRegistry();

function estimate(
  modelId: string,
  mode: GenerationMode,
  params: Record<string, unknown> = {},
  extra: { prompt?: string; inputs?: ImageDims[]; outputs?: ImageDims[] } = {},
) {
  const { mode: definition } = registry.getMode(modelId, mode);
  const result = estimateCost(definition, {
    params: resolveParams(definition.params, params),
    prompt: extra.prompt ?? 'un gato',
    inputs: extra.inputs ?? [],
    outputs: extra.outputs,
  });
  assert.ok(result, `${modelId} ${mode} debería tener regla de precio`);
  return result;
}

const square = { width: 1024, height: 1024 };

describe('pricing', () => {
  it('todos los modos del catálogo tienen regla de precio', () => {
    for (const family of registry.toPublic()) {
      for (const model of family.models) {
        for (const mode of Object.keys(model.modes) as GenerationMode[]) {
          const result = estimate(model.id, mode, {}, { inputs: mode === 'image-to-image' ? [square] : [] });
          assert.ok(result.totalUsd > 0, `${model.id} ${mode}`);
        }
      }
    }
  });

  it('Nano Banana 2: precio por imagen con multiplicador de resolución y recargos', () => {
    assert.equal(estimate('nano-banana-2', 'text-to-image').totalUsd, 0.08);
    assert.equal(estimate('nano-banana-2', 'text-to-image', { resolution: '2K', num_images: 2 }).totalUsd, 0.24);
    assert.equal(estimate('nano-banana-2', 'text-to-image', { resolution: '0.5K' }).totalUsd, 0.06);
    const extras = estimate('nano-banana-2', 'text-to-image', { resolution: '4K', enable_web_search: true, thinking_level: 'high' });
    assert.equal(extras.totalUsd, 0.177); // 0,16 + 0,015 + 0,002
    assert.equal(extras.accuracy, 'approximate');
  });

  it('Nano Banana Pro: 4K cuesta el doble; 2K, lo mismo que 1K', () => {
    assert.equal(estimate('nano-banana-pro', 'text-to-image', { resolution: '2K' }).totalUsd, 0.15);
    assert.equal(estimate('nano-banana-pro', 'text-to-image', { resolution: '4K' }).totalUsd, 0.3);
    assert.equal(estimate('nano-banana', 'image-to-image', { num_images: 3 }, { inputs: [square] }).totalUsd, 0.1194);
  });

  it('Nano Banana 2.1: por tokens, con referencias contadas por cada imagen', () => {
    assert.equal(estimate('nano-banana-2.1', 'text-to-image').totalUsd, 0.04);
    // Página de fal: edición con dos referencias a 1K ≈ 0,044 US$
    assert.equal(estimate('nano-banana-2.1', 'image-to-image', {}, { inputs: [square, square] }).totalUsd, 0.044);
    assert.equal(estimate('nano-banana-2.1', 'image-to-image', { resolution: '4K', num_images: 2 }, { inputs: [square] }).totalUsd, 0.272);
  });

  it('GPT Image 2: tabla de calidad × tamaño', () => {
    // landscape_4_3 = 1024×768
    assert.equal(estimate('gpt-image-2', 'text-to-image', { quality: 'medium' }).totalUsd, 0.037);
    assert.equal(estimate('gpt-image-2', 'text-to-image', { quality: 'high', image_size: 'square_hd', num_images: 2 }).totalUsd, 0.422);
    // calidad automática = precio de alta
    assert.equal(estimate('gpt-image-2', 'text-to-image', { quality: 'auto', image_size: 'square_hd' }).totalUsd, 0.211);
    // edición con tamaño automático: usa el de la referencia; la tabla ya incluye 1 referencia
    assert.equal(estimate('gpt-image-2', 'image-to-image', { quality: 'low' }, { inputs: [{ width: 1920, height: 1080 }] }).totalUsd, 0.017);
    // dos referencias: la segunda suma la diferencia edición − texto en calidad baja (0,015 − 0,006)
    assert.equal(estimate('gpt-image-2', 'image-to-image', { quality: 'low', image_size: 'square_hd' }, { inputs: [square, square] }).totalUsd, 0.024);
  });

  it('GPT Image 1.5: precio por calidad y forma; las referencias cuentan por tokens', () => {
    assert.equal(estimate('gpt-image-1.5', 'text-to-image', { quality: 'medium', image_size: '1536x1024' }).totalUsd, 0.05);
    assert.equal(estimate('gpt-image-1.5', 'text-to-image', { quality: 'low' }).totalUsd, 0.009);
    // 0,133 + 1 referencia en fidelidad alta (3.050 tokens × 0,008 US$/1.000)
    assert.equal(estimate('gpt-image-1.5', 'image-to-image', { quality: 'high' }, { inputs: [square] }).totalUsd, 0.1574);
  });

  it('Z-Image Turbo: por megapíxel, con el tamaño real al terminar', () => {
    assert.equal(estimate('z-image-turbo', 'text-to-image', { image_size: 'square_hd' }).totalUsd, 0.005);
    assert.equal(estimate('z-image-turbo', 'text-to-image', { image_size: 'square_hd', enable_prompt_expansion: true }).totalUsd, 0.0075);
    const auto = estimate('z-image-turbo', 'image-to-image', {}, { inputs: [{ width: 2048, height: 1024 }] });
    assert.equal(auto.totalUsd, 0.01);
    assert.equal(auto.accuracy, 'approximate');
    const done = estimate('z-image-turbo', 'image-to-image', { num_images: 3 }, { inputs: [square], outputs: [square, square] });
    assert.equal(done.images, 2);
    assert.equal(done.totalUsd, 0.01);
    assert.equal(done.accuracy, 'exact');
  });

  it('formatea importes pequeños con más decimales', () => {
    assert.equal(formatUsd(0.0398).replace(/\s/g, ' '), '0,0398 US$');
    assert.equal(formatUsd(0.15).replace(/\s/g, ' '), '0,15 US$');
    assert.equal(formatUsd(12.5).replace(/\s/g, ' '), '12,50 US$');
  });
});
