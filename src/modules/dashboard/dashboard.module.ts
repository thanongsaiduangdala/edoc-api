import { Module } from '@nestjs/common';
import { ApprovalModule } from '../approval/approval.module';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

@Module({
  imports: [ApprovalModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
