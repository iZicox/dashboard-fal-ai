import type { Queryable, SqlValue } from '../../db/pool.js';
import { fromJson, run, select, selectOne, toBool, withTransaction } from '../../db/pool.js';
import type { ParamValues } from '../models/model.types.js';
import type { Generation, GenerationFilters, GenerationStatus, TemplateRunValues } from './generations.types.js';

interface GenerationRow {
  id: string;
  model_id: string;
  model_name: string;
  mode: Generation['mode'];
  endpoint_id: string;
  prompt: string;
  params: unknown;
  request_payload: unknown;
  response_payload: unknown;
  status: GenerationStatus;
  fal_request_id: string | null;
  error_message: string | null;
  template_id: string | null;
  template_name: string | null;
  template_values: unknown;
  is_favorite: number;
  duration_ms: number | null;
  created_at: Date;
  started_at: Date | null;
  completed_at: Date | null;
}

interface LinkRow {
  generation_id: string;
  role: 'input' | 'output';
  asset_id: string;
}

const SELECT_GENERATION = `
  SELECT g.*, t.name AS template_name
  FROM generations g
  LEFT JOIN templates t ON t.id = g.template_id`;

export interface NewGeneration {
  id: string;
  modelId: string;
  modelName: string;
  mode: Generation['mode'];
  endpointId: string;
  prompt: string;
  params: ParamValues;
  templateId: string | null;
  templateValues: TemplateRunValues | null;
  inputAssetIds: string[];
}

export class GenerationsRepository {
  constructor(private readonly db: Queryable) {}

  async insert(generation: NewGeneration): Promise<void> {
    await withTransaction(async (conn) => {
      await run(
        conn,
        `INSERT INTO generations (id, model_id, model_name, mode, endpoint_id, prompt, params, template_id, template_values, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued')`,
        [
          generation.id,
          generation.modelId,
          generation.modelName,
          generation.mode,
          generation.endpointId,
          generation.prompt,
          JSON.stringify(generation.params),
          generation.templateId,
          generation.templateValues ? JSON.stringify(generation.templateValues) : null,
        ],
      );
      await this.insertLinks(conn, generation.id, 'input', generation.inputAssetIds);
    });
  }

  async findById(id: string): Promise<Generation | undefined> {
    const row = await selectOne<GenerationRow>(this.db, `${SELECT_GENERATION} WHERE g.id = ?`, [id]);
    if (!row) return undefined;
    const [generation] = await this.attachLinks([row]);
    return generation;
  }

