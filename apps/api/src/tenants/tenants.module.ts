import { Module } from '@nestjs/common';
import { IdCryptoService } from '../common/id-crypto.service';
import { StaysController } from './stays.controller';
import { StaysService } from './stays.service';
import { TenantsController } from './tenants.controller';
import { TenantsService } from './tenants.service';

@Module({
  controllers: [TenantsController, StaysController],
  providers: [TenantsService, StaysService, IdCryptoService],
})
export class TenantsModule {}
