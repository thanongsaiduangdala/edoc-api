import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Brackets, DataSource, EntityManager, In, SelectQueryBuilder } from 'typeorm';
import { DOCUMENT_STATUS_LABELS, DocumentStatus, StepStatus } from '../../common/enums/document-status.enum';
import { SECRECY_LABELS, SECRECY_RANK } from '../../common/enums/secrecy.enum';
import type { AuthUser } from '../../common/interfaces/jwt-payload.interface';
import { paginate } from '../../common/interfaces/pagination.interface';
import { AskOpinionDto, DecideDto, FindVisibleDocumentsDto, OpenDocumentDto, ReassignDto } from '../../dto/approval.dto';
import { ApprovalStep } from '../../models/approval-step.entity';
import { DocumentEvent, DocumentEventKind } from '../../models/document-event.entity';
import { DocumentOpinion } from '../../models/document-opinion.entity';
import { DocumentType } from '../../models/document-type.entity';
import { DocumentVersion } from '../../models/document-version.entity';
import { Document, SHARED_SQL, VISIBLE_SQL } from '../../models/document.entity';
import { Position } from '../../models/position.entity';
import { UserPosition } from '../../models/user-position.entity';
import { UserRef } from '../../models/user-ref.entity';
import { APPROVER_LEVELS, DocumentService } from '../document/document.service';

const DAY = 86_400_000;

