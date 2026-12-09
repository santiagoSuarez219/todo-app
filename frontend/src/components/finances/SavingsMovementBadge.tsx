import type { SavingsMovement } from '../../types';

// spec-039 (T5): sin tokens nuevos. Aporte = chip verde de `ahorro` con flecha
// hacia arriba; retiro = chip neutro con borde (patrón ModeBadge) con flecha
// hacia abajo. La flecha lleva el significado, no solo el color.

const LABELS: Record<SavingsMovement, string> = {
  aporte: 'Aporte',
  retiro: 'Retiro',
};

const STYLES: Record<SavingsMovement, string> = {
  aporte: 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300',
  retiro:
    'border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300',
};

// ↑ aporte / ↓ retiro
const ARROW_PATH: Record<SavingsMovement, string> = {
  aporte: 'M12 19.5v-15m0 0-6.75 6.75M12 4.5l6.75 6.75',
  retiro: 'M12 4.5v15m0 0 6.75-6.75M12 19.5l-6.75-6.75',
};

interface Props {
  movement: SavingsMovement | null | undefined;
}

export function SavingsMovementBadge({ movement }: Props) {
  if (!movement) return null;
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${STYLES[movement]}`}
      title={movement === 'aporte' ? 'Aporte: aumenta los ahorros' : 'Retiro: sale de los ahorros'}
    >
      <svg
        className="w-3 h-3 shrink-0"
        fill="none"
        stroke="currentColor"
        strokeWidth={2.5}
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <path strokeLinecap="round" strokeLinejoin="round" d={ARROW_PATH[movement]} />
      </svg>
      {LABELS[movement]}
    </span>
  );
}
