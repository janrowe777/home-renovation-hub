export type Role = 'family' | 'designer';

/** public：设计师也能看到；private：只有家里人能看到 */
export type Visibility = 'public' | 'private';

export type CategoryId =
  | '01-合同与费用'
  | '02-户型与复尺'
  | '03-现场与验房实拍'
  | '04-灵感参考图'
  | '05-预算与报价'
  | '06-设计方案与纪要';

export interface HouseProfile {
  name: string;
  community: string;
  unit: string;
  floor: string;
  area: string;
  layout: string;
  handover: string;
  parking: string;
  household: string;
  /** 右栏交付现状与复尺边界要点（可选） */
  deliveryHighlights?: string[];
}

export interface HousePrivate {
  price: string;
  contract: string;
  propertyFee: string;
  notes: string;
}

export interface PersonTrait {
  label: string;
  value: string;
}

export interface Person {
  id: string;
  name: string;
  role: string;
  note: string;
  traits?: PersonTrait[];
}

export type MilestoneStatus = 'done' | 'doing' | 'todo';

export interface Milestone {
  id: string;
  label: string;
  when: string;
  status: MilestoneStatus;
  note: string;
}

export type TimelinePhaseStatus = 'todo' | 'doing' | 'done' | 'verify';

export interface TimelineChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface TimelineLeadAlert {
  id: string;
  tag?: string;
  title: string;
  detail: string;
}

export interface TimelineHolidayBreak {
  label: string;
  startDate: string;
  endDate: string;
  note: string;
}

export interface TimelinePhase {
  id: string;
  order: number;
  title: string;
  anchor: 'pre-key' | 'pre-holiday' | 'post-start';
  durationDays: number;
  durationLabel: string;
  goal: string;
  focus: string;
  deliverable: string;
  status: TimelinePhaseStatus;
  rainSensitive?: boolean;
  checklist: TimelineChecklistItem[];
  note: string;
}

export interface TimelinePlan {
  keyHandoverDate: string;
  keyHandoverNote: string;
  constructionStartDate: string;
  constructionStartNote: string;
  holidayBreak: TimelineHolidayBreak;
  leadAlerts: TimelineLeadAlert[];
  phases: TimelinePhase[];
}

export interface BudgetLine {
  id: string;
  label: string;
  amount: number | null;
  note: string;
}

export interface Budget {
  target: string;
  ceiling: string;
  shareWithDesigner: boolean;
  publicNote: string;
  privateNote: string;
  lines: BudgetLine[];
}

export interface ComfortSystem {
  id: string;
  label: string;
  included: boolean;
  note: string;
}

/** 户型缩略图上的红框坐标（百分比 0–100，基于原始朝向图纸，绝不翻转） */
export interface RoomMapBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RoomPlanOption {
  id: string;
  label: string;
  tag?: string;
  summary?: string;
  points: string[];
}

export interface Room {
  id: string;
  name: string;
  where: string;
  summary: string;
  points: string[];
  /** 并列收录的多方案对比（如主方案 B2 vs 远期可逆备选方案 A1） */
  plans?: RoomPlanOption[];
  area?: string;
  /** 不希望发生的情况（避坑清单） */
  avoid?: string[];
  /** 在户型图上的红框定位坐标（百分比 0–100） */
  mapBoxes?: RoomMapBox[];
  /** 细节是否留白待当面沟通/复尺确认 */
  pending?: boolean;
  pendingNote?: string;
}

export interface CheckboxGroup {
  id: string;
  label: string;
  options: string[];
  selected: string[];
}

export interface RenovationBasics {
  propertyTypes: CheckboxGroup;
  usageTypes: CheckboxGroup;
  renovationRules: string[];
  budgetPriorities: string[];
}

export interface OccupancyStage {
  id: string;
  period: string;
  plan: string;
  beds: string;
}

export interface LivingHabit {
  id: string;
  category: string;
  items: string[];
}

export interface Swatch {
  name: string;
  hex: string;
}

export interface ReferenceCase {
  id: string;
  title: string;
  source: string;
  url: string;
  note: string;
  tags: string[];
  fileId?: string | null;
}

