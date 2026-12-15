export enum OrgUnitKind {
  HQ = 'hq',
  DEPARTMENT = 'department',
  SECTION = 'section',
  BRANCH = 'branch',
  SERVICE_UNIT = 'service_unit',
  COMMITTEE = 'committee',
}

export enum AuthSource {
  LOCAL = 'local',
  SSO = 'sso',
  HRMS = 'hrms',
}

export enum PositionSource {
  HRMS = 'hrms',
  MANUAL = 'manual',
}

export enum UserStatus {
  ACTIVE = 'active',
  INACTIVE = 'inactive',
  LOCKED = 'locked',
}

export const CLEARANCE_LABELS = [
  'ສາທາລະນະ (Public)',
  'ພາຍໃນ (Internal)',
  'ຄວາມລັບ (Confidential)',
  'ລັບສຸດຍອດ (Top secret)',
] as const;

export const POSITION_LEVEL_LABELS: Record<number, string> = {
  0: 'Admin (not in any route)',
  1: 'Approver · Executive board',
  2: 'Approver · Department',
  3: 'Checker · Unit or section',
  4: 'Maker · Staff',
};
