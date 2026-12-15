import { Module } from '@nestjs/common';
import { PositionModule } from '../position/position.module';
import { OrgUnitController } from './org-unit.controller';
import { OrgUnitService } from './org-unit.service';

@Module({
  imports: [PositionModule],
  controllers: [OrgUnitController],
  providers: [OrgUnitService],
})
export class OrgUnitModule {}
