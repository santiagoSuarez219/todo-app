# CLAUDE.md — ToDo (Frontend)

> Este archivo es la fuente de verdad técnica para Claude Code al trabajar en
> `frontend/`. La gobernanza del proyecto (git, specs, despliegue, MCPs) vive
> en el `CLAUDE.md` de la raíz — leerlo primero si no se ha hecho en esta sesión.

---

## Inicialización de sesión

1. Leer el `CLAUDE.md` de la raíz del repo (gobernanza y convenciones compartidas).
2. Leer este archivo completo.
3. Leer `DESIGN.md` (siempre que la tarea involucre UI).
4. Listar los specs activos (`[IN PROGRESS]` o `[TESTING]`) en `spec/` (raíz del repo).
5. Confirmar la rama actual con `git status`.

---

## Reglas generales

Ver "Reglas generales" del `CLAUDE.md` raíz — aplican sin cambios aquí
(comunicación en español, no adivinar rutas/imports, cambios quirúrgicos,
leer `DESIGN.md` antes de escribir código de UI, etc.).

---

## Agentes especializados

Viven en `/.claude/agents/` (raíz del monorepo, compartidos con backend).
Leer el archivo del agente antes de invocarlo. Las skills de apoyo
(accesibilidad, React, Tailwind, formularios, etc.) viven en `/.claude/skills/`.

| Agente        | Cuándo invocarlo                                                          |
|---------------|-----------------------------------------------------------------------------|
| `@architect`  | Diseño de specs que impactan el frontend: fases, archivos, sin código     |
| `@reviewer`   | Revisión de código frontend antes de marcar un spec como `[DONE]`        |
| `@tester`     | Preparación de casos de prueba manuales en `docs/testing/`                |
| `@mcp-builder`| Coordina el ajuste de un system prompt en `docs/mcps/` cuando un cambio de UI lo requiere — la modificación real de `mcp.service.ts` la hace sobre `backend/` |

---

## Contexto del proyecto

SPA del proyecto ToDo: gestión de proyectos, actividades (con subtareas y
recurrencia) y finanzas personales (gastos, ingresos, cuentas, tarjetas de
crédito, presupuestos, deudas, lista de deseos). Consume la API REST
del backend (`backend/`). Estado actual: MVP en desarrollo activo.

---

## Stack

| Capa | Tecnología |
|------|-----------|
| Framework | React 19 + Vite + TypeScript |
| Routing | React Router 7 |
| Estado servidor | TanStack React Query v5 (`staleTime: 1min`, `retry: 1`) |
| Formularios | React Hook Form 7 + Zod |
| HTTP | Axios — baseURL: `/api/v1` (proxy a `http://localhost:3003`) |
| Estilos | Tailwind CSS 4 vía `@tailwindcss/vite` |
| Fuente | JetBrains Mono (toda la UI) |

### Comandos

```bash
npm install
npm run dev      # desarrollo
npm run build     # build de producción
npm run lint
```

---

## Dependencias

Ver reglas de dependencias del `CLAUDE.md` raíz (npm, no mezclar managers,
confirmación explícita antes de instalar). No hay reglas adicionales
específicas de este repo.

---

## Variables de entorno

Archivo real (nunca commitear): `frontend/.env.local`

```
VITE_API_URL=http://localhost:3003/api/v1
```

El `api-client.ts` usa `baseURL: '/api/v1'` — Vite hace proxy al backend en desarrollo.

---

## Base de datos

No aplica — el frontend no accede a la base de datos directamente, solo a
través de la API REST del backend.

---

## Backend y/o APIs

Backend propio (NestJS) del mismo proyecto, en `backend/`. Detalle completo
de rutas y lógica de negocio: ver `backend/CLAUDE.md`.

- Base URL desarrollo: `http://localhost:3003/api/v1`
- Base URL producción: `{{url de producción — ver Despliegue en CLAUDE.md raíz}}`
- Autenticación: no implementada — app de uso personal, sin token.
- Todas las respuestas vienen envueltas: `{ statusCode, message, data }` — el
  cliente Axios/hooks debe leer `.data.data`.

### Projects — `/projects`

| Método | Ruta | Descripción | Params |
|--------|------|-------------|--------|
| `GET` | `/projects` | Listar proyectos | `?status=` (opcional) |
| `GET` | `/projects/:id` | Obtener proyecto | UUID |
| `POST` | `/projects` | Crear proyecto | body: `CreateProjectDto` |
| `PATCH` | `/projects/:id` | Actualizar proyecto | UUID + body |
| `DELETE` | `/projects/:id` | Eliminar proyecto (204) | UUID |

