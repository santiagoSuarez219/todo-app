# test-037 — Tipo de gasto `trabajo`

## Datos de prueba
> Recursos creados vía API para ejecutar estos casos. Todas las descripciones
> llevan el prefijo `[TEST-037]` para ubicarlas y detectar restos al limpiar.
> Deben eliminarse al cerrar la ronda (orden inverso a la creación: gastos
> antes que presupuestos). Los identificadores se completan al montar los datos.

| Recurso | Endpoint de creación | Identificador | Eliminado |
|---------|----------------------|---------------|-----------|
| Presupuesto del mes en curso (ya existía: "Presupuesto - Diciembre 2026", se reutiliza y **no** se borra) | — | `e61e6b90-ecf9-41ed-810e-a81ece40c743` | N/A |
| Gasto `[TEST-037] Mercado` (`type: basico`, `amount` 50000, `date` 2026-12-09) para TC-037-003 | `POST /finances/expenses` | `c5a644a9-f00a-42b1-8f4b-54858c7d8078` | ✅ |
| `[TEST-037] Suscripción Claude` (trabajo, 100000, UI) | UI | `299f4426-9728-41aa-998a-5e208ade0120` | ✅ |
| `[TEST-037] Vercel` (trabajo, planeado 80000, UI) | UI | `9ec863ce-5e30-44f9-bab5-d87f6a0f0d31` | ✅ |
| `[TEST-037] Tiquete viaje trabajo` (trabajo, 450000, MCP) | MCP `create_expense` | `23de187e-0395-4e8a-ba09-3b87f1436315` | ✅ |

**Entorno de pruebas:** rama temporal de Neon `test-spec-037` (copia de producción, PG18, creada 2026-12-09; no hay base local) — frontend `http://localhost:5173`, backend `http://localhost:3003/api/v1`. Las escrituras no afectan a producción.
**Fecha de la ronda:** 2026-12-09
**Línea base del presupuesto de diciembre (antes de la ronda):** planeado 4.712.025, ejecutado 11.468.397,12; por tipo: pago_deuda 1.950.232 / 7.348.511,12 y basico 2.761.793 / 4.119.886 (sin el gasto `[TEST-037] Mercado`, que suma 50.000 ejecutado a `basico`).

## Casos de prueba

### TC-037-001 — Registrar un gasto de trabajo desde el formulario
**Precondición:** migración de spec-037 aplicada.
**Datos de prueba usados:** ninguno previo.
**Pasos:**
1. Ir a `/finances/expenses` y abrir el formulario de nuevo gasto.
2. Abrir el selector de tipo y verificar que aparecen "Básico", "Lujo", "Ahorro", "Pago de deuda" y "Trabajo".
3. Registrar `[TEST-037] Suscripción Claude`, tipo "Trabajo", con monto y fecha de hoy.
4. Guardar.
**Resultado esperado:** el gasto aparece en la lista del mes con el chip "Trabajo" en amarillo (D1), legible en modo claro y oscuro. `GET /finances/expenses/:id` devuelve `type: "trabajo"`.
**Estado:** ✅ Aprobado
**Hallazgos:** El selector ofrece las 5 opciones (Trabajo al final). El gasto aparece con el chip amarillo "Trabajo", legible en modo oscuro y claro; la API lo devuelve como `trabajo`. Ejecutado por Claude en el navegador (autorizado por el usuario). Aprobado por el usuario.

### TC-037-002 — Planear un gasto de trabajo en el presupuesto
**Precondición:** presupuesto del mes en curso existente.
**Datos de prueba usados:** presupuesto `{{id}}`.
**Pasos:**
1. Ir al detalle del presupuesto del mes en curso.
2. Agregar un gasto planeado `[TEST-037] Vercel`, tipo "Trabajo", monto planeado 80.000.
3. Guardar.
**Resultado esperado:** el gasto aparece en la lista del presupuesto con el chip "Trabajo". La tabla de desglose por tipo muestra una fila "Trabajo" con planeado ≥ 80.000 (incluye el de TC-037-001 en ejecutado si cae en el mismo presupuesto) (la tabla de desglose no muestra porcentajes; el API los devuelve en `plannedPct`/`executedPct`).
**Estado:** ✅ Aprobado
**Hallazgos:** El formulario de gasto planeado ofrece "Trabajo". `[TEST-037] Vercel` (planeado 80.000) aparece con chip "Trabajo". La fila "Trabajo" del desglose muestra planeado 80.000 y real 100.000. El texto del caso se corrigió: la tabla nunca mostró porcentajes (el API sí los devuelve), no es un fallo.

