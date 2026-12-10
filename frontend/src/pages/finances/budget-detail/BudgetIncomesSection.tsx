import { useState } from 'react';
import { useCreateIncome, useDeleteIncome, useUpdateIncome } from '../../../hooks/finances/useIncomes';
import IncomeCard from '../../../components/finances/IncomeCard';
import IncomeForm from '../../../components/finances/IncomeForm';
import Modal from '../../../components/Modal';
import ConfirmDialog from '../../../components/ConfirmDialog';
import type { BudgetPeriod } from '../../../lib/budgetPeriod';
import type { CreateIncomeDto, Income } from '../../../types';

const COP = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 });

interface Props {
  period: BudgetPeriod;
  incomes: Income[];
  totalIncome: number;
}

export function BudgetIncomesSection({ period, incomes, totalIncome }: Props) {
  const { mutateAsync: create, isPending: isCreating } = useCreateIncome();
  const { mutateAsync: update, isPending: isUpdating } = useUpdateIncome();
  const { mutate: remove, isPending: isDeleting } = useDeleteIncome();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Income | null>(null);
  const [toDelete, setToDelete] = useState<Income | null>(null);
  const [error, setError] = useState<string | null>(null);

  function openForm(income: Income | null) {
    setEditing(income);
    setError(null);
    setModalOpen(true);
  }

  function closeModal() {
    setModalOpen(false);
    setEditing(null);
  }

  async function handleSubmit(dto: CreateIncomeDto) {
    try {
      setError(null);
      if (editing) {
        await update({ id: editing.id, dto });
      } else {
        await create(dto);
      }
      closeModal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al guardar el ingreso');
    }
  }

  return (
    <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
      <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-700 flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white">Ingresos del mes</h2>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
            {incomes.length} ingreso{incomes.length !== 1 ? 's' : ''} · {COP.format(totalIncome)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => openForm(null)}
          className="px-3 py-2 text-sm font-medium rounded-lg bg-green-700 dark:bg-green-600 text-white hover:bg-green-800 dark:hover:bg-green-700 transition-colors"
        >
          Registrar ingreso
        </button>
      </div>

      {incomes.length === 0 ? (
        <p className="text-sm text-gray-400 dark:text-gray-500 px-4 py-6 text-center">No hay ingresos en este mes.</p>
      ) : (
        <div className="flex flex-col gap-2 p-4">
          {incomes.map((income) => (
            <IncomeCard key={income.id} income={income} onEdit={openForm} onDelete={setToDelete} />
          ))}
        </div>
      )}

      {modalOpen && (
        <Modal title={editing ? 'Editar ingreso' : 'Nuevo ingreso'} onClose={closeModal}>
          <div className="space-y-4">
            {error && (
              <div role="alert" className="p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded text-sm text-red-700 dark:text-red-300">
                {error}
              </div>
            )}
            <IncomeForm
              initial={editing ?? undefined}
              period={period}
              onSubmit={handleSubmit}
              onCancel={closeModal}
              loading={isCreating || isUpdating}
            />
          </div>
        </Modal>
      )}

      <ConfirmDialog
        open={!!toDelete}
        title="Eliminar ingreso"
        message={`¿Eliminar "${toDelete?.description}"? Esta acción no se puede deshacer.`}
        confirmLabel="Eliminar"
        onConfirm={() => remove(toDelete!.id, { onSuccess: () => setToDelete(null) })}
        onCancel={() => setToDelete(null)}
        loading={isDeleting}
      />
    </div>
  );
}