### Activities — `/activities`

| Método | Ruta | Descripción | Params |
|--------|------|-------------|--------|
| `GET` | `/activities` | Listar (paginado). **Excluye plantillas y subtareas por defecto** — `?includeTemplates=`/`?includeSubtasks=` para incluirlas. Acepta `?status=` (uno o varios, separados por coma) y `?dueFilter=overdue\|no_date` (spec-034) | `?page=&limit=&status=&dueFilter=&mode=&includeTemplates=&includeSubtasks=` |
| `GET` | `/activities/summary` | Conteo por estado (los 7 valores, con 0 en los ausentes) + `overdue` + `noDate` + `total`, sin traer filas (spec-034) | `?projectId=&mode=&includeTemplates=&includeSubtasks=` (+ `byMode`, spec-036) |
| `GET` | `/activities/today` | Actividades de hoy (`dueDate` o `scheduledForToday`) | paginación |
| `GET` | `/activities/tomorrow` | Actividades de mañana | paginación |
| `GET` | `/activities/this-week` | Actividades semana actual (Lun–Dom) | paginación |
| `GET` | `/activities/overdue` | Vencidas (`dueDate < hoy`, status ≠ completed) | paginación |
| `GET` | `/activities/without-project` | Sin proyecto asociado. Excluye plantillas y subtareas (spec-034) | paginación |
| `GET` | `/activities/project/:projectId` | Por proyecto (UUID). Mismos filtros y mismo comportamiento por defecto que `GET /activities` (spec-034) | paginación + filtros |
| `GET` | `/activities/priority/:priority` | Por prioridad (`high` \| `medium` \| `low`) | paginación |
| `GET` | `/activities/status/:status` | Por status | paginación |
| `GET` | `/activities/search/:query` | Búsqueda por nombre/descripción/proyecto | paginación |
| `GET` | `/activities/:id` | Obtener actividad (incluye project, parent, subtasks) | UUID |
| `GET` | `/activities/:id/subtasks` | Subtareas de una actividad | UUID + paginación |
| `GET` | `/activities/:id/instances` | Instancias de una plantilla recurrente | UUID |
| `POST` | `/activities` | Crear actividad / subtarea / plantilla recurrente | body: `CreateActivityDto` |
| `PATCH` | `/activities/:id` | Actualizar actividad | UUID + body |
| `DELETE` | `/activities/:id` | Eliminar actividad (204) | UUID |
| `DELETE` | `/activities/:id/future-instances` | Cancelar instancias futuras pendientes (204) | UUID |

> No existe el campo `type` (`task` \| `reminder`) ni la ruta
> `GET /activities/type/:type` — eliminados en spec-027 (versiones anteriores
> de este archivo los mencionaban por error; corregido en spec-034). Tampoco
> existen `actionDate`, `device`, `duration`, `durationUnit`, `location` ni
> `automatizacion` — fueron eliminados del modelo (ver `backend/CLAUDE.md`).

**Paginación** — query params: `page` (default 1) · `limit` (default 20, max 100)

### Finanzas — `/expenses`, `/incomes`, `/purchases`, `/accounts`, `/credit-cards`, `/budgets`, `/debts`

CRUD estándar por recurso, más `GET /budgets/monthly-summary?year=&month=`,
`POST /debts/:id/pay-off` (pago total) y `POST /debts/:id/sync-budget-items`
— desde spec-026 no existe pago de cuota individual. Desde spec-035 no
existen `POST/PATCH/DELETE /budgets/:id/items[...]`: un ítem de presupuesto
es un `Expense` con `plannedAmount` + `budgetId`, gestionado con los
endpoints estándar de `/expenses`. Detalle completo: ver `backend/CLAUDE.md`.

---

## Arquitectura y patrones internos

