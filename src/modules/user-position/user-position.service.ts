import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Brackets, DataSource, EntityManager, IsNull, MoreThanOrEqual } from 'typeorm';
import { PositionSource } from '../../common/enums/user-management.enum';
import type { AuthUser } from '../../common/interfaces/jwt-payload.interface';
import { paginate } from '../../common/interfaces/pagination.interface';
import { assertNotSelfAssign } from '../../common/guards/role-grant.rules';
import { CreateUserPositionDto } from '../../dto/create-user-position.dto';
import { EndUserPositionDto, FindUserPositionsDto, UpdateUserPositionDto } from '../../dto/update-user-position.dto';
import { Position } from '../../models/position.entity';
import { UserPosition } from '../../models/user-position.entity';
import { UserRef } from '../../models/user-ref.entity';
import { AccessService } from '../../shared/access.service';
import { addDays, rangesOverlap, today } from '../../shared/functions/date';

export interface AssignInput {
  user_id: number;
  position_id: number;
  start_date?: string;
  end_date?: string | null;
  is_primary?: boolean;
  is_acting?: boolean;
  source?: PositionSource;
}

export const HELD_TODAY_SQL = `up.start_date <= CURRENT_DATE AND (up.end_date IS NULL OR up.end_date >= CURRENT_DATE)`;

