import { Module } from '@nestjs/common';
import { PropertiesController } from './properties.controller';
import { PropertiesService } from './properties.service';
import { RoomsService } from './rooms.service';

@Module({
  controllers: [PropertiesController],
  providers: [PropertiesService, RoomsService],
  exports: [PropertiesService, RoomsService],
})
export class PropertiesModule {}
