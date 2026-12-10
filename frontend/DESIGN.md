# DESIGN.md — Sistema de Diseño

Sistema de diseño del proyecto ToDo. Basado en Flowbite + Tailwind CSS 4.

---

## Tipografía

**JetBrains Mono** — única fuente del proyecto, aplicada a toda la UI (texto, etiquetas, código).

Importada vía `@fontsource` (pesos 400, 500, 600, 700):

```css
/* src/index.css */
@import "@fontsource/jetbrains-mono/400.css";
@import "@fontsource/jetbrains-mono/500.css";
@import "@fontsource/jetbrains-mono/600.css";
@import "@fontsource/jetbrains-mono/700.css";

@theme {
  --font-sans: "JetBrains Mono", ui-monospace, monospace;
  --font-body: "JetBrains Mono", ui-monospace, monospace;
  --font-mono: "JetBrains Mono", ui-monospace, monospace;
}
```

---

## Paleta Primitiva

| Escala | 50 | 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900 |
|--------|-----|-----|-----|-----|-----|-----|-----|-----|-----|-----|
| **gray** | `#F9FAFB` | `#F3F4F6` | `#E5E7EB` | `#D1D5DB` | `#9CA3AF` | `#6B7280` | `#4B5563` | `#374151` | `#1F2937` | `#111827` |
| **blue** | `#EBF5FF` | `#E1EFFE` | `#C3DDFD` | `#A4CAFE` | `#76A9FA` | `#3F83F8` | `#1C64F2` | `#1A56DB` | `#1E429F` | `#233876` |
| **green** | `#F3FAF7` | `#DEF7EC` | `#BCF0DA` | `#84E1BC` | `#31C48D` | `#0E9F6E` | `#057A55` | `#046C4E` | `#03543F` | `#014737` |
| **red** | `#FDF2F2` | `#FDE8E8` | `#FBD5D5` | `#F8B4B4` | `#F98080` | `#F05252` | `#E02424` | `#C81E1E` | `#9B1C1C` | `#771D1D` |
| **yellow** | `#FDFDEA` | `#FDF6B2` | `#FCE96A` | `#FACA15` | `#E3A008` | `#C27803` | `#9F580A` | `#8E4B10` | `#723B13` | `#633112` |
| **purple** | `#F6F5FF` | `#EDEBFE` | `#DCD7FE` | `#CABFFD` | `#AC94FA` | `#9061F9` | `#7E3AF2` | `#6C2BD9` | `#5521B5` | `#4A1D96` |
| **pink** | `#FDF2F8` | `#FCE8F3` | `#FAD1E8` | `#F8B4D9` | `#F17EB8` | `#E74694` | `#D61F69` | `#BF125D` | `#99154B` | `#751A3D` |

---

## Tokens Semánticos

Definidos en `src/index.css` bajo `@theme {}`. Usar estos tokens en lugar de colores primitivos directamente.

```css
@theme {
  /* ── Texto ── */
  --color-body:              var(--color-gray-600);
  --color-body-subtle:       var(--color-gray-500);
  --color-heading:           var(--color-gray-900);
  --color-fg-brand:          var(--color-blue-700);
  --color-fg-brand-subtle:   var(--color-blue-200);
  --color-fg-brand-strong:   var(--color-blue-900);
  --color-fg-success:        var(--color-green-700);
  --color-fg-danger:         var(--color-red-700);
  --color-fg-warning:        var(--color-orange-600);
  --color-fg-disabled:       var(--color-gray-400);

  /* ── Fondos — jerarquía de superficies ── */
  --color-neutral-primary:        white;
  --color-neutral-secondary:      var(--color-gray-50);
  --color-neutral-tertiary:       var(--color-gray-100);
  --color-neutral-quaternary:     var(--color-gray-200);

  /* ── Brand ── */
  --color-brand-softer:    var(--color-blue-50);
  --color-brand-soft:      var(--color-blue-100);
  --color-brand:           var(--color-blue-700);
  --color-brand-medium:    var(--color-blue-200);
  --color-brand-strong:    var(--color-blue-800);

  /* ── Estados ── */
  --color-success:         var(--color-green-700);
  --color-danger:          var(--color-red-700);
  --color-warning:         var(--color-yellow-500);

  /* ── Bordes ── */
  --color-border-light:    var(--color-gray-100);
  --color-border-default:  var(--color-gray-200);
  --color-border-brand:    var(--color-blue-200);
  --color-border-dark:     var(--color-gray-800);

  /* ── Border radius ── */
  --radius-xs:   4px;
  --radius-sm:   6px;
  --radius:      8px;
  --radius-base: 12px;
  --radius-lg:   16px;
}
```

---

## Dark Mode

### Implementación

La clase `.dark` se aplica en `<html>`. El script en `index.html` la inyecta antes del bundle para evitar FOUC:

```html
<!-- index.html — dentro de <head>, antes del bundle -->
<script>
  if (
    localStorage.getItem('color-theme') === 'dark' ||
    (!('color-theme' in localStorage) &&
      window.matchMedia('(prefers-color-scheme: dark)').matches)
  ) {
    document.documentElement.classList.add('dark');
  } else {
    document.documentElement.classList.remove('dark');
  }
</script>
```

La variante `dark:` se activa con:

```css
/* src/index.css */
@custom-variant dark (&:where(.dark, .dark *));
```

El toggle persiste en `localStorage` con clave `'color-theme'` → valor `'dark'` o `'light'`.

### Tabla de referencia light / dark

