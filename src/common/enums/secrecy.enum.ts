export enum Secrecy {
  PUBLIC = 'public',
  INTERNAL = 'internal',
  CONFIDENTIAL = 'confidential',
  STRICTLY_SECRET = 'strictly_secret',
}

/** Lower = more open. Compared with the role clearance (0-3) of people asked for an opinion. */
export const SECRECY_RANK: Record<Secrecy, number> = {
  [Secrecy.PUBLIC]: 0,
  [Secrecy.INTERNAL]: 1,
  [Secrecy.CONFIDENTIAL]: 2,
  [Secrecy.STRICTLY_SECRET]: 3,
};

/** Same labels as the prototype (CLS_LBL) */
export const SECRECY_LABELS: Record<Secrecy, string> = {
  [Secrecy.PUBLIC]: '🌐 ສາທາລະນະ (Public)',
  [Secrecy.INTERNAL]: '🏢 ພາຍໃນ (Internal)',
  [Secrecy.CONFIDENTIAL]: '🔒 ຄວາມລັບ (Confidential)',
  [Secrecy.STRICTLY_SECRET]: '🔐 ລັບສຸດຍອດ (Restricted)',
};

/** Secrecy classes that need an access code to open (prototype: ລັບສຸດຍອດ) */
export const CODE_REQUIRED: Secrecy[] = [Secrecy.STRICTLY_SECRET];
