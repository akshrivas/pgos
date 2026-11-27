import { Module } from '@nestjs/common';
import { DashboardService } from './dashboard.service';
import { JobsService } from './jobs.service';
import { JobsController, MoneyController, ReceiptController } from './money.controller';
import { MessagesService } from './messages.service';
import { PaymentsService } from './payments.service';

@Module({
  controllers: [MoneyController, ReceiptController, JobsController],
  providers: [PaymentsService, MessagesService, DashboardService, JobsService],
  exports: [JobsService],
})
export class MoneyModule {}
