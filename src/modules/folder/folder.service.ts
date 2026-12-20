import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Brackets, DataSource, EntityManager } from 'typeorm';
import type { AuthUser } from '../../common/interfaces/jwt-payload.interface';
import { CreateFolderDto } from '../../dto/create-folder.dto';
import { Folder } from '../../models/folder.entity';

/** Folder id null = ທົ່ວໄປ (General), the root of "ເອກະສານຂອງຂ້ອຍ" */
@Injectable()
export class FolderService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /** Shared folders plus the ones the user made */
  async visibleTo(actor: AuthUser, m: EntityManager = this.dataSource.manager) {
    const rows = await m
      .createQueryBuilder(Folder, 'f')
      .where('f.is_active = true')
      .andWhere(new Brackets((w) => w.where('f.org_unit_id IS NULL AND f.created_by IS NULL').orWhere('f.created_by = :uid', { uid: actor.id })))
      .orderBy('f.name_lo', 'ASC')
      .getMany();
    return rows.map((f) => this.view(f));
  }

  async create(dto: CreateFolderDto, actor: AuthUser) {
    return this.dataSource.transaction(async (m) => {
      if (dto.parent_id) await this.assertUsable(m, dto.parent_id, actor);
      const qb = m
        .createQueryBuilder(Folder, 'f')
        .where('f.created_by = :uid', { uid: actor.id })
        .andWhere('f.is_active = true')
        .andWhere('lower(f.name_lo) = lower(:n)', { n: dto.name_lo });
      if (dto.parent_id) qb.andWhere('f.parent_id = :p', { p: dto.parent_id });
      else qb.andWhere('f.parent_id IS NULL');
      if (await qb.getExists()) throw new ConflictException(`ມີແຟ້ມຊື່ນີ້ແລ້ວ · Folder "${dto.name_lo}" already exists`);
      const saved = await m.save(
        m.create(Folder, { name_lo: dto.name_lo, name_en: dto.name_en ?? null, parent_id: dto.parent_id ?? null, created_by: actor.id }),
      );
      return this.view(saved);
    });
  }

  async assertUsable(m: EntityManager, id: number, actor: AuthUser) {
    const f = await m.findOne(Folder, { where: { id } });
    const shared = f && f.org_unit_id === null && f.created_by === null;
    if (!f || !f.is_active || !(shared || f.created_by === actor.id)) throw new NotFoundException(`Folder ${id} not found`);
    return f;
  }

  view(f: Folder) {
    return { id: f.id, parent_id: f.parent_id, name_lo: f.name_lo, name_en: f.name_en, shared: f.created_by === null };
  }
}
