import { BadRequestException } from '@nestjs/common';

// `PartialType` marca todo como opcional y deja pasar `null`; solo los campos
// que se pueden limpiar lo admiten (spec-041, "Contratos precisados").
export function rejectNulls(dto: object, nullable: readonly string[]): void {
  const invalid = Object.entries(dto)
    .filter(([key, value]) => value === null && !nullable.includes(key))
    .map(([key]) => key);
  if (invalid.length > 0) {
    throw new BadRequestException(`No admiten null: ${invalid.join(', ')}.`);
  }
}

/** Descarta las claves `undefined` (campos no enviados en un PATCH). */
export function definedOnly<T extends object>(dto: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(dto).filter(([, value]) => value !== undefined),
  ) as Partial<T>;
}
