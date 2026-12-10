import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  SavingsFundView,
  SavingsService,
  SavingsSummary,
} from './savings.service';
import { UpdateSavingsFundDto } from './dto/update-savings-fund.dto';

@ApiTags('finances / savings')
@Controller('finances/savings')
export class SavingsController {
  constructor(private readonly savingsService: SavingsService) {}

  @Get('summary')
  @ApiOperation({
    summary:
      'Saldos de ahorros: fondo general, apartado en metas activas y total (ejecutado y proyectado)',
  })
  @ApiOkResponse()
  getSummary(): Promise<SavingsSummary> {
    return this.savingsService.getSummary();
  }

  @Patch('fund')
  @ApiOperation({ summary: 'Edit the initial balance of the general fund' })
  @ApiOkResponse()
  updateFund(@Body() dto: UpdateSavingsFundDto): Promise<SavingsFundView> {
    return this.savingsService.updateFund(dto);
  }
}