```
src/
├── components/          # Componentes reutilizables (sin lógica de negocio)
│   ├── layout/           # MainLayout, Sidebar, Tabbar
│   ├── finances/         # Cards y forms de cada recurso financiero
│   └── vehicles/         # Cards, forms y calculadora de vehículos
├── pages/                # Vistas por ruta
│   ├── finances/         # Dashboard y vistas por recurso financiero
│   └── vehicles/         # Lista y detalle (pestañas en detail/)
├── hooks/                # Custom hooks (React Query)
│   ├── finances/         # Un hook por recurso financiero
│   └── vehicles/         # Vehículos, precios y sub-recursos
├── services/             # Llamadas HTTP puras (sin React)
│   ├── finances/         # Un servicio por recurso financiero
│   └── vehicles/         # Vehículos, precios y sub-recursos
├── lib/                  # api-client.ts (Axios) y query-client.ts
└── types/index.ts        # Enums, interfaces y DTOs — única fuente de verdad
```

**Reglas:**
- `src/services/` (y `services/finances/`) — funciones async puras, sin React, sin hooks
- `src/hooks/` (y `hooks/finances/`) — envuelven servicios con `useQuery` / `useMutation`
- Las mutations invalidan query keys relevantes en `onSuccess`
- Tipos en `src/types/index.ts` — única fuente de verdad, deben coincidir
  exactamente con los DTOs/entidades reales del backend

### Capas

```
Pages
  └── Hooks (React Query)
        └── Services (async puras)
              └── api-client (Axios)
                    └── GET/POST/PATCH/DELETE /api/v1/...
```

### Rutas del Frontend

| Ruta | Componente | Descripción |
|------|-----------|-------------|
| `/` | `Dashboard` | Overview / estadísticas |
| `/projects` | `ProjectList` | CRUD de proyectos |
| `/projects/:id` | `ProjectDetail` | Proyecto + sus actividades |
| `/activities/today` | `TodayView` | Actividades de hoy |
| `/activities/this-week` | `WeekView` | Actividades de la semana |
| `/activities/overdue` | `OverdueView` | Actividades vencidas |
| `/activities/backlog` | `BacklogView` | Actividades sin fecha |
| `/activities/schedule` | `ScheduleView` | Cronograma — calendario mensual |
| `/finances` | `FinancesDashboard` | Overview financiero |
| `/finances/expenses` | `CurrentBudgetRedirect` | Redirige al presupuesto del mes (spec-040) |
| `/finances/incomes` | `CurrentBudgetRedirect` | Redirige al presupuesto del mes (spec-040) |
| `/finances/purchases` | `PurchasesView` | Lista de deseos |
| `/finances/accounts` | `AccountsView` | Cuentas |
| `/finances/credit-cards` | `CreditCardsView` | Tarjetas de crédito |
| `/finances/cdts` | `Navigate` | Redirige a `/finances` (spec-040) |
| `/finances/budgets` | `BudgetsView` | Presupuestos |
| `/finances/budgets/:id` | `BudgetDetailView` | Detalle de presupuesto — botones anterior/siguiente (spec-038, vienen en `previousBudget`/`nextBudget`), gastos ordenados por el backend, columnas "Fecha de pago" y "Fecha ejecución", resaltado ≈1,5 s de la fila guardada; el wrapper usa `key={id}` para reiniciar el estado local al cambiar de presupuesto |
| `/finances/debts` | `DebtsView` | Deudas |
| `/finances/savings` | `SavingsView` | Ahorros (spec-039) — saldo total / fondo general / apartado en metas / proyectado, editor del saldo inicial, metas activas (completadas y canceladas colapsables) y movimientos del fondo del mes |
| `/finances/savings/goals/:id` | `SavingsGoalDetailView` | Detalle de meta (spec-039) — progreso, calendario de aportes, otros movimientos y acciones Editar / Registrar compra / Cancelar / Eliminar |

| `/vehicles` | `VehiclesView` | Vehículos (spec-041) — tarjetas con resumen del mes, archivados y precios de combustible. Fuera de `FinancesLayout` (usable en móvil) |
| `/vehicles/:id` | `VehicleDetailView` | Detalle (spec-041) — pestañas Resumen (calculadora y estimado vs real), Trayectos, Tanqueos, Mantenimiento y Configuración, con navegación por mes |

Todas las rutas están dentro de `<MainLayout>` (sidebar + navbar). Las rutas
`/finances/*` están envueltas además en un layout que oculta la sección en
móvil (`FinancesLayout` en `App.tsx`) — finanzas solo es usable en desktop.

### Tipos e Interfaces (`src/types/index.ts`)

#### Enums (as const)

