import { Module } from '@nestjs/common';
import { LaundryModule } from '../laundry/laundry.module';
import { MessModule } from '../mess/mess.module';
import {
  LaundryStudentLinkController,
  MessStudentLinkController,
  StudentPortalController,
  TenantStudentLinkController,
} from './student-links.controller';
import { StudentLinksService } from './student-links.service';

/** Student portal ("My Kota"): private connect links from owners and partners, and the student's view. */
@Module({
  imports: [MessModule, LaundryModule],
  controllers: [TenantStudentLinkController, MessStudentLinkController, LaundryStudentLinkController, StudentPortalController],
  providers: [StudentLinksService],
})
export class PortalModule {}
