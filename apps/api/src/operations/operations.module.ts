import { Module } from '@nestjs/common';
import { ActivityService } from './activity.service';
import { AttendanceService } from './attendance.service';
import { CheckoutService } from './checkout.service';
import { ExpensesService } from './expenses.service';
import { expoPushSender, NightSummaryService, PUSH_SENDER } from './night-summary.service';
import { NightJobController, OperationsController } from './operations.controller';
import { ReportsService } from './reports.service';

@Module({
  controllers: [OperationsController, NightJobController],
  providers: [AttendanceService, ExpensesService, CheckoutService, ReportsService, ActivityService, NightSummaryService, { provide: PUSH_SENDER, useValue: expoPushSender }],
})
export class OperationsModule {}
