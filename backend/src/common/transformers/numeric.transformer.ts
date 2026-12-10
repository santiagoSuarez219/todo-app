import { ValueTransformer } from 'typeorm';

// Postgres devuelve `decimal` como string; spec-041 los expone como number.
export const numericTransformer: ValueTransformer = {
  to: (value: number | null | undefined) => value,
  from: (value: string | null): number | null =>
    value === null ? null : Number(value),
};