  async list(filters: GenerationFilters, limit: number, offset: number): Promise<{ items: Generation[]; total: number }> {
    const conditions: string[] = [];
    const params: SqlValue[] = [];
    const addCondition = (condition: string, value: SqlValue) => {
      conditions.push(condition);
      params.push(value);
    };
    if (filters.modelId) addCondition('g.model_id = ?', filters.modelId);
    if (filters.mode) addCondition('g.mode = ?', filters.mode);
    if (filters.status) addCondition('g.status = ?', filters.status);
    if (filters.templateId) addCondition('g.template_id = ?', filters.templateId);
    if (filters.favorite !== undefined) addCondition('g.is_favorite = ?', filters.favorite ? 1 : 0);
    if (filters.search) addCondition('g.prompt LIKE ?', `%${filters.search.replace(/[\\%_]/g, '\\$&')}%`);
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const rows = await select<GenerationRow>(
      this.db,
      `${SELECT_GENERATION} ${where} ORDER BY g.created_at DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset],
    );
    const count = await selectOne<{ total: number }>(this.db, `SELECT COUNT(*) AS total FROM generations g ${where}`, params);
    return { items: await this.attachLinks(rows), total: Number(count?.total ?? 0) };
  }

  async findPending(): Promise<Generation[]> {
    const rows = await select<GenerationRow>(
      this.db,
      `${SELECT_GENERATION} WHERE g.status IN ('queued', 'running') ORDER BY g.created_at`,
    );
    return this.attachLinks(rows);
  }

  /** Generaciones que aún no tienen fila en el registro de gastos. */
  async findWithoutCostRecord(limit: number): Promise<Generation[]> {
    const rows = await select<GenerationRow>(
      this.db,
      `${SELECT_GENERATION}
       LEFT JOIN generation_costs c ON c.generation_id = g.id
       WHERE c.generation_id IS NULL
       ORDER BY g.created_at
       LIMIT ?`,
      [limit],
    );
    return this.attachLinks(rows);
  }

  async markRunning(id: string): Promise<void> {
    await run(this.db, `UPDATE generations SET status = 'running', started_at = COALESCE(started_at, ?) WHERE id = ?`, [
      new Date(),
      id,
    ]);
  }

  async setRequestId(id: string, requestId: string): Promise<void> {
    await run(this.db, 'UPDATE generations SET fal_request_id = ? WHERE id = ?', [requestId, id]);
  }

  async setRequestPayload(id: string, payload: Record<string, unknown>): Promise<void> {
    await run(this.db, 'UPDATE generations SET request_payload = ? WHERE id = ?', [JSON.stringify(payload), id]);
  }

  async markCompleted(
    id: string,
    result: { requestId: string; responsePayload: Record<string, unknown>; durationMs: number; outputAssetIds: string[] },
  ): Promise<void> {
    await withTransaction(async (conn) => {
      await run(
        conn,
        `UPDATE generations
         SET status = 'completed', fal_request_id = ?, response_payload = ?, duration_ms = ?, completed_at = ?, error_message = NULL
         WHERE id = ?`,
        [result.requestId, JSON.stringify(result.responsePayload), result.durationMs, new Date(), id],
      );
      await this.insertLinks(conn, id, 'output', result.outputAssetIds);
    });
  }

  async markFailed(id: string, message: string): Promise<void> {
    await run(this.db, `UPDATE generations SET status = 'failed', error_message = ?, completed_at = ? WHERE id = ?`, [
      message.slice(0, 5000),
      new Date(),
      id,
    ]);
  }

  async markCancelled(id: string): Promise<void> {
    await run(this.db, `UPDATE generations SET status = 'cancelled', error_message = NULL, completed_at = ? WHERE id = ?`, [
      new Date(),
      id,
    ]);
  }

  async setFavorite(id: string, isFavorite: boolean): Promise<void> {
    await run(this.db, 'UPDATE generations SET is_favorite = ? WHERE id = ?', [isFavorite ? 1 : 0, id]);
  }

  /** Borra la generación y devuelve los assets que tenía enlazados. */
  async delete(id: string): Promise<string[]> {
    const links = await select<{ asset_id: string }>(this.db, 'SELECT asset_id FROM generation_assets WHERE generation_id = ?', [id]);
    await run(this.db, 'DELETE FROM generations WHERE id = ?', [id]);
    return links.map((link) => link.asset_id);
  }

  private async insertLinks(db: Queryable, generationId: string, role: 'input' | 'output', assetIds: string[]) {
    if (assetIds.length === 0) return;
    const values = assetIds.map(() => '(?, ?, ?, ?)').join(', ');
    const params = assetIds.flatMap((assetId, position) => [generationId, role, position, assetId]);
    await run(db, `INSERT INTO generation_assets (generation_id, role, position, asset_id) VALUES ${values}`, params);
  }

  private async attachLinks(rows: GenerationRow[]): Promise<Generation[]> {
    if (rows.length === 0) return [];
    const links = await select<LinkRow>(
      this.db,
      `SELECT generation_id, role, asset_id FROM generation_assets
       WHERE generation_id IN (${rows.map(() => '?').join(',')}) ORDER BY position`,
      rows.map((row) => row.id),
    );
    return rows.map((row) => {
      const own = links.filter((link) => link.generation_id === row.id);
      return {
        id: row.id,
        modelId: row.model_id,
        modelName: row.model_name,
        mode: row.mode,
        endpointId: row.endpoint_id,
        prompt: row.prompt,
        params: fromJson<ParamValues>(row.params, {}),
        requestPayload: fromJson<Record<string, unknown> | null>(row.request_payload, null),
        responsePayload: fromJson<Record<string, unknown> | null>(row.response_payload, null),
        status: row.status,
        falRequestId: row.fal_request_id,
        errorMessage: row.error_message,
        templateId: row.template_id,
        templateName: row.template_name,
        templateValues: fromJson<TemplateRunValues | null>(row.template_values, null),
        isFavorite: toBool(row.is_favorite),
        durationMs: row.duration_ms,
        createdAt: row.created_at,
        startedAt: row.started_at,
        completedAt: row.completed_at,
        inputAssetIds: own.filter((link) => link.role === 'input').map((link) => link.asset_id),
        outputAssetIds: own.filter((link) => link.role === 'output').map((link) => link.asset_id),
      };
    });
  }
}
