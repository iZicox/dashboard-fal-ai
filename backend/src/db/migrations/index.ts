import { migration001 } from './001_initial_schema.js';
import { migration002 } from './002_seed_example_template.js';
import { migration003 } from './003_generation_costs.js';
import { migration004 } from './004_cancelled_status.js';
import { migration005 } from './005_social_ad_templates.js';
import type { Migration } from './types.js';

/** Registro ordenado de migraciones. Para añadir una: crea el fichero y añádelo al final. */
export const migrations: Migration[] = [migration001, migration002, migration003, migration004, migration005];