```ts
ProjectStatus:        'active' | 'inactive' | 'paused' | 'completed'
ActivityStatus:       'pending' | 'in_progress' | 'testing' | 'completed' | 'cancelled' | 'on_hold' | 'waiting'
Priority:             'high' | 'medium' | 'low'
Energy:               'high' | 'medium' | 'low'
ActivityMode:         'autonomous' | 'cowork_async' | 'cowork'   (spec-036; Activity.mode puede ser null = sin Claude)
RecurrenceFrequency:  'daily' | 'weekly' | 'biweekly' | 'monthly' | 'yearly'
ExpenseType:          'basico' | 'lujo' | 'ahorro' | 'pago_deuda' | 'trabajo'
IncomeType:           'sueldo' | 'freelance' | 'intereses' | 'dividendos' | 'otro'
AccountType:          'corriente' | 'ahorros' | 'digital'
PurchasePriority:     'alta' | 'media' | 'baja'
PurchaseStore:        'amazon' | 'temu' | 'mercadolibre' | 'otra'
PurchaseStatus:       'pendiente' | 'comprado' | 'descartado'
DebtStatus:           'activa' | 'pagada'
SavingsMovement:      'aporte' | 'retiro'   (spec-039; solo con ExpenseType 'ahorro')
SavingsGoalStatus:    'activa' | 'completada' | 'cancelada'   (spec-039)
```

#### Interfaces principales

```ts
interface Project {
  id: string; name: string; status: ProjectStatus;
  startDate: string; endDate: string | null;
  createdAt: string; updatedAt: string;
}

interface Activity {
  id: string; name: string; description: string | null;
  project: Project | null; parent: Activity | null; subtasks: Activity[];
  dueDate: string | null;
  priority: Priority; status: ActivityStatus; energy: Energy;
  // ⚠️ Deuda de documentación registrada en spec/backlog.md (spec-034): este
  // bloque también arrastra `scheduledForToday`/`notionUrl`/`isRecurring` y
  // le faltan varios campos vigentes (`scheduledFor`, `deferUntil`,
  // `waitingFor`/`waitingSince`, `completedAt`, `postponementCount`) — ver
  // `types/index.ts` como fuente de verdad real, no este snippet.
  isTemplate: boolean; templateId: string | null;
  recurrenceFrequency: RecurrenceFrequency | null;
  recurrenceDays: WeekDay[] | null; recurrenceDayOfMonth: number | null;
  recurrenceEndDate: string | null; instanceDate: string | null;
  createdAt: string; updatedAt: string;
}
```

Las entidades y DTOs financieros (`Expense`, `Income`, `Purchase`, `Account`,
`CreditCard`, `Budget`, `Debt`, `MonthlySummary`, `CardTotal`) viven en
el mismo archivo — consultarlo directamente antes de asumir un shape, no
reproducirlo aquí para evitar que ambos se desincronicen. Desde spec-035 no
existe `BudgetItem`: un ítem de presupuesto es un `Expense` con
`plannedAmount` + `budgetId` (ver `Expense`, que ahora también incluye
`plannedAmount`, `budget`, `debt`, `installmentNumber` y `executionStatus`).
Desde spec-039 `Expense` suma `savingsMovement` y `savingsGoal: {id,name}|null`;
`Budget`/`MonthlySummary` suman `savingsWithdrawals`; y existen `SavingsSummary`,
`SavingsFund`, `SavingsGoal`, `SavingsGoalDetail` y sus DTOs.

---

## Componentes existentes

### Layout
- `components/layout/MainLayout.tsx` — wrapper con sidebar y navbar
- `components/layout/Sidebar.tsx` — navegación lateral
- `components/layout/Tabbar.tsx` — navegación inferior (mobile)

### Compartidos
- `ActivityCard.tsx`, `ActivityForm.tsx` (React Hook Form + Zod)
- `ProjectForm.tsx`
- `ConfirmDialog.tsx`, `EmptyState.tsx`, `Modal.tsx`, `Pagination.tsx`
- `PriorityBadge.tsx`, `StatusBadge.tsx`, `EnergyIndicator.tsx`
- `ModeBadge.tsx`, `ActivityModeFilter.tsx` (spec-036) — chip y filtro del modo de colaboración con Claude; catálogo en `lib/activityModeFilters.ts`

### Cronograma (`components/schedule/`)
- `MonthNavigator.tsx`, `MonthCalendar.tsx`, `CalendarDayCell.tsx`,
  `ActivityChip.tsx`, `DayActivitiesModal.tsx` — vista de calendario mensual
  (spec-025), consumidos por `pages/ScheduleView.tsx`. Lógica pura de fechas
  en `lib/calendar.ts`.
