import { Body, Controller, Get, HttpCode, Patch, Post } from '@nestjs/common';
import {
  otpSendSchema,
  otpVerifySchema,
  profileUpdateSchema,
  refreshSchema,
  uuidSchema,
  type OtpSendInput,
  type OtpVerifyInput,
  type ProfileUpdateInput,
  type RefreshInput,
} from '@pgos/shared';
import { z } from 'zod';
import { AllowNoOrg, Auth, Public, type AuthContext } from '../common/auth.context';
import { ZodPipe } from '../common/zod.pipe';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';

const switchOrgSchema = z.object({ orgId: uuidSchema });

@Controller()
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
  ) {}

  /** FR-1.1 */
  @Public()
  @Post('auth/otp/send')
  @HttpCode(200)
  send(@Body(new ZodPipe(otpSendSchema)) body: OtpSendInput) {
    return this.auth.sendOtp(body.phone);
  }

  /** FR-1.1, FR-1.4 (accepts pending invites) */
  @Public()
  @Post('auth/otp/verify')
  @HttpCode(200)
  verify(@Body(new ZodPipe(otpVerifySchema)) body: OtpVerifyInput) {
    return this.auth.verifyOtp(body);
  }

  /** FR-1.5 */
  @Public()
  @Post('auth/refresh')
  @HttpCode(200)
  refresh(@Body(new ZodPipe(refreshSchema)) body: RefreshInput) {
    return this.auth.refresh(body);
  }

  @AllowNoOrg()
  @Post('auth/logout')
  @HttpCode(204)
  async logout(@Auth() ctx: AuthContext): Promise<void> {
    await this.auth.logout(ctx.sessionId);
  }

  @AllowNoOrg()
  @Post('auth/switch-org')
  @HttpCode(200)
  switchOrg(@Auth() ctx: AuthContext, @Body(new ZodPipe(switchOrgSchema)) body: { orgId: string }) {
    return this.auth.switchOrg(ctx.userId, ctx.sessionId, body.orgId);
  }

  @AllowNoOrg()
  @Get('me')
  me(@Auth() ctx: AuthContext) {
    return this.auth.me(ctx.userId, ctx.orgId);
  }

  /** Name and language (FR-1.2, More → Language). */
  @AllowNoOrg()
  @Patch('me')
  async updateMe(@Auth() ctx: AuthContext, @Body(new ZodPipe(profileUpdateSchema)) body: ProfileUpdateInput) {
    await this.prisma.user.update({ where: { id: ctx.userId }, data: body });
    return this.auth.me(ctx.userId, ctx.orgId);
  }
}
