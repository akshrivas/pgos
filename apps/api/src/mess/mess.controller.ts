import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import {
  LANGUAGES,
  localDateSchema,
  messDayQuerySchema,
  messExtraChargeSchema,
  messLeaveSchema,
  messMemberCreateSchema,
  messMemberSchema,
  messMenuSchema,
  messPaymentSchema,
  messPlanChangeSchema,
  messPlanSchema,
  messPunchSchema,
  messStopSchema,
  reverseSchema,
  type Language,
  type MessExtraChargeInput,
  type MessLeaveInput,
  type MessMemberCreateInput,
  type MessMemberInput,
  type MessMenuInput,
  type MessPaymentInput,
  type MessPlanChangeInput,
  type MessPlanInput,
  type MessPunchInput,
  type ReverseInput,
} from '@pgos/shared';
import { z } from 'zod';
import { AllowNoOrg, Auth, type AuthContext } from '../common/auth.context';
import { Idempotency, type IdempotencyContext } from '../common/idempotency';
import { ZodPipe } from '../common/zod.pipe';
import { MessService } from './mess.service';

const langQuery = z.object({ lang: z.enum(LANGUAGES).default('en') });
const membersQuery = z.object({ status: z.enum(['active', 'left']).default('active') });
const settingsSchema = z.object({ upiId: z.string().trim().max(80).transform((v) => v || null).nullable().default(null) });
const resumeOrStop = messStopSchema.extend({ endDate: localDateSchema.nullable() });

/** Mess Manager (MS-x) for the partner's own mess or tiffin business. No organisation needed. */
@Controller('mess/:partnerId')
export class MessController {
  constructor(private readonly mess: MessService) {}

  @AllowNoOrg()
  @Get('home')
  home(@Auth() ctx: AuthContext, @Param('partnerId', ParseUUIDPipe) pid: string) {
    return this.mess.home(ctx.userId, pid);
  }

  @AllowNoOrg()
  @Get('day')
  day(@Auth() ctx: AuthContext, @Param('partnerId', ParseUUIDPipe) pid: string, @Query(new ZodPipe(messDayQuerySchema)) q: { date?: string }) {
    return this.mess.day(ctx.userId, pid, q.date);
  }

  @AllowNoOrg()
  @Put('leave')
  leave(@Auth() ctx: AuthContext, @Param('partnerId', ParseUUIDPipe) pid: string, @Body(new ZodPipe(messLeaveSchema)) body: MessLeaveInput) {
    return this.mess.setLeave(ctx.userId, pid, body);
  }

  @AllowNoOrg()
  @Put('punch')
  punch(@Auth() ctx: AuthContext, @Param('partnerId', ParseUUIDPipe) pid: string, @Body(new ZodPipe(messPunchSchema)) body: MessPunchInput) {
    return this.mess.punch(ctx.userId, pid, body);
  }

  @AllowNoOrg()
  @Put('menu')
  menu(@Auth() ctx: AuthContext, @Param('partnerId', ParseUUIDPipe) pid: string, @Body(new ZodPipe(messMenuSchema)) body: MessMenuInput) {
    return this.mess.setMenu(ctx.userId, pid, body);
  }

  @AllowNoOrg()
  @Put('settings')
  settings(@Auth() ctx: AuthContext, @Param('partnerId', ParseUUIDPipe) pid: string, @Body(new ZodPipe(settingsSchema)) body: { upiId: string | null }) {
    return this.mess.settings(ctx.userId, pid, body.upiId);
  }

  @AllowNoOrg()
  @Get('plans')
  plans(@Auth() ctx: AuthContext, @Param('partnerId', ParseUUIDPipe) pid: string) {
    return this.mess.plans(ctx.userId, pid);
  }

  @AllowNoOrg()
  @Post('plans')
  createPlan(@Auth() ctx: AuthContext, @Param('partnerId', ParseUUIDPipe) pid: string, @Body(new ZodPipe(messPlanSchema)) body: MessPlanInput) {
    return this.mess.savePlan(ctx.userId, pid, body);
  }

