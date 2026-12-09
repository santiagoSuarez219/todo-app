import { ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { IsOptional, IsString, ValidateIf } from 'class-validator';
import { CreateSavingsGoalDto } from './create-savings-goal.dto';

// spec-039: sin `purchaseId` ni `status` (el vínculo y el cierre se hacen
// solo al crear / con las acciones purchase y cancel).
export class UpdateSavingsGoalDto extends PartialType(
  OmitType(CreateSavingsGoalDto, ['purchaseId', 'notes'] as const),
) {
  @ApiPropertyOptional({ example: null, nullable: true })
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @IsOptional()
  notes?: string | null;
}
