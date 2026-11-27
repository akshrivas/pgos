import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import {
  checkInSchema,
  noticeSchema,
  rentChangeSchema,
  transferSchema,
  type CheckInInput,
  type NoticeInput,
  type RentChangeInput,
  type TransferInput,
} from '@pgos/shared';
import { Can, Org, type OrgContext } from '../common/auth.context';
import { Idempotency, type IdempotencyContext } from '../common/idempotency';
import { ZodPipe } from '../common/zod.pipe';
import { StaysService } from './stays.service';

@Controller('stays')
export class StaysController {
  constructor(private readonly stays: StaysService) {}

  /** FR-3.3 check-in. Requires Idempotency-Key. */
  @Can('tenant.manage')
  @Post()
  checkIn(@Org() ctx: OrgContext, @Idempotency() idem: IdempotencyContext, @Body(new ZodPipe(checkInSchema)) body: CheckInInput) {
    return this.stays.checkIn(ctx, body, idem);
  }

  @Get(':id')
  get(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.stays.get(ctx, id);
  }

  @Get(':id/ledger')
  ledger(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.stays.ledger(ctx, id);
  }

  /** FR-3.5 */
  @Can('tenant.manage')
  @Post(':id/transfer')
  @HttpCode(200)
  transfer(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(transferSchema)) body: TransferInput) {
    return this.stays.transfer(ctx, id, body);
  }

  /** FR-3.6 */
  @Can('tenant.manage')
  @Post(':id/rent-change')
  @HttpCode(200)
  rentChange(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(rentChangeSchema)) body: RentChangeInput) {
    return this.stays.rentChange(ctx, id, body);
  }

  /** FR-3.7 */
  @Can('tenant.manage')
  @Post(':id/notice')
  @HttpCode(200)
  notice(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(noticeSchema)) body: NoticeInput) {
    return this.stays.notice(ctx, id, body);
  }

  @Can('tenant.manage')
  @Post(':id/notice/withdraw')
  @HttpCode(200)
  withdrawNotice(@Org() ctx: OrgContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.stays.withdrawNotice(ctx, id);
  }
}