export interface StyleBrief {
  summary: string;
  palette: Swatch[];
  materials: string[];
  lighting: string;
  housework: string[];
  catFriendly: string[];
  chipGroups?: CheckboxGroup[];
  references?: ReferenceCase[];
}

export interface SiteNote {
  id: string;
  time: string;
  title: string;
  body: string;
  fileId: string | null;
  attention: boolean;
}

export interface Todo {
  id: string;
  title: string;
  note: string;
  done: boolean;
  visibility: Visibility;
  createdAt: string;
  updatedAt: string;
}

export type RecordKind = '验房' | '沟通' | '复尺' | '报价' | '其他';

export interface LogRecord {
  id: string;
  date: string;
  kind: RecordKind;
  title: string;
  body: string;
  visibility: Visibility;
  createdAt: string;
  updatedAt: string;
}

export interface FileEntry {
  id: string;
  category: CategoryId;
  name: string;
  note: string;
  mime: string;
  size: number;
  visibility: Visibility;
  storage: 'local' | 'gdrive';
  key: string;
  source: 'seed' | 'upload';
  createdAt: string;
  updatedAt: string;
}

/** 返回给前端时附带的可用性 */
export interface FileView extends Omit<FileEntry, 'key' | 'storage'> {
  storage: 'local' | 'gdrive';
  available: boolean;
  url: string;
}

/** 设计师看到的文件信息：不带存储位置和权限字段 */
export type PublicFileView = Omit<FileView, 'visibility' | 'storage' | 'source'>;

export interface ShareLink {
  id: string;
  token: string;
  note: string;
  active: boolean;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface DriveState {
  contextFileId: string | null;
  lastSyncAt: string | null;
  lastError: string | null;
}

export interface HubState {
  fitOutChecksAdded?: boolean;
  schema: 1;
  updatedAt: string;
  house: HouseProfile;
  housePrivate: HousePrivate;
  basics?: RenovationBasics;
  people: Person[];
  occupancy?: OccupancyStage[];
  livingHabits?: LivingHabit[];
  schedule: Milestone[];
  timeline?: TimelinePlan;
  budget: Budget;
  systems: ComfortSystem[];
  rooms: Room[];
  style: StyleBrief;
  siteNotes: SiteNote[];
  privateMemo: string;
  todos: Todo[];
  records: LogRecord[];
  files: FileEntry[];
  shares: ShareLink[];
  drive: DriveState;
}

/** 可以整段保存的部分 */
export const SECTION_KEYS = [
  'house',
  'housePrivate',
  'basics',
  'people',
  'occupancy',
  'livingHabits',
  'schedule',
  'timeline',
  'budget',
  'systems',
  'rooms',
  'style',
  'siteNotes',
  'privateMemo',
] as const;
export type SectionKey = (typeof SECTION_KEYS)[number];

export interface BriefView {
  updatedAt: string;
  house: HouseProfile;
  basics?: RenovationBasics;
  people: Person[];
  occupancy?: OccupancyStage[];
  livingHabits?: LivingHabit[];
  schedule: Milestone[];
  timeline?: TimelinePlan;
  budget: { target: string; ceiling: string; note: string } | null;
  systems: ComfortSystem[];
  rooms: Room[];
  style: StyleBrief;
  siteNotes: SiteNote[];
  todos: Pick<Todo, 'id' | 'title' | 'note' | 'done'>[];
  records: Pick<LogRecord, 'id' | 'date' | 'kind' | 'title' | 'body'>[];
  files: PublicFileView[];
}

export interface StorageInfo {
  mode: 'local' | 'gdrive';
  driveConfigured: boolean;
  maxUploadMb: number;
}

export interface DriveStatus {
  configured: boolean;
  mode: 'local' | 'gdrive';
  lastSyncAt: string | null;
  lastError: string | null;
  contextFileId: string | null;
  syncing: boolean;
}

export interface FamilyStateResponse {
  role: 'family';
  state: Omit<HubState, 'files'> & { files: FileView[] };
  storage: StorageInfo;
  publicBaseUrl: string;
}

export interface BriefResponse {
  brief: BriefView;
  text: string;
}

export interface SessionResponse {
  role: Role | null;
  viaShare: boolean;
}
