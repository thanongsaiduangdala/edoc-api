import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { FindOptionsWhere, Repository } from 'typeorm';
import { UserPosition } from '../models/user-position.entity';

@Injectable()
export class UserPositionRepository {
  constructor(
    @InjectRepository(UserPosition)
    private readonly typeormRepo: Repository<UserPosition>,
  ) {}

  get repo(): Repository<UserPosition> {
    return this.typeormRepo;
  }

  findById(id: number): Promise<UserPosition | null> {
    return this.typeormRepo.findOneBy({ id } as FindOptionsWhere<UserPosition>);
  }

  exists(where: FindOptionsWhere<UserPosition>): Promise<boolean> {
    return this.typeormRepo.existsBy(where);
  }
}
