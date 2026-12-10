import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import { SavingsGoalStatus } from '../../common/enums/savings-goal-status.enum';

export class SavingsGoalsQueryDto {
  @ApiPropertyOptional({ enum: SavingsGoalStatus })
  @IsEnum(SavingsGoalStatus)
  @IsOptional()
  status?: SavingsGoalStatus;
}