- `ProjectFilter.tsx` — selector único de proyecto (ampliación spec-025),
  100% client-side sobre los datos ya cargados del mes. El tipo
  `ProjectFilterValue` y el predicado `matchesProjectFilter` viven en
  `lib/scheduleFilters.ts` (no en `ProjectFilter.tsx`, para no romper Fast
  Refresh — `react-refresh/only-export-components` exige que un archivo de
  componente solo exporte el componente; tampoco en `types/index.ts` por ser
  estado de UI sin contraparte en el backend).

### Finanzas (`components/finances/`)
- Un `*Card.tsx` + `*Form.tsx` por recurso: `Account`, `CreditCard`,
  `Debt`, `Income`, `Purchase`, más `ExpenseForm.tsx` y `BudgetForm.tsx`.
- **Presupuesto unificado (spec-040):** `BudgetDetailView` orquesta
  `pages/finances/budget-detail/`: `BudgetExpensesTable` (registrar, buscar,
  filtrar, editar —vaciar un campo envía `null`—, duplicar y borrar gastos),
  `BudgetIncomesSection` (CRUD de ingresos del mes, que llegan en
  `budget.incomes`), `CurrentBudgetRedirect` y `expenseDisplay.ts`. Utilidades
  de mes en `lib/budgetPeriod.ts`. Las mutations de ingresos invalidan
  `['budgets']`.
- `PlannedExpenseForm.tsx` (spec-035, reemplaza a `BudgetItemForm.tsx`):
  agrega un gasto planeado a un presupuesto — crea un `Expense` con
  `plannedAmount` + `budgetId`, sin `amount`/`date`. Desde spec-038 incluye
  un campo opcional "Fecha de pago" (`paymentDate`; vacío → `undefined`).
- **Ahorros (spec-039):**
  - `SavingsGoalCard` (tarjeta enlazada al detalle), `SavingsGoalForm`
    (RHF + Zod; `mode='create'` con `purchase?` para precargar desde un deseo,
    `mode='edit'` que envía solo los campos modificados),
    `SavingsGoalPurchaseForm` (muestra el saldo de la meta y el ajuste estimado
    al fondo = saldo − monto real), `SavingsFundForm` (saldo inicial ≥ 0 y fecha),
    `SavingsMovementBadge` (chip aporte ↑ / retiro ↓, ver `DESIGN.md`).
  - `ExpenseForm`/`PlannedExpenseForm`: con tipo `ahorro` muestran el selector
    Aporte/Retiro y la meta activa opcional; ambos se limpian al salir de `ahorro`.
  - `BudgetExpensesTable`: badge de movimiento y "Meta: <nombre>";
    en la edición inline el tipo y el movimiento se bloquean en un aporte
    materializado (`isMaterializedContribution` en `lib/savings.ts`, regla T3).
  - `BudgetDetailView`: bloque "A sacar de ahorros este mes" (planeado /
    ejecutado / pendiente) solo si `savingsWithdrawals.count > 0`; los retiros no
    entran en los totales. `BudgetsView`: la advertencia de borrado menciona los
    aportes de meta.
  - `PurchaseCard`/`PurchasesView`: acción "Crear meta" (deseo `pendiente` sin
    meta activa) y chip "Meta: <nombre>" vía mapa `purchaseId → meta` con
    `useSavingsGoals()` (T6).
- **Hooks y servicios de ahorros:** `services/finances/savings.service.ts` y
  `savings-goals.service.ts` (normalizan decimales con `Number()`),
  `hooks/finances/useSavings.ts` (`['savings','summary']`) y
  `useSavingsGoals.ts` (`['savings','goals',status ?? 'all']` / `['savings','goals',id]`).
  Las mutations de metas invalidan `['savings']`, `['budgets']` y `['expenses']`
  (`purchase` además `['purchases']`); las de `useExpenses`, `useDeleteBudget` y
  `useDuplicateBudget` también invalidan `['savings']`. `useExpenses` acepta los
  filtros `type`, `savingsMovement` y `savingsGoalId`.
- `lib/savings.ts`: meses, formato COP (hasta 2 decimales), etiquetas/colores de
  estado de meta y `isMaterializedContribution`.

