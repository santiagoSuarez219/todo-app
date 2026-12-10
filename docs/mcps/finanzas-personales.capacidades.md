# Capacidades del MCP `todo-api` — dominio financiero

> **Qué es este archivo.** Un inventario de lo que el servidor MCP `todo-api`
> puede hacer **hoy** en el área de finanzas: las 64 herramientas expuestas,
> sus parámetros exactos y sus límites. Es una referencia descriptiva, no un
> system prompt — para las instrucciones de comportamiento del agente, ver
> [`finanzas-personales.system-prompt.md`](./finanzas-personales.system-prompt.md).
>
> **Alcance:** solo finanzas. El mismo servidor expone además ~26 herramientas
> de proyectos y actividades que aquí se omiten a propósito; están en
> [`asistente-personal.system-prompt.md`](./asistente-personal.system-prompt.md).
>
> **Verificado el 2026-09-05** contra `tools/list` del servidor en ejecución,
> después del despliegue de v2.0.0 (spec-035). Los nombres de parámetro de
> abajo son los reales, no los inferidos.
>
> **Actualizado el 2026-12-09 (spec-039: ahorros y metas, 42 → 50 tools).** Los
> cambios de spec-039 se escribieron contra `mcp.service.ts`; pendiente
> re-verificar contra `tools/list` tras el despliegue (`TC-MCP-039-025`).
>
> **Actualizado el 2026-12-10 (spec-040: presupuesto unificado, 50 → 44 tools).**
> Se eliminan las 6 tools de CDT; gastos e ingresos crean el presupuesto del mes
> si falta. Escrito contra `mcp.service.ts`; pendiente verificar contra
> `tools/list` (`TC-MCP-040`).
>
> **Actualizado el 2026-12-10 (spec-041: vehículos, +20 tools, 44 → 64).**
> Pendiente verificar contra `tools/list` del servidor en ejecución
> (`TC-MCP-041`).

---

## Conexión

| | |
|---|---|
| Endpoint | `POST /mcp` (JSON-RPC 2.0 + SSE) — fuera del prefijo `/api/v1` |
| Autenticación | `Authorization: Bearer <MCP_API_KEY>` |
| Producción | `https://steadfast-ambition-production.up.railway.app/mcp` |
| Local | `http://localhost:3003/mcp` |
| Rate limit | 10 peticiones/minuto, global (`ThrottlerModule` en `app.module.ts`) |

La API key es independiente del login de usuario. Sin ella, `401`.

---

## El modelo que hay que entender antes de usar nada

Desde spec-035 **no existe la entidad "ítem de presupuesto"**. Un presupuesto
es, literalmente, un conjunto de gastos. Y un gasto lleva plan y ejecución en
la misma fila:

| Estado | Condición | Significa |
|---|---|---|
| `planned` | `plannedAmount` presente, `amount` nulo | Lo tengo presupuestado, no lo pagué |
| `executed` | `amount` presente, `plannedAmount` nulo | Lo pagué, no estaba presupuestado |
| `settled` | Ambos presentes | Lo presupuesté y lo pagué |

`executionStatus` no es una columna: se deriva al leer. Dos invariantes lo
protegen en la base de datos —un gasto nunca puede quedar sin ningún monto, y
`amount`/`date` van siempre juntos— así que la herramienta rechaza los
payloads inconsistentes en vez de crear filas a medias.

**Consecuencia para agregados:** planeado y ejecutado se reportan **siempre por
separado**. No hay ningún total combinado, precisamente porque sumarlos contaba
dos veces el mismo gasto.

**Ahorros (spec-039):** todo gasto `ahorro` es un *movimiento*:
`savingsMovement = 'aporte'` (default; aumenta ahorros y **sí** cuenta como
gasto del mes) o `'retiro'` (sale de ahorros y **no** suma a `plannedTotal`,
`executedTotal`, `variance` ni `byType` del mes). Un gasto puede vincularse a
una **meta de ahorro** (`savingsGoalId`). Las metas materializan sus aportes
mensuales como gastos planeados, igual que las deudas con sus cuotas.

