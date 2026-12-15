import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { FindOptionsWhere, Repository } from 'typeorm';
import { Position } from '../models/position.entity';

@Injectable()
export class PositionRepository {
  constructor(
    @InjectRepository(Position)
    private readonly typeormRepo: Repository<Position>,
  ) {}

  get repo(): Repository<Position> {
    return this.typeormRepo;
  }

  findById(id: number): Promise<Position | null> {
    return this.typeormRepo.findOneBy({ id } as FindOptionsWhere<Position>);
  }

  exists(where: FindOptionsWhere<Position>): Promise<boolean> {
    return this.typeormRepo.existsBy(where);
  }
}
