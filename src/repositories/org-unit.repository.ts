import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { FindOptionsWhere, Repository } from 'typeorm';
import { OrgUnit } from '../models/org-unit.entity';

@Injectable()
export class OrgUnitRepository {
  constructor(
    @InjectRepository(OrgUnit)
    private readonly typeormRepo: Repository<OrgUnit>,
  ) {}

  get repo(): Repository<OrgUnit> {
    return this.typeormRepo;
  }

  findById(id: number): Promise<OrgUnit | null> {
    return this.typeormRepo.findOneBy({ id } as FindOptionsWhere<OrgUnit>);
  }

  exists(where: FindOptionsWhere<OrgUnit>): Promise<boolean> {
    return this.typeormRepo.existsBy(where);
  }
}
