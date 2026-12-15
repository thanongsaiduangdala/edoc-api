export interface PermissionAction {
  key: string;
  name_lo: string;
  name_en: string;
}

export interface PermissionModule {
  key: string;
  name_lo: string;
  name_en: string;
  actions: string[];
}

export const PERMISSION_ACTIONS: PermissionAction[] = [
  { key: 'create', name_lo: 'ສ້າງ', name_en: 'Create' },
  { key: 'read', name_lo: 'ອ່ານ / ເບິ່ງ', name_en: 'Read' },
  { key: 'update', name_lo: 'ແກ້ໄຂ', name_en: 'Update' },
  { key: 'delete', name_lo: 'ລຶບ', name_en: 'Delete' },
  { key: 'review', name_lo: 'ກວດ / ທົບທວນ', name_en: 'Review' },
  { key: 'opinion', name_lo: 'ໃຫ້ຄຳເຫັນ', name_en: 'Opinion' },
  { key: 'approve', name_lo: 'ອະນຸມັດ', name_en: 'Approve' },
  { key: 'cosign', name_lo: 'ເຊັນຮ່ວມ', name_en: 'Co-sign' },
  { key: 'ack', name_lo: 'ຮັບຊາບ', name_en: 'Acknowledge' },
  { key: 'forward', name_lo: 'ສົ່ງຕໍ່ / ມອບສິດອະນຸມັດ', name_en: 'Forward' },
  { key: 'sendapprove', name_lo: 'ອະນຸມັດການສົ່ງໄປພະແນກ', name_en: 'Approve sending' },
  { key: 'export', name_lo: 'ສົ່ງອອກ', name_en: 'Export' },
];

export const PERMISSION_MODULES: PermissionModule[] = [
  {
    key: 'docs',
    name_lo: 'ເອກະສານ',
    name_en: 'Documents',
    actions: ['create', 'read', 'update', 'delete', 'review', 'opinion', 'approve', 'cosign', 'forward', 'sendapprove', 'export'],
  },
  {
    key: 'registry',
    name_lo: 'ຈົດໝາຍເຂົ້າ-ອອກ',
    name_en: 'Mail Registry',
    actions: ['create', 'read', 'update', 'delete', 'approve', 'sendapprove', 'ack', 'export'],
  },
  { key: 'forms', name_lo: 'ແບບຟອມ & ສາຍອະນຸມັດ', name_en: 'Forms & Chains', actions: ['create', 'read', 'update', 'delete'] },
  { key: 'reports', name_lo: 'ລາຍງານ & Dashboard', name_en: 'Reports', actions: ['read', 'export'] },
  { key: 'audit', name_lo: 'ບັນທຶກການກວດສອບ', name_en: 'Audit Logs', actions: ['read', 'export'] },
  { key: 'users', name_lo: 'ຜູ້ໃຊ້ & ຕຳແໜ່ງ', name_en: 'Users', actions: ['create', 'read', 'update', 'delete'] },
  { key: 'roles', name_lo: 'ບົດບາດ & ສິດ', name_en: 'Roles', actions: ['create', 'read', 'update', 'delete'] },
  { key: 'system', name_lo: 'ຕັ້ງຄ່າລະບົບ', name_en: 'Settings', actions: ['read', 'update'] },
];

export const ALL_PERMISSION_KEYS: string[] = PERMISSION_MODULES.flatMap((m) =>
  m.actions.map((a) => `${m.key}:${a}`),
);

export const ROLE_MANAGER_PERMISSION = 'roles:update';

export const SYSTEM_ROLE_CODES = {
  ADMIN: 'R-ADMIN',
  APPROVER: 'R-APPROVER',
  CHECKER: 'R-CHECKER',
  MAKER: 'R-MAKER',
} as const;

export interface SystemRoleSeed {
  code: string;
  name: string;
  description: string;
  permissions: string[];
  clearance: number;
  mfa_required: boolean;
  sort_order: number;
}

const MAKER = ['docs:create', 'docs:read', 'docs:update'];
const CHECKER = [...MAKER, 'docs:review', 'docs:opinion'];
const APPROVER = [...CHECKER, 'docs:approve', 'docs:forward', 'docs:sendapprove', 'registry:sendapprove'];

export const SYSTEM_ROLES: SystemRoleSeed[] = [
  {
    code: SYSTEM_ROLE_CODES.ADMIN,
    name: 'ຜູ້ດູແລລະບົບ (Admin)',
    description: 'ເຮັດໄດ້ທຸກຢ່າງ',
    permissions: ALL_PERMISSION_KEYS,
    clearance: 1,
    mfa_required: true,
    sort_order: 1,
  },
  {
    code: SYSTEM_ROLE_CODES.APPROVER,
    name: 'ຜູ້ອະນຸມັດ (Approver)',
    description: 'ສ້າງ, ກວດ ແລະ ອະນຸມັດເອກະສານ',
    permissions: APPROVER,
    clearance: 2,
    mfa_required: true,
    sort_order: 2,
  },
  {
    code: SYSTEM_ROLE_CODES.CHECKER,
    name: 'ຜູ້ກວດ (Checker)',
    description: 'ສ້າງ ແລະ ກວດເອກະສານ (ກວດທານ, ທົບທວນ, ໃຫ້ຄຳເຫັນ)',
    permissions: CHECKER,
    clearance: 1,
    mfa_required: false,
    sort_order: 3,
  },
  {
    code: SYSTEM_ROLE_CODES.MAKER,
    name: 'ຜູ້ສ້າງ (Maker)',
    description: 'ສ້າງເອກະສານເທົ່ານັ້ນ',
    permissions: MAKER,
    clearance: 1,
    mfa_required: false,
    sort_order: 4,
  },
];

export function defaultRoleCodeForLevel(level: number | null | undefined): string | null {
  switch (level) {
    case 0:
      return SYSTEM_ROLE_CODES.ADMIN;
    case 1:
    case 2:
      return SYSTEM_ROLE_CODES.APPROVER;
    case 3:
      return SYSTEM_ROLE_CODES.CHECKER;
    case 4:
      return SYSTEM_ROLE_CODES.MAKER;
    default:
      return null;
  }
}
