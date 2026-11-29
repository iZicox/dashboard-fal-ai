import type { SqlValue } from '../pool.js';

export type MigrationStatement = string | { sql: string; params: SqlValue[] };

/**
 * Una migración es una lista ordenada de sentencias SQL. Se escriben en TypeScript
 * (y no en .sql) para que viajen compiladas en dist/ sin pasos de copia extra.
 */
export interface Migration {
  /** Identificador ordenable, p. ej. "001_initial_schema". Nunca se renombra una ya aplicada. */
  id: string;
  description: string;
  statements: MigrationStatement[];
}
