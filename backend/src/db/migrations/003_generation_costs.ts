import type { Migration } from './types.js';

/**
 * Registro de gastos: una fila por petición a fal con el coste estimado y, cuando
 * fal la factura, el coste real. No tiene clave foránea hacia `generations` a
 * propósito: si se borra una generación del historial, el gasto sigue contando.
 */
export const migration003: Migration = {
  id: '003_generation_costs',
  description: 'Registro de costes estimados y reales de cada generación',
  statements: [
    `CREATE TABLE generation_costs (
      generation_id    CHAR(36)       NOT NULL,
      fal_request_id   VARCHAR(100)   NULL,
      model_id         VARCHAR(100)   NOT NULL,
      model_name       VARCHAR(150)   NOT NULL,
      endpoint_id      VARCHAR(200)   NOT NULL,
      mode             ENUM('text-to-image','image-to-image') NOT NULL,
      prompt_excerpt   VARCHAR(200)   NOT NULL DEFAULT '',
      status           ENUM('pending','completed','failed') NOT NULL DEFAULT 'pending',
      images           INT UNSIGNED   NOT NULL DEFAULT 0,
      estimated_usd    DECIMAL(12,6)  NOT NULL DEFAULT 0,
      estimate         JSON           NULL,
      actual_usd       DECIMAL(12,6)  NULL,
      billing          JSON           NULL,
      sync_status      ENUM('pending','synced','not_found','skipped') NOT NULL DEFAULT 'pending',
      sync_attempts    INT UNSIGNED   NOT NULL DEFAULT 0,
      last_attempt_at  DATETIME(3)    NULL,
      synced_at        DATETIME(3)    NULL,
      created_at       DATETIME(3)    NOT NULL,
      finished_at      DATETIME(3)    NULL,
      PRIMARY KEY (generation_id),
      KEY idx_generation_costs_created (created_at),
      KEY idx_generation_costs_sync (sync_status, status, created_at),
      KEY idx_generation_costs_model (model_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  ],
};
