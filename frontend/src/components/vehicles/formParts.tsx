import type { ReactNode } from 'react';
import { useCreditCards } from '../../hooks/finances/useCreditCards';
import { GENERATED_TYPE_LABELS, btnPrimary, btnSecondary, inputCls } from '../../lib/vehicles';
import type { UseFormRegisterReturn } from 'react-hook-form';

export function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <label className="block">
        <span className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">{label}</span>
        {children}
      </label>
      {hint && <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{hint}</p>}
      {error && <p role="alert" className="text-xs text-red-600 dark:text-red-400 mt-1">{error}</p>}
    </div>
  );
}

export function ErrorBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div role="alert" className="p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded text-sm text-red-700 dark:text-red-300">
      {message}
    </div>
  );
}

export function FormActions({ onCancel, loading, label = 'Guardar' }: { onCancel: () => void; loading?: boolean; label?: string }) {
  return (
    <div className="flex justify-end gap-3 pt-2 border-t border-gray-100 dark:border-gray-700">
      <button type="button" onClick={onCancel} disabled={loading} className={btnSecondary}>
        Cancelar
      </button>
      <button type="submit" disabled={loading} className={btnPrimary}>
        {loading ? 'Guardando…' : label}
      </button>
    </div>
  );
}

/** Tipo y tarjeta del gasto que genera un registro del vehículo. */
export function ExpenseFields({
  expenseType,
  creditCardId,
  editing,
}: {
  expenseType: UseFormRegisterReturn;
  creditCardId: UseFormRegisterReturn;
  /** Al editar no se conoce el valor actual del gasto: vacío = no cambiar. */
  editing: boolean;
}) {
  const { data: creditCards = [] } = useCreditCards();
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <Field label="Tipo de gasto">
        <select {...expenseType} className={inputCls}>
          <option value="">{editing ? 'Sin cambios' : 'Básico (por defecto)'}</option>
          {Object.entries(GENERATED_TYPE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </Field>
      <Field label="Tarjeta (opcional)">
        <select {...creditCardId} className={inputCls}>
          <option value="">{editing ? 'Sin cambios' : 'Sin tarjeta'}</option>
          {creditCards.map((card) => (
            <option key={card.id} value={card.id}>{card.name} ({card.bank})</option>
          ))}
        </select>
      </Field>
    </div>
  );
}