### Vehículos (spec-041)
- `components/vehicles/`: `VehicleCard`, `VehicleForm`, `FuelPricesPanel`,
  `TripForm`, `TripCostCalculator` (`useQuery` + debounce, no persiste),
  `RefuelForm`, `MaintenanceItemForm`, `MaintenanceRecordForm`,
  `VehicleMonthlySummaryCard`, `VehicleSelect` y `VehicleChip` (gastos),
  `formParts`.
- Los formularios validan números como texto (`numberText` en
  `lib/vehicles.ts`) y en edición envían solo lo cambiado; solo envían `null`
  en los campos que el backend permite limpiar.
- Todas las queries cuelgan de `['vehicles']` (precios en `['fuel-prices']`).
  Trayectos, tanqueos y mantenimientos invalidan `budgets` y `expenses`; las
  mutations de gastos, presupuestos y deudas invalidan `vehicles`.

---

## Sistema de Diseño

Ver `DESIGN.md` — paleta, tokens semánticos, tipografía, dark mode y clases
de componentes UI. Leerlo antes de escribir código de UI, siempre.

---

## MCPs del proyecto

El frontend no expone MCPs propios. El único servidor MCP (`todo-api`) vive
en `backend/src/mcp/mcp.service.ts`. Si un cambio de frontend introduce un
concepto de dominio que un agente debería entender, coordinar con
`@mcp-builder` (ver tabla de agentes arriba) y actualizar el system prompt
correspondiente en `docs/mcps/` — reglas completas en el `CLAUDE.md` raíz.

---

## Convenciones de código

- Nunca llamar servicios directamente desde páginas — siempre usar hooks
- Nuevos hooks en `src/hooks/`, nuevos servicios en `src/services/`
- Tipos nuevos van en `src/types/index.ts`
- Los formularios usan React Hook Form + Zod (`resolver: zodResolver(schema)`)
- Fechas se manejan como strings ISO 8601 (`YYYY-MM-DD` o datetime completo)
- IDs son UUIDs — usar `ParseUUIDPipe` en backend, `string` en frontend
- Respuestas del backend siempre extraer `.data.data` (doble wrap por `TransformInterceptor`)
- Exportaciones: preferir **named exports**; default export solo para páginas
- No usar `any` salvo que sea absolutamente inevitable; documentarlo con `// TODO: type this`

---

## Testing

- No hay tests automatizados en frontend actualmente.
- Validación por casos manuales en `docs/testing/test-NNN.md`, preparados con
  `@tester` (`/.claude/agents/`) y ejecutados por el usuario.
- Antes de cerrar una tarea de UI, verificar manualmente el golden path y los
  casos borde relevantes (ver skill `/verify` si aplica).

---

## Specs de funcionalidades

Ubicación, nomenclatura, estados y estructura mínima: ver `CLAUDE.md` raíz.
Los specs que impactan el frontend se diseñan con `@architect` y se revisan
con `@reviewer` (`/.claude/agents/`) antes de marcarlos `[DONE]`.

---

## Despliegue

Ver sección "Despliegue" del `CLAUDE.md` raíz — infraestructura (Vercel),
checklist y proceso paso a paso son los mismos para todo el ecosistema.
Verificar siempre que `VITE_API_URL` en Vercel apunte a producción, no a
`localhost`.

---

## Acciones prohibidas

Ver "Acciones prohibidas" del `CLAUDE.md` raíz — aplican sin cambios aquí.

---

## Archivos Clave

| Archivo | Rol |
|---------|-----|
| `src/App.tsx` | Definición de rutas |
| `src/types/index.ts` | Enums, interfaces, DTOs |
| `src/lib/api-client.ts` | Instancia Axios + interceptor de errores |
| `src/lib/query-client.ts` | Configuración React Query |
| `src/services/activities.service.ts` | Llamadas HTTP de actividades |
| `src/services/projects.service.ts` | Llamadas HTTP de proyectos |
| `src/services/finances/*.service.ts` | Llamadas HTTP por recurso financiero |
| `src/hooks/useActivities.ts` | React Query hooks — actividades |
| `src/hooks/useProjects.ts` | React Query hooks — proyectos |
| `src/hooks/finances/*.ts` | React Query hooks por recurso financiero |
| `src/lib/savings.ts` | Utilidades compartidas de ahorros (spec-039) |
| `src/index.css` | Tokens de diseño Tailwind v4 + dark mode |
