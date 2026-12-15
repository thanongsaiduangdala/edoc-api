import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { FindOptionsWhere, Repository } from 'typeorm';
import { Permission } from '../models/permission.entity';

@Injectable()
export class PermissionRepository {
  constructor(
    @InjectRepository(Permission)
    private readonly typeormRepo: Repository<Permission>,
  ) {}

  get repo(): Repository<Permission> {
    return this.typeormRepo;
  }

  findById(id: number): Promise<Permission | null> {
    return this.typeormRepo.findOneBy({ id } as FindOptionsWhere<Permission>);
  }

  exists(where: FindOptionsWhere<Permission>): Promise<boolean> {
    return this.typeormRepo.existsBy(where);
  }
}