**Regla de anclaje mensual:** un gasto pertenece al mes de su presupuesto, no
al de su fecha. Un gasto planeado en junio y pagado el 2 de julio sigue
contando en junio.

**Presupuesto automático (spec-040):** todo gasto pertenece a un presupuesto.
Si el mes de la fecha de un gasto o ingreso no tiene uno, se crea vacío con
nombre `Presupuesto <Mes> <Año>`.

---

## Herramientas

`*` = parámetro obligatorio.

### Gastos — 6 herramientas

| Herramienta | Parámetros | Qué hace |
|---|---|---|
| `list_expenses` | `page`, `limit`, `year`, `month`, `creditCardId`, `budgetId`, `planned`, `executed`, `search`, `type`, `savingsMovement`, `savingsGoalId`, `vehicleId` | Lista con filtros (se combinan). Cada gasto trae `savingsMovement`, `savingsGoal` y `vehicle` (`{id, name}` o `null`). `planned`/`executed` son booleanos que filtran por `amount IS NULL` / `IS NOT NULL`; en `false` **no filtran nada** (no son lo inverso entre sí) |
| `get_expense` | `id*` | Un gasto, con su presupuesto, tarjeta, vehículo y vínculo de deuda |
| `create_expense` | `description*`, `type*`, `amount`, `date`, `plannedAmount`, `budgetId`, `creditCardId`, `paymentDate`, `savingsMovement`, `savingsGoalId`, `vehicleId` | Crea en cualquiera de los tres estados. `vehicleId`: 404 si no existe, 400 en un aporte de ahorro. `savingsMovement`/`savingsGoalId` solo con `type: 'ahorro'` (400 si no); sin movimiento, un `ahorro` es `aporte`; la meta debe estar `activa`. **No** usar para los aportes de una meta: los crea `create_savings_goal`. Requiere `date` o `budgetId` (error si faltan ambos). Sin `budgetId`, se vincula al presupuesto del mes de `date`, **creándolo si falta** |
| `update_expense` | `id*`, `description`, `amount`, `date`, `plannedAmount`, `type`, `budgetId`, `creditCardId`, `paymentDate`, `savingsMovement`, `savingsGoalId`, `vehicleId` | `vehicleId: null` desvincula; 400 al cambiarlo o quitarlo en un gasto generado por tanqueo, mantenimiento o extras. Mandar `amount`+`date` juntos es cómo se "registra la ejecución" de un planeado. `budgetId: null` es error (400); cambiar `date` no mueve de presupuesto a un gasto que ya tiene uno; `savingsGoalId: null` desvincula de la meta (el saldo pasa al fondo). Cambiar `type` fuera de `ahorro` limpia movimiento y meta. **Un aporte materializado por una meta está bloqueado:** cambiar `type`, `savingsMovement`, `savingsGoalId` o `budgetId` da 400 (montos y fechas sí se editan) |
| `delete_expense` | `id*` | Elimina. Si lo generó un tanqueo, mantenimiento o extras, el registro queda sin gasto vinculado y deja de contar como real |
| `duplicate_expense` | `expenseId*`, `month*`, `year*` | Clona **todo**, ejecución incluida, con la fecha desplazada al mes destino, cuyo presupuesto crea si falta. Copia `savingsMovement` y `vehicleId`, pero **no** `savingsGoalId` |

### Ingresos — 5 herramientas

| Herramienta | Parámetros |
|---|---|
| `list_incomes` | `page`, `limit` |
| `get_income` | `id*` |
| `create_income` | `description*`, `amount*`, `date*`, `type*` |
| `update_income` | `id*`, `description`, `amount`, `date`, `type` |
| `delete_income` | `id*` |

Los ingresos **no** participan del modelo plan/ejecución: siempre tienen monto
y fecha, y se anclan al mes por su `date`; no tienen `budgetId`.
`create_income` y `update_income` (si cambia `date`) crean el presupuesto del
mes si falta.

### Presupuestos — 7 herramientas

