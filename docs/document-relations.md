# How everything relates to one document

Worked example: **"ABCD1234" — APB/IT/2026/0894** (prototype id `D109`), taken from the prototype export `edoc-data.json`.

The idea: in the prototype, one document is one big JSON object with everything nested inside it.
In PostgreSQL we split it into a central `document` row plus child tables that point back to it with `document_id`.

> Note: the title "ABCD1234" is **not unique** — `D114` (APB/IT/2026/0910) has the same title.
> Always identify a document by `id` (internal) or `doc_no` (the official number), never by title.

---

## 1. The story of this document

| Time (2026-10-27) | Who | What happened |
|---|---|---|
| 15:53 | ທ. ວິໄຊ (`u6b`, creator) | Creates a **ບົດສະເໜີ** (proposal) from form `F-PROP`, dept ໄອທີ |
| 15:58 | ທ. ວິໄຊ | Submits **v0.1** into the approval chain `u2a → u1` |
| 16:03 | ທ. ບຸນມີ (`u2a`, IT head) | Highlights "1. ເຫດຜົນ ແລະ ຄວາມຈຳເປັນ", comments *"Fix this one"*, **returns** it (mode `restart`). v0.1 is frozen, **v0.2** is created automatically |
| 16:04 | ທ. ວິໄຊ | Edits v0.2 ("1. FIX") and resubmits — chain restarts from step 1 |
| 16:05 | ທ. ບຸນມີ | **Approves** step 1 with PIN → signature on v0.2 |
| 16:06 | ທ. ສົມຊາຍ (`u1`, CEO) | Asks ທ. ນ້ອຍ (`u2c`) for an opinion (extra reviewer) |
| 16:07 | ທ. ນ້ອຍ | Comments *"good but ok"* |
| 16:07 | ທ. ສົມຊາຍ | **Approves** step 2 with PIN → signature on v0.2 |
| 16:07 | System | All steps done → **seal APPROVED, code `V-D010BA28`** on v0.2 |

Every row above leaves records in several tables. The rest of this file shows which.

---

## 2. Diagram

```mermaid
erDiagram
    DOCUMENT ||--o{ DOCUMENT_VERSION : "has versions"
    DOCUMENT ||--o{ APPROVAL_STEP : "goes through"
    DOCUMENT ||--o{ SIGNATURE : "is signed"
    DOCUMENT ||--o{ COMMENT : "has comments"
    DOCUMENT ||--o{ DOCUMENT_RELATION : "references"
    DOCUMENT ||--o{ DOCUMENT_ACCESS : "shared with"
    DOCUMENT ||--o{ DOCUMENT_RECIPIENT : "sent to"
    DOCUMENT ||--o{ FILE : "attachments"
    DOCUMENT ||--o{ NOTIFICATION : "triggers"
    DOCUMENT ||--o{ AUDIT_LOG : "is logged"
    DOCUMENT ||--o{ DOCUMENT_READ : "read receipts"
    DOCUMENT ||--o| LEGAL_HOLD : "may be held"

    DOCUMENT }o--|| DOCUMENT_TYPE : "type"
    DOCUMENT }o--|| TEMPLATE : "made from"
    DOCUMENT }o--|| ORG_UNIT : "owning dept"
    DOCUMENT }o--|| USER_REF : "creator"
    DOCUMENT }o--o| FOLDER : "filed in"
    DOCUMENT }o--|| NUMBER_SEQUENCE : "numbered by"

    DOCUMENT_VERSION ||--o{ DOCUMENT_VERSION : "parent"
    APPROVAL_STEP }o--|| POSITION : "required position"
    APPROVAL_STEP }o--o| USER_REF : "acted by"
    APPROVAL_STEP }o--o| DELEGATION : "acted via"
    SIGNATURE }o--|| DOCUMENT_VERSION : "signs exactly"
    SIGNATURE }o--|| USER_REF : "signer"
    COMMENT }o--|| DOCUMENT_VERSION : "on version"
    POSITION }o--|| ORG_UNIT : "belongs to"
    USER_POSITION }o--|| POSITION : ""
    USER_POSITION }o--|| USER_REF : ""
    DOCUMENT_TYPE ||--o{ APPROVAL_RULE : "decides chain"
```

