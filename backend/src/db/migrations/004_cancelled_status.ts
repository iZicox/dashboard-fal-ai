import type { Migration } from './types.js';

/** Nuevo estado «cancelled»: la generación se canceló mientras esperaba en la cola de fal. */
export const migration004: Migration = {
  id: '004_cancelled_status',
  description: 'Estado "cancelled" para generaciones canceladas en cola',
  statements: [
    `ALTER TABLE generations
       MODIFY status ENUM('queued','running','completed','failed','cancelled') NOT NULL DEFAULT 'queued'`,
    `ALTER TABLE generation_costs
       MODIFY status ENUM('pending','completed','failed','cancelled') NOT NULL DEFAULT 'pending'`,
  ],
};
