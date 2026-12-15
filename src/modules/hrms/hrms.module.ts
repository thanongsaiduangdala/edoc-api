import { Module } from '@nestjs/common';
import { UserPositionModule } from '../user-position/user-position.module';
import { HrmsController } from './hrms.controller';
import { HrmsService } from './hrms.service';

@Module({
  imports: [UserPositionModule],
  controllers: [HrmsController],
  providers: [HrmsService],
})
export class HrmsModule {}