| Herramienta | Parámetros | Qué hace |
|---|---|---|
| `list_budgets` | `year`, `month`, `page`, `limit` | Lista, con `plannedTotal` ya calculado. Pueden aparecer presupuestos creados automáticamente |
| `get_budget` | `id*` | Detalle con sus gastos, `incomes` del mes, `totalIncome`, `plannedTotal`, `executedTotal`, `variance`, `byType` y `savingsWithdrawals {planned, executed, pending, count}`. Los totales y `byType` **excluyen los retiros** (`byType.ahorro` = solo aportes), pero `expenses` sí trae las filas de retiro |
| `create_budget` | `name*`, `month*`, `year*` | **Nace vacío.** Los gastos se agregan después con `create_expense` + `budgetId`. **409** (`isError`) si el mes ya tiene presupuesto |
| `update_budget` | `id*`, `name`, `month`, `year` | |
| `delete_budget` | `id*` | ⚠️ **Borra en cascada todos sus gastos, incluidos los ya ejecutados.** Devuelve `executedExpensesRemoved` y `executedTotalRemoved` para poder advertirlo. Incluye los aportes de meta del mes (ejecutados también), lo que baja el saldo de la meta |
| `get_monthly_expense_summary` | `year*`, `month*` | El agregado del mes (abajo en detalle) |
| `duplicate_budget` | `sourceBudgetId*`, `month*`, `year*`, `name` | Copia **solo el plan**: los gastos llegan con `plannedAmount` y `amount`/`date` en null aunque el origen estuviera ejecutado. Devuelve `plannedExpensesCopied` e `incomesCopied`. No copia los aportes de meta (se materializan solos); los demás gastos `ahorro` conservan `savingsMovement`. Si el destino ya existe, copia **dentro** de él (conserva nombre y gastos; `name` se ignora; no copia ingresos ni deduplica gastos). El destino no puede ser el mes del origen. Conserva `vehicleId` |

`get_monthly_expense_summary` devuelve: `totalIncome`, `plannedTotal`,
`executedTotal`, `variance` (planeado − ejecutado), `pendingPlannedTotal`
(planeado sin ejecutar), `unplannedTotal` (ejecutado sin plan), `byType` y
`cardTotals` por tarjeta y `savingsWithdrawals {planned, executed, pending, count}`. Los totales y `byType` **excluyen los retiros de ahorros**; `cardTotals` **sí** incluye los retiros pagados con tarjeta. `budgetId` es `null` solo en meses sin movimientos.

> **La asimetría entre duplicar es deliberada:** `duplicate_budget` planifica un
> mes nuevo (solo plan); `duplicate_expense` clona un hecho (ejecución
> incluida). No es un descuido.

### Deudas — 3 herramientas

| Herramienta | Parámetros | Qué hace |
|---|---|---|
| `list_debts` | `status` | Cada deuda trae `paidInstallments`, `remainingValue` y `nextInstallment` **derivados del calendario**, sin pago manual |
| `create_debt` | `description*`, `productValue*`, `installmentValue*`, `totalInstallments*`, `startMonth*`, `startYear*`, `initialPayment` | Materializa **un gasto planeado (`pago_deuda`) por cada cuota**, uno por mes, creando el presupuesto del mes si falta |
| `pay_debt_full` | `debtId*` | Borra las cuotas futuras, registra el saldo restante como gasto ejecutado del mes en curso (creando su presupuesto si falta) y marca la deuda `pagada` |

Las cuotas nacen **planeadas** (`amount`/`date` en null): una cuota es un plan
hasta que se paga. No hay que crearlas con `create_expense` — ya quedan puestas.

### Ahorros y metas — 8 herramientas

