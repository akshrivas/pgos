import { Module } from '@nestjs/common';
import { LaundryModule } from '../laundry/laundry.module';
import { MessModule } from '../mess/mess.module';
import { DashboardService } from './dashboard.service';
import { JobsService } from './jobs.service';
import { JobsController, MoneyController, ReceiptController } from './money.controller';
import { MessagesService } from './messages.service';
import { PaymentsService } from './payments.service';

@Module({
  imports: [MessModule, LaundryModule],
  controllers: [MoneyController, ReceiptController, JobsController],
  providers: [PaymentsService, MessagesService, DashboardService, JobsService],
  exports: [JobsService],
})
export class MoneyModule {}