@Injectable()
export class UserPositionService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly access: AccessService,
  ) {}


  async assign(m: EntityManager, input: AssignInput): Promise<UserPosition> {
    const start = input.start_date ?? today();
    const end = input.end_date ?? null;
    if (end !== null && end < start) {
      throw new BadRequestException('end_date must be on or after start_date');
    }

    const user = await m.findOne(UserRef, { where: { id: input.user_id } });
    if (!user) throw new NotFoundException(`User ${input.user_id} not found`);
    const position = await m.findOne(Position, { where: { id: input.position_id } });
    if (!position) throw new NotFoundException(`Position ${input.position_id} not found`);
    if (!position.is_active) throw new ConflictException(`Position ${position.code} is not active`);

    const same = await m.find(UserPosition, { where: { user_id: user.id, position_id: position.id } });
    const clash = same.find((r) => rangesOverlap(r.start_date, r.end_date, start, end));
    if (clash) {
      throw new ConflictException(
        `User ${user.id} already holds ${position.code} from ${clash.start_date} to ${clash.end_date ?? 'now'}`,
      );
    }

    const isPrimary = input.is_primary ?? !input.is_acting;
    if (isPrimary) {
      await m
        .createQueryBuilder()
        .update(UserPosition)
        .set({ is_primary: false })
        .where('user_id = :uid', { uid: user.id })
        .andWhere('(end_date IS NULL OR end_date >= :start)', { start })
        .execute();
    }

    return m.save(
      m.create(UserPosition, {
        user_id: user.id,
        position_id: position.id,
        start_date: start,
        end_date: end,
        is_primary: isPrimary,
        is_acting: input.is_acting ?? false,
        source: input.source ?? PositionSource.MANUAL,
      }),
    );
  }

  async close(m: EntityManager, row: UserPosition, lastDay: string): Promise<void> {
    if (row.start_date > lastDay) {
      await m.delete(UserPosition, { id: row.id });
      return;
    }
    if (row.end_date !== null && row.end_date <= lastDay) return;
    await m.update(UserPosition, { id: row.id }, { end_date: lastDay });
  }

  async closeAllForUser(m: EntityManager, userId: number, lastDay: string, filter?: (r: UserPosition) => boolean) {
    const open = await m.find(UserPosition, {
      where: [
        { user_id: userId, end_date: IsNull() },
        { user_id: userId, end_date: MoreThanOrEqual(addDays(lastDay, 1)) },
      ],
    });
    for (const row of open.filter(filter ?? (() => true))) await this.close(m, row, lastDay);
  }

  async heldToday(userIds: number[], m?: EntityManager): Promise<UserPosition[]> {
    if (!userIds.length) return [];
    return (m ?? this.dataSource.manager)
      .createQueryBuilder(UserPosition, 'up')
      .innerJoinAndSelect('up.position', 'p')
      .innerJoinAndSelect('p.org_unit', 'ou')
      .where('up.user_id IN (:...ids)', { ids: userIds })
      .andWhere(HELD_TODAY_SQL)
      .orderBy('up.is_primary', 'DESC')
      .addOrderBy('up.start_date', 'ASC')
      .getMany();
  }


  async findAll(q: FindUserPositionsDto) {
    const qb = this.dataSource.manager
      .createQueryBuilder(UserPosition, 'up')
      .innerJoinAndSelect('up.position', 'p')
      .innerJoinAndSelect('p.org_unit', 'ou')
      .leftJoin('up.user', 'u')
      .addSelect(['u.id', 'u.full_name', 'u.display_name', 'u.email', 'u.is_active', 'u.deleted_at'])
      .withDeleted();
    if (q.user_id) qb.andWhere('up.user_id = :uid', { uid: q.user_id });
    if (q.position_id) qb.andWhere('up.position_id = :pid', { pid: q.position_id });
    if (q.org_unit_id) qb.andWhere('p.org_unit_id = :ouid', { ouid: q.org_unit_id });
    if (q.current_only !== false) qb.andWhere(HELD_TODAY_SQL);
    if (q.search) {
      const s = `%${q.search}%`;
      qb.andWhere(
        new Brackets((w) =>
          w.where('u.full_name ILIKE :s', { s }).orWhere('p.title ILIKE :s', { s }).orWhere('p.code ILIKE :s', { s }),
        ),
      );
    }
    qb.orderBy('up.start_date', q.sort === 'desc' ? 'DESC' : 'ASC').addOrderBy('up.id', 'ASC');
    const [items, total] = await qb.skip((q.page - 1) * q.limit).take(q.limit).getManyAndCount();
    return paginate(items, total, q.page, q.limit);
  }

  async findOne(id: number) {
    const row = await this.dataSource.manager.findOne(UserPosition, {
      where: { id },
      relations: { position: { org_unit: true } },
    });
    if (!row) throw new NotFoundException(`User position ${id} not found`);
    return row;
  }

  create(dto: CreateUserPositionDto, actor: AuthUser) {
    assertNotSelfAssign(actor, dto.user_id);
    return this.dataSource.transaction(async (m) => {
      const row = await this.assign(m, dto);
      await this.access.assertRoleManagerRemains(m);
      return row;
    });
  }

  update(id: number, dto: UpdateUserPositionDto) {
    return this.dataSource.transaction(async (m) => {
      const row = await m.findOne(UserPosition, { where: { id } });
      if (!row) throw new NotFoundException(`User position ${id} not found`);
      const start = dto.start_date ?? row.start_date;
      const end = dto.end_date === undefined ? row.end_date : dto.end_date;
      if (end !== null && end < start) throw new BadRequestException('end_date must be on or after start_date');

      const others = await m.find(UserPosition, { where: { user_id: row.user_id, position_id: row.position_id } });
      if (others.some((r) => r.id !== row.id && rangesOverlap(r.start_date, r.end_date, start, end))) {
        throw new ConflictException('The new dates overlap another row for the same user and position');
      }
      if (dto.is_primary === true) {
        await m
          .createQueryBuilder()
          .update(UserPosition)
          .set({ is_primary: false })
          .where('user_id = :uid AND id <> :id', { uid: row.user_id, id: row.id })
          .andWhere('(end_date IS NULL OR end_date >= :start)', { start })
          .execute();
      }
      Object.assign(row, { ...dto, start_date: start, end_date: end });
      await m.save(row);
      await this.access.assertRoleManagerRemains(m);
      return row;
    });
  }

  end(id: number, dto: EndUserPositionDto) {
    return this.dataSource.transaction(async (m) => {
      const row = await m.findOne(UserPosition, { where: { id } });
      if (!row) throw new NotFoundException(`User position ${id} not found`);
      const lastDay = dto.end_date ?? addDays(today(), -1);
      if (lastDay < row.start_date) {
        throw new BadRequestException(`end_date must be on or after start_date (${row.start_date}); delete the row instead`);
      }
      await this.close(m, row, lastDay);
      await this.access.assertRoleManagerRemains(m);
      return m.findOne(UserPosition, { where: { id } });
    });
  }

  remove(id: number) {
    return this.dataSource.transaction(async (m) => {
      const row = await m.findOne(UserPosition, { where: { id } });
      if (!row) throw new NotFoundException(`User position ${id} not found`);
      await m.delete(UserPosition, { id });
      await this.access.assertRoleManagerRemains(m);
      return { id, deleted: true };
    });
  }
}
