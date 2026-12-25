# Document creator API

Endpoints behind the create page (`Prototype/E-Doc_Platform.html` → `v2new`). All need a Bearer token.
Swagger: `/docs` → tags **Documents**, **Document types**, **Folders**.

| Method | Path | Permission | What |
|---|---|---|---|
| GET | `/documents/new` | `docs:create` | Everything the page needs in one call: your seats (ຜູ້ສ້າງ), departments, document types with their active template (ແບບຟອມ), secrecy classes, document levels, currencies, folders, approver candidates with current holders, people it can be shared with |
| GET | `/documents/new/preview?document_type_id=&position_id=&org_unit_id=&title=` | `docs:create` | Peeks at the next number (not reserved) and returns the template filled with your details |
| POST | `/documents` | `docs:create` | Creates a draft with version v0.1 and the planned route. `submit: true` also sends it into approval |
| GET | `/documents` | `docs:read` | Your documents (`status`, `document_type_id`, `folder_id` (0 = ທົ່ວໄປ), `search`, paging) |
| GET | `/documents/:id` | `docs:read` | One document with content, route and version history. Creator, admins, or holders of a seat in its route |
| PATCH | `/documents/:id` | `docs:update` | Edits a draft (or returned) document. Changed content becomes a new version (v0.2, v0.3 …) |
| POST | `/documents/:id/submit` | `docs:create` | ສົ່ງອະນຸມັດ: issues the number, first step becomes `current`, status `in_approval` |
| DELETE | `/documents/:id` | `docs:update` | Cancels a draft (status `cancelled`, never hard-deleted) |
| GET | `/document-types`, `/document-types/:id` | `docs:read` | Active types with active template |
| GET / POST | `/folders` | `docs:read` / `docs:create` | Shared folders plus your own / create a personal folder |

## Create body

```json
{
  "document_type_id": 2,
  "position_id": 4,
  "org_unit_id": 2,
  "title": "ບົດສະເໜີຈັດຊື້ຄອມພິວເຕີ",
  "secrecy": "internal",
  "access_code": "K9x2",
  "doc_level": 4,
  "is_urgent": false,
  "amount": 20000,
  "currency": "USD",
  "folder_id": null,
  "content": "<p>…</p>",
  "route": [{ "position_ids": [3] }, { "position_ids": [2, 5] }],
  "submit": false
}
```

Only `document_type_id` and `title` are required. Empty `content` = the template with merge fields filled in.
Each `route` entry is one step; several seats in one step sign at the same time (parallel).

## Rules

- **Author**: `position_id` must be a seat you hold today (default: your primary seat). Executive-board seats (level ≤ 1)
  and users without a seat may pick another department; everyone else creates for their own department.
- **Secrecy**: default is the type's; every creator may use every class. Once sent, `public` and `internal` can be opened by everyone
  with `docs:read`; `confidential` and `strictly_secret` only by the creator, the route, people asked for an opinion, people it is shared with
  and administrators (`system:read`). `strictly_secret` also needs `access_code` (4–12 characters, stored as a scrypt hash, never returned).
- **Sharing**: `shares` (`[{ "user_id": 3, "permission": "view" | "comment" }]`) on create and update, or `PUT /documents/:id/shares` at any time
  (creator only). It replaces the whole list. People need `docs:review` or `docs:opinion`. A shared draft can be opened too; comments start after submit.
- **Amount**: follows `document_type.amount_mode` (yes = required, no = not allowed). `currency` is required with an amount.
- **Route**: seats of level 1–3, active, no duplicates, not your own seat. Submit needs at least one step and every seat must have a holder today.
- **Number** (ເລກທີ): issued on submit, one locked counter per (department, type, year), format from `document_type.number_format`
  (default `APB/{unit}/{year}/{seq}` as in the prototype; ຄຳສັ່ງ uses `APB/{unit}-DEC/{year}/{seq}`). Numbers already used are skipped.
- **Content** is HTML from the editor; scripts, embeds, event handlers and `javascript:` links are stripped on save.

## New tables (TypeORM `synchronize` creates them)

`document_type`, `template`, `folder`, `number_sequence`, `document`, `document_version`, `approval_step` — columns as in
`Project_EDoc_Database_Tables_V6_FINAL.xlsx`. One addition: `document.access_code_hash` for the prototype's
“ລະຫັດເປີດເອກະສານ”, which the V6 sheet does not have yet.

Seed: when `document_type` is empty, the four prototype forms are added with their templates (TPL):
MEMO ບັນທຶກຂໍ້ຄວາມ, PROP ບົດສະເໜີ, ORD ຄຳສັ່ງ, NOTI ແຈ້ງການ.
