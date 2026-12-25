import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Brackets, DataSource, EntityManager, In } from 'typeorm';
import {
  AmountMode,
  CURRENCIES,
  DOC_LEVEL_LABELS,
  DOCUMENT_STATUS_LABELS,
  DocumentDirection,
  DocumentStatus,
  EDITABLE_STATUSES,
  StepMode,
  StepStatus,
} from '../../common/enums/document-status.enum';
import { CODE_REQUIRED, Secrecy, SECRECY_LABELS, SECRECY_RANK } from '../../common/enums/secrecy.enum';
import { POSITION_LEVEL_LABELS } from '../../common/enums/user-management.enum';
import type { AuthUser } from '../../common/interfaces/jwt-payload.interface';
import { paginate } from '../../common/interfaces/pagination.interface';
import { hashPassword, verifyPassword } from '../../common/utils/password.util';
import type { ShareDto } from '../../dto/create-document-access.dto';
import { CreateDocumentDto, RouteStepDto } from '../../dto/create-document.dto';
import { SubmitDocumentDto } from '../../dto/submit-document.dto';
import { FindDocumentsDto, PreviewDocumentDto, UpdateDocumentDto } from '../../dto/update-document.dto';
import { ApprovalStep } from '../../models/approval-step.entity';
import { DocumentEvent, DocumentEventKind } from '../../models/document-event.entity';
import { DocumentType } from '../../models/document-type.entity';
import { DocumentVersion } from '../../models/document-version.entity';
import { SharePermission } from '../../models/document-access.entity';
import { Document, INVOLVED_SQL, VISIBLE_SQL } from '../../models/document.entity';
import { OrgUnit } from '../../models/org-unit.entity';
import { Position } from '../../models/position.entity';
import { Template } from '../../models/template.entity';
import { ApprovalRuleService } from '../approval-rule/approval-rule.service';
import { UserPosition } from '../../models/user-position.entity';
import { UserRef } from '../../models/user-ref.entity';
import { DocumentAccessService } from '../document-access/document-access.service';
import { canUseForm, DocumentTypeService } from '../document-type/document-type.service';
import { FolderService } from '../folder/folder.service';
import { DocumentNumberService } from './document-number.service';

/** Merge fields the templates may use (same names as the prototype) */
export const MERGE_FIELDS = ['{User_Name}', '{Position}', '{Department}', '{Current_Date}', '{Doc_No}', '{Title}', '{Doc_Type}'] as const;

/** Seats that can sign a route: executive board (1), department (2), unit or section (3) */
export const APPROVER_LEVELS = [1, 2, 3];

/** full = creator, route, opinion givers, administrators · comment / view = shared with them, or an open class */
export type Access = 'full' | 'comment' | 'view';

export interface Author {
  position: Position | null;
  unit: OrgUnit;
}

export interface HolderSummary {
  user_id: number;
  full_name: string | null;
  display_name: string | null;
  is_acting: boolean;
}

