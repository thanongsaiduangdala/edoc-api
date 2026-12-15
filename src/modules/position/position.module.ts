import { Module } from '@nestjs/common';
import { UserPositionModule } from '../user-position/user-position.module';
import { PositionController } from './position.controller';
import { PositionService } from './position.service';

@Module({
  imports: [UserPositionModule],
  controllers: [PositionController],
  providers: [PositionService],
  exports: [PositionService],
})
export class PositionModule {}
