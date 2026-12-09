import { Check, Column, Entity, PrimaryColumn } from 'typeorm';

// spec-039, T2: tabla singleton (id = 1) con el saldo inicial del fondo
// general de ahorros. No es un gasto ni un ingreso para no contaminar los
// totales del mes ni la duplicación de presupuestos.
@Entity('savings_fund')
@Check('CHK_savings_fund_singleton', '"id" = 1')
export class SavingsFund {
  @PrimaryColumn({ type: 'smallint' })
  id: number;

  @Column({ type: 'decimal', precision: 12, scale: 2, default: 0 })
  initialBalance: number;

  @Column({ type: 'date', nullable: true })
  initialBalanceDate: string | null;
}
