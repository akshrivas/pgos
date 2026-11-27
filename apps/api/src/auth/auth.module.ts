import { Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { OtpService } from './otp.service';
import { ConsoleSmsProvider, DemoSmsProvider, Msg91SmsProvider, SMS_PROVIDER } from './sms.provider';
import { TokenService } from './token.service';

@Module({
  controllers: [AuthController],
  providers: [
    AuthService,
    OtpService,
    TokenService,
    {
      provide: SMS_PROVIDER,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) =>
        config.SMS_PROVIDER === 'msg91'
          ? new Msg91SmsProvider(config)
          : config.SMS_PROVIDER === 'demo'
            ? new DemoSmsProvider()
            : new ConsoleSmsProvider(),
    },
  ],
  exports: [TokenService],
})
export class AuthModule {}
