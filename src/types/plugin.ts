export interface BaseOption {
  token: string;
  name: string;
}

export interface SelectOptionMeta {
  id: string;
  name: string;
  color?: number;
}

export interface SimpleFieldMeta {
  id: string;
  name: string;
  type: number;
  isPrimary?: boolean;
  property?: {
    tableId?: string;
    table_id?: string;
    backFieldId?: string;
    back_field_id?: string;
    multiple?: boolean;
    options?: SelectOptionMeta[];
    dateFormatter?: string;
    date_formatter?: string;
  };
}

export interface SimpleTableMeta {
  id: string;
  name: string;
  fields: SimpleFieldMeta[];
}

export interface SimpleRecord {
  recordId: string;
  fields: Record<string, unknown>;
}

export interface UserOption {
  id: string;
  name: string;
  enName?: string;
}

export interface FieldDisplayConfig {
  fieldId: string;
  /** 用户自定义显示简称，留空则显示原字段名 */
  alias: string;
  visible: boolean;
}

export interface LevelPermission {
  readable: boolean;
  canAdd: boolean;
  canEdit: boolean;
  error?: string;
}

export interface LevelConfig {
  /** 数据表 ID */
  tableId: string;
  /** 表自定义简称，如「商场」「项目看板」「群资源」「执行动作」 */
  tableAlias: string;
  /** 指向直接上级表的关联字段 ID，或自由匹配字段 ID（二级→一级、三级→二级、四级→三级；一级表留空） */
  parentLinkFieldId: string;
  /** 当采用自由字段等值匹配时，上级表对应的字段 ID（关联字段模式下自动匹配上级表首列） */
  parentMatchFieldId?: string;
  /** 主标题字段 ID */
  titleFieldId: string;
  /** 分组或筛选字段 ID（一级表用于分组；二级表用于顶部快捷筛选） */
  groupOrFilterFieldId: string;
  /** 卡片状态/徽标字段 ID（三级/四级表右上角高亮状态） */
  statusFieldId: string;
  /** 卡片快捷勾选框字段 ID（可选，直接回写表格） */
  checkboxFieldId?: string;
  /** 有序的展示字段配置（含显隐状态与自定义简称） */
  displayFields: FieldDisplayConfig[];
  /** 是否显示新增按钮 */
  enableAdd?: boolean;
  /** 新增按钮自定义文案 */
  addButtonText?: string;
  /** 是否允许二次编辑记录 */
  enableEdit?: boolean;
  /** 允许二次编辑的字段 ID 列表（未勾选为只读） */
  editableFieldIds?: string[];
  /** 三级/四级卡片每行横向展示列数 */
  cardGridColumns?: 2 | 3 | 4;
}

export interface FourTablePluginConfig {
  configVersion?: number;
  baseToken: string;
  levels: [LevelConfig, LevelConfig, LevelConfig, LevelConfig];
  /** 左侧一级表宽度（px） */
  l1Width?: number;
  /** 右侧三/四级面板宽度（px） */
  rightPanelWidth?: number;
  /** 右侧面板中三级表所占高度百分比（25~75） */
  l3HeightPercent?: number;
  /** 二级表各列自定义宽度（px） */
  l2ColumnWidths?: Record<string, number>;
}

export type LevelIndex = 0 | 1 | 2 | 3;

export const LEVEL_LABELS = [
  '一级表（最左侧导航）',
  '二级表（中间主列表）',
  '三级表（右上卡片区）',
  '四级表（右下卡片区）',
] as const;

export const DEFAULT_LEVEL_ALIASES = ['商场', '项目看板', '群资源', '执行动作'] as const;
