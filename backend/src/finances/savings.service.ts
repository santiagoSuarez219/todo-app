import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Expense } from './entities/expense.entity';
import { SavingsFund } from './entities/savings-fund.entity';
import { SavingsGoal } from './entities/savings-goal.entity';
import { UpdateSavingsFundDto } from './dto/update-savings-fund.dto';
import { ExpenseType } from '../common/enums/expense-type.enum';
import { SavingsGoalStatus } from '../common/enums/savings-goal-status.enum';
import { SavingsMovement } from '../common/enums/savings-movement.enum';
import { computeFundBalances, FundMovement } from './savings-balance.util';

const FUND_ID = 1;

export interface SavingsFundView {
  initialBalance: number;
  initialBalanceDate: string | null;
  balance: number;
  projectedBalance: number;
}

export interface SavingsSummary {
  fund: SavingsFundView;
  earmarkedBalance: number;
  earmarkedProjectedBalance: number;
  totalBalance: number;
  projectedTotalBalance: number;
  activeGoalsCount: number;
}

// spec-039: fondo general de ahorros. El saldo inicial vive en la tabla
// singleton `savings_fund` (T2); los saldos se derivan de los movimientos.
@Injectable()
export class SavingsService {
  constructor(
    @InjectRepository(SavingsFund)
    private readonly fundRepository: Repository<SavingsFund>,
    @InjectRepository(SavingsGoal)
    private readonly goalsRepository: Repository<SavingsGoal>,
    @InjectRepository(Expense)
    private readonly expensesRepository: Repository<Expense>,
  ) {}

  async getSummary(): Promise<SavingsSummary> {
    const [fund, goals, rows] = await Promise.all([
      this.getFundRow(),
      this.goalsRepository.find({ select: { id: true, status: true } }),
      this.expensesRepository
        .createQueryBuilder('expense')
        .select('expense.savingsMovement', 'savingsMovement')
        .addSelect('expense.amount', 'amount')
        .addSelect('expense.plannedAmount', 'plannedAmount')
        .addSelect('expense.savingsGoalId', 'savingsGoalId')
        .where('expense.type = :type', { type: ExpenseType.AHORRO })
        .getRawMany<{
          savingsMovement: SavingsMovement;
          amount: string | null;
          plannedAmount: string | null;
          savingsGoalId: string | null;
        }>(),
    ]);

    const movements: FundMovement[] = rows.map((r) => ({
      savingsMovement: r.savingsMovement,
      amount: r.amount != null ? Number(r.amount) : null,
      plannedAmount: r.plannedAmount != null ? Number(r.plannedAmount) : null,
      savingsGoalId: r.savingsGoalId ?? null,
    }));

    const balances = computeFundBalances(
      Number(fund.initialBalance),
      movements,
      goals,
    );

    return {
      fund: {
        initialBalance: Number(fund.initialBalance),
        initialBalanceDate: fund.initialBalanceDate ?? null,
        balance: balances.fund.balance,
        projectedBalance: balances.fund.projectedBalance,
      },
      earmarkedBalance: balances.earmarkedBalance,
      earmarkedProjectedBalance: balances.earmarkedProjectedBalance,
      totalBalance: balances.totalBalance,
      projectedTotalBalance: balances.projectedTotalBalance,
      activeGoalsCount: goals.filter(
        (g) => g.status === SavingsGoalStatus.ACTIVE,
      ).length,
    };
  }

  async updateFund(dto: UpdateSavingsFundDto): Promise<SavingsFundView> {
    const fund = await this.getFundRow();
    if (dto.initialBalance !== undefined)
      fund.initialBalance = dto.initialBalance;
    if (dto.initialBalanceDate !== undefined)
      fund.initialBalanceDate = dto.initialBalanceDate;
    await this.fundRepository.save(fund);
    return (await this.getSummary()).fund;
  }

  /** Devuelve la fila singleton; la migración la siembra, pero se repone si falta. */
  private async getFundRow(): Promise<SavingsFund> {
    const existing = await this.fundRepository.findOneBy({ id: FUND_ID });
    if (existing) return existing;
    return this.fundRepository.save(
      this.fundRepository.create({
        id: FUND_ID,
        initialBalance: 0,
        initialBalanceDate: null,
      }),
    );
  }
}
