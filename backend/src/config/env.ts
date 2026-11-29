/**
 * Configuración central del backend.
 *
 * Sube un directorio desde la carpeta del backend (backend/ -> ../) y lee el
 * fichero `.env` de la raíz del proyecto, el mismo que usan Docker Compose y Vite.
 * Valida todas las variables y expone un objeto `config` tipado e inmutable, que
 * es lo único que el resto del código importa (nadie lee `process.env` directamente).
 *
 * Se puede apuntar a otro fichero con la variable de entorno ENV_FILE.
 */
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

/** Carpeta del backend. Funciona igual desde src/ (tsx) que desde dist/ (node). */
export const BACKEND_ROOT = path.resolve(import.meta.dirname, '..', '..');
/** Raíz del proyecto: el directorio anterior al backend. */
export const PROJECT_ROOT = path.resolve(BACKEND_ROOT, '..');
/** Ruta del .env que se consulta. */
export const ENV_FILE_PATH = process.env.ENV_FILE
  ? path.resolve(process.env.ENV_FILE)
  : path.join(PROJECT_ROOT, '.env');

const envFileLoaded = fs.existsSync(ENV_FILE_PATH);
if (envFileLoaded) {
  dotenv.config({ path: ENV_FILE_PATH, quiet: true });
}

/** Un valor vacío en el .env (`CLAVE=`) se trata como "no definido" para que aplique el default. */
const emptyToUndefined = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

const str = (fallback: string) => z.preprocess(emptyToUndefined, z.string().default(fallback));
const int = (fallback: number) =>
  z.preprocess(emptyToUndefined, z.coerce.number().int().nonnegative().default(fallback));
const num = (fallback: number) =>
  z.preprocess(emptyToUndefined, z.coerce.number().nonnegative().default(fallback));
const bool = (fallback: boolean) =>
  z.preprocess(
    emptyToUndefined,
    z
      .enum(['true', 'false', '1', '0', 'yes', 'no'])
      .default(fallback ? 'true' : 'false')
      .transform((v) => v === 'true' || v === '1' || v === 'yes'),
  );

const EnvSchema = z.object({
  NODE_ENV: z.preprocess(
    emptyToUndefined,
    z.enum(['development', 'production', 'test']).default('development'),
  ),

  FAL_KEY: str(''),
  /** Opcional: clave con permiso BILLING para leer el coste real. Vacía = se usa FAL_KEY. */
  FAL_BILLING_KEY: str(''),
  FAL_UPLOAD_CACHE_HOURS: num(24),

  BACKEND_HOST: str('127.0.0.1'),
  BACKEND_PORT: int(4000),
  CORS_ORIGIN: str('http://localhost:5173'),

  DB_HOST: str('127.0.0.1'),
  DB_PORT: int(3307),
  DB_NAME: str('fal_dashboard'),
  DB_USER: str('fal_user'),
  DB_PASSWORD: str(''),
  DB_POOL_SIZE: int(10),
  DB_AUTO_MIGRATE: bool(true),

  STORAGE_DRIVER: z.preprocess(emptyToUndefined, z.enum(['database', 'local']).default('database')),
  STORAGE_LOCAL_DIR: str('storage'),
  MAX_UPLOAD_MB: num(25),
});

const parsed = EnvSchema.safeParse(process.env);
if (!parsed.success) {
  console.error(`\n[config] Variables de entorno no válidas en ${ENV_FILE_PATH}:`);
  for (const issue of parsed.error.issues) {
    console.error(`  - ${issue.path.join('.')}: ${issue.message}`);
  }
  process.exit(1);
}
const env = parsed.data;

export const config = Object.freeze({
  envFilePath: ENV_FILE_PATH,
  envFileLoaded,
  nodeEnv: env.NODE_ENV,
  isProduction: env.NODE_ENV === 'production',

  server: {
    host: env.BACKEND_HOST,
    port: env.BACKEND_PORT,
    corsOrigins: env.CORS_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean),
  },

  fal: {
    key: env.FAL_KEY,
    isConfigured: env.FAL_KEY.length > 0,
    uploadCacheMs: env.FAL_UPLOAD_CACHE_HOURS * 60 * 60 * 1000,
    /** Clave para consultar la facturación (coste real de cada petición). */
    billingKey: env.FAL_BILLING_KEY || env.FAL_KEY,
    usesDedicatedBillingKey: env.FAL_BILLING_KEY.length > 0,
  },

  db: {
    host: env.DB_HOST,
    port: env.DB_PORT,
    database: env.DB_NAME,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    poolSize: env.DB_POOL_SIZE,
    autoMigrate: env.DB_AUTO_MIGRATE,
  },

  storage: {
    driver: env.STORAGE_DRIVER,
    localDir: path.resolve(PROJECT_ROOT, env.STORAGE_LOCAL_DIR),
  },

  uploads: {
    maxBytes: Math.round(env.MAX_UPLOAD_MB * 1024 * 1024),
    allowedMimeTypes: ['image/png', 'image/jpeg', 'image/webp'] as const,
  },
});

export type AppConfig = typeof config;
