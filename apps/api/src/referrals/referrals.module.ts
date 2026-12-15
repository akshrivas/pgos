import { Global, Module } from '@nestjs/common';
import { PublicReferralsController, ReferralsController } from './referrals.controller';
import { ReferralsService } from './referrals.service';

/** Global so check-in and the website enquiry can record referrals in their own transaction. */
@Global()
@Module({
  controllers: [ReferralsController, PublicReferralsController],
  providers: [ReferralsService],
  exports: [ReferralsService],
})
export class ReferralsModule {}
