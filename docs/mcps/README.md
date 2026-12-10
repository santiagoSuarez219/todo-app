# Índice de MCPs — ToDo

Este archivo centraliza los MCPs activos del proyecto y el system prompt del
agente que consume cada uno. Mantenerlo actualizado ante cualquier cambio de
herramientas expuestas.

## Inventario de MCPs

| MCP | Propósito | Estado | System prompt |
|-----|-----------|--------|----------------|
| `todo-api` | Expone proyectos, actividades (incl. recurrencia) y el dominio financiero completo (gastos, ingresos, compras, cuentas, tarjetas, presupuestos, deudas, ahorros y metas de ahorro, vehículos y sus costos) a agentes de IA vía JSON-RPC en `/mcp` | Activo | [`asistente-personal.system-prompt.md`](./asistente-personal.system-prompt.md) (productividad) · [`finanzas-personales.system-prompt.md`](./finanzas-personales.system-prompt.md) (finanzas) |

> Ambos system prompts consumen el **mismo** servidor MCP (`todo-api`, definido
> en `backend/src/mcp/mcp.service.ts`) pero cada uno cubre un subconjunto de
> herramientas y un rol distinto: uno de productividad/calendario, otro de
> finanzas personales.

> **spec-038:** `create_expense`/`update_expense` aceptan `paymentDate` (fecha
> **planeada** de pago, YYYY-MM-DD; `null` en `update_expense` la borra), distinta
> de `date` (ejecución real). `get_budget` devuelve los `expenses` ordenados
> (sin fecha efectiva primero, por `createdAt`; luego por `paymentDate ?? date`
> asc, planeado antes que ejecutado en empates) y `previousBudget`/`nextBudget`
> (`{id, name, month, year}` o `null`). `duplicate_budget` y `duplicate_expense`
> desplazan `paymentDate` al mes destino (día recortado). Sin tools nuevas.

> **spec-039:** ahorros y metas de ahorro. 8 tools nuevas (`get_savings_summary`,
> `update_savings_fund`, `list_savings_goals`, `get_savings_goal`,
> `create_savings_goal`, `update_savings_goal`, `purchase_savings_goal`,
> `cancel_savings_goal`; **no** existe `delete_savings_goal`, el borrado de metas
> es solo UI/REST) y 9 modificadas: `create_expense`/`update_expense` aceptan
> `savingsMovement` (`aporte | retiro`) y `savingsGoalId`; `list_expenses` filtra
> por `type`, `savingsMovement` y `savingsGoalId`; `get_budget` y
> `get_monthly_expense_summary` **excluyen los retiros** de sus totales y `byType`
> y devuelven `savingsWithdrawals {planned, executed, pending, count}`;
> `duplicate_budget`, `duplicate_expense`, `delete_budget` y `get_expense`
> cambian de semántica/descripción. Además, los errores de servicio (400/404/409)
> ahora llegan como resultado de tool con `isError: true`.

> **spec-040:** presupuesto unificado y eliminación de CDTs. Se retiran 6 tools
> (`list_cdts`, `get_cdt`, `get_active_cdts`, `create_cdt`, `update_cdt`,
> `delete_cdt`); sin tools nuevas. `create_expense`, `duplicate_expense`,
> `create_income`, `update_income`, `pay_debt_full` y `purchase_savings_goal`
> crean el presupuesto del mes si falta; `create_expense` exige `date` o
> `budgetId` y `update_expense` rechaza `budgetId: null`; `create_budget` da 409
> si el mes ya tiene presupuesto; `duplicate_budget` copia dentro del destino
> existente; `get_budget` devuelve además `incomes`.

> **spec-041:** vehículos, trayectos y costos. 20 tools nuevas (`list_vehicles`,
> `get_vehicle`, `create_vehicle`, `update_vehicle`, `list_fuel_prices`,
> `update_fuel_price`, `list_maintenance_items`, `create_maintenance_item`,
> `update_maintenance_item`, `estimate_trip_cost`, `list_vehicle_trips`,
> `create_vehicle_trip`, `update_vehicle_trip`, `list_vehicle_refuels`,
> `create_vehicle_refuel`, `update_vehicle_refuel`, `list_maintenance_records`,
> `create_maintenance_record`, `update_maintenance_record`,
> `get_vehicle_monthly_summary`) y 3 modificadas: `create_expense`,
> `update_expense` y `list_expenses` aceptan `vehicleId`; las respuestas de
> gastos incluyen `vehicle`. **No** hay tools de borrado (se archiva con
> `isActive: false`; el borrado es solo UI/REST). Las consume
> `finanzas-personales`. Pendiente la verificación en vivo.

## Referencias de capacidades

Además de los system prompts (que instruyen al agente), esta carpeta tiene
documentos **descriptivos** del servidor: qué herramientas existen, con qué
parámetros y con qué límites. Útiles para revisar el contrato sin leer
`mcp.service.ts`.

| Documento | Cubre |
|---|---|
| [`finanzas-personales.capacidades.md`](./finanzas-personales.capacidades.md) | Las 64 herramientas del dominio financiero (gastos, ingresos, presupuestos, deudas, ahorros y metas, tarjetas, cuentas, lista de deseos, vehículos), con parámetros exactos, límites conocidos y trampas |

De las 91 herramientas del servidor, 64 son financieras y 27 de
proyectos/actividades.

## Autenticación (spec-021)

El endpoint `/mcp` requiere autenticación por API key:

```
Authorization: Bearer <MCP_API_KEY>
```

- `MCP_API_KEY`: token estático configurado en `.env` del backend
- El cliente MCP del agente debe incluir este header en todas las peticiones a `/mcp`
- La autenticación es **independiente** del login de usuario (credenciales distintas)
- Sin el header o con un token inválido, la respuesta es `401 Unauthorized`

**Configuración:** Define `MCP_API_KEY=<tu-token-aqui>` en `.env` (backend) y
asegúrate de que el cliente MCP del agente lo incluya en el header de cada request.

## Reglas de gestión

- Antes de implementar cualquier spec, evaluar si la funcionalidad nueva
  expone datos o acciones que un agente podría necesitar → candidato a MCP.
- Toda tool nueva o modificada en `mcp.service.ts` debe reflejarse en el
  system prompt correspondiente de esta carpeta y, si aplica, en este índice.
- Nunca eliminar una tool o el servidor MCP sin confirmar con el usuario que
  ningún agente activo la consume.
