/**
 * Gestión de imágenes: guardado con miniatura, deduplicado de subidas,
 * lectura desde el driver con el que se guardó, subida (cacheada) al CDN de fal
 * y borrado seguro (solo si nada la referencia).
 */
import { createHash, randomUUID } from 'node:crypto';
import sharp, { type Metadata } from 'sharp';
import { ConflictError, NotFoundError, ValidationError } from '../../core/errors.js';
import { createLogger } from '../../core/logger.js';
import type { Paginated, PaginationQuery } from '../../core/pagination.js';
import { paginate } from '../../core/pagination.js';
import type { ImageGenerationProvider } from '../../providers/fal/fal.gateway.js';
import type { AssetsRepository } from './assets.repository.js';
import type { Asset, AssetKind } from './assets.types.js';
import type { BlobStorage, StorageDriver } from './storage/storage.types.js';

const log = createLogger('assets');

const FORMATS: Record<string, { mime: string; ext: string }> = {
  png: { mime: 'image/png', ext: 'png' },
  jpeg: { mime: 'image/jpeg', ext: 'jpg' },
  webp: { mime: 'image/webp', ext: 'webp' },
};
const EXT_BY_MIME: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
const THUMBNAIL_SIZE = 512;

export interface CreateAssetInput {
  data: Buffer;
  kind: AssetKind;
  originalName?: string | null;
  sourceUrl?: string | null;
  /** URL del CDN de fal si la imagen ya está allí (salidas de un modelo). */
  falUrl?: string | null;
}

export interface AssetContent {
  data: Buffer;
  mimeType: string;
  etag: string;
  fileName: string;
}

export interface AssetsServiceOptions {
  repository: AssetsRepository;
  storages: Record<StorageDriver, BlobStorage>;
  activeDriver: StorageDriver;
  provider: ImageGenerationProvider;
  providerUrlTtlMs: number;
}

/** Ajusta a la medida exacta conservando el formato; recorta desde el centro solo si la proporción difiere. */
async function resizeExact(data: Buffer, { width, height }: { width: number; height: number }): Promise<Buffer> {
  const image = sharp(data).resize(width, height, { fit: 'cover' });
  const { format } = await sharp(data).metadata();
  if (format === 'jpeg') image.jpeg({ quality: 95 });
  if (format === 'webp') image.webp({ quality: 95 });
  return image.toBuffer();
}

export class AssetsService {
  private readonly repo: AssetsRepository;
  private readonly storages: Record<StorageDriver, BlobStorage>;
  private readonly activeDriver: StorageDriver;
  private readonly provider: ImageGenerationProvider;
  private readonly providerUrlTtlMs: number;

  constructor(options: AssetsServiceOptions) {
    this.repo = options.repository;
    this.storages = options.storages;
    this.activeDriver = options.activeDriver;
    this.provider = options.provider;
    this.providerUrlTtlMs = options.providerUrlTtlMs;
  }

  async create(input: CreateAssetInput): Promise<Asset> {
    let data = input.data;
    let metadata: Metadata;
    try {
      metadata = await sharp(data).metadata();
    } catch {
      throw new ValidationError(`"${input.originalName ?? 'archivo'}" no es una imagen válida`);
    }

    // Formatos que los modelos no aceptan (gif, avif, tiff, heif...) se convierten a PNG
    let format = metadata.format ? FORMATS[metadata.format] : undefined;
    if (!format) {
      data = await sharp(data).png().toBuffer();
      metadata = await sharp(data).metadata();
      format = FORMATS.png!;
    }

    const sha256 = createHash('sha256').update(data).digest('hex');
    if (input.kind === 'upload') {
      const existing = await this.repo.findBySha('upload', sha256);
      if (existing) return existing;
    }

    const id = randomUUID();
    const prefix = `${input.kind}s/${new Date().toISOString().slice(0, 7)}`;
    const storageKey = `${prefix}/${id}.${format.ext}`;
    const thumbnail = await this.createThumbnail(data);
    const thumbnailKey = thumbnail ? `${prefix}/${id}.thumb.webp` : null;

    const storage = this.storages[this.activeDriver];
    await storage.put(storageKey, data);
    if (thumbnail && thumbnailKey) await storage.put(thumbnailKey, thumbnail);

    const now = new Date();
    const asset: Asset = {
      id,
      kind: input.kind,
      storageDriver: this.activeDriver,
      storageKey,
      thumbnailKey,
      mimeType: format.mime,
      sizeBytes: data.length,
      width: metadata.width ?? null,
      height: metadata.height ?? null,
      originalName: input.originalName ?? null,
      sourceUrl: input.sourceUrl ?? null,
      sha256,
      falUrl: input.falUrl ?? null,
      falUrlUploadedAt: input.falUrl ? now : null,
      createdAt: now,
    };
    await this.repo.insert(asset);
    return asset;
  }