| Elemento | Modo Claro | Modo Oscuro |
|----------|-----------|-------------|
| Fondo página | `bg-white` | `dark:bg-gray-900` |
| Fondo card / panel | `bg-white` | `dark:bg-gray-800` |
| Fondo sidebar | `bg-gray-50` | `dark:bg-gray-800` |
| Fondo input | `bg-white` | `dark:bg-gray-700` |
| Fondo hover nav | `hover:bg-gray-100` | `dark:hover:bg-gray-700` |
| Fondo deshabilitado | `bg-gray-100` | `dark:bg-gray-700` |
| Texto principal | `text-gray-900` | `dark:text-white` |
| Texto secundario | `text-gray-600` | `dark:text-gray-300` |
| Texto sutil | `text-gray-500` | `dark:text-gray-400` |
| Texto deshabilitado | `text-gray-400` | `dark:text-gray-500` |
| Texto placeholder | `placeholder:text-gray-500` | `dark:placeholder:text-gray-400` |
| Borde estándar | `border-gray-200` | `dark:border-gray-700` |
| Borde input | `border-gray-300` | `dark:border-gray-600` |
| Focus ring | `focus:ring-gray-200` | `dark:focus:ring-gray-700` |
| Botón primario | `bg-blue-700 text-white` | `dark:bg-blue-600` |
| Botón primario hover | `hover:bg-blue-800` | `dark:hover:bg-blue-700` |
| Badge éxito | `bg-green-100 text-green-800` | `dark:bg-green-900 dark:text-green-300` |
| Badge peligro | `bg-red-100 text-red-800` | `dark:bg-red-900 dark:text-red-300` |
| Badge advertencia | `bg-yellow-100 text-yellow-800` | `dark:bg-yellow-900 dark:text-yellow-300` |
| Badge info | `bg-blue-100 text-blue-800` | `dark:bg-blue-900 dark:text-blue-300` |

---

## Componentes de UI

### Chips de tipo de gasto

Mapa `TYPE_COLORS` en `ExpenseCard.tsx` y `BudgetDetailView.tsx` (spec-037).

| Tipo | Clases |
|------|--------|
| `basico` | `bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300` (en el detalle de presupuesto, azul) |
| `lujo` | `bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300` |
| `ahorro` | `bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300` |
| `pago_deuda` | `bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300` |
| `trabajo` | `bg-yellow-100 dark:bg-yellow-900/30 text-yellow-800 dark:text-yellow-300` |

### Badges de estado de actividad

| Status | Clases |
|--------|--------|
| `pending` | `bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-300` |
| `in_progress` | `bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-300` |
| `completed` | `bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300` |
| `cancelled` | `bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-300` |
| `on_hold` | `bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300` |

### Chip de modo con Claude (spec-036)

`ModeBadge`: chip **neutro con borde** (`border-gray-300 dark:border-gray-600`,
`bg-white dark:bg-gray-800`, `text-gray-700 dark:text-gray-300`). El modo se
distingue por **ícono**, no por color (la paleta de estados ya está ocupada):
rayo = `autonomous`, reloj = `cowork_async`, personas = `cowork`. Sin modo
(`null`) no se renderiza.

### Chip de movimiento de ahorro (spec-039)

`SavingsMovementBadge`: sin tokens nuevos. El movimiento se distingue por
**flecha + estilo**, no solo por color. Solo se muestra en gastos de tipo
`ahorro` con `savingsMovement`.

| Movimiento | Clases | Ícono |
|------------|--------|-------|
| `aporte` | `bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300` (chip verde de `ahorro`) | ↑ |
| `retiro` | `border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300` (chip neutro con borde, patrón `ModeBadge`) | ↓ |

Estado de las metas (`lib/savings.ts`): `activa` = azul info, `completada` =
verde, `cancelada` = gris (mismas clases que los badges de estado).
El chip "Meta: <nombre>" usa el estilo neutro gris (gasto) o verde (deseo en
`PurchaseCard`, enlazado al detalle de la meta).

### Chip de vehículo (spec-041)

`VehicleChip`: sin tokens nuevos. Chip **neutro con borde** (mismas clases que
`ModeBadge`) con **ícono de carro** y el nombre del vehículo; texto oculto
"Vehículo:" para lectores de pantalla. Se muestra junto a la descripción del
gasto en la tabla del presupuesto. Sin vehículo no se renderiza.

### Badges de prioridad

| Priority | Clases |
|----------|--------|
| `high` | `bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-300` |
| `medium` | `bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-300` |
| `low` | `bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300` |

### Badges de estado de proyecto

| Status | Clases |
|--------|--------|
| `active` | `bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300` |
| `inactive` | `bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300` |
| `paused` | `bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-300` |
| `completed` | `bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-300` |

---

## Archivos de diseño

| Archivo | Contenido |
|---------|-----------|
| `src/index.css` | Imports de fuente, `@theme {}` con tokens, variante dark |
| `index.html` | Script anti-FOUC para dark mode |
| `src/components/StatusBadge.tsx` | Badge status actividad/proyecto |
| `src/components/PriorityBadge.tsx` | Badge de prioridad |
| `src/components/EnergyIndicator.tsx` | Indicador de energía |
| `src/components/ModeBadge.tsx` | Chip del modo de colaboración con Claude |
| `src/components/finances/SavingsMovementBadge.tsx` | Chip aporte/retiro de ahorro (spec-039) |
| `src/components/vehicles/VehicleChip.tsx` | Chip de vehículo en gastos (spec-041) |
