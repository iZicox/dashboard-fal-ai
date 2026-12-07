import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createModelRegistry } from '../../../modules/models/model.registry.js';
import { resolveParams } from '../../../modules/models/param-resolver.js';
import { extractVariableKeys, renderPrompt } from '../../../modules/templates/prompt-renderer.js';
import { socialAdTemplates } from './social-ad-templates.js';

const registry = createModelRegistry();

describe('plantillas de anuncios para redes sociales', () => {
  it('tienen ids únicos', () => {
    const ids = socialAdTemplates.flatMap((t) => [t.id, ...t.images.map((image) => image.id)]);
    assert.equal(new Set(ids).size, ids.length);
  });

  for (const template of socialAdTemplates) {
    describe(template.name, () => {
      it('usa un modelo y modo existentes con parámetros válidos', () => {
        const { mode } = registry.getMode(template.modelId, template.mode);
        const resolved = resolveParams(mode.params, template.params);
        for (const [key, value] of Object.entries(template.params)) assert.equal(resolved[key], value, key);
        assert.ok(template.images.length <= (mode.imageInput?.max ?? 0), 'demasiadas imágenes para el modelo');
      });

      it('define exactamente las variables que usa el prompt', () => {
        const used = extractVariableKeys(template.prompt).sort();
        const defined = template.variables.map((variable) => variable.key).sort();
        assert.deepEqual(defined, used);
      });

      it('se rellena sin huecos cuando se completan los campos obligatorios', () => {
        const values = Object.fromEntries(template.variables.filter((v) => v.required).map((v) => [v.key, 'valor']));
        const { prompt, missing } = renderPrompt(template.prompt, template.variables, values);
        assert.deepEqual(missing, []);
        assert.doesNotMatch(prompt, /\{\{|\}\}/);
        assert.doesNotMatch(prompt, /""/, 'quedan comillas vacías en el prompt');
      });

      it('pide la foto del producto como referencia obligatoria', () => {
        assert.equal(template.images[0]?.label, 'Foto del producto');
        assert.equal(template.images[0]?.required, true);
      });
    });
  }
});
