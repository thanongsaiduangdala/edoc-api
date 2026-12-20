export enum DocumentStatus {
  DRAFT = 'draft',
  REGISTERED = 'registered',
  INTAKE_REJECTED = 'intake_rejected',
  IN_APPROVAL = 'in_approval',
  RETURNED = 'returned',
  REJECTED = 'rejected',
  APPROVED = 'approved',
  REPLIED = 'replied',
  ARCHIVED = 'archived',
  CANCELLED = 'cancelled',
}

/** Statuses in which the creator may still change the document */
export const EDITABLE_STATUSES: DocumentStatus[] = [DocumentStatus.DRAFT, DocumentStatus.RETURNED];

export const DOCUMENT_STATUS_LABELS: Record<DocumentStatus, string> = {
  [DocumentStatus.DRAFT]: 'ສະບັບຮ່າງ',
  [DocumentStatus.REGISTERED]: 'ລົງທະບຽນແລ້ວ',
  [DocumentStatus.INTAKE_REJECTED]: 'ບໍ່ຜ່ານການກວດຮັບ',
  [DocumentStatus.IN_APPROVAL]: 'ລໍຖ້າອະນຸມັດ',
  [DocumentStatus.RETURNED]: 'ສົ່ງກັບໃຫ້ແກ້ໄຂ',
  [DocumentStatus.REJECTED]: 'ປະຕິເສດ',
  [DocumentStatus.APPROVED]: 'ອະນຸມັດແລ້ວ',
  [DocumentStatus.REPLIED]: 'ຕອບແລ້ວ',
  [DocumentStatus.ARCHIVED]: 'ເກັບມ້ຽນແລ້ວ',
  [DocumentStatus.CANCELLED]: 'ຍົກເລີກ',
};

export enum DocumentDirection {
  INTERNAL = 'internal',
  INBOUND = 'inbound',
  OUTBOUND = 'outbound',
}

export enum AmountMode {
  YES = 'yes',
  NO = 'no',
  SOMETIMES = 'sometimes',
}

export enum SignatureMethod {
  PIN_OTP = 'pin_otp',
  PKI = 'pki',
  NONE = 'none',
}

export enum StepStatus {
  WAITING = 'waiting',
  CURRENT = 'current',
  APPROVED = 'approved',
  REJECTED = 'rejected',
  RETURNED = 'returned',
  SKIPPED = 'skipped',
}

export enum StepMode {
  SEQUENTIAL = 'sequential',
  PARALLEL = 'parallel',
}

/** doc_level: chosen at creation, decides where the route starts */
export const DOC_LEVEL_LABELS: Record<number, string> = {
  0: 'ລັບສຸດຍອດ (Top secret)',
  1: 'ຂັ້ນບໍລິຫານ (Management)',
  2: 'ຂັ້ນພະແນກ (Department)',
  3: 'ຂັ້ນໜ່ວຍງານ (Section)',
  4: 'ທົ່ວໄປ (General)',
};

export const CURRENCIES = ['LAK', 'USD', 'THB'] as const;
