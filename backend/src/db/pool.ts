/**
 * Pool de conexiones a MySQL y utilidades de consulta.
 * Los repositorios reciben un `Queryable` (pool o conexión de una transacción),
 * así cualquier operación puede participar en una transacción sin cambiar su código.
 */
import mysql, {
  type Pool,
  type PoolConnection,
  type ResultSetHeader,
  type RowDataPacket,
} from 'mysql2/promise';
import { config } from '../config/env.js';
import { createLogger } from '../core/logger.js';

const log = createLogger('db');

export const pool: Pool = mysql.createPool({
  host: config.db.host,
  port: config.db.port,
  user: config.db.user,
  password: config.db.password,
  database: config.db.database,
  connectionLimit: config.db.poolSize,
  waitForConnections: true,
  enableKeepAlive: true,
  charset: 'UTF8MB4_UNICODE_CI',
  timezone: 'Z',
  decimalNumbers: true,
});

export type Queryable = Pool | PoolConnection;
export type SqlValue = string | number | boolean | Date | Buffer | null;

/** SELECT que devuelve filas tipadas. */
export async function select<T>(db: Queryable, sql: string, params: SqlValue[] = []): Promise<T[]> {
  const [rows] = await db.query<RowDataPacket[]>(sql, params);
  return rows as unknown as T[];
}

/** SELECT de una sola fila (o undefined). */
export async function selectOne<T>(db: Queryable, sql: string, params: SqlValue[] = []): Promise<T | undefined> {
  const rows = await select<T>(db, sql, params);
  return rows[0];
}

/** INSERT / UPDATE / DELETE. */
export async function run(db: Queryable, sql: string, params: SqlValue[] = []): Promise<ResultSetHeader> {
  const [result] = await db.query<ResultSetHeader>(sql, params);
  return result;
}

/**
 * Sentencia preparada (protocolo binario). Se usa para insertar binarios grandes
 * (imágenes), que así no se convierten a hexadecimal dentro del SQL.
 */
export async function runPrepared(db: Queryable, sql: string, params: SqlValue[] = []): Promise<ResultSetHeader> {
  const [result] = await db.execute<ResultSetHeader>(sql, params);
  return result;
}

/** Ejecuta `fn` dentro de una transacción: commit si termina bien, rollback si lanza. */
export async function withTransaction<T>(fn: (conn: PoolConnection) => Promise<T>): Promise<T> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

/** Espera a que MySQL acepte conexiones (útil mientras Docker arranca el contenedor). */
export async function waitForDatabase({ attempts = 20, delayMs = 1500 } = {}): Promise<void> {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      await pool.query('SELECT 1');
      if (attempt > 1) log.info('Conexión con MySQL establecida');
      return;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (attempt === attempts) {
        throw new Error(
          `No se pudo conectar a MySQL en ${config.db.host}:${config.db.port} (${message}). ` +
            '¿Está levantado el contenedor? Ejecuta "npm run db:up" en la raíz del proyecto.',
        );
      }
      log.warn(`MySQL aún no responde (intento ${attempt}/${attempts}): ${message}`);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

/** Convierte TINYINT(1) a boolean. */
export const toBool = (value: unknown): boolean => value === 1 || value === true || value === '1';

/** Las columnas JSON llegan ya parseadas desde mysql2, pero por seguridad aceptamos string. */
export function fromJson<T>(value: unknown, fallback: T): T {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'string') {
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  }
  return value as T;
}