---

## 3. The central row: `document`

Everything about the document *right now*. The prototype fields are on the right.

| Column | Value for D109 | Prototype field |
|---|---|---|
| `id` | `D109` (use a UUID in the real DB) | `id` |
| `doc_no` | `APB/IT/2026/0894` (unique) | `no` |
| `title` | `ABCD1234` | `title` |
| `document_type_id` → `document_type` | ບົດສະເໜີ (proposal) | `type` |
| `template_id` → `template` | `F-PROP` | (form used to create it) |
| `org_unit_id` → `org_unit` | ໄອທີ (IT) | `dept` |
| `creator_id` → `user_ref` | `u6b` ທ. ວິໄຊ | `creator` |
| `folder_id` → `folder` | ທົ່ວໄປ (General) | `folder` |
| `classification` | ພາຍໃນ (Internal) | `cls` |
| `amount` | `0` | `amount` |
| `is_external` | `false` | `external` |
| `status` | `approved` | `status` |
| `current_version_id` → `document_version` | v0.2 (`m2`) | last of `versions` |
| `current_step` | `2` (finished) | `stepIdx` |
| `layout` (jsonb) | font sans, line height 1.7, margins 56 | `layout` |
| `seal_code`, `seal_hash`, `sealed_at`, `sealed_version_id` | `V-D010BA28`, `D010BA28`, 2026-10-28, v0.2 | `seal` |
| `submitted_at`, `approved_at`, `last_edited_at`, `last_edited_by` | 2026-10-28, 2026-10-28, 16:04, `u6b` | `sentAt`, `approvedAt`, `lastEditAt`, `lastEditBy` |
| `retention_until` | created + **7 years** (from the ບົດສະເໜີ retention rule) | `objects.retention` |
| `created_at` | 2026-10-27 15:53 | `created` |

**How `doc_no` is made:** `number_sequence` holds a counter per department and year (`IT = 921` in the export).
When the document is numbered, the counter is increased inside the same transaction, giving `APB/IT/2026/0894`.

---

## 4. Child tables (each row has `document_id = D109`)

### 4.1 `document_version` — 2 rows
The content history. Old versions are **frozen** (never edited again), which is what makes signatures trustworthy.

| id | version | parent | reason | content (`h`) | frozen | submitted |
|---|---|---|---|---|---|---|
| m1 | v0.1 | — | create | "1. ເຫດຜົນ ແລະ ຄວາມຈຳເປັນ …" | yes | 15:58 |
| m2 | v0.2 | m1 | fix (auto-created on return) | "1. FIX …" | yes | 16:04 |

Other columns: `created_by` (`u6b`), `created_at`, `save_count`, `plain_text` (generated from content, for search),
`meta_snapshot` (jsonb: title, type, chain, signature blocks, references, layout *as they were* at that version).

### 4.2 `approval_step` — the chain
Which positions must approve, in order. The chain comes from `approval_rule` (by document type, department and amount): here *IT head → CEO*.

| step | required position | dept | acted by | action | at | on version |
|---|---|---|---|---|---|---|
| 1 | `P2-IT` ຫົວໜ້າພະແນກໄອທີ | ໄອທີ | `u2a` | **returned** (restart) | 16:03 | v0.1 |
| 1 | `P2-IT` | ໄອທີ | `u2a` | **approved** (PIN) | 16:05 | v0.2 |
| 2 | `P1` ຜູ້ອຳນວຍການໃຫຍ່ | ຄະນະອຳນວຍການ | `u1` | **approved** (PIN) | 16:07 | v0.2 |
| extra | — (asked by `u1`) | — | `u2c` | **opinion** ("review") | 16:07 | v0.2 |

Notes:
- The step points to a **position**, not a person. The person is found through `user_position` (`P2-IT` holder = `u2a`).
  If the holder changes, documents still route to the right job.
