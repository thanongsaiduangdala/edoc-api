import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { FindOptionsWhere, Repository } from 'typeorm';
import { UserRef } from '../models/user-ref.entity';

@Injectable()
export class UserRefRepository {
  constructor(
    @InjectRepository(UserRef)
    private readonly typeormRepo: Repository<UserRef>,
  ) {}

  get repo(): Repository<UserRef> {
    return this.typeormRepo;
  }

  findById(id: number): Promise<UserRef | null> {
    return this.typeormRepo.findOneBy({ id } as FindOptionsWhere<UserRef>);
  }

  exists(where: FindOptionsWhere<UserRef>): Promise<boolean> {
    return this.typeormRepo.existsBy(where);
  }
}
