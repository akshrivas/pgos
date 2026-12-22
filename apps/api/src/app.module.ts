import { PortalModule } from './portal/portal.module';
import { Global, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { AuthGuard } from './common/auth.guard';
import { ErrorFilter } from './common/error.filter';
import { APP_CONFIG, loadConfig, type AppConfig } from './config';
import { HealthController } from './health.controller';
import { LegalController } from './legal/legal.controller';
import { ListingsModule } from './listings/listings.module';
import { PlatformModule } from './platform/platform.module';
import { StudentsModule } from './students/students.module';
import { RatingsModule } from './ratings/ratings.module';
import { ReferralsModule } from './referrals/referrals.module';
import { MessModule } from './mess/mess.module';
import { LaundryModule } from './laundry/laundry.module';
import { UploadsModule } from './uploads/photo-storage';
import { OrgModule } from './org/org.module';
import { PrismaModule } from './prisma/prisma.module';
import { PropertiesModule } from './properties/properties.module';
import { TenantsModule } from './tenants/tenants.module';
import { MoneyModule } from './money/money.module';
import { OperationsModule } from './operations/operations.module';

@Global()
@Module({
  providers: [{ provide: APP_CONFIG, useFactory: () => loadConfig() }],
  exports: [APP_CONFIG],
})
class ConfigModule {}

@Module({
  imports: [
    ConfigModule,
    JwtModule.registerAsync({
      global: true,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => ({ secret: config.JWT_ACCESS_SECRET, signOptions: { algorithm: 'HS256' } }),
    }),
    PrismaModule,
    UploadsModule,
    AuditModule,
    AuthModule,
    OrgModule,
    PropertiesModule,
    TenantsModule,
    MoneyModule,
    OperationsModule,
    ListingsModule,
    PlatformModule, StudentsModule, RatingsModule, ReferralsModule,
    MessModule,
    LaundryModule,
    PortalModule,
  ],
  controllers: [HealthController, LegalController],
  providers: [
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_FILTER, useClass: ErrorFilter },
  ],
})
export class AppModule {}
