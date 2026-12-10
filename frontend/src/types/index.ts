// ─── Enums (as const — compatible con erasableSyntaxOnly) ────────────────────

export const ProjectStatus = {
  ACTIVE: 'active',
  INACTIVE: 'inactive',
  PAUSED: 'paused',
  COMPLETED: 'completed',
} as const;
export type ProjectStatus = (typeof ProjectStatus)[keyof typeof ProjectStatus];

export const ProjectHorizon = {
  NOW: 'now',
  NEXT: 'next',
  LATER: 'later',
  SOMEDAY: 'someday',
} as const;
export type ProjectHorizon = (typeof ProjectHorizon)[keyof typeof ProjectHorizon];

export const ActivityStatus = {
  PENDING: 'pending',
  IN_PROGRESS: 'in_progress',
  // spec-033: trabajo hecho, pendiente de verificar. Entre IN_PROGRESS y
  // COMPLETED — sin campos asociados.
  TESTING: 'testing',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
  ON_HOLD: 'on_hold',
  // spec-032: coexiste con ON_HOLD, no lo reemplaza.
  WAITING: 'waiting',
} as const;
export type ActivityStatus = (typeof ActivityStatus)[keyof typeof ActivityStatus];

export const Priority = {
  HIGH: 'high',
  MEDIUM: 'medium',
  LOW: 'low',
} as const;
export type Priority = (typeof Priority)[keyof typeof Priority];

export const Energy = {
  HIGH: 'high',
  MEDIUM: 'medium',
  LOW: 'low',
} as const;
export type Energy = (typeof Energy)[keyof typeof Energy];

/** spec-036: modo de colaboración con Claude. `null` en la entidad = sin Claude. */
export const ActivityMode = {
  AUTONOMOUS: 'autonomous',
  COWORK_ASYNC: 'cowork_async',
  COWORK: 'cowork',
} as const;
export type ActivityMode = (typeof ActivityMode)[keyof typeof ActivityMode];

/** spec-036: centinela de consulta (no valor de la entidad) — `mode IS NULL`. */
export const MODE_NONE = 'none' as const;
export type ActivityModeFilterValue = ActivityMode | typeof MODE_NONE;

export const RecurrenceFrequency = {
  DAILY: 'daily',
  WEEKLY: 'weekly',
  BIWEEKLY: 'biweekly',
  MONTHLY: 'monthly',
  YEARLY: 'yearly',
} as const;
export type RecurrenceFrequency = (typeof RecurrenceFrequency)[keyof typeof RecurrenceFrequency];

export type WeekDay = 0 | 1 | 2 | 3 | 4 | 5 | 6;

// ─── Entities ───────────────────────────────────────────────────────────────

