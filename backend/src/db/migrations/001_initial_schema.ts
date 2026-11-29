import type { Migration } from './types.js';

const TABLE_OPTIONS = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';

export const migration001: Migration = {
  id: '001_initial_schema',
  description: 'Esquema inicial: almacenamiento, assets, plantillas y generaciones',
  statements: [
    // Binarios de las imágenes cuando STORAGE_DRIVER=database
    `CREATE TABLE storage_objects (
      object_key   VARCHAR(255) NOT NULL,
      data         LONGBLOB     NOT NULL,
      size_bytes   INT UNSIGNED NOT NULL,
      created_at   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (object_key)
    ) ${TABLE_OPTIONS}`,

    // Metadatos de cada imagen (subida por el usuario o generada por un modelo)
    `CREATE TABLE assets (
      id                   CHAR(36)      NOT NULL,
      kind                 ENUM('upload','output') NOT NULL,
      storage_driver       VARCHAR(20)   NOT NULL,
      storage_key          VARCHAR(255)  NOT NULL,
      thumbnail_key        VARCHAR(255)  NULL,
      mime_type            VARCHAR(100)  NOT NULL,
      size_bytes           INT UNSIGNED  NOT NULL,
      width                INT UNSIGNED  NULL,
      height               INT UNSIGNED  NULL,
      original_name        VARCHAR(255)  NULL,
      source_url           TEXT          NULL,
      sha256               CHAR(64)      NOT NULL,
      fal_url              TEXT          NULL,
      fal_url_uploaded_at  DATETIME(3)   NULL,
      created_at           DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      KEY idx_assets_kind_created (kind, created_at),
      KEY idx_assets_sha256 (sha256)
    ) ${TABLE_OPTIONS}`,

    // Plantillas reutilizables: prompt base con {{variables}} + parámetros por defecto
    `CREATE TABLE templates (
      id               CHAR(36)      NOT NULL,
      name             VARCHAR(150)  NOT NULL,
      description      TEXT          NULL,
      category         VARCHAR(100)  NULL,
      model_id         VARCHAR(100)  NOT NULL,
      mode             ENUM('text-to-image','image-to-image') NOT NULL,
      prompt_template  TEXT          NOT NULL,
      variables        JSON          NOT NULL,
      params           JSON          NOT NULL,
      cover_asset_id   CHAR(36)      NULL,
      created_at       DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      updated_at       DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      KEY idx_templates_category (category),
      CONSTRAINT fk_templates_cover FOREIGN KEY (cover_asset_id) REFERENCES assets(id) ON DELETE SET NULL
    ) ${TABLE_OPTIONS}`,

    // Imágenes de referencia de una plantilla. Una imagen "replaceable" se puede
    // cambiar al usar la plantilla (p. ej. el producto); "required" obliga a aportarla.
    `CREATE TABLE template_images (
      id           CHAR(36)      NOT NULL,
      template_id  CHAR(36)      NOT NULL,
      position     INT UNSIGNED  NOT NULL,
      label        VARCHAR(150)  NOT NULL,
      asset_id     CHAR(36)      NULL,
      replaceable  TINYINT(1)    NOT NULL DEFAULT 1,
      required     TINYINT(1)    NOT NULL DEFAULT 0,
      PRIMARY KEY (id),
      UNIQUE KEY uq_template_images_position (template_id, position),
      CONSTRAINT fk_template_images_template FOREIGN KEY (template_id) REFERENCES templates(id) ON DELETE CASCADE,
      CONSTRAINT fk_template_images_asset FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE RESTRICT
    ) ${TABLE_OPTIONS}`,

    // Historial de ejecuciones
    `CREATE TABLE generations (
      id                CHAR(36)      NOT NULL,
      model_id          VARCHAR(100)  NOT NULL,
      model_name        VARCHAR(150)  NOT NULL,
      mode              ENUM('text-to-image','image-to-image') NOT NULL,
      endpoint_id       VARCHAR(200)  NOT NULL,
      prompt            TEXT          NOT NULL,
      params            JSON          NOT NULL,
      request_payload   JSON          NULL,
      response_payload  JSON          NULL,
      status            ENUM('queued','running','completed','failed') NOT NULL DEFAULT 'queued',
      fal_request_id    VARCHAR(100)  NULL,
      error_message     TEXT          NULL,
      template_id       CHAR(36)      NULL,
      template_values   JSON          NULL,
      is_favorite       TINYINT(1)    NOT NULL DEFAULT 0,
      duration_ms       INT UNSIGNED  NULL,
      created_at        DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      started_at        DATETIME(3)   NULL,
      completed_at      DATETIME(3)   NULL,
      PRIMARY KEY (id),
      KEY idx_generations_created (created_at),
      KEY idx_generations_status (status),
      KEY idx_generations_model (model_id),
      KEY idx_generations_template (template_id),
      CONSTRAINT fk_generations_template FOREIGN KEY (template_id) REFERENCES templates(id) ON DELETE SET NULL
    ) ${TABLE_OPTIONS}`,

    // Imágenes de entrada (referencias) y de salida de cada generación
    `CREATE TABLE generation_assets (
      generation_id  CHAR(36)      NOT NULL,
      role           ENUM('input','output') NOT NULL,
      position       INT UNSIGNED  NOT NULL,
      asset_id       CHAR(36)      NOT NULL,
      PRIMARY KEY (generation_id, role, position),
      KEY idx_generation_assets_asset (asset_id),
      CONSTRAINT fk_generation_assets_generation FOREIGN KEY (generation_id) REFERENCES generations(id) ON DELETE CASCADE,
      CONSTRAINT fk_generation_assets_asset FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE RESTRICT
    ) ${TABLE_OPTIONS}`,
  ],
};
