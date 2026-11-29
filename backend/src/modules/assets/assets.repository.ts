import type { Queryable } from '../../db/pool.js';
import { run, select, selectOne } from '../../db/pool.js';
import type { Asset, AssetKind } from './assets.types.js';

interface AssetRow {
  id: string;
  kind: AssetKind;
  storage_driver: Asset['storageDriver'];
  storage_key: string;
  thumbnail_key: string | null;
  mime_type: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
  original_name: string | null;
  source_url: string | null;
  sha256: string;
  fal_url: string | null;
  fal_url_uploaded_at: Date | null;
  created_at: Date;
}

const COLUMNS = `id, kind, storage_driver, storage_key, thumbnail_key, mime_type, size_bytes, width, height,
  original_name, source_url, sha256, fal_url, fal_url_uploaded_at, created_at`;

const toAsset = (row: AssetRow): Asset => ({
  id: row.id,
  kind: row.kind,
  storageDriver: row.storage_driver,
  storageKey: row.storage_key,
  thumbnailKey: row.thumbnail_key,
  mimeType: row.mime_type,
  sizeBytes: row.size_bytes,
  width: row.width,
  height: row.height,
  originalName: row.original_name,
  sourceUrl: row.source_url,
  sha256: row.sha256,
  falUrl: row.fal_url,
  falUrlUploadedAt: row.fal_url_uploaded_at,
  createdAt: row.created_at,
});

export class AssetsRepository {
  constructor(private readonly db: Queryable) {}

  async insert(asset: Omit<Asset, 'createdAt'>): Promise<void> {
    await run(
      this.db,
      `INSERT INTO assets (id, kind, storage_driver, storage_key, thumbnail_key, mime_type, size_bytes, width, height,
         original_name, source_url, sha256, fal_url, fal_url_uploaded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        asset.id,
        asset.kind,
        asset.storageDriver,
        asset.storageKey,
        asset.thumbnailKey,
        asset.mimeType,
        asset.sizeBytes,
        asset.width,
        asset.height,
        asset.originalName,
        asset.sourceUrl,
        asset.sha256,
        asset.falUrl,
        asset.falUrlUploadedAt,
      ],
    );
  }

  async findById(id: string): Promise<Asset | undefined> {
    const row = await selectOne<AssetRow>(this.db, `SELECT ${COLUMNS} FROM assets WHERE id = ?`, [id]);
    return row && toAsset(row);
  }

  async findByIds(ids: string[]): Promise<Asset[]> {
    if (ids.length === 0) return [];
    const rows = await select<AssetRow>(
      this.db,
      `SELECT ${COLUMNS} FROM assets WHERE id IN (${ids.map(() => '?').join(',')})`,
      ids,
    );
    return rows.map(toAsset);
  }

  async findBySha(kind: AssetKind, sha256: string): Promise<Asset | undefined> {
    const row = await selectOne<AssetRow>(
      this.db,
      `SELECT ${COLUMNS} FROM assets WHERE kind = ? AND sha256 = ? ORDER BY created_at LIMIT 1`,
      [kind, sha256],
    );
    return row && toAsset(row);
  }

  async list(filter: { kind?: AssetKind; limit: number; offset: number }): Promise<{ items: Asset[]; total: number }> {
    const where = filter.kind ? 'WHERE kind = ?' : '';
    const params = filter.kind ? [filter.kind] : [];
    const rows = await select<AssetRow>(
      this.db,
      `SELECT ${COLUMNS} FROM assets ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
      [...params, filter.limit, filter.offset],
    );
    const count = await selectOne<{ total: number }>(this.db, `SELECT COUNT(*) AS total FROM assets ${where}`, params);
    return { items: rows.map(toAsset), total: Number(count?.total ?? 0) };
  }

  async setFalUrl(id: string, url: string, uploadedAt: Date): Promise<void> {
    await run(this.db, 'UPDATE assets SET fal_url = ?, fal_url_uploaded_at = ? WHERE id = ?', [url, uploadedAt, id]);
  }

  /** Nº de usos en generaciones y plantillas (las portadas no bloquean: se ponen a NULL). */
  async countReferences(id: string): Promise<number> {
    const row = await selectOne<{ total: number }>(
      this.db,
      `SELECT
         (SELECT COUNT(*) FROM generation_assets WHERE asset_id = ?) +
         (SELECT COUNT(*) FROM template_images WHERE asset_id = ?) AS total`,
      [id, id],
    );
    return Number(row?.total ?? 0);
  }

  async delete(id: string): Promise<void> {
    await run(this.db, 'DELETE FROM assets WHERE id = ?', [id]);
  }
}
