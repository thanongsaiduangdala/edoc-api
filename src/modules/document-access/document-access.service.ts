import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager, In } from 'typeorm';
import type { ShareDto } from '../../dto/create-document-access.dto';
import { DocumentAccess } from '../../models/document-access.entity';
import type { Document } from '../../models/document.entity';
import { UserPosition } from '../../models/user-position.entity';
import { UserRef } from '../../models/user-ref.entity';

/** Who a document is shared with (prototype: ແບ່ງປັນ) */
@Injectable()
export class DocumentAccessService {
  /** People a document can be shared with. Prototype shOpen: the role can review or give opinions */
  async candidates(m: EntityManager, creatorId: number) {
    const having = async (key: string) =>
      (await UserRef.whereHasPermission(m.createQueryBuilder(UserRef, 'u').select('u.id'), key).getMany()).map((u) => u.id);
    const [review, opinion, read] = await Promise.all([having('docs:review'), having('docs:opinion'), having('docs:read')]);
    const canOpen = new Set(read);
    const ids = [...new Set([...review, ...opinion])].filter((id) => id !== creatorId && canOpen.has(id));
    return this.people(m, ids);
  }

  async list(m: EntityManager, documentId: number) {
    const rows = await m.find(DocumentAccess, { where: { document_id: documentId }, order: { id: 'ASC' } });
    const people = new Map((await this.people(m, rows.map((r) => r.user_id))).map((p) => [p.user_id, p]));
    return rows.flatMap((r) => {
      const p = people.get(r.user_id);
      return p ? [{ ...p, permission: r.permission, granted_at: r.granted_at }] : [];
    });
  }

  permissionOf(m: EntityManager, documentId: number, userId: number) {
    return m.findOne(DocumentAccess, { where: { document_id: documentId, user_id: userId } }).then((r) => r?.permission ?? null);
  }

  /** Replace the list. Returns what changed, as a line for the history, or null when nothing did */
  async replace(m: EntityManager, doc: Document, shares: ShareDto[], actorId: number) {
    const old = new Map((await m.find(DocumentAccess, { where: { document_id: doc.id } })).map((r) => [r.user_id, r]));
    const added = shares.filter((s) => !old.has(s.user_id));
    const changed = shares.filter((s) => old.has(s.user_id) && old.get(s.user_id)!.permission !== s.permission);
    const keep = new Set(shares.map((s) => s.user_id));
    const removed = [...old.keys()].filter((id) => !keep.has(id));
    if (!added.length && !changed.length && !removed.length) return null;

    if (added.length) {
      const allowed = new Set((await this.candidates(m, doc.created_by)).map((p) => p.user_id));
      if (added.some((s) => !allowed.has(s.user_id))) {
        throw new BadRequestException('ແບ່ງປັນໃຫ້ຜູ້ໃຊ້ນີ້ບໍ່ໄດ້ · the document cannot be shared with this person');
      }
    }
    if (removed.length) await m.delete(DocumentAccess, { document_id: doc.id, user_id: In(removed) });
    for (const s of changed) await m.update(DocumentAccess, { id: old.get(s.user_id)!.id }, { permission: s.permission });
    await m.save(added.map((s) => m.create(DocumentAccess, { ...s, document_id: doc.id, granted_by: actorId })));

    const ids = [...added.map((s) => s.user_id), ...changed.map((s) => s.user_id), ...removed];
    const names = new Map((await m.find(UserRef, { where: { id: In(ids) }, withDeleted: true })).map((u) => [u.id, u.full_name]));
    const say = (label: string, who: number[]) => (who.length ? [`${label}: ${who.map((id) => names.get(id) ?? `#${id}`).join(', ')}`] : []);
    return [
      ...say('ເພີ່ມ', added.map((s) => s.user_id)),
      ...say('ປ່ຽນສິດ', changed.map((s) => s.user_id)),
      ...say('ເອົາອອກ', removed),
    ]
      .join(' · ')
      .slice(0, 300);
  }

  private async people(m: EntityManager, ids: number[]) {
    if (!ids.length) return [];
    const [users, seats] = await Promise.all([
      m.find(UserRef, { where: { id: In(ids) }, order: { full_name: 'ASC' } }),
      UserPosition.wherePrimarySeatsOf(m.createQueryBuilder(UserPosition, 'up'), ids).getMany(), // the primary seat comes last, so it wins in the map
    ]);
    const seat = new Map(seats.map((s) => [s.user_id, s.position!]));
    return users.map((u) => ({
      user_id: u.id,
      full_name: u.full_name,
      display_name: u.display_name,
      title: seat.get(u.id)?.title ?? null,
      level: seat.get(u.id)?.level ?? null,
      org_unit: seat.get(u.id)?.org_unit?.name_lo ?? null,
      org_unit_en: seat.get(u.id)?.org_unit?.name_en ?? null,
    }));
  }
}