### TC-037-003 — Cambiar el tipo con la edición inline
**Precondición:** gasto `[TEST-037] Mercado` (`basico`).
**Datos de prueba usados:** `{{id}}`.
**Pasos:**
1. En `/finances/expenses`, entrar en edición inline del gasto `[TEST-037] Mercado`.
2. Verificar que el selector de tipo ofrece "Trabajo".
3. Cambiar a "Trabajo" y guardar.
4. Repetir desde el detalle del presupuesto (edición inline de la fila), volviéndolo a "Básico".
**Resultado esperado:** el chip cambia a "Trabajo" y luego de vuelta a "Básico"; el desglose por tipo del presupuesto se actualiza en cada cambio sin recargar la página.
**Estado:** ✅ Aprobado
**Hallazgos:** Ambas ediciones inline (lista de gastos y fila del presupuesto) ofrecen "Trabajo". Mercado: Básico → Trabajo → Básico; los chips cambiaron y el desglose volvió a Básico 4.119.886 sin recargar. Aprobado por el usuario.

### TC-037-004 — Los totales del mes incluyen los gastos de trabajo
**Precondición:** TC-037-001 y 002 ejecutados.
**Datos de prueba usados:** gastos de la ronda.
**Pasos:**
1. Anotar en el detalle del presupuesto el total planeado y el total ejecutado.
2. Comparar con la suma de las filas del desglose por tipo.
**Resultado esperado:** la suma de las filas (incluida "Trabajo") coincide con los totales: los gastos de trabajo cuentan como cualquier otro.
**Estado:** ✅ Aprobado
**Hallazgos:** Planeado 1.950.232 + 2.761.793 + 80.000 = 4.792.025; real 7.348.511 + 4.119.886 + 100.000 = 11.568.397: coincide con el TOTAL. Aprobado por el usuario.

### TC-037-005 — Los gastos existentes no cambiaron de tipo
**Precondición:** migración aplicada sobre una base con datos previos.
**Datos de prueba usados:** datos reales del entorno (solo lectura).
**Pasos:**
1. Revisar las listas de gastos y presupuestos de meses anteriores.
**Resultado esperado:** ningún gasto previo aparece como "Trabajo"; los tipos se conservan. (Claude puede apoyar con el conteo por tipo vía API antes y después.)
**Estado:** ✅ Aprobado
**Hallazgos:** Conteo por tipo en la rama (sin gastos `[TEST-037]`): basico 147, lujo 159, ahorro 4, pago_deuda 67, idéntico antes y después de migrar; ninguno `trabajo`. Verificado por API/SQL; aprobado por el usuario por los conteos.

### TC-MCP-037-001 — Crear y reclasificar gastos de trabajo vía MCP
**Herramienta probada:** `create_expense` y `update_expense` en `todo-api`
**Precondición:** MCP apuntando al backend de desarrollo.
**Input de prueba:** `create_expense({ description: "[TEST-037] Tiquete viaje trabajo", type: "trabajo", amount: 450000, date: <hoy> })`; luego `update_expense({ id, type: "lujo" })` y de vuelta a `"trabajo"`; finalmente `create_expense` con `type: "trabajos"`.
**Output esperado:** las dos primeras llamadas devuelven el gasto con el `type` enviado; la última se rechaza por validación (-32602 o `isError`).
**Estado:** ✅ Aprobado
**Hallazgos:** Contra el backend local (JSON-RPC): create → `trabajo`; update → `lujo`; update → `trabajo`; create con `trabajos` → `isError` con -32602 (validación Zod). Aprobado por el usuario.

### TC-MCP-037-002 — El asistente de finanzas clasifica como trabajo
**Herramienta probada:** `create_expense` vía el asistente con `finanzas-personales.system-prompt.md`
**Precondición:** system prompt actualizado cargado en el asistente.
**Input de prueba:** pedirle "Registra el pago de Vercel de este mes, 80.000" y luego "Registra el almuerzo de hoy, 30.000".
**Output esperado:** el primero se registra como `trabajo` sin preguntar; el segundo no se registra como `trabajo` (o el asistente pregunta si es de trabajo).
**Estado:** ⬜ Pendiente (diferido a después del despliegue, por decisión del usuario 2026-12-09)
**Hallazgos:** No ejecutado: requiere el asistente real con el system prompt actualizado, que solo estará cargado tras el despliegue.

## Resumen de la ronda
- Aprobados: 6 — Fallidos: 0 — Pendientes: 1 (TC-MCP-037-002, tras el despliegue)
- Hallazgos escalados a `spec/backlog.md`: ninguno
- Limpieza de datos de prueba: ✅ Completada (4 gastos `[TEST-037]` eliminados por API y verificados con 404; el presupuesto de diciembre preexistente no se tocó)
