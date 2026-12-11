import { Global, Module } from '@nestjs/common';
import { AdminService } from './admin.service';
import { AdminController, PartnerSelfController, PublicPartnersController } from './platform.controller';
import { PartnersService } from './partners.service';
import { PlatformService } from './platform.service';

@Global()
@Module({
  controllers: [PublicPartnersController, PartnerSelfController, AdminController],
  providers: [PlatformService, PartnersService, AdminService],
  exports: [PlatformService],
})
export class PlatformModule {}