  /** Descarga una imagen generada (URL o data URI) y la guarda como asset de salida. */
  async storeRemoteImage(url: string, fileName?: string, size?: { width: number; height: number } | null): Promise<Asset> {
    let data: Buffer;
    if (url.startsWith('data:')) {
      const base64 = url.slice(url.indexOf(',') + 1);
      data = Buffer.from(base64, 'base64');
    } else {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`No se pudo descargar la imagen generada (${response.status})`);
      data = Buffer.from(await response.arrayBuffer());
    }
    let remote = url.startsWith('data:') ? null : url;
    const sourceUrl = remote;
    if (size) {
      data = await resizeExact(data, size);
      remote = null; // la copia de fal tiene otra medida: si se reutiliza, se sube la ajustada
    }
    return this.create({ data, kind: 'output', originalName: fileName ?? null, sourceUrl, falUrl: remote });
  }

  async getById(id: string): Promise<Asset> {
    const asset = await this.repo.findById(id);
    if (!asset) throw new NotFoundError('Imagen', id);
    return asset;
  }

  /** Devuelve los assets en el mismo orden que los ids; falla si falta alguno. */
  async getManyOrdered(ids: string[]): Promise<Asset[]> {
    const found = await this.repo.findByIds([...new Set(ids)]);
    const byId = new Map(found.map((asset) => [asset.id, asset]));
    return ids.map((id) => {
      const asset = byId.get(id);
      if (!asset) throw new ValidationError(`La imagen ${id} no existe`, [{ field: 'images', message: 'Imagen no encontrada' }]);
      return asset;
    });
  }

  /** Carga varios assets de una vez, indexados por id (los que no existan se omiten). */
  async getMap(ids: string[]): Promise<Map<string, Asset>> {
    const found = await this.repo.findByIds([...new Set(ids)]);
    return new Map(found.map((asset) => [asset.id, asset]));
  }

  async list(kind: AssetKind | undefined, pagination: PaginationQuery): Promise<Paginated<Asset>> {
    const { items, total } = await this.repo.list({
      kind,
      limit: pagination.pageSize,
      offset: (pagination.page - 1) * pagination.pageSize,
    });
    return paginate(items, total, pagination);
  }

  async getContent(id: string, variant: 'original' | 'thumbnail'): Promise<AssetContent> {
    const asset = await this.getById(id);
    const useThumbnail = variant === 'thumbnail' && asset.thumbnailKey !== null;
    const key = useThumbnail ? asset.thumbnailKey! : asset.storageKey;
    const data = await this.storages[asset.storageDriver].get(key);
    if (!data) throw new NotFoundError('Contenido de la imagen', id);
    const ext = useThumbnail ? 'webp' : EXT_BY_MIME[asset.mimeType] ?? 'bin';
    return {
      data,
      mimeType: useThumbnail ? 'image/webp' : asset.mimeType,
      etag: `"${asset.sha256.slice(0, 32)}${useThumbnail ? '-t' : ''}"`,
      fileName: asset.originalName ?? `${asset.kind}-${asset.id}.${ext}`,
    };
  }

  /** URL de la imagen en el CDN de fal; la sube solo si no hay una reciente. */
  async getProviderUrl(asset: Asset): Promise<string> {
    const uploadedAt = asset.falUrlUploadedAt?.getTime() ?? 0;
    if (asset.falUrl && Date.now() - uploadedAt < this.providerUrlTtlMs) return asset.falUrl;

    const data = await this.storages[asset.storageDriver].get(asset.storageKey);
    if (!data) throw new NotFoundError('Contenido de la imagen', asset.id);
    const fileName = asset.originalName ?? `${asset.id}.${EXT_BY_MIME[asset.mimeType] ?? 'png'}`;
    const url = await this.provider.uploadImage(data, asset.mimeType, fileName);
    await this.repo.setFalUrl(asset.id, url, new Date());
    log.debug(`Imagen ${asset.id} subida a fal`);
    return url;
  }

  async delete(id: string): Promise<void> {
    const asset = await this.getById(id);
    const references = await this.repo.countReferences(id);
    if (references > 0) {
      throw new ConflictError(`La imagen se usa en ${references} generación(es) o plantilla(s); bórralas antes.`);
    }
    await this.remove(asset);
  }

  /** Borra los assets indicados que ya no use ninguna generación ni plantilla. */
  async deleteIfUnreferenced(ids: string[]): Promise<number> {
    let removed = 0;
    for (const id of new Set(ids)) {
      const asset = await this.repo.findById(id);
      if (!asset || (await this.repo.countReferences(id)) > 0) continue;
      await this.remove(asset);
      removed++;
    }
    return removed;
  }

  private async remove(asset: Asset): Promise<void> {
    await this.repo.delete(asset.id);
    const storage = this.storages[asset.storageDriver];
    await storage.delete(asset.storageKey);
    if (asset.thumbnailKey) await storage.delete(asset.thumbnailKey);
  }

  private async createThumbnail(data: Buffer): Promise<Buffer | null> {
    try {
      return await sharp(data)
        .rotate()
        .resize(THUMBNAIL_SIZE, THUMBNAIL_SIZE, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer();
    } catch (error) {
      log.warn('No se pudo crear la miniatura', error);
      return null;
    }
  }
}
