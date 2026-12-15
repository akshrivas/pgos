import { Module } from '@nestjs/common';
import { AdminRatingsController, PublicRatingsController, RatingsController } from './ratings.controller';
import { RatingsService } from './ratings.service';

@Module({
  controllers: [RatingsController, PublicRatingsController, AdminRatingsController],
  providers: [RatingsService],
})
export class RatingsModule {}