| Herramienta | Parámetros | Qué hace |
|---|---|---|
| `get_savings_summary` | — | `fund {initialBalance, initialBalanceDate, balance, projectedBalance}`, `earmarkedBalance`, `earmarkedProjectedBalance`, `totalBalance` (= `fund.balance + earmarkedBalance`), `projectedTotalBalance` y `activeGoalsCount` |
| `update_savings_fund` | `initialBalance` (>= 0), `initialBalanceDate` (`null` la borra) | Ajusta el saldo inicial del fondo general. Al menos un campo. Devuelve el `fund` |
| `list_savings_goals` | `status` (`activa` \| `completada` \| `cancelada`) | Lista metas con derivados: `contributedAmount`, `withdrawnAmount`, `balance`, `projectedBalance`, `progressPct`, `contributionsExecuted`/`contributionsTotal`, `nextContribution`, `isFullyFunded` |
| `get_savings_goal` | `id*` | Detalle: derivados + `movements` (aportes y retiros, con su presupuesto) + `purchase {id, description, status}` o `null` |
| `create_savings_goal` | `name*`, `targetAmount*`, `totalMonths*` (1-120), `startMonth*`, `startYear*`, `purchaseId`, `notes` | Crea la meta y **materializa N aportes planeados** `Aporte k/N — <nombre>` (suman exactamente el objetivo), creando los presupuestos que falten. `purchaseId`: deseo `pendiente` (404 / 400 / 409 si inexistente / no pendiente / ya con meta activa) |
| `update_savings_goal` | `id*`, `name`, `targetAmount`, `totalMonths`, `startMonth`, `startYear`, `notes` (`null` la borra) | Redistribuye **solo los aportes futuros**; 400 si no quedan meses futuros o la meta no está activa. Sin `purchaseId` ni `status` |
| `purchase_savings_goal` | `id*`, `amount*`, `date*`, `description`, `creditCardId` | Crea un **retiro ejecutado** vinculado (en el presupuesto del mes de `date`, que crea si falta), borra los aportes sin ejecutar del mes en curso en adelante, marca la meta `completada` y pasa el deseo a `comprado`. Devuelve `{ goal, expenseId, contributionsRemoved, fundAdjustment }`. 400 si no está activa |
| `cancel_savings_goal` | `id*` | Marca `cancelada`, borra los aportes sin ejecutar del mes actual en adelante; el saldo ejecutado vuelve al fondo (`totalBalance` no cambia). No toca el deseo. 400 si no está activa |

Los errores de reglas de negocio (400/404/409) llegan como resultado de tool
con `isError: true`.

### Vehículos — 20 herramientas

Sin tools de borrado. `expenseType` es `basico` (default), `lujo` o `trabajo`;
`expenseType` y `creditCardId` aplican al gasto generado. Fechas `YYYY-MM-DD`.

