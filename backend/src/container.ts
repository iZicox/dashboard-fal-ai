/**
 * Raíz de composición: aquí (y solo aquí) se crean e inyectan las dependencias.
 * Cada módulo recibe lo que necesita por constructor, sin importar instancias globales,
 * así es fácil sustituir piezas (otro proveedor, otro almacenamiento, mocks en tests).
 */
import type { Pool } from 'mysql2/promise';
import type { AppConfig } from './config/env.js';
import { AssetsRepository } from './modules/assets/assets.repository.js';
import { AssetsService } from './modules/assets/assets.service.js';
import { CostsRepository } from './modules/costs/costs.repository.js';
import { CostsService } from './modules/costs/costs.service.js';
import { DatabaseStorage } from './modules/assets/storage/database.storage.js';
import { LocalStorage } from './modules/assets/storage/local.storage.js';
import { GenerationsRepository } from './modules/generations/generations.repository.js';
import { GenerationsService } from './modules/generations/generations.service.js';
import { createModelRegistry, type ModelRegistry } from './modules/models/model.registry.js';
import { TemplatesRepository } from './modules/templates/templates.repository.js';
import { TemplatesService } from './modules/templates/templates.service.js';
import { FalBillingClient } from './providers/fal/fal-billing.js';
import { FalGateway, type ImageGenerationProvider } from './providers/fal/fal.gateway.js';

export interface Container {
  config: AppConfig;
  db: Pool;
  registry: ModelRegistry;
  provider: ImageGenerationProvider;
  assets: AssetsService;
  costs: CostsService;
  generations: GenerationsService;
  templates: TemplatesService;
}

export function createContainer(config: AppConfig, db: Pool): Container {
  const registry = createModelRegistry();
  const provider = new FalGateway(config.fal.key);

  const assets = new AssetsService({
    repository: new AssetsRepository(db),
    storages: {
      database: new DatabaseStorage(db),
      local: new LocalStorage(config.storage.localDir),
    },
    activeDriver: config.storage.driver,
    provider,
    providerUrlTtlMs: config.fal.uploadCacheMs,
  });

  const costs = new CostsService(
    new CostsRepository(db),
    new FalBillingClient(config.fal.billingKey, config.fal.usesDedicatedBillingKey),
  );
  const generations = new GenerationsService(new GenerationsRepository(db), assets, registry, provider, costs);
  const templates = new TemplatesService(new TemplatesRepository(db), assets, registry, generations);

  return { config, db, registry, provider, assets, costs, generations, templates };
}
