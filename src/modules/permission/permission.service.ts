import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CreatePermissionDto } from '../../dto/role.dto';
import { Permission } from '../../models/permission.entity';

@Injectable()
export class PermissionService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  findAll() {
    return this.dataSource.manager.find(Permission, { order: { sort_order: 'ASC', id: 'ASC' } });
  }

  async matrix() {
    const all = await this.findAll();
    const actions = new Map<string, { key: string; name_lo: string; name_en: string }>();
    const modules = new Map<string, { key: string; name_lo: string; name_en: string; actions: string[]; permissions: string[] }>();
    for (const p of all) {
      if (!actions.has(p.action)) actions.set(p.action, { key: p.action, name_lo: p.action_name_lo, name_en: p.action_name_en });
      const mod = modules.get(p.module) ?? {
        key: p.module,
        name_lo: p.module_name_lo,
        name_en: p.module_name_en,
        actions: [],
        permissions: [],
      };
      mod.actions.push(p.action);
      mod.permissions.push(p.key);
      modules.set(p.module, mod);
    }
    return { actions: [...actions.values()], modules: [...modules.values()] };
  }

  async create(dto: CreatePermissionDto) {
    const key = `${dto.module}:${dto.action}`;
    if (await this.dataSource.manager.existsBy(Permission, { key })) {
      throw new ConflictException(`Permission ${key} already exists`);
    }
    return this.dataSource.manager.save(
      this.dataSource.manager.create(Permission, { ...dto, key, is_system: false, sort_order: 1000 }),
    );
  }

  async remove(id: number) {
    const p = await this.dataSource.manager.findOneBy(Permission, { id });
    if (!p) throw new NotFoundException(`Permission ${id} not found`);
    if (p.is_system) throw new ConflictException('Built-in permissions cannot be deleted');
    await this.dataSource.manager.delete(Permission, { id });
    return { id, deleted: true };
  }
}
