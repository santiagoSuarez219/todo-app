import { Navigate } from 'react-router-dom';
import { useBudgets } from '../../../hooks/finances/useBudgets';

/** spec-040 (T6): las rutas viejas de gastos e ingresos llevan al presupuesto del mes. */
export default function CurrentBudgetRedirect() {
  const now = new Date();
  const { data: budgets, isLoading } = useBudgets({ limit: 1 }, now.getFullYear(), now.getMonth() + 1);

  if (isLoading) {
    return <p className="text-sm text-gray-400 dark:text-gray-500">Cargando…</p>;
  }

  const current = budgets?.[0];
  return <Navigate to={current ? `/finances/budgets/${current.id}` : '/finances/budgets'} replace />;
}
