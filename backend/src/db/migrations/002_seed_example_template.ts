import type { Migration } from './types.js';

/** Plantilla de ejemplo: producto de e-commerce rodeado de tarjetas de reseñas. */
const TEMPLATE_ID = '00000000-0000-4000-8000-000000000001';

const prompt = [
  'Imagen publicitaria de e-commerce de estilo premium y minimalista.',
  'En el centro, el producto de la imagen de referencia: {{producto}}. Respeta fielmente su forma, colores, etiqueta y logotipo;',
  'nítido, bien iluminado, sobre un fondo {{fondo}} con sombras suaves y realistas.',
  'Alrededor del producto flotan tres tarjetas de reseñas de clientes con estilo de interfaz móvil moderna',
  '(esquinas redondeadas, fondo blanco, sombra sutil, avatar circular, nombre y 5 estrellas doradas):',
  'Tarjeta 1: "{{resena_1}}" - {{cliente_1}}.',
  'Tarjeta 2: "{{resena_2}}" - {{cliente_2}}.',
  'Tarjeta 3: "{{resena_3}}" - {{cliente_3}}.',
  'El texto de las tarjetas debe ser perfectamente legible y sin faltas de ortografía.',
  'Composición equilibrada, paleta de colores {{paleta}}, calidad de fotografía de estudio.',
].join(' ');

const variables = [
  { key: 'producto', label: 'Producto', type: 'text', defaultValue: '', placeholder: 'p. ej. botella de sérum facial de vidrio ámbar', required: true },
  { key: 'fondo', label: 'Fondo', type: 'text', defaultValue: 'degradado pastel', placeholder: '', required: false },
  { key: 'resena_1', label: 'Reseña 1', type: 'textarea', defaultValue: '', placeholder: 'Me encanta, se nota desde la primera semana', required: true },
  { key: 'cliente_1', label: 'Cliente 1', type: 'text', defaultValue: 'María G.', placeholder: '', required: false },
  { key: 'resena_2', label: 'Reseña 2', type: 'textarea', defaultValue: '', placeholder: 'Calidad increíble y envío rapidísimo', required: true },
  { key: 'cliente_2', label: 'Cliente 2', type: 'text', defaultValue: 'Carlos R.', placeholder: '', required: false },
  { key: 'resena_3', label: 'Reseña 3', type: 'textarea', defaultValue: '', placeholder: 'Ya es el segundo que compro', required: true },
  { key: 'cliente_3', label: 'Cliente 3', type: 'text', defaultValue: 'Lucía P.', placeholder: '', required: false },
  { key: 'paleta', label: 'Paleta de colores', type: 'text', defaultValue: 'suaves y elegantes', placeholder: '', required: false },
];

const params = { aspect_ratio: '1:1', resolution: '1K', num_images: 1, output_format: 'png' };

export const migration002: Migration = {
  id: '002_seed_example_template',
  description: 'Plantilla de ejemplo "Producto e-commerce con reseñas"',
  statements: [
    {
      sql: `INSERT INTO templates (id, name, description, category, model_id, mode, prompt_template, variables, params)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        TEMPLATE_ID,
        'Producto e-commerce con reseñas',
        'El producto en el centro y tres tarjetas de reseñas alrededor. Cambia la foto del producto y los comentarios para reutilizarla.',
        'E-commerce',
        'nano-banana-2.1',
        'image-to-image',
        prompt,
        JSON.stringify(variables),
        JSON.stringify(params),
      ],
    },
    {
      sql: `INSERT INTO template_images (id, template_id, position, label, asset_id, replaceable, required)
            VALUES (?, ?, 0, ?, NULL, 1, 1)`,
      params: ['00000000-0000-4000-8000-000000000002', TEMPLATE_ID, 'Foto del producto'],
    },
  ],
};
