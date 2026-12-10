import { Module } from '@nestjs/common';
import { ListingsController, PublicListingsController } from './listings.controller';
import { ListingsService } from './listings.service';

@Module({
  controllers: [ListingsController, PublicListingsController],
  providers: [ListingsService],
})
export class ListingsModule {}
