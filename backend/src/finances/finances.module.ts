import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Expense } from './entities/expense.entity';
import { Income } from './entities/income.entity';
import { Purchase } from './entities/purchase.entity';
import { Account } from './entities/account.entity';
import { CreditCard } from './entities/credit-card.entity';
import { Cdt } from './entities/cdt.entity';
import { Budget } from './entities/budget.entity';
import { Debt } from './entities/debt.entity';
import { SavingsGoal } from './entities/savings-goal.entity';
import { SavingsFund } from './entities/savings-fund.entity';
import { ExpensesService } from './expenses.service';
import { IncomesService } from './incomes.service';
import { PurchasesService } from './purchases.service';
import { AccountsService } from './accounts.service';
import { CreditCardsService } from './credit-cards.service';
import { CdtsService } from './cdts.service';
import { BudgetsService } from './budgets.service';
import { DebtsService } from './debts.service';
import { SavingsService } from './savings.service';
import { SavingsGoalsService } from './savings-goals.service';
import { ExpensesController } from './expenses.controller';
import { IncomesController } from './incomes.controller';
import { PurchasesController } from './purchases.controller';
import { AccountsController } from './accounts.controller';
import { CreditCardsController } from './credit-cards.controller';
import { CdtsController } from './cdts.controller';
import { BudgetsController } from './budgets.controller';
import { DebtsController } from './debts.controller';
import { SavingsController } from './savings.controller';
import { SavingsGoalsController } from './savings-goals.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Expense,
      Income,
      Purchase,
      Account,
      CreditCard,
      Cdt,
      Budget,
      Debt,
      SavingsGoal,
      SavingsFund,
    ]),
  ],
  providers: [
    ExpensesService,
    IncomesService,
    PurchasesService,
    AccountsService,
    CreditCardsService,
    CdtsService,
    BudgetsService,
    DebtsService,
    SavingsService,
    SavingsGoalsService,
  ],
  controllers: [
    ExpensesController,
    IncomesController,
    PurchasesController,
    AccountsController,
    CreditCardsController,
    CdtsController,
    BudgetsController,
    DebtsController,
    SavingsController,
    SavingsGoalsController,
  ],
  exports: [
    ExpensesService,
    IncomesService,
    PurchasesService,
    AccountsService,
    CreditCardsService,
    CdtsService,
    BudgetsService,
    DebtsService,
    SavingsService,
    SavingsGoalsService,
  ],
})
export class FinancesModule {}
