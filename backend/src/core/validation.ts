import type { z } from 'zod';
import { ValidationError } from './errors.js';

/**
 * Valida `data` con un esquema de zod y devuelve el valor tipado,
 * o lanza ValidationError con la lista de campos incorrectos.
 */
export function parseWith<S extends z.ZodType>(schema: S, data: unknown, message = 'Datos no válidos'): z.infer<S> {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new ValidationError(
      message,
      result.error.issues.map((issue) => ({
        field: issue.path.join('.') || '(raíz)',
        message: issue.message,
      })),
    );
  }
  return result.data;
}