| Herramienta | Parámetros | Qué hace |
|---|---|---|
| `list_vehicles` | `includeInactive` | Vehículos con `currentOdometer`, `wearCostPerKm`, `currentFuelPrice`, `realKmPerGallon` |
| `get_vehicle` | `id*` | Un vehículo, mismos derivados |
| `create_vehicle` | `name*`, `fuelType*`, `cityKmPerGallon*`, `highwayKmPerGallon*`, `plate`, `congestionSpeedKmh` (15), `freeFlowSpeedKmh` (60), `initialOdometer`, `debtId`, `notes` | Crea. La velocidad de flujo libre debe superar la de trancón |
| `update_vehicle` | `id*`, los de creación, `isActive` | `isActive: false` archiva. `plate`, `initialOdometer`, `debtId`, `notes` aceptan `null` |
| `list_fuel_prices` | — | Precios vigentes (solo tipos con precio) |
| `update_fuel_price` | `fuelType*`, `pricePerGallon*`, `effectiveDate` (hoy) | Upsert manual; no altera trayectos guardados |
| `list_maintenance_items` | `vehicleId*` | Catálogo, inactivos incluidos |
| `create_maintenance_item` | `vehicleId*`, `name*`, `intervalKm*`, `price*`, `isActive`, `notes` | Suma al desgaste por km; no crea gasto |
| `update_maintenance_item` | `vehicleId*`, `itemId*`, `name`, `intervalKm`, `price`, `isActive`, `notes` (`null`) | No altera trayectos guardados |
| `estimate_trip_cost` | `vehicleId*`, `distanceKm*`, `durationMinutes`, `fuelPricePerGallon` | **No persiste.** Devuelve costos y `warnings` (`NO_DURATION`, `EMPTY_MAINTENANCE_CATALOG`, `NO_FUEL_PRICE`) |
| `list_vehicle_trips` | `vehicleId*`, `year`, `month`, `page`, `limit` | Trayectos con snapshot y estimado |
| `create_vehicle_trip` | `vehicleId*`, `date*`, `description*`, `distanceKm*`, `durationMinutes`, `origin`, `destination`, `tollsAmount`, `parkingAmount`, `expenseType`, `creditCardId` | Guarda el estimado. Solo crea **un** gasto (ejecutado) si peajes + parqueadero > 0. 400 sin precio de combustible o vehículo inactivo |
| `update_vehicle_trip` | `vehicleId*`, `tripId*`, los de creación, `recalculateWithCurrentPrices` | Recalcula con el snapshot salvo ese flag. Extras a 0/`null` **borra** su gasto. `durationMinutes`, `origin`, `destination`, `tollsAmount`, `parkingAmount` aceptan `null` |
| `list_vehicle_refuels` | `vehicleId*`, `year`, `month`, `page`, `limit` | Tanqueos con `realKmPerGallon` (calculado sobre todo el historial) |
| `create_vehicle_refuel` | `vehicleId*`, `date*`, `odometer*`, `gallons*`, `totalAmount*`, `pricePerGallon`, `isFullTank` (true), `station`, `expenseType`, `creditCardId` | **Crea el gasto ejecutado** y actualiza el precio si la fecha no es anterior a la vigente. 400 por odómetro incoherente o vehículo inactivo |
| `update_vehicle_refuel` | `vehicleId*`, `refuelId*`, los de creación | Propaga al gasto sin moverlo de presupuesto. `station` acepta `null` |
| `list_maintenance_records` | `vehicleId*`, `year`, `month`, `page`, `limit` | Mantenimientos realizados |
| `create_maintenance_record` | `vehicleId*`, `date*`, `description*`, `amount*`, `itemId`, `odometer`, `notes`, `updateCatalogPrice` (false), `expenseType`, `creditCardId` | **Crea el gasto ejecutado.** `updateCatalogPrice` exige `itemId` |
| `update_maintenance_record` | `vehicleId*`, `recordId*`, los de creación salvo `updateCatalogPrice` | Propaga al gasto. `itemId`, `odometer`, `notes` aceptan `null` |
| `get_vehicle_monthly_summary` | `year*`, `month*`, `vehicleId` | Estimado vs real sin doble conteo; sin `vehicleId`, array de los vehículos activos |

### Tarjetas de crédito — 5 herramientas

`list_credit_cards` (`page`, `limit`) · `get_credit_card` (`id*`) ·
`create_credit_card` (`name*`, `bank*`, `interestRate*`, `monthlyFee*`,
`totalLimit*`, `availableLimit*`) · `update_credit_card` (`id*` + los mismos,
opcionales) · `delete_credit_card` (`id*`)

Asociar una tarjeta a un gasto (`creditCardId`) alimenta el desglose
`cardTotals` del resumen mensual.

### Cuentas — 5 herramientas

`list_accounts` (`page`, `limit`) · `get_account` (`id*`) · `create_account`
(`name*`, `type*`, `bank*`, `currentBalance*`, `interestRate`) ·
`update_account` (`id*` + los mismos, opcionales) · `delete_account` (`id*`)

### Lista de deseos — 5 herramientas

`list_purchases` (`status`, `page`, `limit`) · `get_purchase` (`id*`) ·
`create_purchase` (`description*`, `estimatedPrice`, `priority`, `store`,
`status`, `url`, `notes`) · `update_purchase` (`id*` + los mismos,
opcionales) · `delete_purchase` (`id*`)

---

## Lo que el MCP **no** puede hacer

Límites reales, verificados — no omisiones de este documento:

- **Eliminar metas de ahorro.** `DELETE /finances/savings/goals/:id` existe en
  REST/UI pero no hay `delete_savings_goal`; el cierre que ofrece el agente es
  `cancel_savings_goal`. Tampoco puede reabrir metas `completada`/`cancelada`
  ni usar `sync-contributions` (resincronización del calendario de aportes).
- **Editar o eliminar deudas.** `PATCH /finances/debts/:id` y `DELETE
  /finances/debts/:id` existen en REST, pero **no** están expuestos como
  tools. El agente puede crear una deuda y pagarla entera; corregirla o
  borrarla requiere la UI.
