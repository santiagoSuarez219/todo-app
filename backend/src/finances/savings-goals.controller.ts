import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  PurchaseGoalResult,
  SavingsGoalDetail,
  SavingsGoalsService,
  SavingsGoalView,
} from './savings-goals.service';
import { CreateSavingsGoalDto } from './dto/create-savings-goal.dto';
import { UpdateSavingsGoalDto } from './dto/update-savings-goal.dto';
import { PurchaseSavingsGoalDto } from './dto/purchase-savings-goal.dto';
import { SavingsGoalsQueryDto } from './dto/savings-goals-query.dto';

@ApiTags('finances / savings goals')
@Controller('finances/savings/goals')
export class SavingsGoalsController {
  constructor(private readonly goalsService: SavingsGoalsService) {}

  @Post()
  @ApiOperation({
    summary:
      'Create a savings goal and materialize one planned contribution per month',
  })
  @ApiCreatedResponse()
  @ApiNotFoundResponse({ description: 'purchaseId does not exist' })
  @ApiBadRequestResponse({ description: 'The wish is not pending' })
  @ApiConflictResponse({ description: 'The wish already has an active goal' })
  create(@Body() dto: CreateSavingsGoalDto): Promise<SavingsGoalDetail> {
    return this.goalsService.create(dto);
  }

  @Get()
  @ApiOperation({ summary: 'List savings goals with derived balances' })
  @ApiOkResponse()
  findAll(@Query() query: SavingsGoalsQueryDto): Promise<SavingsGoalView[]> {
    return this.goalsService.findAll(query.status);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a savings goal with its movements' })
  @ApiOkResponse()
  @ApiNotFoundResponse()
  findOne(@Param('id', ParseUUIDPipe) id: string): Promise<SavingsGoalDetail> {
    return this.goalsService.findOne(id);
  }

  @Patch(':id')
  @ApiOperation({
    summary:
      'Edit a savings goal; calendar changes redistribute the future contributions',
  })
  @ApiOkResponse()
  @ApiNotFoundResponse()
  @ApiBadRequestResponse({ description: 'No future months / goal not active' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSavingsGoalDto,
  ): Promise<SavingsGoalDetail> {
    return this.goalsService.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Delete a goal: past contributions and withdrawals return to the fund, future contributions are removed',
  })
  @ApiNoContentResponse()
  @ApiNotFoundResponse()
  remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.goalsService.remove(id);
  }

  @Post(':id/purchase')
  @ApiOperation({
    summary:
      'Register the real purchase: creates one executed withdrawal, removes unexecuted contributions and completes the goal',
  })
  @ApiCreatedResponse()
  @ApiNotFoundResponse()
  @ApiBadRequestResponse({ description: 'The goal is not active' })
  purchase(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PurchaseSavingsGoalDto,
  ): Promise<PurchaseGoalResult> {
    return this.goalsService.purchase(id, dto);
  }

  @Post(':id/cancel')
  @ApiOperation({
    summary:
      'Cancel a goal: removes unexecuted contributions from the current month on; its balance returns to the fund',
  })
  @ApiCreatedResponse()
  @ApiNotFoundResponse()
  @ApiBadRequestResponse({ description: 'The goal is not active' })
  cancel(@Param('id', ParseUUIDPipe) id: string): Promise<SavingsGoalDetail> {
    return this.goalsService.cancel(id);
  }
}