- `delegation_id` is filled only when someone signs *on behalf of* the holder. In this export, delegation `G1`
  (P2-IT → `u3a`, 2026-10-20 to 2026-11-05, covers ບົດສະເໜີ) was active, but `u2a` signed personally, so it stays empty (`via: false`).
- Keep the returned row instead of overwriting it — it is the "returned" history (prototype `retHist`, `resub`, `returnedBy`).
- The extra reviewer (prototype `extra`) is an `approval_step` with `kind = 'opinion'`, `added_by = u1`, `reason`.

### 4.3 `signature` — 2 rows
| signer | position at the time | method | certificate | via delegation | at | **version signed** |
|---|---|---|---|---|---|---|
| `u2a` ທ. ບຸນມີ | ຫົວໜ້າພະແນກໄອທີ | PIN | — | no | 16:05 | v0.2 |
| `u1` ທ. ສົມຊາຍ | ຜູ້ອຳນວຍການໃຫຍ່ | PIN | — | no | 16:07 | v0.2 |

Always store `document_version_id`, plus a copy of the name and position title: if the person is promoted later,
the signature must still show what they were *when they signed*. `certificate_id` links to the user's certificate when method = certificate (users `u1`, `u2a`, `u2c`, `u2b` have one).

### 4.4 `comment` — 3 rows (prototype `notes`)
| by | version | type | text | highlighted text |
|---|---|---|---|---|
| `u2a` | v0.1 | inline comment | "Fix this one" | "1. ເຫດຜົນ ແລະ ຄວາມຈຳເປັນ" (chars 68–92) |
| `u2a` | v0.1 | return reason | "ແກ້ໄຂຕາມຄຳເຫັນທີ່ເລືອກ 1 ຂໍ້" | points to the comment above |
| `u2c` | v0.2 | opinion | "good but ok" | "ຕ້ອງການ" (chars 88–95) |

The highlight position (`start`, `end`, `text`, `prefix`, `suffix`) can be a jsonb column `anchor`.
There is no `comment` entity file yet; add one (or store comments inside `approval_step` if you want fewer tables).

### 4.5 `document_relation` — references to other documents
D109 references `D102` (APB/FIN/2026/0140), `D105` (APB/IT/2026/0891) and `D106`.

| from | to | type |
|---|---|---|
| D109 | D102 | reference |
| D109 | D105 | reference |
| D109 | D106 | reference ⚠️ |

⚠️ `D106` **no longer exists** in the export — the prototype left a broken link. With a real foreign key,
PostgreSQL blocks this (or you choose `ON DELETE CASCADE` / soft delete). `refOut` (documents pointing *to* D109)
doesn't need its own column: it's the same table queried the other way (`WHERE to_document_id = D109`).

### 4.6 `document_access` — who may open it
D109 is `private`, default permission `view`, no extra people (`share.list = []`).
Everyone in the chain, the creator, and added reviewers get access automatically; this table only holds *extra* grants (user or org unit + view/comment/edit).

### 4.7 `document_recipient` / `external_party`
Empty for D109 (`external: false`, `send: null`, `addr: ""`). For an outgoing letter, one row per recipient, with `external_party_id` for outside organizations.

### 4.8 `file` — attachments
Empty for D109 (`att: []`). For other documents: file name, size, type, SHA-256 hash, uploaded by/at, and the storage key (the file itself lives in S3/MinIO, not in the database).
The **sealed PDF** of v0.2 should also be saved here when the document is approved.

### 4.9 `notification` — 11 rows
Examples:

| to | from | kind | text | read |
|---|---|---|---|---|
| `u2c` | ທ. ສົມຊາຍ | added | "ທ່ານຖືກເພີ່ມເປັນ ຜູ້ກວດ / ຄຳເຫັນ … ສຳລັບ v0.2" | 16:06 |
| `u1` | ທ. ນ້ອຍ | new opinion | "ຄວາມເຫັນໃໝ່ ຈາກ ທ. ນ້ອຍ · “good but ok”" | 16:07 |
| `u6b` | ທ. ສົມຊາຍ | done | "ອະນຸມັດຄົບສາຍແລ້ວ" | 16:10 |

