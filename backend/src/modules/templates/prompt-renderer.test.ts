import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { extractVariableKeys, renderPrompt, syncVariables } from './prompt-renderer.js';
import type { TemplateVariable } from './templates.types.js';

const variable = (key: string, extra: Partial<TemplateVariable> = {}): TemplateVariable => ({
  key,
  label: key,
  type: 'text',
  defaultValue: '',
  placeholder: '',
  required: true,
  ...extra,
});

describe('prompt-renderer', () => {
  it('extrae las claves sin repetir, con acentos y espacios', () => {
    assert.deepEqual(extractVariableKeys('{{producto}} y {{ reseña_1 }} y otra vez {{producto}}'), ['producto', 'reseña_1']);
  });

  it('sustituye valores y usa el valor por defecto si falta', () => {
    const result = renderPrompt('Un {{producto}} sobre fondo {{fondo}}', [variable('producto'), variable('fondo', { defaultValue: 'blanco' })], {
      producto: 'perfume',
    });
    assert.equal(result.prompt, 'Un perfume sobre fondo blanco');
    assert.deepEqual(result.missing, []);
  });

  it('informa de las obligatorias vacías y acepta opcionales vacías', () => {
    const result = renderPrompt('{{a}} {{b}}', [variable('a'), variable('b', { required: false })], {});
    assert.deepEqual(result.missing, ['a']);
    assert.equal(result.prompt, '');
  });

  it('trata como obligatoria una clave sin definir', () => {
    assert.deepEqual(renderPrompt('{{x}}', [], {}).missing, ['x']);
  });

  it('sincroniza variables con el prompt conservando las existentes', () => {
    const synced = syncVariables('{{nuevo}} {{viejo}}', [variable('viejo', { label: 'Viejo', defaultValue: 'v' }), variable('borrada')]);
    assert.deepEqual(synced.map((v) => v.key), ['nuevo', 'viejo']);
    assert.equal(synced[1]!.defaultValue, 'v');
    assert.equal(synced[0]!.label, 'Nuevo');
  });
});
