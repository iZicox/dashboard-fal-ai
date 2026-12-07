import { socialAdTemplates } from './data/social-ad-templates.js';
import type { Migration, MigrationStatement } from './types.js';

/** Plantillas de anuncios para redes sociales de e-commerce (ver data/social-ad-templates.ts). */
export const migration005: Migration = {
  id: '005_social_ad_templates',
  description: 'Plantillas de anuncios para redes sociales de e-commerce',
  statements: socialAdTemplates.flatMap((template): MigrationStatement[] => [
    {
      sql: `INSERT INTO templates (id, name, description, category, model_id, mode, prompt_template, variables, params)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        template.id,
        template.name,
        template.description,
        template.category,
        template.modelId,
        template.mode,
        template.prompt,
        JSON.stringify(template.variables),
        JSON.stringify(template.params),
      ],
    },
    ...template.images.map((image, position) => ({
      sql: `INSERT INTO template_images (id, template_id, position, label, asset_id, replaceable, required)
            VALUES (?, ?, ?, ?, NULL, 1, ?)`,
      params: [image.id, template.id, position, image.label, image.required ? 1 : 0],
    })),
  ]),
};