export interface Project {
  id: string;
  name: string;
  status: ProjectStatus;
  horizon: ProjectHorizon;
  startDate: string;
  endDate: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Activity {
  id: string;
  name: string;
  description: string | null;
  project: Project | null;
  dueDate: string | null;
  priority: Priority;
  status: ActivityStatus;
  energy: Energy;
  /** spec-036: null = sin Claude (trabajo propio). No se hereda a subtareas. */
  mode: ActivityMode | null;
  parent: Activity | null;
  subtasks: Activity[];
  /** spec-031: reemplaza al booleano `scheduledForToday` — caduca sola. */
  scheduledFor: string | null;
  isTemplate: boolean;
  templateId: string | null;
  recurrenceFrequency: RecurrenceFrequency | null;
  recurrenceDays: WeekDay[] | null;
  recurrenceDayOfMonth: number | null;
  recurrenceEndDate: string | null;
  instanceDate: string | null;
  /** spec-030: oculta la actividad de las vistas activas mientras sea futura. */
  deferUntil: string | null;
  /** Derivado en el backend (spec-028) — nunca se envía en un DTO. */
  completedAt: string | null;
  /** Derivado en el backend (spec-028) — nunca se envía en un DTO. */
  postponementCount: number;
  /** spec-032: solo tienen sentido con status === 'waiting'; el backend los
   * limpia a null en cualquier otro estado. */
  waitingFor: string | null;
  waitingSince: string | null;
  createdAt: string;
  updatedAt: string;
}

// ─── DTOs ────────────────────────────────────────────────────────────────────

export interface CreateProjectDto {
  name: string;
  status?: ProjectStatus;
  horizon?: ProjectHorizon;
  startDate: string;
  endDate?: string | null;
}

export type UpdateProjectDto = Partial<CreateProjectDto>;

export interface CreateActivityDto {
  name: string;
  description?: string | null;
  projectId?: string | null;
  parentId?: string | null;
  dueDate?: string | null;
  priority?: Priority;
  status?: ActivityStatus;
  energy?: Energy;
  /** spec-036: null limpia (sin Claude). */
  mode?: ActivityMode | null;
  scheduledFor?: string | null;
  deferUntil?: string | null;
  waitingFor?: string | null;
  waitingSince?: string | null;
  recurrenceFrequency?: RecurrenceFrequency | null;
  recurrenceDays?: WeekDay[];
  recurrenceDayOfMonth?: number;
  recurrenceEndDate?: string | null;
}

export type UpdateActivityDto = Partial<CreateActivityDto>;

export interface PaginationParams {
  page?: number;
  limit?: number;
}

export interface ActivitySearchParams extends PaginationParams {
  projectId?: string;
}

export interface ScheduleParams {
  year: number;
  month: number;
}

// spec-034: filtros server-side compartidos por GET /activities y
// GET /activities/project/:projectId — deben coincidir con
// `ListActivitiesQueryDto` (backend).
export const DueFilter = {
  OVERDUE: 'overdue',
  NO_DATE: 'no_date',
} as const;
export type DueFilter = (typeof DueFilter)[keyof typeof DueFilter];

export interface ActivityListParams extends PaginationParams {
  /** Uno o varios estados (unión). Se serializa separado por comas. */
  status?: ActivityStatus[];
  dueFilter?: DueFilter;
  /** spec-036: filtra por modo; 'none' = sin Claude. */
  mode?: ActivityModeFilterValue;
  /** Default `false` en el backend — se omite para dejarlo en su default. */
  includeTemplates?: boolean;
  /** Default `false` en el backend — se omite para dejarlo en su default. */
  includeSubtasks?: boolean;
}

export interface ActivitiesSummaryParams {
  projectId?: string;
  /** spec-036: acota todos los conteos a un modo; 'none' = sin Claude. */
  mode?: ActivityModeFilterValue;
  includeTemplates?: boolean;
  includeSubtasks?: boolean;
}

/** Debe coincidir con `ActivitiesSummary` (backend, `activities.service.ts`). */
export interface ActivitiesSummary {
  total: number;
  byStatus: Record<ActivityStatus, number>;
  overdue: number;
  noDate: number;
  /** spec-036: suma = total; `none` = sin Claude. */
  byMode: Record<ActivityModeFilterValue, number>;
}

// ─── Finances — Enums ────────────────────────────────────────────────────────

export const ExpenseType = {
  BASICO: 'basico',
  LUJO: 'lujo',
  AHORRO: 'ahorro',
  PAGO_DEUDA: 'pago_deuda',
  TRABAJO: 'trabajo',
} as const;
export type ExpenseType = (typeof ExpenseType)[keyof typeof ExpenseType];

export const IncomeType = {
  SUELDO: 'sueldo',
  FREELANCE: 'freelance',
  INTERESES: 'intereses',
  DIVIDENDOS: 'dividendos',
  OTRO: 'otro',
} as const;
export type IncomeType = (typeof IncomeType)[keyof typeof IncomeType];

export const AccountType = {
  CORRIENTE: 'corriente',
  AHORROS: 'ahorros',
  DIGITAL: 'digital',
} as const;
export type AccountType = (typeof AccountType)[keyof typeof AccountType];

export const PurchasePriority = {
  ALTA: 'alta',
  MEDIA: 'media',
  BAJA: 'baja',
} as const;
export type PurchasePriority = (typeof PurchasePriority)[keyof typeof PurchasePriority];

export const PurchaseStore = {
  AMAZON: 'amazon',
  TEMU: 'temu',
  MERCADOLIBRE: 'mercadolibre',
  OTRA: 'otra',
} as const;
export type PurchaseStore = (typeof PurchaseStore)[keyof typeof PurchaseStore];

export const PurchaseStatus = {
  PENDIENTE: 'pendiente',
  COMPRADO: 'comprado',
  DESCARTADO: 'descartado',
} as const;
export type PurchaseStatus = (typeof PurchaseStatus)[keyof typeof PurchaseStatus];

// spec-039: movimiento de ahorro y estado de las metas
export const SavingsMovement = {
  APORTE: 'aporte',
  RETIRO: 'retiro',
} as const;
export type SavingsMovement = (typeof SavingsMovement)[keyof typeof SavingsMovement];

export const SavingsGoalStatus = {
  ACTIVA: 'activa',
  COMPLETADA: 'completada',
  CANCELADA: 'cancelada',
} as const;
export type SavingsGoalStatus = (typeof SavingsGoalStatus)[keyof typeof SavingsGoalStatus];

// ─── Finances — Entities ─────────────────────────────────────────────────────

// spec-035: Expense absorbe a BudgetItem — un gasto puede ser solo planeado
// (plannedAmount, sin amount/date), solo ejecutado (amount+date, sin
// plannedAmount) o ambos ("settled"). `executionStatus` es calculado por el
// backend, no se envía en los DTOs de escritura.
export type ExpenseExecutionStatus = 'planned' | 'executed' | 'settled';

export interface Expense {
  id: string;
  description: string;
  amount: number | null;
  date: string | null;
  /** spec-038: fecha planeada de pago (distinta de `date`, la ejecución real). */
  paymentDate?: string | null;
  plannedAmount: number | null;
  type: ExpenseType;
  budget: { id: string; name: string; month: number; year: number } | null;
  creditCard: CreditCard | null;
  /**
   * Presente cuando el gasto es una cuota generada automáticamente por una
   * deuda (spec-026, portado a Expense en spec-035).
   */
  debt?: { id: string } | null;
  installmentNumber?: number | null;
  executionStatus?: ExpenseExecutionStatus;
  /** spec-039: solo con type 'ahorro'; null en cualquier otro tipo. */
  savingsMovement?: SavingsMovement | null;
  /** spec-039: meta de ahorro vinculada (aportes materializados y retiros). */
  savingsGoal?: { id: string; name: string } | null;
  /** spec-041: vehículo al que se atribuye el gasto. */
  vehicle?: { id: string; name: string } | null;
  /** spec-041: lo creó un tanqueo, mantenimiento o peaje (solo en el detalle del presupuesto). */
  generatedByVehicle?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DuplicateExpenseDto {
  month: number;
  year: number;
}

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  bank: string;
  currentBalance: number;
  interestRate: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreditCard {
  id: string;
  name: string;
  bank: string;
  interestRate: number;
  monthlyFee: number;
  totalLimit: number;
  availableLimit: number;
  createdAt: string;
  updatedAt: string;
}

export interface Purchase {
  id: string;
  description: string;
  estimatedPrice: number | null;
  priority: PurchasePriority;
  store: PurchaseStore;
  status: PurchaseStatus;
  url: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Income {
  id: string;
  description: string;
  amount: number;
  date: string;
  type: IncomeType;
  createdAt: string;
  updatedAt: string;
}

// ─── Finances — DTOs ─────────────────────────────────────────────────────────

export interface CreateAccountDto {
  name: string;
  type: AccountType;
  bank: string;
  currentBalance: number;
  interestRate?: number | null;
}

export type UpdateAccountDto = Partial<CreateAccountDto>;

export interface CreateCreditCardDto {
  name: string;
  bank: string;
  interestRate: number;
  monthlyFee: number;
  totalLimit: number;
  availableLimit: number;
}

export type UpdateCreditCardDto = Partial<CreateCreditCardDto>;

export interface CreatePurchaseDto {
  description: string;
  estimatedPrice?: number | null;
  priority?: PurchasePriority;
  store?: PurchaseStore;
  status?: PurchaseStatus;
  url?: string | null;
  notes?: string | null;
}

export type UpdatePurchaseDto = Partial<CreatePurchaseDto>;

// spec-035: amount/date dejan de ser obligatorios — un gasto puede nacer
// solo planeado (plannedAmount, sin amount/date). El backend valida que al
// menos uno de los dos esté presente, y que amount/date vayan juntos.
export interface CreateExpenseDto {
  description: string;
  amount?: number;
  date?: string;
  paymentDate?: string;
  plannedAmount?: number;
  type: ExpenseType;
  budgetId?: string;
  creditCardId?: string | null;
  /** spec-039: solo con type 'ahorro' (default aporte en el backend). */
  savingsMovement?: SavingsMovement;
  /** spec-039: solo con type 'ahorro' y meta activa. */
  savingsGoalId?: string;
  /** spec-041: no aplica a aportes de ahorro. */
  vehicleId?: string;
}

export type UpdateExpenseDto = Partial<
  Omit<CreateExpenseDto, 'amount' | 'date' | 'plannedAmount' | 'paymentDate' | 'savingsGoalId' | 'vehicleId'>
> & {
  /** spec-041: `null` explícito desvincula el gasto de su vehículo. */
  vehicleId?: string | null;
  /** spec-040: `null` explícito vacía el campo (debe quedar plan o ejecución). */
  amount?: number | null;
  date?: string | null;
  plannedAmount?: number | null;
  /** spec-039: `null` explícito desvincula el gasto de su meta. */
  savingsGoalId?: string | null;
  /** spec-038: `null` explícito borra la fecha de pago. */
  paymentDate?: string | null;
};

export interface CreateIncomeDto {
  description: string;
  amount: number;
  date: string;
  type: IncomeType;
}

export type UpdateIncomeDto = Partial<CreateIncomeDto>;

// spec-035: BudgetItem se elimina — un ítem de presupuesto es ahora un
// Expense con plannedAmount y budgetId. TypeBreakdown reemplaza a
// BudgetTypeSummary: planeado y ejecutado ya no se suman en el mismo
// acumulador (esa suma era la causa del doble conteo pre-spec-035).
export interface TypeBreakdown {
  type: ExpenseType;
  planned: number;
  executed: number;
  variance: number;
  plannedPct: number;
  executedPct: number;
}

// spec-038: presupuesto vecino para la navegación anterior/siguiente.
export interface BudgetNeighbor {
  id: string;
  name: string;
  month: number;
  year: number;
}

/** spec-039: retiros de ahorros del mes — fuera de los totales del presupuesto. */
export interface SavingsWithdrawals {
  planned: number;
  executed: number;
  pending: number;
  count: number;
}

export interface Budget {
  previousBudget?: BudgetNeighbor | null;
  nextBudget?: BudgetNeighbor | null;
  id: string;
  name: string;
  month: number;
  year: number;
  expenses: Expense[];
  byType?: TypeBreakdown[];
  totalIncome?: number;
  /** spec-040: ingresos del mes; presente en el detalle del presupuesto. */
  incomes?: Income[];
  plannedTotal?: number;
  executedTotal?: number;
  variance?: number;
  /** spec-039: presente en el detalle del presupuesto. */
  savingsWithdrawals?: SavingsWithdrawals;
  createdAt: string;
  updatedAt: string;
}

// ─── Finances — Budget DTOs ──────────────────────────────────────────────────

// spec-035, decisión 11: el presupuesto nace vacío. Los gastos se agregan
// después vía POST /finances/expenses con `budgetId`.
export interface CreateBudgetDto {
  name: string;
  month: number;
  year: number;
}

export interface UpdateBudgetDto {
  name?: string;
  month?: number;
  year?: number;
}

export interface DuplicateBudgetDto {
  month: number;
  year: number;
  name?: string;
}

export interface DuplicateBudgetResult {
  budget: Budget;
  plannedExpensesCopied: number;
  incomesCopied: number;
}

/** spec-035, decisión 12: borrar un presupuesto borra sus gastos en cascada. */
export interface RemoveBudgetResult {
  executedExpensesRemoved: number;
  executedTotalRemoved: number;
}

export interface CardTotal {
  creditCardId: string;
  name: string;
  planned: number;
  executed: number;
}

export interface MonthlySummary {
  year: number;
  month: number;
  budgetId: string | null;
  totalIncome: number;
  plannedTotal: number;
  executedTotal: number;
  variance: number;
  pendingPlannedTotal: number;
  unplannedTotal: number;
  byType: TypeBreakdown[];
  cardTotals: CardTotal[];
  /** spec-039 */
  savingsWithdrawals?: SavingsWithdrawals;
}

// ─── Finances — Debts ────────────────────────────────────────────────────────

export const DebtStatus = {
  ACTIVE: 'activa',
  PAID: 'pagada',
} as const;
export type DebtStatus = (typeof DebtStatus)[keyof typeof DebtStatus];

export interface NextInstallment {
  number: number;
  month: number;
  year: number;
}

export interface Debt {
  id: string;
  description: string;
  productValue: number;
  installmentValue: number;
  totalInstallments: number;
  initialPayment: number | null;
  /** Derivado del calendario de cuotas por el backend (spec-026) — no se marca a mano. */
  paidInstallments: number;
  status: DebtStatus;
  remainingValue: number;
  startMonth: number;
  startYear: number;
  paidOffAt: string | null;
  nextInstallment: NextInstallment | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateDebtDto {
  description: string;
  productValue: number;
  installmentValue: number;
  totalInstallments: number;
  initialPayment?: number;
  startMonth: number;
  startYear: number;
}

export type UpdateDebtDto = Partial<CreateDebtDto>;

export interface PayOffDebtResult {
  debt: Debt;
  expenseId: string;
  itemsRemoved: number;
}

export interface SyncBudgetItemsResult {
  itemsCreated: number;
  budgetsCreated: number;
}

// ─── Finances — Savings (spec-039) ───────────────────────────────────────────

export interface SavingsFund {
  initialBalance: number;
  initialBalanceDate: string | null;
  balance: number;
  projectedBalance: number;
}

export interface SavingsSummary {
  fund: SavingsFund;
  earmarkedBalance: number;
  earmarkedProjectedBalance: number;
  totalBalance: number;
  projectedTotalBalance: number;
  activeGoalsCount: number;
}

export interface UpdateSavingsFundDto {
  initialBalance?: number;
  initialBalanceDate?: string | null;
}

export interface SavingsGoalNextContribution {
  number: number;
  month: number;
  year: number;
  plannedAmount: number;
}

export interface SavingsGoal {
  id: string;
  name: string;
  targetAmount: number;
  totalMonths: number;
  startMonth: number;
  startYear: number;
  status: SavingsGoalStatus;
  purchaseId: string | null;
  purchase: { id: string; description: string; status: PurchaseStatus } | null;
  notes: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
  contributedAmount: number;
  withdrawnAmount: number;
  balance: number;
  projectedBalance: number;
  progressPct: number;
  contributionsExecuted: number;
  contributionsTotal: number;
  isFullyFunded: boolean;
  nextContribution: SavingsGoalNextContribution | null;
}

export interface SavingsGoalMovement {
  id: string;
  description: string;
  savingsMovement: SavingsMovement;
  plannedAmount: number | null;
  amount: number | null;
  date: string | null;
  paymentDate: string | null;
  installmentNumber: number | null;
  executionStatus: ExpenseExecutionStatus;
  budget: { id: string; name: string; month: number; year: number } | null;
}

export interface SavingsGoalDetail extends SavingsGoal {
  movements: SavingsGoalMovement[];
}

export interface CreateSavingsGoalDto {
  name: string;
  targetAmount: number;
  totalMonths: number;
  startMonth: number;
  startYear: number;
  purchaseId?: string;
  notes?: string;
}

export interface UpdateSavingsGoalDto {
  name?: string;
  targetAmount?: number;
  totalMonths?: number;
  startMonth?: number;
  startYear?: number;
  notes?: string | null;
}

export interface PurchaseSavingsGoalDto {
  amount: number;
  date: string;
  description?: string;
  creditCardId?: string;
}

export interface PurchaseSavingsGoalResult {
  goal: SavingsGoalDetail;
  expenseId: string;
  contributionsRemoved: number;
  /** >0 sobrante enviado al fondo; <0 faltante cubierto por el fondo. */
  fundAdjustment: number;
}

// ─── Pagination ──────────────────────────────────────────────────────────────

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
}

export interface PaginationParams {
  page?: number;
  limit?: number;
}

// ─── Auth (spec-021) ──────────────────────────────────────────────────────

export interface LoginDto {
  email: string;
  password: string;
}

export interface AuthUser {
  email: string;
}

// ─── Vehicles (spec-041) ─────────────────────────────────────────────────────

export const FuelType = {
  CORRIENTE: 'corriente',
  EXTRA: 'extra',
  DIESEL: 'diesel',
} as const;
export type FuelType = (typeof FuelType)[keyof typeof FuelType];

export type FuelPriceSource = 'manual' | 'refuel';

/** Tipos admitidos para los gastos que generan trayectos, tanqueos y mantenimientos. */
export type GeneratedExpenseType = 'basico' | 'lujo' | 'trabajo';

export interface Vehicle {
  id: string;
  name: string;
  plate: string | null;
  fuelType: FuelType;
  cityKmPerGallon: number;
  highwayKmPerGallon: number;
  congestionSpeedKmh: number;
  freeFlowSpeedKmh: number;
  initialOdometer: number | null;
  debtId: string | null;
  isActive: boolean;
  notes: string | null;
  currentOdometer: number | null;
  wearCostPerKm: number;
  currentFuelPrice: number | null;
  realKmPerGallon: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateVehicleDto {
  name: string;
  plate?: string | null;
  fuelType: FuelType;
  cityKmPerGallon: number;
  highwayKmPerGallon: number;
  congestionSpeedKmh?: number;
  freeFlowSpeedKmh?: number;
  initialOdometer?: number | null;
  debtId?: string | null;
  notes?: string | null;
}

export type UpdateVehicleDto = Partial<CreateVehicleDto> & { isActive?: boolean };

export interface FuelPrice {
  id: string;
  fuelType: FuelType;
  pricePerGallon: number;
  effectiveDate: string;
  source: FuelPriceSource;
}

export interface UpsertFuelPriceDto {
  pricePerGallon: number;
  effectiveDate?: string;
}

export interface TripEstimateDto {
  distanceKm: number;
  durationMinutes?: number;
  fuelPricePerGallon?: number;
}

export type SpeedBand = 'congested' | 'mixed' | 'free_flow' | 'unknown';
export type TripWarning = 'NO_DURATION' | 'EMPTY_MAINTENANCE_CATALOG' | 'NO_FUEL_PRICE';

export interface TripEstimate {
  avgSpeedKmh: number | null;
  speedBand: SpeedBand;
  interpolationFactor: number;
  effectiveKmPerGallon: number;
  gallons: number;
  wearCostPerKm: number;
  fuelCost: number | null;
  wearCost: number;
  estimatedCost: number | null;
  costPerKm: number | null;
  warnings: TripWarning[];
  fuelPricePerGallon: number | null;
  fuelPriceSource: 'current' | 'override' | null;
}

export interface MaintenanceItem {
  id: string;
  vehicleId: string;
  name: string;
  intervalKm: number;
  price: number;
  isActive: boolean;
  notes: string | null;
}

export interface CreateMaintenanceItemDto {
  name: string;
  intervalKm: number;
  price: number;
  isActive?: boolean;
  notes?: string | null;
}

export type UpdateMaintenanceItemDto = Partial<CreateMaintenanceItemDto>;

export interface VehicleTrip {
  id: string;
  vehicleId: string;
  date: string;
  description: string;
  origin: string | null;
  destination: string | null;
  distanceKm: number;
  durationMinutes: number | null;
  fuelType: FuelType;
  fuelPricePerGallon: number;
  wearCostPerKm: number;
  avgSpeedKmh: number | null;
  effectiveKmPerGallon: number;
  gallonsEstimated: number;
  fuelCost: number;
  wearCost: number;
  estimatedCost: number;
  tollsAmount: number | null;
  parkingAmount: number | null;
  extrasExpenseId: string | null;
}

export interface CreateTripDto {
  date: string;
  description: string;
  distanceKm: number;
  durationMinutes?: number | null;
  origin?: string | null;
  destination?: string | null;
  tollsAmount?: number | null;
  parkingAmount?: number | null;
  expenseType?: GeneratedExpenseType;
  creditCardId?: string;
}

export type UpdateTripDto = Partial<CreateTripDto> & { recalculateWithCurrentPrices?: boolean };

export interface VehicleRefuel {
  id: string;
  vehicleId: string;
  date: string;
  odometer: number;
  gallons: number;
  pricePerGallon: number;
  totalAmount: number;
  isFullTank: boolean;
  station: string | null;
  expenseId: string | null;
  realKmPerGallon: number | null;
}

export interface CreateRefuelDto {
  date: string;
  odometer: number;
  gallons: number;
  totalAmount: number;
  pricePerGallon?: number;
  isFullTank?: boolean;
  station?: string | null;
  expenseType?: GeneratedExpenseType;
  creditCardId?: string;
}

export type UpdateRefuelDto = Partial<CreateRefuelDto>;

export interface MaintenanceRecord {
  id: string;
  vehicleId: string;
  itemId: string | null;
  date: string;
  odometer: number | null;
  description: string;
  amount: number;
  notes: string | null;
  expenseId: string | null;
}

export interface CreateMaintenanceRecordDto {
  date: string;
  description: string;
  amount: number;
  itemId?: string | null;
  odometer?: number | null;
  notes?: string | null;
  updateCatalogPrice?: boolean;
  expenseType?: GeneratedExpenseType;
  creditCardId?: string;
}

export type UpdateMaintenanceRecordDto = Partial<Omit<CreateMaintenanceRecordDto, 'updateCatalogPrice'>>;

export interface VehicleRecordsParams {
  year?: number;
  month?: number;
  page?: number;
  limit?: number;
}

export interface PlannedExecuted {
  plannedTotal: number;
  executedTotal: number;
}

export interface VehicleMonthlySummary {
  vehicle: { id: string; name: string };
  year: number;
  month: number;
  trips: {
    count: number;
    distanceKm: number;
    estimatedFuelCost: number;
    estimatedWearCost: number;
    estimatedCost: number;
  };
  real: {
    refuels: { count: number; gallons: number; total: number };
    maintenance: { count: number; total: number };
    tripExtras: { total: number };
    fixed: PlannedExecuted;
    debtInstallments: PlannedExecuted;
    executedTotal: number;
    plannedPendingTotal: number;
  };
  realVariableCostPerKm: number | null;
  realKmPerGallon: number | null;
  estimatedVsRealVariable: { estimated: number; real: number; difference: number };
}
