import { Module } from '@nestjs/common';
import { UserPositionController } from './user-position.controller';
import { UserPositionService } from './user-position.service';

@Module({
  controllers: [UserPositionController],
  providers: [UserPositionService],
  exports: [UserPositionService],
})
export class UserPositionModule {}