- **Resincronizar el calendario de cuotas.** `POST
  /finances/debts/:id/sync-budget-items` tampoco está expuesto.
- **Obtener una deuda puntual.** No hay `get_debt`; solo `list_debts`.
- **Conciliar automáticamente** un gasto real con uno planeado. La relación es
  explícita (la misma fila) o no existe: nada empareja por descripción o monto
  parecido. Los datos migrados en v2.0.0 quedaron como dos conjuntos disjuntos
  y solo se reconcilian a mano.
- **Vincular gastos con cuentas bancarias.** `Account` está desconectada del
  resto del dominio: no hay `accountId` en los gastos.
- **Tocar el mes de un ingreso por presupuesto.** Los ingresos se anclan solo
  por `date`.
- **Dejar un gasto sin presupuesto.** No es posible desde spec-040.
- **Borrar vehículos, ítems de catálogo, trayectos, tanqueos, mantenimientos o
  precios de combustible.** El borrado de los cinco primeros es solo UI/REST;
  los precios no se borran.
- **Alertar el próximo mantenimiento.** No existe.

---

## Trampas conocidas

**1. El nombre del identificador no es consistente entre herramientas.** Un
agente que generalice desde una tool a otra del mismo dominio falla con
`Unrecognized key`:

| Herramienta | Campo del id |
|---|---|
| Casi todas (`get_*`, `update_*`, `delete_*`) | `id` |
| `duplicate_expense` | `expenseId` |
| `duplicate_budget` | `sourceBudgetId` |
| `pay_debt_full` | `debtId` |
| `get_vehicle`, `update_vehicle` | `id` |
| Catálogo, trayectos, tanqueos y mantenimientos | `vehicleId` + `itemId` \| `tripId` \| `refuelId` \| `recordId` |

Registrado en `spec/backlog.md`.

**2. `planned` y `executed` en `list_expenses` no son opuestos.** Cada uno
filtra solo cuando vale `true`. `planned: false` no devuelve "los ejecutados":
no filtra nada.

**3. Los errores de validación no llegan como error de protocolo.** Un
`.refine()` fallido de Zod vuelve como resultado de tool con `isError: true` y
el mensaje dentro de `content[0].text`, no como error JSON-RPC de nivel
superior. Un cliente que solo mire el campo `error` de la respuesta creerá que
la llamada salió bien.

**4. Los retiros de ahorros no suman a los totales aunque aparezcan en
`expenses`.** `get_budget` incluye las filas de retiro en `expenses`, pero
`plannedTotal`, `executedTotal`, `variance` y `byType` las excluyen (solo
`cardTotals` las incluye); se reportan aparte en `savingsWithdrawals`. Y
`create_expense` con `savingsGoalId` solo acepta metas `activa`.

**5. El rate limit es de 10 req/min y es global**, compartido con la API REST.
Una secuencia de varias tools seguidas lo agota rápido y devuelve `429`. Cada acción de meta es **una** llamada (los N aportes los materializa el servidor).

---

**6. `create_budget` puede dar 409 sin que nadie haya creado el presupuesto a
mano**, porque un gasto o ingreso anterior lo generó. Consultar `list_budgets`
y reutilizar el existente; no llamar `create_budget` solo para registrar un
movimiento.

**7. Vehículos.** `estimate_trip_cost` equivale a un `POST` REST pero no
persiste. `create_vehicle_trip` da 400 sin precio de combustible. Tanqueos y
mantenimientos ya crean su gasto: no duplicarlo. Llevar peajes y parqueadero a
0 borra el gasto de extras. Editar el gasto vinculado no actualiza el registro.
Y por el rate limit, encadenar estimar, guardar y tanquear sale caro.

---

## Mantenimiento

Este archivo describe el estado real del servidor, así que **se desactualiza
solo**. Al agregar, quitar o cambiar la firma de una tool financiera en
`backend/src/mcp/mcp.service.ts`, actualizar aquí y en el system prompt.

Para regenerar el inventario desde el servidor en ejecución:

```bash
curl -s -X POST http://localhost:3003/mcp \
  -H "Authorization: Bearer $MCP_API_KEY" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":"1","method":"tools/list","params":{}}'
```
