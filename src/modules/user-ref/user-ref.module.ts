import { Module } from '@nestjs/common';
import { UserPositionModule } from '../user-position/user-position.module';
import { UserRefController } from './user-ref.controller';
import { UserRefService } from './user-ref.service';

@Module({
  imports: [UserPositionModule],
  controllers: [UserRefController],
  providers: [UserRefService],
  exports: [UserRefService],
})
export class UserRefModule {}