@Injectable()
export class ApprovalService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly documents: DocumentService,
  ) {}

  // ---------------------------------------------------------------- lists

  async inbox(actor: AuthUser) {
    const [waiting, opinions, returned, shared, upcoming, decided] = await Promise.all([
      actor.permissions.includes('docs:approve') ? this.rows(this.waitingFor(actor), 'ASC') : [],
      this.rows(this.opinionsFor(actor), 'ASC'),
      this.rows(this.returnedTo(actor)),
      this.rows(this.base().where(SHARED_SQL, { uid: actor.id }).limit(50)),
      this.rows(
        Document.whereStepAtMySeat(this.base().where('d.status = :st', { st: DocumentStatus.IN_APPROVAL }), StepStatus.WAITING, actor.id),
      ),
      this.rows(Document.whereActedBy(this.base(), actor.id).limit(50)),
    ]);
    return { waiting, opinions, returned, shared, upcoming, decided };
  }

  /** Numbers for the menu badge and the bell */
  async counts(actor: AuthUser) {
    const [waiting, opinions, returned] = await Promise.all([
      actor.permissions.includes('docs:approve') ? this.waitingFor(actor).getCount() : 0,
      this.opinionsFor(actor).getCount(),
      this.returnedTo(actor).getCount(),
    ]);
    return { waiting, opinions, returned, total: waiting + opinions + returned };
  }

  /** ເອກະສານທັງໝົດ: all you wrote, approve, approved or were asked about, those shared with you and sent Public / Internal ones. system:read also sees every submitted document. */
  async findVisible(q: FindVisibleDocumentsDto, actor: AuthUser) {
    const qb = this.base()
      .where(
        new Brackets((w) => {
          w.where(VISIBLE_SQL, { uid: actor.id });
          if (actor.permissions.includes('system:read')) w.orWhere(`d.status <> 'draft'`);
        }),
      )
      .andWhere('d.status <> :cancelled', { cancelled: DocumentStatus.CANCELLED });
    if (q.status?.length) qb.andWhere('d.status IN (:...sts)', { sts: q.status });
    if (q.document_type_id) qb.andWhere('d.document_type_id = :t', { t: q.document_type_id });
    if (q.search) {
      const s = `%${q.search}%`;
      qb.andWhere(
        new Brackets((w) =>
          w
            .where('d.title ILIKE :s', { s })
            .orWhere('d.doc_number ILIKE :s', { s })
            .orWhere('u.full_name ILIKE :s', { s })
            .orWhere('dt.name_lo ILIKE :s', { s })
            .orWhere('dt.name_en ILIKE :s', { s })
            .orWhere('ou.name_lo ILIKE :s', { s })
            .orWhere('ou.name_en ILIKE :s', { s }),
        ),
      );
    }
    const total = await qb.getCount();
    const items = await this.rows(qb.offset((q.page - 1) * q.limit).limit(q.limit), q.sort === 'asc' ? 'ASC' : 'DESC');
    return paginate(items, total, q.page, q.limit);
  }

  /** Seats the step can be handed to, and people who can be asked for an opinion on this document */
  async people(id: number, actor: AuthUser) {
    const m = this.dataSource.manager;
    const doc = await this.documents.findOne(id, actor);
    const [seats, advisers] = await Promise.all([
      this.documents.approverCandidates(m),
      this.documents.peopleWith(m, 'docs:opinion', SECRECY_RANK[doc.secrecy]),
    ]);
    const inRoute = new Set(doc.route.flatMap((s) => s.seats.map((x) => x.position_id)));
    const held = await this.primarySeats(m, [...advisers]);
    const users = advisers.size ? await m.find(UserRef, { where: { id: In([...advisers]) }, order: { full_name: 'ASC' } }) : [];
    return {
      seats: seats.filter((s) => !s.vacant && !inRoute.has(s.position_id) && s.position_id !== doc.created_position?.id),
      advisers: users
        .filter((u) => u.id !== actor.id && u.id !== doc.creator.id)
        .map((u) => ({
          user_id: u.id,
          full_name: u.full_name,
          display_name: u.display_name,
          title: held.get(u.id)?.title ?? null,
          org_unit: held.get(u.id)?.org_unit?.name_lo ?? null,
          org_unit_en: held.get(u.id)?.org_unit?.name_en ?? null,
        })),
    };
  }

  // ---------------------------------------------------------------- one document

  /** The approval page: the document, what you may do with it, opinions and history */
  async open(id: number, actor: AuthUser, dto: OpenDocumentDto = {}) {
    const m = this.dataSource.manager;
    const doc = await this.documents.findOne(id, actor, dto.access_code);
    const [events, opinions, steps] = await Promise.all([
      m.find(DocumentEvent, { where: { document_id: id }, order: { id: 'ASC' } }),
      m.find(DocumentOpinion, { where: { document_id: id }, relations: { user: true }, order: { id: 'ASC' }, withDeleted: true }),
      doc.status === DocumentStatus.IN_APPROVAL ? this.mySteps(m, id, actor) : [],
    ]);
    const can = (p: string) => actor.permissions.includes(p);
    // approvers' notes and opinions stay between the people involved; a shared commenter sees the plain comments
    const full = doc.access === 'full';
    const reads = (kind: DocumentEventKind) => full || (doc.access === 'comment' && kind === DocumentEventKind.COMMENT);
    const deciding = steps.length > 0 && can('docs:approve');
    return {
      ...doc,
      events: events.filter((e) => full || e.kind !== DocumentEventKind.SHARE).map((e) => (reads(e.kind) ? e : { ...e, text: null })),
      opinions: (full ? opinions : []).map((o) => ({
        id: o.id,
        user_id: o.user_id,
        full_name: o.user?.full_name ?? null,
        asked_by: o.asked_by,
        asked_by_name: o.asked_by_name,
        question: o.question,
        answer: o.answer,
        answered_at: o.answered_at,
        created_at: o.created_at,
      })),
      can: {
        decide: deciding,
        step_back: deciding && steps[0].step_order > 1,
        reassign: (deciding && can('docs:forward')) || (doc.status === DocumentStatus.IN_APPROVAL && can('system:update')),
        ask: deciding,
        answer: can('docs:opinion') && doc.status === DocumentStatus.IN_APPROVAL && opinions.some((o) => o.user_id === actor.id && !o.answered_at),
        comment: doc.status !== DocumentStatus.DRAFT && doc.access !== 'view',
        share: doc.creator.id === actor.id && doc.status !== DocumentStatus.CANCELLED,
      },
    };
  }

  async decide(id: number, dto: DecideDto, actor: AuthUser) {
    await this.dataSource.transaction(async (m) => {
      const doc = await this.lock(m, id);
      const mine = await this.mySteps(m, id, actor);
      if (!mine.length) throw new ForbiddenException('ຍັງບໍ່ເຖິງຄິວທ່ານອະນຸມັດ · it is not your turn to decide on this document');
      await this.documents.assertAccessCode(doc, actor, dto.access_code);
      if (doc.current_version_id !== dto.version_id) {
        throw new ConflictException('ເອກະສານມີເວີຊັນໃໝ່ · ໂຫຼດໜ້າໃໝ່ແລ້ວອ່ານກ່ອນ · the document changed, reload it first');
      }
      const step = mine[0];
      const round = { document_id: id, round: step.round };
      const now = new Date();
      const comment = dto.comment || null;

      if (dto.action === 'step_back') {
        if (step.step_order <= 1) throw new BadRequestException('ນີ້ແມ່ນຂັ້ນທຳອິດ · this is the first step, return it to the author instead');
        await m.update(ApprovalStep, { ...round, step_order: step.step_order }, { status: StepStatus.WAITING, due_at: null });
        await m.update(
          ApprovalStep,
          { ...round, step_order: step.step_order - 1 },
          { status: StepStatus.CURRENT, action: null, acted_by: null, acted_at: null, comment: null, due_at: await this.dueAt(m, doc, now) },
        );
        await m.update(Document, { id }, { updated_at: now });
      } else {
        const status = { approve: StepStatus.APPROVED, reject: StepStatus.REJECTED, return: StepStatus.RETURNED }[dto.action];
        await m.update(ApprovalStep, { id: step.id }, { status, action: dto.action, acted_by: actor.id, acted_at: now, comment });
        // a group step needs only one person: the others are no longer asked
        await m.update(ApprovalStep, { ...round, status: StepStatus.CURRENT }, { status: StepStatus.SKIPPED });
        if (dto.action === 'approve') await this.advance(m, doc, step, now);
        else await this.stop(m, doc, step, dto.action);
      }
      await this.documents.log(m, doc, actor, dto.action as DocumentEventKind, {
        text: comment,
        step_id: step.id,
        position_title: step.position!.title,
      });
    });
    return this.open(id, actor, dto);
  }

  /** ສົ່ງຕໍ່ໃຫ້ຜູ້ອື່ນອະນຸມັດ: by the approver whose turn it is, or an administrator when a seat is stuck */
  async reassign(id: number, dto: ReassignDto, actor: AuthUser) {
    const may = (p: string) => actor.permissions.includes(p);
    await this.dataSource.transaction(async (m) => {
      const doc = await this.lock(m, id);
      let step: ApprovalStep | null = may('docs:approve') && may('docs:forward') ? ((await this.mySteps(m, id, actor))[0] ?? null) : null;
      if (!step && may('system:update')) {
        step = await m.findOne(ApprovalStep, {
          where: { document_id: id, status: StepStatus.CURRENT },
          relations: { position: true },
          order: { id: 'ASC' },
        });
      }
      if (!step) throw new ForbiddenException('ຍັງບໍ່ເຖິງຄິວທ່ານ · it is not your turn on this document');

      const target = await m.findOne(Position, { where: { id: dto.position_id } });
      if (!target?.is_active || !APPROVER_LEVELS.includes(target.level)) throw new BadRequestException('This seat cannot approve');
      if (target.id === doc.created_position_id) {
        throw new BadRequestException('ສົ່ງຕໍ່ໃຫ້ຜູ້ສ້າງອະນຸມັດບໍ່ໄດ້ · the creator’s own seat cannot approve');
      }
      if (await m.existsBy(ApprovalStep, { document_id: id, round: step.round, position_id: target.id })) {
        throw new ConflictException('ຕຳແໜ່ງນີ້ຢູ່ໃນສາຍອະນຸມັດແລ້ວ · this seat is already in the route');
      }
      const holders = (await this.documents.approversOf(m, [target.id])).get(target.id) ?? [];
      if (!holders.length) throw new ConflictException('ບໍ່ມີຜູ້ມີສິດອະນຸມັດໃນຕຳແໜ່ງນີ້ · nobody in this seat can approve');

      await m.update(ApprovalStep, { id: step.id }, { position_id: target.id, due_at: await this.dueAt(m, doc, new Date()) });
      await this.documents.log(m, doc, actor, DocumentEventKind.REASSIGN, {
        text: dto.comment,
        step_id: step.id,
        target: `${step.position!.title} → ${target.title} (${holders.map((h) => h.full_name).join(', ')})`.slice(0, 300),
      });
    });
    return { id };
  }

  // ---------------------------------------------------------------- opinions & comments

  async ask(id: number, dto: AskOpinionDto, actor: AuthUser) {
    await this.dataSource.transaction(async (m) => {
      const doc = await this.lock(m, id);
      if (!(await this.mySteps(m, id, actor)).length) throw new ForbiddenException('ຂໍຄວາມເຫັນໄດ້ເມື່ອເຖິງຄິວທ່ານ · you can ask when it is your turn');
      const allowed = await this.documents.peopleWith(m, 'docs:opinion', SECRECY_RANK[doc.secrecy]);
      if (dto.user_ids.some((u) => !allowed.has(u) || u === actor.id || u === doc.created_by)) {
        throw new BadRequestException('ຜູ້ໃຊ້ນີ້ໃຫ້ຄວາມເຫັນເອກະສານນີ້ບໍ່ໄດ້ · this person cannot be asked about this document');
      }
      const asked = await m.find(DocumentOpinion, { where: { document_id: id, user_id: In(dto.user_ids) } });
      const pending = new Set(asked.filter((o) => !o.answered_at).map((o) => o.user_id));
      const ids = dto.user_ids.filter((u) => !pending.has(u));
      if (!ids.length) throw new ConflictException('ຂໍຄວາມເຫັນແລ້ວ ກຳລັງລໍຖ້າຄຳຕອບ · already asked, waiting for an answer');
      const users = await m.find(UserRef, { where: { id: In(ids) } });
      const question = dto.question || null;
      await m.save(
        ids.map((user_id) => m.create(DocumentOpinion, { document_id: id, user_id, asked_by: actor.id, asked_by_name: actor.full_name, question })),
      );
      const target = users.map((u) => u.full_name).join(', ').slice(0, 300);
      await this.documents.log(m, doc, actor, DocumentEventKind.OPINION_ASK, { text: question, target });
    });
    return { id };
  }

  async answer(id: number, text: string, actor: AuthUser) {
    await this.dataSource.transaction(async (m) => {
      const doc = await this.lock(m, id);
      const mine = await m.find(DocumentOpinion, { where: { document_id: id, user_id: actor.id } });
      const pending = mine.filter((o) => !o.answered_at).map((o) => o.id);
      if (!pending.length) throw new ConflictException('ບໍ່ມີການຂໍຄວາມເຫັນທີ່ລໍຖ້າທ່ານ · nobody is waiting for your opinion here');
      await m.update(DocumentOpinion, { id: In(pending) }, { answer: text, answered_at: new Date() });
      await this.documents.log(m, doc, actor, DocumentEventKind.OPINION, { text });
    });
    return { id };
  }

  async comment(id: number, text: string, actor: AuthUser) {
    const seen = await this.documents.findOne(id, actor); // refused when the actor may not see it
    if (seen.access === 'view') throw new ForbiddenException('ທ່ານເບິ່ງໄດ້ຢ່າງດຽວ · you can only view this document');
    if (seen.status === DocumentStatus.DRAFT) throw new BadRequestException('Submit the document first');
    const m = this.dataSource.manager;
    await this.documents.log(m, await m.findOneByOrFail(Document, { id }), actor, DocumentEventKind.COMMENT, { text });
    return { id };
  }

  // ---------------------------------------------------------------- queries

  private base() {
    return Document.withListSummary(this.dataSource.manager.createQueryBuilder(Document, 'd'));
  }

  private waitingFor(actor: AuthUser) {
    return Document.whereStepAtMySeat(this.base().where('d.status = :st', { st: DocumentStatus.IN_APPROVAL }), StepStatus.CURRENT, actor.id);
  }

  private opinionsFor(actor: AuthUser) {
    return Document.whereOpinionPending(this.base().where('d.status = :st', { st: DocumentStatus.IN_APPROVAL }), actor.id);
  }

  private returnedTo(actor: AuthUser) {
    return this.base().where('d.created_by = :uid AND d.status = :st', { uid: actor.id, st: DocumentStatus.RETURNED });
  }

  /** Table rows: where each document is now, who has it and for how long */
  private async rows(qb: SelectQueryBuilder<Document>, dir: 'ASC' | 'DESC' = 'DESC') {
    const docs = await qb
      .select(['d', 'dt.id', 'dt.name_lo', 'dt.name_en', 'ou.id', 'ou.name_lo', 'ou.name_en', 'u.id', 'u.full_name', 'u.display_name'])
      .orderBy('d.updated_at', dir)
      .addOrderBy('d.id', dir)
      .getMany();
    if (!docs.length) return [];
    const m = this.dataSource.manager;
    const steps = await ApprovalStep.whereLatestRound(
      ApprovalStep.withPosition(m.createQueryBuilder(ApprovalStep, 's')).where('s.document_id IN (:...ids)', { ids: docs.map((d) => d.id) }),
    ).getMany();
    const current = steps.filter((s) => s.status === StepStatus.CURRENT);
    const holders = await this.documents.approversOf(m, [...new Set(current.map((s) => s.position_id))]);
    return docs.map((d) => {
      const now = current.filter((s) => s.document_id === d.id);
      return {
        id: d.id,
        doc_number: d.doc_number,
        title: d.title,
        status: d.status,
        status_label: DOCUMENT_STATUS_LABELS[d.status],
        secrecy_label: SECRECY_LABELS[d.secrecy],
        is_urgent: d.is_urgent,
        document_type: d.document_type!.name_lo,
        document_type_en: d.document_type!.name_en,
        org_unit: d.org_unit!.name_lo,
        org_unit_en: d.org_unit!.name_en,
        creator: d.creator ? d.creator.display_name || d.creator.full_name : null,
        submitted_at: d.submitted_at,
        updated_at: d.updated_at,
        age_days: d.submitted_at ? Math.max(0, Math.floor((Date.now() - d.submitted_at.getTime()) / DAY)) : null,
        step: now[0]?.step_order ?? null,
        step_count: new Set(steps.filter((s) => s.document_id === d.id).map((s) => s.step_order)).size,
        /** ຢູ່ກັບ: who has it now */
        with: now.map((s) => (holders.get(s.position_id) ?? []).map((h) => h.display_name || h.full_name).join(', ') || s.position!.title),
      };
    });
  }

  private mySteps(m: EntityManager, id: number, actor: AuthUser) {
    return ApprovalStep.whereMySeat(
      ApprovalStep.withPosition(m.createQueryBuilder(ApprovalStep, 's')).where('s.document_id = :id AND s.status = :st', { id, st: StepStatus.CURRENT }),
      actor.id,
    )
      .orderBy('s.id', 'ASC')
      .getMany();
  }

  private async primarySeats(m: EntityManager, userIds: number[]) {
    if (!userIds.length) return new Map<number, Position>();
    const rows = await UserPosition.wherePrimarySeatsOf(m.createQueryBuilder(UserPosition, 'up'), userIds).getMany(); // the primary seat comes last, so it wins in the map
    return new Map(rows.map((r) => [r.user_id, r.position!]));
  }

  // ---------------------------------------------------------------- moving along

  /** Two people of one group can press at the same moment: the second waits here, then finds it is no longer their turn */
  private async lock(m: EntityManager, id: number) {
    const doc = await m
      .createQueryBuilder(Document, 'd')
      .addSelect('d.access_code_hash')
      .setLock('pessimistic_write')
      .where('d.id = :id', { id })
      .getOne();
    if (!doc) throw new NotFoundException(`Document ${id} not found`);
    if (doc.status !== DocumentStatus.IN_APPROVAL) {
      throw new ConflictException('ເອກະສານນີ້ບໍ່ໄດ້ຢູ່ໃນຂັ້ນອະນຸມັດແລ້ວ · this document is no longer in approval');
    }
    return doc;
  }

  private async dueAt(m: EntityManager, doc: Document, from: Date) {
    const type = await m.findOneByOrFail(DocumentType, { id: doc.document_type_id });
    return new Date(from.getTime() + type.sla_days * DAY);
  }

  private async advance(m: EntityManager, doc: Document, step: ApprovalStep, now: Date) {
    const next = await m.findOne(ApprovalStep, {
      where: { document_id: doc.id, round: step.round, status: StepStatus.WAITING },
      order: { step_order: 'ASC' },
    });
    if (next) {
      await m.update(
        ApprovalStep,
        { document_id: doc.id, round: step.round, step_order: next.step_order },
        { status: StepStatus.CURRENT, due_at: await this.dueAt(m, doc, now) },
      );
      await m.update(Document, { id: doc.id }, { updated_at: now });
      return;
    }
    const type = await m.findOneByOrFail(DocumentType, { id: doc.document_type_id });
    let until: string | null = null;
    if (type.retention_years && !type.is_permanent) {
      const d = new Date(now);
      d.setFullYear(d.getFullYear() + type.retention_years);
      until = d.toISOString().slice(0, 10);
    }
    await m.update(Document, { id: doc.id }, { status: DocumentStatus.APPROVED, approved_at: now, retention_until: until });
    if (doc.current_version_id) await m.update(DocumentVersion, { id: doc.current_version_id }, { version_label: 'v1.0' });
  }

  /** Rejected (final), or returned: the author gets it back with the same route planned as the next round */
  private async stop(m: EntityManager, doc: Document, step: ApprovalStep, action: 'reject' | 'return') {
    const route = await m.find(ApprovalStep, { where: { document_id: doc.id, round: step.round }, order: { step_order: 'ASC', id: 'ASC' } });
    await m.update(ApprovalStep, { document_id: doc.id, round: step.round, status: StepStatus.WAITING }, { status: StepStatus.SKIPPED });
    if (action === 'return') {
      await m.save(
        route.map((s) =>
          m.create(ApprovalStep, {
            document_id: doc.id,
            round: step.round + 1,
            step_order: s.step_order,
            mode: s.mode,
            parallel_group: s.parallel_group,
            position_id: s.position_id,
            status: StepStatus.WAITING,
          }),
        ),
      );
    }
    await m.update(Document, { id: doc.id }, { status: action === 'return' ? DocumentStatus.RETURNED : DocumentStatus.REJECTED });
  }
}