  @AllowNoOrg()
  @Put('plans/:id')
  updatePlan(@Auth() ctx: AuthContext, @Param('partnerId', ParseUUIDPipe) pid: string, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(messPlanSchema)) body: MessPlanInput) {
    return this.mess.savePlan(ctx.userId, pid, body, id);
  }

  @AllowNoOrg()
  @Get('members')
  members(@Auth() ctx: AuthContext, @Param('partnerId', ParseUUIDPipe) pid: string, @Query(new ZodPipe(membersQuery)) q: { status: 'active' | 'left' }) {
    return this.mess.members(ctx.userId, pid, q.status);
  }

  @AllowNoOrg()
  @Post('members')
  createMember(@Auth() ctx: AuthContext, @Param('partnerId', ParseUUIDPipe) pid: string, @Body(new ZodPipe(messMemberCreateSchema)) body: MessMemberCreateInput, @Idempotency() idem: IdempotencyContext) {
    return this.mess.createMember(ctx.userId, pid, body, idem);
  }

  @AllowNoOrg()
  @Get('members/:id')
  member(@Auth() ctx: AuthContext, @Param('partnerId', ParseUUIDPipe) pid: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.mess.memberDetail(ctx.userId, pid, id);
  }

  @AllowNoOrg()
  @Put('members/:id')
  updateMember(@Auth() ctx: AuthContext, @Param('partnerId', ParseUUIDPipe) pid: string, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(messMemberSchema)) body: MessMemberInput) {
    return this.mess.updateMember(ctx.userId, pid, id, body);
  }

  @AllowNoOrg()
  @Put('members/:id/plan')
  changePlan(@Auth() ctx: AuthContext, @Param('partnerId', ParseUUIDPipe) pid: string, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(messPlanChangeSchema)) body: MessPlanChangeInput) {
    return this.mess.changePlan(ctx.userId, pid, id, body);
  }

  /** Stop (last day served) or, with `endDate: null`, start again. */
  @AllowNoOrg()
  @Put('members/:id/end')
  stop(@Auth() ctx: AuthContext, @Param('partnerId', ParseUUIDPipe) pid: string, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(resumeOrStop)) body: { endDate: string | null }) {
    return this.mess.stop(ctx.userId, pid, id, body.endDate);
  }

  @AllowNoOrg()
  @Post('members/:id/card')
  buyCard(@Auth() ctx: AuthContext, @Param('partnerId', ParseUUIDPipe) pid: string, @Param('id', ParseUUIDPipe) id: string, @Idempotency() idem: IdempotencyContext) {
    return this.mess.buyCard(ctx.userId, pid, id, idem);
  }

  @AllowNoOrg()
  @Post('payments')
  pay(
    @Auth() ctx: AuthContext,
    @Param('partnerId', ParseUUIDPipe) pid: string,
    @Body(new ZodPipe(messPaymentSchema)) body: MessPaymentInput,
    @Idempotency() idem: IdempotencyContext,
    @Query(new ZodPipe(langQuery)) q: { lang: Language },
  ) {
    return this.mess.pay(ctx.userId, pid, body, idem, q.lang);
  }

  @AllowNoOrg()
  @Post('payments/:id/reverse')
  reversePayment(@Auth() ctx: AuthContext, @Param('partnerId', ParseUUIDPipe) pid: string, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(reverseSchema)) body: ReverseInput) {
    return this.mess.reversePayment(ctx.userId, pid, id, body.reason);
  }

  @AllowNoOrg()
  @Post('charges')
  extra(@Auth() ctx: AuthContext, @Param('partnerId', ParseUUIDPipe) pid: string, @Body(new ZodPipe(messExtraChargeSchema)) body: MessExtraChargeInput, @Idempotency() idem: IdempotencyContext) {
    return this.mess.extraCharge(ctx.userId, pid, body, idem);
  }

  @AllowNoOrg()
  @Post('charges/:id/reverse')
  reverseCharge(@Auth() ctx: AuthContext, @Param('partnerId', ParseUUIDPipe) pid: string, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(reverseSchema)) body: ReverseInput) {
    return this.mess.reverseCharge(ctx.userId, pid, id, body.reason);
  }

  @AllowNoOrg()
  @Get('dues')
  dues(@Auth() ctx: AuthContext, @Param('partnerId', ParseUUIDPipe) pid: string, @Query(new ZodPipe(langQuery)) q: { lang: Language }) {
    return this.mess.dues(ctx.userId, pid, q.lang);
  }
}
