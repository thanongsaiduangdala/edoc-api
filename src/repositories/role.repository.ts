import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { FindOptionsWhere, Repository } from 'typeorm';
import { Role } from '../models/role.entity';

@Injectable()
export class RoleRepository {
  constructor(
    @InjectRepository(Role)
    private readonly typeormRepo: Repository<Role>,
  ) {}

  get repo(): Repository<Role> {
    return this.typeormRepo;
  }

  findById(id: number): Promise<Role | null> {
    return this.typeormRepo.findOneBy({ id } as FindOptionsWhere<Role>);
  }

  exists(where: FindOptionsWhere<Role>): Promise<boolean> {
    return this.typeormRepo.existsBy(where);
  }
}
