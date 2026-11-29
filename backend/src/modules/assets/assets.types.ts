import type { StorageDriver } from './storage/storage.types.js';

export type AssetKind = 'upload' | 'output';

export interface Asset {
  id: string;
  kind: AssetKind;
  storageDriver: StorageDriver;
  storageKey: string;
  thumbnailKey: string | null;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  originalName: string | null;
  sourceUrl: string | null;
  sha256: string;
  falUrl: string | null;
  falUrlUploadedAt: Date | null;
  createdAt: Date;
}

/** Lo que se expone por la API (sin claves internas de almacenamiento). */
export interface AssetDto {
  id: string;
  kind: AssetKind;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  originalName: string | null;
  createdAt: string;
  url: string;
  thumbnailUrl: string;
}

export function toAssetDto(asset: Asset): AssetDto {
  return {
    id: asset.id,
    kind: asset.kind,
    mimeType: asset.mimeType,
    sizeBytes: asset.sizeBytes,
    width: asset.width,
    height: asset.height,
    originalName: asset.originalName,
    createdAt: asset.createdAt.toISOString(),
    url: `/api/assets/${asset.id}/content`,
    thumbnailUrl: `/api/assets/${asset.id}/thumbnail`,
  };
}