Link with `document_id` (the prototype uses `ref: {t:"doc", id:"D109"}`). Delivery attempts on other channels
(the 16 `alerts` rows: In-App, Email, Telegram) can go in a `notification_delivery` table or in `integration_log`.

### 4.10 `audit_log` — 13+ rows
Every action: create, save, submit, view full screen, comment, return, approve, seal.
Use `document_id` as a real foreign key. ⚠️ The prototype stores the **title** before numbering (`"ABCD1234"`) and the **number** after (`"APB/IT/2026/0894"`),
so the same document's history is split under two names, and it mixes with D114, which has the same title.
Audit rows are **insert-only** (never updated or deleted).

### 4.11 `document_read` — read receipts (prototype `reads`, 10 rows)
Who saw what and when ("ລໍຖ້າທ່ານອະນຸມັດ", "ເປີດອ່ານເອກະສານ" …). This can be a table of its own or part of `notification` (`read_at`).

### 4.12 `legal_hold`
None for D109. If added, it blocks deletion even after the 7-year retention ends.

---

## 5. Lookup tables D109 points to (shared by many documents)

| Table | Row used by D109 |
|---|---|
| `document_type` | ບົດສະເໜີ (proposal), retention 7 years |
| `template` | `F-PROP` |
| `org_unit` | ໄອທີ, ຄະນະອຳນວຍການ |
| `position` | `P2-IT` ຫົວໜ້າພະແນກໄອທີ (level 2), `P1` ຜູ້ອຳນວຍການໃຫຍ່ (level 1) |
| `user_ref` | `u6b` ທ. ວິໄຊ, `u2a` ທ. ບຸນມີ, `u1` ທ. ສົມຊາຍ, `u2c` ທ. ນ້ອຍ |
| `user_position` | `u2a` holds `P2-IT`, `u1` holds `P1` |
| `role` / `permission` | `u2a`, `u1`, `u2c` = R-APPROVER (`docs:approve`…); `u6b` = Secretary Role |
| `approval_rule` + `approval_rule_step` | "ບົດສະເໜີ in IT → level 2 of own dept, then level 1" |
| `delegation` | `G1` (active then, not used) |
| `number_sequence` | IT / 2026 |
| `folder` | ທົ່ວໄປ |

---

## 6. Prototype fields we should *not* copy

| Prototype field | Why drop it | Replacement |
|---|---|---|
| `body` and `versions[].text` | Duplicates the content | `document_version.content` + generated `plain_text` |
| `chain`, `route`, `stepIdx`, `extra` | Several copies of the same chain | `approval_step` rows |
| `sigs` and `versions[].sigSnap` | Same signatures twice | `signature` with `document_version_id` |
| `events` | Duplicates the audit log | `audit_log` (show the timeline by querying it) |
| `sgBlk` | Can be built from the chain | from `approval_step` + `position`; keep a copy in `meta_snapshot` |
| `refOut` | Reverse of `refIds` | same `document_relation` table, queried the other way |
| `date` / `day` / `at` / `created` | 3–4 dates for one moment | one `created_at timestamptz` |
| `who` stored as a display name | Names change and repeat | `user_id` foreign key |

---

## 7. Useful queries once it's in PostgreSQL

```sql
-- Everything for one document
SELECT * FROM document WHERE doc_no = 'APB/IT/2026/0894';

-- Its timeline
SELECT created_at, actor_id, action FROM audit_log
WHERE document_id = :id ORDER BY created_at;

-- Which version was signed, and by whom
SELECT s.signer_name, s.position_title, s.signed_at, v.version_no
FROM signature s JOIN document_version v ON v.id = s.document_version_id
WHERE s.document_id = :id;

-- My inbox: steps waiting for a position I hold
SELECT d.doc_no, d.title FROM approval_step a
JOIN document d ON d.id = a.document_id
JOIN user_position up ON up.position_id = a.position_id
WHERE up.user_id = :me AND a.status = 'pending';
```
