import { ConflictException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { DEFAULT_NUMBER_FORMAT, DocumentType } from '../../models/document-type.entity';
import { Document } from '../../models/document.entity';
import { NumberSequence } from '../../models/number-sequence.entity';
import { OrgUnit } from '../../models/org-unit.entity';

/**
 * Document numbers (ເລກທີ), e.g. APB/IT/PROP/2026/0007.
 * One counter per (org unit, document type, year), increased inside the caller's transaction with a row lock.
 * Placeholders: {unit} (numbering_code, else code), {type}, {year}, {seq} (4 digits).
 */
@Injectable()
export class DocumentNumberService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  format(type: DocumentType, unit: OrgUnit, year: number, seq: number) {
    return (type.number_format || DEFAULT_NUMBER_FORMAT)
      .replaceAll('{unit}', unit.numbering_code || unit.code)
      .replaceAll('{type}', type.code)
      .replaceAll('{year}', String(year))
      .replaceAll('{seq}', String(seq).padStart(4, '0'));
  }

  /** The number the next document would get. Does not reserve it (prototype: "ຍັງບໍ່ອອກເລກ") */
  async peek(type: DocumentType, unit: OrgUnit, m: EntityManager = this.dataSource.manager) {
    const year = new Date().getFullYear();
    const row = await m.findOne(NumberSequence, { where: { org_unit_id: unit.id, document_type_id: type.id, year } });
    let seq = (row?.last_number ?? 0) + 1;
    // same skip rule as issue(), so the preview matches what submit will give
    for (let i = 0; i < 100 && (await m.existsBy(Document, { doc_number: this.format(type, unit, year, seq) })); i++) seq++;
    return this.format(type, unit, year, seq);
  }

  /** Issue the next number. Call inside a transaction. */
  async issue(m: EntityManager, type: DocumentType, unit: OrgUnit) {
    const year = new Date().getFullYear();
    await m.query(
      `INSERT INTO number_sequence (org_unit_id, document_type_id, year, last_number, created_at, updated_at)
       VALUES ($1, $2, $3, 0, now(), now())
       ON CONFLICT (org_unit_id, document_type_id, year) DO NOTHING`,
      [unit.id, type.id, year],
    );
    const seqRow = await m
      .createQueryBuilder(NumberSequence, 's')
      .setLock('pessimistic_write')
      .where('s.org_unit_id = :u AND s.document_type_id = :t AND s.year = :y', { u: unit.id, t: type.id, y: year })
      .getOneOrFail();
    // Skip numbers already used (e.g. a format without {type} shared by two types, or numbers entered by hand)
    for (let i = 0; i < 100; i++) {
      seqRow.last_number += 1;
      const no = this.format(type, unit, year, seqRow.last_number);
      if (!(await m.existsBy(Document, { doc_number: no }))) {
        await m.save(seqRow);
        return no;
      }
    }
    throw new ConflictException('Could not issue a free document number, check number_format of this document type');
  }
}
