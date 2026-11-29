import type { Queryable, SqlValue } from '../../db/pool.js';
import { fromJson, run, select, selectOne, toBool, withTransaction } from '../../db/pool.js';
import type { ParamValues } from '../models/model.types.js';
import type { Template, TemplateImage, TemplateVariable } from './templates.types.js';

interface TemplateRow {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  model_id: string;
  mode: Template['mode'];
  prompt_template: string;
  variables: unknown;
  params: unknown;
  cover_asset_id: string | null;
  usage_count: number;
  last_used_at: Date | null;
  last_output_asset_id: string | null;
  created_at: Date;
  updated_at: Date;
}

interface TemplateImageRow {
  id: string;
  template_id: string;
  position: number;
  label: string;
  asset_id: string | null;
  replaceable: number;
  required: number;
}

const SELECT_TEMPLATE = `
  SELECT t.*,
    (SELECT COUNT(*) FROM generations g WHERE g.template_id = t.id) AS usage_count,
    (SELECT MAX(g.created_at) FROM generations g WHERE g.template_id = t.id) AS last_used_at,
    (SELECT ga.asset_id
       FROM generations g
       JOIN generation_assets ga ON ga.generation_id = g.id AND ga.role = 'output'
      WHERE g.template_id = t.id AND g.status = 'completed'
      ORDER BY g.created_at DESC, ga.position
      LIMIT 1) AS last_output_asset_id
  FROM templates t`;

export type TemplateWrite = Omit<Template, 'usageCount' | 'lastUsedAt' | 'lastOutputAssetId' | 'createdAt' | 'updatedAt'>;

export class TemplatesRepository {
  constructor(private readonly db: Queryable) {}

  async list(filters: { search?: string; category?: string }): Promise<Template[]> {
    const conditions: string[] = [];
    const params: SqlValue[] = [];
    if (filters.search) {
      const like = `%${filters.search.replace(/[\\%_]/g, '\\$&')}%`;
      conditions.push('(t.name LIKE ? OR t.description LIKE ? OR t.prompt_template LIKE ?)');
      params.push(like, like, like);
    }
    if (filters.category) {
      conditions.push('t.category = ?');
      params.push(filters.category);
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = await select<TemplateRow>(this.db, `${SELECT_TEMPLATE} ${where} ORDER BY t.updated_at DESC`, params);
    return this.attachImages(rows);
  }

  async findById(id: string): Promise<Template | undefined> {
    const row = await selectOne<TemplateRow>(this.db, `${SELECT_TEMPLATE} WHERE t.id = ?`, [id]);
    if (!row) return undefined;
    const [template] = await this.attachImages([row]);
    return template;
  }

  async categories(): Promise<string[]> {
    const rows = await select<{ category: string }>(
      this.db,
      "SELECT DISTINCT category FROM templates WHERE category IS NOT NULL AND category <> '' ORDER BY category",
    );
    return rows.map((row) => row.category);
  }

  /** Inserta o actualiza la plantilla y reemplaza sus imágenes. Devuelve los assets que tenía antes. */
  async save(template: TemplateWrite, isNew: boolean): Promise<string[]> {
    return withTransaction(async (conn) => {
      const previous = await select<{ asset_id: string | null }>(
        conn,
        'SELECT asset_id FROM template_images WHERE template_id = ?',
        [template.id],
      );
      const values: SqlValue[] = [
        template.name,
        template.description,
        template.category,
        template.modelId,
        template.mode,
        template.promptTemplate,
        JSON.stringify(template.variables),
        JSON.stringify(template.params),
        template.coverAssetId,
      ];
      if (isNew) {
        await run(
          conn,
          `INSERT INTO templates (name, description, category, model_id, mode, prompt_template, variables, params, cover_asset_id, id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [...values, template.id],
        );
      } else {
        await run(
          conn,
          `UPDATE templates SET name = ?, description = ?, category = ?, model_id = ?, mode = ?, prompt_template = ?,
             variables = ?, params = ?, cover_asset_id = ?
           WHERE id = ?`,
          [...values, template.id],
        );
      }
      await run(conn, 'DELETE FROM template_images WHERE template_id = ?', [template.id]);
      for (const image of template.images) {
        await run(
          conn,
          `INSERT INTO template_images (id, template_id, position, label, asset_id, replaceable, required)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [image.id, template.id, image.position, image.label, image.assetId, image.replaceable ? 1 : 0, image.required ? 1 : 0],
        );
      }
      return previous.flatMap((row) => (row.asset_id ? [row.asset_id] : []));
    });
  }

  async setCover(id: string, assetId: string | null): Promise<void> {
    await run(this.db, 'UPDATE templates SET cover_asset_id = ? WHERE id = ?', [assetId, id]);
  }

  /** Borra la plantilla (sus imágenes caen en cascada) y devuelve los assets que usaba. */
  async delete(id: string): Promise<string[]> {
    const rows = await select<{ asset_id: string | null }>(this.db, 'SELECT asset_id FROM template_images WHERE template_id = ?', [id]);
    await run(this.db, 'DELETE FROM templates WHERE id = ?', [id]);
    return rows.flatMap((row) => (row.asset_id ? [row.asset_id] : []));
  }

  private async attachImages(rows: TemplateRow[]): Promise<Template[]> {
    if (rows.length === 0) return [];
    const images = await select<TemplateImageRow>(
      this.db,
      `SELECT * FROM template_images WHERE template_id IN (${rows.map(() => '?').join(',')}) ORDER BY position`,
      rows.map((row) => row.id),
    );
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description,
      category: row.category,
      modelId: row.model_id,
      mode: row.mode,
      promptTemplate: row.prompt_template,
      variables: fromJson<TemplateVariable[]>(row.variables, []),
      params: fromJson<ParamValues>(row.params, {}),
      coverAssetId: row.cover_asset_id,
      usageCount: Number(row.usage_count ?? 0),
      lastUsedAt: row.last_used_at,
      lastOutputAssetId: row.last_output_asset_id,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      images: images
        .filter((image) => image.template_id === row.id)
        .map(
          (image): TemplateImage => ({
            id: image.id,
            position: image.position,
            label: image.label,
            assetId: image.asset_id,
            replaceable: toBool(image.replaceable),
            required: toBool(image.required),
          }),
        ),
    }));
  }
}