@Injectable()
export class DocumentService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly types: DocumentTypeService,
    private readonly folders: FolderService,
    private readonly numbers: DocumentNumberService,
    private readonly rules: ApprovalRuleService,
    private readonly access: DocumentAccessService,
  ) {}

  // ---------------------------------------------------------------- create page

  /** Everything the create page (prototype step 1) needs, in one call */
  async createOptions(actor: AuthUser) {
    const m = this.dataSource.manager;
    const [user, seats, units, folders, candidates, shareCandidates] = await Promise.all([
      m.findOne(UserRef, { where: { id: actor.id } }),
      this.seatsOf(m, actor.id),
      m.find(OrgUnit, { where: { is_active: true }, order: { code: 'ASC' } }),
      this.folders.visibleTo(actor),
      this.approverCandidates(m),
      this.access.candidates(m, actor.id),
    ]);
    // forms the person may use (ໃຜໃຊ້ແບບຟອມນີ້ໄດ້)
    const types = await this.types.findActive({ userId: actor.id, unitIds: seats.map((s) => s.position!.org_unit_id) });
    const primary = seats[0] ?? null;
    return {
      author: {
        id: actor.id,
        full_name: actor.full_name,
        display_name: user?.display_name ?? null,
        role_code: actor.role_code,
        clearance: actor.clearance,
        default_position_id: primary?.position_id ?? null,
      },
      positions: seats.map((s) => ({
        id: s.position_id,
        code: s.position!.code,
        title: s.position!.title,
        level: s.position!.level,
        is_primary: s.is_primary,
        is_acting: s.is_acting,
        org_unit: this.unitView(s.position!.org_unit!),
        /** prototype: executive board (level ≤ 1) may pick any department */
        can_pick_unit: s.position!.level <= 1,
      })),
      org_units: units.map((u) => this.unitView(u)),
      document_types: types,
      secrecy_levels: Object.values(Secrecy).map((s) => ({
        value: s,
        label: SECRECY_LABELS[s],
        rank: SECRECY_RANK[s],
        needs_access_code: CODE_REQUIRED.includes(s),
      })),
      doc_levels: Object.entries(DOC_LEVEL_LABELS).map(([v, label]) => ({ value: Number(v), label })),
      currencies: CURRENCIES,
      folders,
      approver_candidates: candidates,
      share_candidates: shareCandidates,
      merge_fields: MERGE_FIELDS,
    };
  }

  /** Peek at the number and fill the template, without saving anything */
  async preview(q: PreviewDocumentDto, actor: AuthUser) {
    const m = this.dataSource.manager;
    const type = await this.activeType(m, q.document_type_id);
    const author = await this.resolveAuthor(m, actor, q.position_id, q.org_unit_id);
    this.assertFormAllowed(type, author, actor);
    const tpl = await m.findOne(Template, { where: { document_type_id: type.id, is_active: true } });
    const values = this.mergeValues(actor, author, type, null, q.title ?? '');
    const suggested = await this.suggestRoute(m, type.id, author, actor);
    return {
      suggested_route: suggested.route,
      route_skipped: suggested.skipped,
      has_default_chain: suggested.has_chain,
      doc_number_preview: await this.numbers.peek(type, author.unit),
      doc_number_note: 'ຍັງບໍ່ອອກເລກ · ອອກເມື່ອສົ່ງອະນຸມັດ (not issued until submit)',
      merge_values: values,
      body: tpl ? this.merge(tpl.body, values) : '',
    };
  }

  // ---------------------------------------------------------------- CRUD

  async create(dto: CreateDocumentDto, actor: AuthUser) {
    const id = await this.dataSource.transaction(async (m) => {
      const type = await this.activeType(m, dto.document_type_id);
      const author = await this.resolveAuthor(m, actor, dto.position_id, dto.org_unit_id);
      this.assertFormAllowed(type, author, actor);
      const secrecy = dto.secrecy ?? type.secrecy;
      if (CODE_REQUIRED.includes(secrecy) && !dto.access_code) {
        throw new BadRequestException('ຕັ້ງລະຫັດເປີດເອກະສານ (4–12 ຕົວ) · access_code is required for this secrecy class');
      }
      const money = this.money(type, dto.amount, dto.currency);
      if (dto.folder_id) await this.folders.assertUsable(m, dto.folder_id, actor);
      const tpl = await m.findOne(Template, { where: { document_type_id: type.id, is_active: true } });

      const doc = await m.save(
        m.create(Document, {
          document_type_id: type.id,
          org_unit_id: author.unit.id,
          folder_id: dto.folder_id ?? null,
          created_by: actor.id,
          created_position_id: author.position?.id ?? null,
          template_id: tpl?.id ?? null,
          direction: dto.direction ?? DocumentDirection.INTERNAL,
          title: dto.title,
          status: DocumentStatus.DRAFT,
          secrecy,
          access_code_hash: CODE_REQUIRED.includes(secrecy) ? await hashPassword(dto.access_code!) : null,
          doc_level: dto.doc_level ?? 4,
          is_urgent: dto.is_urgent ?? false,
          amount: money.amount,
          currency: money.currency,
          form_data: dto.form_data ?? null,
        }),
      );

      const content =
        dto.content !== undefined && dto.content.trim() !== ''
          ? sanitizeHtml(dto.content)
          : textToHtml(tpl ? this.merge(tpl.body, this.mergeValues(actor, author, type, null, dto.title)) : '');
      const v = await m.save(
        m.create(DocumentVersion, {
          document_id: doc.id,
          version_no: 1,
          version_label: DocumentVersion.label(1),
          content,
          change_note: 'ສ້າງເອກະສານ (create)',
          edited_by: actor.id,
        }),
      );
      await m.update(Document, { id: doc.id }, { current_version_id: v.id });

      if (dto.route) await this.saveRoute(m, doc, dto.route, 1);
      if (dto.shares) await this.saveShares(m, doc, dto.shares, actor);
      if (dto.submit) await this.submitIn(m, doc.id, actor);
      return doc.id;
    });
    return this.findOne(id, actor);
  }

  async findMine(q: FindDocumentsDto, actor: AuthUser) {
    const qb = Document.withDetails(this.dataSource.manager.createQueryBuilder(Document, 'd'))
      .addSelect('d.access_code_hash')
      .where('d.created_by = :uid', { uid: actor.id });
    if (q.status) qb.andWhere('d.status = :st', { st: q.status });
    else qb.andWhere('d.status <> :cancelled', { cancelled: DocumentStatus.CANCELLED });
    if (q.document_type_id) qb.andWhere('d.document_type_id = :t', { t: q.document_type_id });
    if (q.folder_id !== undefined) {
      if (q.folder_id === 0) qb.andWhere('d.folder_id IS NULL');
      else qb.andWhere('d.folder_id = :f', { f: q.folder_id });
    }
    if (q.search) {
      const s = `%${q.search}%`;
      qb.andWhere(new Brackets((w) => w.where('d.title ILIKE :s', { s }).orWhere('d.doc_number ILIKE :s', { s })));
    }
    qb.orderBy('d.updated_at', q.sort === 'asc' ? 'ASC' : 'DESC');
    const [rows, total] = await qb.skip((q.page - 1) * q.limit).take(q.limit).getManyAndCount();
    return paginate(
      rows.map((d) => this.view(d, false)),
      total,
      q.page,
      q.limit,
    );
  }

  /**
   * Another person's document with an access code comes without its text (locked = true) until the code is given.
   * accessCode undefined = just look; any other value is checked.
   */
  async findOne(id: number, actor: AuthUser, accessCode?: string) {
    const m = this.dataSource.manager;
    const d = await Document.withDetails(m.createQueryBuilder(Document, 'd'))
      .addSelect('d.access_code_hash')
      .where('d.id = :id', { id })
      .getOne();
    if (!d) throw new NotFoundException(`Document ${id} not found`);
    const access = await this.accessOf(m, d, actor);
    if (!access) throw new NotFoundException(`Document ${id} not found`);
    const locked = d.created_by !== actor.id && !!d.access_code_hash && accessCode === undefined;
    if (!locked) await this.assertAccessCode(d, actor, accessCode);
    const full = access === 'full';
    const [route, shares] = await Promise.all([this.routeView(m, d.id), full ? this.access.list(m, d.id) : []]);
    // what approvers write to each other stays between the people involved
    if (!full) route.forEach((s) => s.seats.forEach((x) => (x.comment = null)));
    const versions = await m.find(DocumentVersion, {
      where: { document_id: d.id },
      order: { version_no: 'DESC' },
      select: { id: true, version_no: true, version_label: true, change_note: true, edited_by: true, created_at: true },
    });
    return { ...this.view(d, !locked), locked, access, shares, route, versions };
  }

  async update(id: number, dto: UpdateDocumentDto, actor: AuthUser) {
    await this.dataSource.transaction(async (m) => {
      const doc = await this.editable(m, id, actor);
      const type = await m.findOneByOrFail(DocumentType, { id: doc.document_type_id });

      if (dto.org_unit_id !== undefined && dto.org_unit_id !== doc.org_unit_id) {
        const author = await this.resolveAuthor(m, actor, doc.created_position_id ?? undefined, dto.org_unit_id);
        doc.org_unit_id = author.unit.id;
      }
      if (dto.title !== undefined) doc.title = dto.title;
      if (dto.secrecy !== undefined) doc.secrecy = dto.secrecy;
      if (!CODE_REQUIRED.includes(doc.secrecy)) doc.access_code_hash = null;
      else if (dto.access_code) doc.access_code_hash = await hashPassword(dto.access_code);
      if (CODE_REQUIRED.includes(doc.secrecy) && !doc.access_code_hash) {
        throw new BadRequestException('ຕັ້ງລະຫັດເປີດເອກະສານ (4–12 ຕົວ) · access_code is required for this secrecy class');
      }
      if (dto.doc_level !== undefined) doc.doc_level = dto.doc_level;
      if (dto.direction !== undefined) doc.direction = dto.direction;
      if (dto.is_urgent !== undefined) doc.is_urgent = dto.is_urgent;
      if (dto.amount !== undefined || dto.currency !== undefined) {
        const money = this.money(
          type,
          dto.amount !== undefined ? dto.amount : doc.amount === null ? null : Number(doc.amount),
          dto.currency !== undefined ? dto.currency : doc.currency,
        );
        doc.amount = money.amount;
        doc.currency = money.currency;
      }
      if (dto.folder_id !== undefined) {
        if (dto.folder_id) await this.folders.assertUsable(m, dto.folder_id, actor);
        doc.folder_id = dto.folder_id ?? null;
      }
      if (dto.form_data !== undefined) doc.form_data = dto.form_data;

      if (dto.content !== undefined) {
        const content = sanitizeHtml(dto.content);
        const cur = doc.current_version_id ? await m.findOne(DocumentVersion, { where: { id: doc.current_version_id } }) : null;
        // A version that was submitted is frozen (approvers saw it). Before that, saving overwrites it, so a draft is one version, not one per save
        const frozen = !!cur && (await m.existsBy(DocumentEvent, { document_id: doc.id, kind: DocumentEventKind.SUBMIT, version_label: cur.version_label }));
        if (cur && !frozen) {
          if (cur.content !== content || dto.change_note) {
            cur.content = content;
            cur.edited_by = actor.id;
            if (dto.change_note) cur.change_note = dto.change_note;
            await m.save(cur);
          }
        } else if (!cur || cur.content !== content) {
          // After a submit (e.g. returned for fixes) the next change starts a new version (ບັນທຶກເປັນເວີຊັນ); old versions stay frozen
          const last = await m
            .createQueryBuilder(DocumentVersion, 'v')
            .select('MAX(v.version_no)', 'n')
            .where('v.document_id = :id', { id: doc.id })
            .getRawOne<{ n: number | null }>();
          const no = Number(last?.n ?? 0) + 1;
          const v = await m.save(
            m.create(DocumentVersion, {
              document_id: doc.id,
              version_no: no,
              version_label: DocumentVersion.label(no),
              content,
              change_note: dto.change_note ?? null,
              edited_by: actor.id,
            }),
          );
          doc.current_version_id = v.id;
        }
      }
      await m.save(doc);
      if (dto.route) await this.saveRoute(m, doc, dto.route, await this.planRound(m, doc));
      if (dto.shares) await this.saveShares(m, doc, dto.shares, actor);
    });
    return this.findOne(id, actor);
  }

  /** The creator can change the sharing at any time, also when the document itself can no longer be edited */
  async setShares(id: number, shares: ShareDto[], actor: AuthUser) {
    await this.dataSource.transaction(async (m) => {
      const doc = await m.findOne(Document, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!doc || !(await this.accessOf(m, doc, actor))) throw new NotFoundException(`Document ${id} not found`);
      if (doc.created_by !== actor.id) throw new ForbiddenException('ສະເພາະຜູ້ສ້າງປ່ຽນການແບ່ງປັນໄດ້ · only the creator can change the sharing');
      if (doc.status === DocumentStatus.CANCELLED) throw new ConflictException('A cancelled document cannot be shared');
      await this.saveShares(m, doc, shares, actor);
    });
    return this.findOne(id, actor);
  }

  private async saveShares(m: EntityManager, doc: Document, shares: ShareDto[], actor: AuthUser) {
    const target = await this.access.replace(m, doc, shares, actor.id);
    if (target) await this.log(m, doc, actor, DocumentEventKind.SHARE, { target });
  }

  async submit(id: number, dto: SubmitDocumentDto, actor: AuthUser) {
    await this.dataSource.transaction(async (m) => {
      await this.editable(m, id, actor);
      await this.submitIn(m, id, actor, dto.note);
    });
    return this.findOne(id, actor);
  }

  /** Never hard-deleted: a draft is cancelled */
  async cancel(id: number, actor: AuthUser) {
    return this.dataSource.transaction(async (m) => {
      const doc = await this.editable(m, id, actor);
      if (doc.status !== DocumentStatus.DRAFT) throw new ConflictException('Only a draft can be cancelled');
      await m.update(Document, { id }, { status: DocumentStatus.CANCELLED });
      await m.delete(ApprovalStep, { document_id: id, status: StepStatus.WAITING });
      return { id, status: DocumentStatus.CANCELLED };
    });
  }

  async assertAccessCode(d: Document, actor: AuthUser, code: string | undefined) {
    if (d.created_by === actor.id || !d.access_code_hash) return;
    if (!code || !(await verifyPassword(code, d.access_code_hash))) {
      throw new ForbiddenException('ລະຫັດເປີດເອກະສານບໍ່ຖືກຕ້ອງ · wrong access code');
    }
  }

  /** Add a line to the document's history */
  async log(
    m: EntityManager,
    doc: Document,
    actor: AuthUser,
    kind: DocumentEventKind,
    more: { text?: string | null; target?: string | null; step_id?: number | null; position_title?: string | null } = {},
  ) {
    const v = doc.current_version_id ? await m.findOne(DocumentVersion, { where: { id: doc.current_version_id } }) : null;
    const title = more.position_title ?? (await this.seatsOf(m, actor.id))[0]?.position?.title ?? null;
    await m.save(
      m.create(DocumentEvent, {
        document_id: doc.id,
        kind,
        version_label: v?.version_label ?? null,
        user_id: actor.id,
        user_name: actor.full_name,
        position_title: title,
        text: more.text ?? null,
        target: more.target ?? null,
        step_id: more.step_id ?? null,
      }),
    );
  }

  // ---------------------------------------------------------------- submit & route

  private async submitIn(m: EntityManager, id: number, actor: AuthUser, note?: string) {
    const doc = await m
      .createQueryBuilder(Document, 'd')
      .addSelect('d.access_code_hash')
      .setLock('pessimistic_write')
      .where('d.id = :id', { id })
      .getOneOrFail();
    const type = await m.findOneByOrFail(DocumentType, { id: doc.document_type_id });
    const unit = await m.findOneByOrFail(OrgUnit, { id: doc.org_unit_id });

    if (!doc.title.trim()) throw new BadRequestException('ໃສ່ຫົວເລື່ອງກ່ອນ · title is required');
    if (CODE_REQUIRED.includes(doc.secrecy) && !doc.access_code_hash) {
      throw new BadRequestException('ຕັ້ງລະຫັດເປີດເອກະສານກ່ອນສົ່ງ · access_code is required for this secrecy class');
    }
    this.money(type, doc.amount === null ? null : Number(doc.amount), doc.currency);

    const now = new Date();
    if (!doc.doc_number) doc.doc_number = await this.numbers.issue(m, type, unit);
    doc.submitted_at = now;
    if (note && doc.current_version_id) {
      await m.update(DocumentVersion, { id: doc.current_version_id }, { change_note: note });
    }

    if (!type.requires_approval) {
      doc.status = DocumentStatus.REGISTERED;
      await m.save(doc);
      await this.log(m, doc, actor, DocumentEventKind.SUBMIT, { text: note });
      return;
    }

    const round = await this.planRound(m, doc);
    const steps = await m.find(ApprovalStep, { where: { document_id: doc.id, round }, order: { step_order: 'ASC', id: 'ASC' } });
    if (!steps.length) throw new BadRequestException('ເລືອກຜູ້ອະນຸມັດຢ່າງໜ້ອຍ 1 ຄົນ · add at least one approver to the route');

    const holders = await this.approversOf(m, [...new Set(steps.map((s) => s.position_id))]);
    const vacant = steps.filter((s) => !(holders.get(s.position_id) ?? []).length);
    if (vacant.length) {
      const seats = await m.find(Position, { where: { id: In(vacant.map((s) => s.position_id)) } });
      throw new ConflictException(`ຕຳແໜ່ງນີ້ບໍ່ມີຜູ້ມີສິດອະນຸມັດ · nobody who can approve holds: ${seats.map((p) => p.code).join(', ')}`);
    }

    const first = steps[0].step_order;
    const due = new Date(now.getTime() + type.sla_days * 86_400_000);
    for (const s of steps) {
      if (s.step_order === first) {
        s.status = StepStatus.CURRENT;
        s.due_at = due;
      }
    }
    await m.save(steps);
    doc.status = DocumentStatus.IN_APPROVAL;
    await m.save(doc);
    await this.log(m, doc, actor, DocumentEventKind.SUBMIT, { text: note });
  }

  /** Replace the planned (waiting) steps of a round with the route the creator picked */
  private async saveRoute(m: EntityManager, doc: Document, route: RouteStepDto[], round: number) {
    const ids = route.flatMap((s) => s.position_ids);
    if (new Set(ids).size !== ids.length) throw new BadRequestException('A seat appears twice in the route');
    if (doc.created_position_id && ids.includes(doc.created_position_id)) {
      throw new BadRequestException('ຜູ້ສ້າງອະນຸມັດເອກະສານຂອງຕົນເອງບໍ່ໄດ້ · the creator’s own seat cannot be in the route');
    }
    const seats = ids.length ? await m.find(Position, { where: { id: In(ids) } }) : [];
    const byId = new Map(seats.map((p) => [p.id, p]));
    for (const pid of ids) {
      const p = byId.get(pid);
      if (!p || !p.is_active) throw new NotFoundException(`Position ${pid} not found or inactive`);
      if (!APPROVER_LEVELS.includes(p.level)) {
        throw new BadRequestException(`${p.code} (${POSITION_LEVEL_LABELS[p.level]}) cannot sign a route; pick a level 1-3 seat`);
      }
    }
    await m.delete(ApprovalStep, { document_id: doc.id, round, status: StepStatus.WAITING });
    let order = 0;
    for (const step of route) {
      order++;
      const parallel = step.position_ids.length > 1;
      for (const pid of step.position_ids) {
        await m.save(
          m.create(ApprovalStep, {
            document_id: doc.id,
            round,
            step_order: order,
            mode: parallel ? StepMode.PARALLEL : StepMode.SEQUENTIAL,
            parallel_group: parallel ? order : null,
            position_id: pid,
            status: StepStatus.WAITING,
          }),
        );
      }
    }
  }

  /** Round being planned: 1 for a draft, one more than the last acted round after a return */
  private async planRound(m: EntityManager, doc: Document) {
    if (doc.status === DocumentStatus.DRAFT) return 1;
    const r = await m
      .createQueryBuilder(ApprovalStep, 's')
      .select('MAX(s.round)', 'r')
      .where('s.document_id = :id AND s.status <> :w', { id: doc.id, w: StepStatus.WAITING })
      .getRawOne<{ r: number | null }>();
    return Number(r?.r ?? 0) + 1;
  }

  private async routeView(m: EntityManager, documentId: number) {
    const roundRow = await m
      .createQueryBuilder(ApprovalStep, 's')
      .select('MAX(s.round)', 'r')
      .where('s.document_id = :id', { id: documentId })
      .getRawOne<{ r: number | null }>();
    if (!roundRow?.r) return [];
    const steps = await ApprovalStep.withPositionAndOrgUnit(m.createQueryBuilder(ApprovalStep, 's'))
      .where('s.document_id = :id AND s.round = :r', { id: documentId, r: roundRow.r })
      .orderBy('s.step_order', 'ASC')
      .addOrderBy('s.id', 'ASC')
      .getMany();
    const holders = await this.holdersOf(m, [...new Set(steps.map((s) => s.position_id))]);
    const actorIds = [...new Set(steps.map((s) => s.acted_by).filter((x): x is number => !!x))];
    const actors = new Map(
      (actorIds.length ? await m.find(UserRef, { where: { id: In(actorIds) }, withDeleted: true }) : []).map((u) => [u.id, u.display_name || u.full_name]),
    );
    const groups = new Map<number, ApprovalStep[]>();
    steps.forEach((s) => groups.set(s.step_order, [...(groups.get(s.step_order) ?? []), s]));
    return [...groups.entries()].map(([order, list]) => ({
      step_order: order,
      round: Number(roundRow.r),
      mode: list.length > 1 ? StepMode.PARALLEL : StepMode.SEQUENTIAL,
      seats: list.map((s) => ({
        step_id: s.id,
        position_id: s.position_id,
        code: s.position!.code,
        title: s.position!.title,
        level: s.position!.level,
        org_unit: this.unitView(s.position!.org_unit!),
        status: s.status,
        due_at: s.due_at,
        acted_by: s.acted_by ? (actors.get(s.acted_by) ?? null) : null,
        acted_at: s.acted_at,
        comment: s.comment,
        holders: holders.get(s.position_id) ?? [],
      })),
    }));
  }

  // ---------------------------------------------------------------- rules

  private assertFormAllowed(type: DocumentType, author: Author, actor: AuthUser) {
    if (!canUseForm(type.submitter_rule, actor.id, [author.unit.id])) {
      throw new ForbiddenException('ທ່ານບໍ່ມີສິດໃຊ້ແບບຟອມນີ້ · you may not use this form');
    }
  }

  /**
   * The default chain of a form for this author (prototype fmChainFor): the head of the author's own unit,
   * or the named seats. Skips seats that are inactive, vacant, held only by the author or by people who cannot approve, and repeats.
   */
  private async suggestRoute(m: EntityManager, typeId: number, author: Author, actor: AuthUser) {
    const chain = await this.rules.chainOf(typeId, m);
    if (!chain.length) return { route: [] as number[][], skipped: [] as string[], has_chain: false };
    const named = [...new Set(chain.flatMap((c) => c.position_ids ?? []))];
    const seats = await Position.whereApproverLevels(Position.withOrgUnit(m.createQueryBuilder(Position, 'p')), APPROVER_LEVELS)
      .andWhere('(p.org_unit_id = :u OR p.id IN (:...named))', { u: author.unit.id, named: named.length ? named : [0] })
      .orderBy('p.code', 'ASC')
      .getMany();
    const byId = new Map(seats.map((p) => [p.id, p]));
    const holders = await this.approversOf(m, [...byId.keys()]);
    const used = new Set<number>();
    const route: number[][] = [];
    const skipped: string[] = [];
    for (const c of chain) {
      const label = c.own_level != null ? `ຫົວໜ້າລະດັບ ${c.own_level} ຂອງ ${author.unit.name_lo}` : (c.position_ids ?? []).map((id) => byId.get(id)?.title ?? `#${id}`).join(' / ');
      const wanted =
        c.own_level != null
          ? seats.filter((p) => p.org_unit_id === author.unit.id && p.level === c.own_level).slice(0, 1).map((p) => p.id)
          : (c.position_ids ?? []).filter((id) => byId.has(id));
      const ok = wanted.filter((id) => !used.has(id) && (holders.get(id) ?? []).some((h) => h.user_id !== actor.id));
      if (!ok.length) {
        // seats already on the route are not a problem; a vacant one or the author's own seat is
        if (!wanted.every((id) => used.has(id)) || !wanted.length) skipped.push(`${label} (ວ່າງ ຫຼື ເປັນທ່ານເອງ)`);
        continue;
      }
      ok.forEach((id) => used.add(id));
      route.push(ok);
    }
    return { route, skipped, has_chain: true };
  }

  private async resolveAuthor(m: EntityManager, actor: AuthUser, positionId?: number, orgUnitId?: number): Promise<Author> {
    const seats = await this.seatsOf(m, actor.id);
    let position: Position | null = null;
    if (positionId) {
      const held = seats.find((s) => s.position_id === positionId);
      if (!held) throw new ForbiddenException(`You do not hold position ${positionId} today`);
      position = held.position!;
    } else {
      position = seats[0]?.position ?? null;
    }

    if (!orgUnitId || (position && orgUnitId === position.org_unit_id)) {
      if (position) return { position, unit: position.org_unit! };
      throw new BadRequestException('You hold no position today, so choose org_unit_id (ພະແນກ)');
    }
    if (position && position.level > 1) {
      throw new ForbiddenException('ສ້າງໄດ້ສະເພາະພະແນກຂອງທ່ານ · only executive-board seats may create for another department');
    }
    const unit = await m.findOne(OrgUnit, { where: { id: orgUnitId } });
    if (!unit || !unit.is_active) throw new NotFoundException(`Org unit ${orgUnitId} not found`);
    return { position, unit };
  }

  /** Seats held today, primary first */
  private seatsOf(m: EntityManager, userId: number) {
    return UserPosition.whereMyActiveSeats(m.createQueryBuilder(UserPosition, 'up'), userId).getMany();
  }

  async approverCandidates(m: EntityManager) {
    const seats = await Position.whereApproverLevels(Position.withOrgUnit(m.createQueryBuilder(Position, 'p')), APPROVER_LEVELS)
      .orderBy('p.level', 'ASC')
      .addOrderBy('p.code', 'ASC')
      .getMany();
    const holders = await this.approversOf(
      m,
      seats.map((p) => p.id),
    );
    return seats.map((p) => ({
      position_id: p.id,
      code: p.code,
      title: p.title,
      level: p.level,
      level_label: POSITION_LEVEL_LABELS[p.level] ?? null,
      is_c_level: p.is_c_level,
      org_unit: this.unitView(p.org_unit!),
      holders: holders.get(p.id) ?? [],
      vacant: !(holders.get(p.id) ?? []).length,
    }));
  }

  private async holdersOf(m: EntityManager, positionIds: number[]) {
    const map = new Map<number, HolderSummary[]>();
    if (!positionIds.length) return map;
    const rows = await UserPosition.whereHoldersOf(m.createQueryBuilder(UserPosition, 'up'), positionIds).getMany();
    for (const r of rows) {
      map.set(r.position_id, [
        ...(map.get(r.position_id) ?? []),
        { user_id: r.user_id, full_name: r.user?.full_name ?? null, display_name: r.user?.display_name ?? null, is_acting: r.is_acting },
      ]);
    }
    return map;
  }

  /** Active people whose role has a permission (and, when given, enough clearance) */
  async peopleWith(m: EntityManager, permission: string, clearance = 0) {
    const rows = await UserRef.whereHasPermission(m.createQueryBuilder(UserRef, 'u').select('u.id'), permission, clearance).getMany();
    return new Set(rows.map((r) => r.id));
  }

  /** Holders of these seats who may approve: a seat held only by people without docs:approve would block the route */
  async approversOf(m: EntityManager, positionIds: number[]) {
    const [holders, able] = await Promise.all([this.holdersOf(m, positionIds), this.peopleWith(m, 'docs:approve')]);
    return new Map([...holders].map(([id, list]) => [id, list.filter((h) => able.has(h.user_id))]));
  }

  private async activeType(m: EntityManager, id: number) {
    const type = await m.findOne(DocumentType, { where: { id } });
    if (!type || !type.is_active) throw new NotFoundException(`Document type ${id} not found`);
    return type;
  }

  private money(type: DocumentType, amount: number | null | undefined, currency: string | null | undefined) {
    const hasAmount = amount !== undefined && amount !== null;
    if (type.amount_mode === AmountMode.NO && hasAmount) throw new BadRequestException(`${type.name_lo} does not carry an amount`);
    if (type.amount_mode === AmountMode.YES && !hasAmount) throw new BadRequestException(`ໃສ່ຈຳນວນເງິນ · ${type.name_lo} needs an amount`);
    if (hasAmount && !currency) throw new BadRequestException('currency is required when amount is set');
    return { amount: hasAmount ? amount.toFixed(2) : null, currency: hasAmount ? currency!.toUpperCase() : null };
  }

  private async editable(m: EntityManager, id: number, actor: AuthUser) {
    const doc = await m.createQueryBuilder(Document, 'd').addSelect('d.access_code_hash').where('d.id = :id', { id }).getOne();
    if (!doc) throw new NotFoundException(`Document ${id} not found`);
    if (doc.created_by !== actor.id) throw new ForbiddenException('Only the creator can change this document');
    if (!EDITABLE_STATUSES.includes(doc.status)) {
      throw new ConflictException(`ແກ້ໄຂບໍ່ໄດ້ · a ${doc.status} document cannot be changed`);
    }
    return doc;
  }

  /** What this person may do with the document, null when they may not open it */
  private async accessOf(m: EntityManager, d: Document, actor: AuthUser): Promise<Access | null> {
    if (d.created_by === actor.id || actor.permissions.includes('system:read')) return 'full';
    const may = (sql: string) =>
      m.createQueryBuilder(Document, 'd').where('d.id = :id', { id: d.id }).andWhere(sql, { uid: actor.id }).getExists();
    // people in the route, or asked for an opinion, may open it whatever its class
    if (await may(INVOLVED_SQL)) return 'full';
    if (!(await may(VISIBLE_SQL))) return null;
    return (await this.access.permissionOf(m, d.id, actor.id)) === SharePermission.COMMENT ? 'comment' : 'view';
  }

  // ---------------------------------------------------------------- merge & views

  private mergeValues(actor: AuthUser, author: Author, type: DocumentType, docNo: string | null, title: string) {
    const d = new Date();
    const date = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
    return {
      User_Name: actor.full_name,
      Position: author.position?.title ?? '',
      Department: author.unit.name_lo,
      Current_Date: date,
      Doc_No: docNo ?? '',
      Title: title,
      Doc_Type: type.name_lo,
    } as Record<string, string>;
  }

  private merge(body: string, values: Record<string, string>) {
    return body.replace(/\{([A-Za-z_]+)\}/g, (all, k: string) => (k in values ? values[k] : all));
  }

  private unitView(u: OrgUnit) {
    return { id: u.id, code: u.code, name_lo: u.name_lo, name_en: u.name_en, kind: u.kind };
  }

  private view(d: Document, withContent: boolean) {
    const v = d.current_version;
    return {
      id: d.id,
      doc_number: d.doc_number,
      title: d.title,
      status: d.status,
      status_label: DOCUMENT_STATUS_LABELS[d.status],
      direction: d.direction,
      secrecy: d.secrecy,
      secrecy_label: SECRECY_LABELS[d.secrecy],
      has_access_code: !!d.access_code_hash,
      doc_level: d.doc_level,
      doc_level_label: DOC_LEVEL_LABELS[d.doc_level],
      is_urgent: d.is_urgent,
      amount: d.amount === null ? null : Number(d.amount),
      currency: d.currency,
      form_data: d.form_data,
      document_type: d.document_type
        ? { id: d.document_type.id, code: d.document_type.code, name_lo: d.document_type.name_lo, name_en: d.document_type.name_en }
        : null,
      org_unit: d.org_unit ? this.unitView(d.org_unit) : null,
      created_position: d.created_position
        ? { id: d.created_position.id, code: d.created_position.code, title: d.created_position.title, level: d.created_position.level }
        : null,
      creator: d.creator ? { id: d.creator.id, full_name: d.creator.full_name, display_name: d.creator.display_name } : { id: d.created_by },
      folder: d.folder ? { id: d.folder.id, name_lo: d.folder.name_lo } : null,
      current_version: v
        ? {
            id: v.id,
            version_no: v.version_no,
            version_label: v.version_label,
            change_note: v.change_note,
            edited_by: v.edited_by,
            created_at: v.created_at,
            ...(withContent ? { content: v.content } : {}),
          }
        : null,
      submitted_at: d.submitted_at,
      approved_at: d.approved_at,
      created_at: d.created_at,
      updated_at: d.updated_at,
    };
  }
}

// ---------------------------------------------------------------- helpers

function escapeHtml(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Template text (lines) → simple HTML paragraphs, as the prototype's editor stores it */
export function textToHtml(text: string) {
  if (!text) return '';
  return text
    .split('\n')
    .map((l) => (l.trim() ? `<p>${escapeHtml(l)}</p>` : '<p><br></p>'))
    .join('');
}

/** Keep the editor's safe subset: drop scripts, embeds, event handlers and javascript: links */
export function sanitizeHtml(html: string) {
  return html
    .replace(/<\s*(script|style|iframe|object|embed|noscript|template)\b[\s\S]*?<\/\s*\1\s*>/gi, '')
    .replace(/<\s*\/?\s*(script|style|iframe|object|embed|noscript|template|link|meta|base|form|input|button|textarea|select)\b[^>]*>/gi, '')
    .replace(/([\s/"'])on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '$1')
    .replace(/(href|src)\s*=\s*("|')\s*(javascript|vbscript|data(?!:image\/)):[^"']*\2/gi, '$1="#"');
}
