import { OperationType, PermissionEntity } from '@lark-base-open/js-sdk';
import {
  FieldDisplayConfig,
  FourTablePluginConfig,
  LevelConfig,
  LevelPermission,
  SimpleFieldMeta,
  SimpleRecord,
  SimpleTableMeta,
  UserOption,
} from '../types/plugin';

/** Feishu Bitable FieldType numeric constants */
export const FT = {
  Text: 1,
  Number: 2,
  SingleSelect: 3,
  MultiSelect: 4,
  DateTime: 5,
  Checkbox: 7,
  User: 11,
  Phone: 13,
  Url: 15,
  Attachment: 17,
  SingleLink: 18,
  Lookup: 19,
  Formula: 20,
  DuplexLink: 21,
  Location: 22,
  GroupChat: 23,
  CreatedTime: 1001,
  ModifiedTime: 1002,
  CreatedUser: 1003,
  ModifiedUser: 1004,
  AutoNumber: 1005,
} as const;

export const EDITABLE_FIELD_TYPES = new Set<number>([
  FT.Text,
  FT.Number,
  FT.SingleSelect,
  FT.MultiSelect,
  FT.DateTime,
  FT.Checkbox,
  FT.User,
  FT.Phone,
  FT.Url,
]);

export const READONLY_FIELD_TYPES = new Set<number>([
  FT.Lookup,
  FT.Formula,
  FT.CreatedTime,
  FT.ModifiedTime,
  FT.CreatedUser,
  FT.ModifiedUser,
  FT.AutoNumber,
  FT.Attachment,
]);

export function withTimeout<T>(promise: Promise<T>, ms: number, label = 'TIMEOUT'): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error(label)), ms);
    promise.then(
      (v) => {
        window.clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        window.clearTimeout(timer);
        reject(e);
      }
    );
  });
}

export function isLinkField(field?: SimpleFieldMeta): boolean {
  if (!field) return false;
  return field.type === FT.SingleLink || field.type === FT.DuplexLink;
}

export function getLinkTargetTableId(field?: SimpleFieldMeta): string | undefined {
  return field?.property?.tableId || field?.property?.table_id;
}

export function isWritableField(field?: SimpleFieldMeta): boolean {
  if (!field) return false;
  return EDITABLE_FIELD_TYPES.has(field.type);
}

/** Extract linked record IDs from any SingleLink / DuplexLink cell value */
export function extractLinkedRecordIds(cellValue: unknown): string[] {
  if (!cellValue) return [];
  if (Array.isArray(cellValue)) {
    const ids: string[] = [];
    for (const item of cellValue) {
      if (typeof item === 'string') {
        ids.push(item);
      } else if (item && typeof item === 'object') {
        const obj = item as Record<string, unknown>;
        if (typeof obj.record_id === 'string') ids.push(obj.record_id);
        else if (typeof obj.recordId === 'string') ids.push(obj.recordId);
        else if (Array.isArray(obj.record_ids)) {
          ids.push(...obj.record_ids.filter((x): x is string => typeof x === 'string'));
        } else if (Array.isArray(obj.recordIds)) {
          ids.push(...obj.recordIds.filter((x): x is string => typeof x === 'string'));
        }
      }
    }
    return ids;
  }
  if (typeof cellValue === 'object') {
    const obj = cellValue as Record<string, unknown>;
    if (Array.isArray(obj.record_ids)) {
      return obj.record_ids.filter((x): x is string => typeof x === 'string');
    }
    if (Array.isArray(obj.recordIds)) {
      return obj.recordIds.filter((x): x is string => typeof x === 'string');
    }
    if (typeof obj.record_id === 'string') return [obj.record_id];
    if (typeof obj.recordId === 'string') return [obj.recordId];
  }
  return [];
}

/** Format timestamp to compact YY/M/D */
export function formatShortDate(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '';
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  const yy = String(d.getFullYear()).slice(-2);
  const m = d.getMonth() + 1;
  const day = d.getDate();
  return `${yy}/${m}/${day}`;
}

export function formatIsoDateInput(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateToMs(dateStr: string): number | null {
  const s = dateStr.trim();
  if (!s) return null;
  const m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) {
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
  }
  const ts = Date.parse(s);
  return Number.isNaN(ts) ? null : ts;
}

/** Convert any Feishu Bitable cell value to human-readable string */
export function formatCellValue(cellValue: unknown, field?: SimpleFieldMeta): string {
  if (cellValue === null || cellValue === undefined || cellValue === '') return '';

  if (typeof cellValue === 'boolean') {
    return cellValue ? '是' : '否';
  }

  if (typeof cellValue === 'number') {
    if (
      field &&
      (field.type === FT.DateTime ||
        field.type === FT.CreatedTime ||
        field.type === FT.ModifiedTime)
    ) {
      return formatShortDate(cellValue);
    }
    return String(cellValue);
  }

  if (typeof cellValue === 'string') {
    return cellValue;
  }

  if (Array.isArray(cellValue)) {
    if (cellValue.length === 0) return '';
    if (field?.type === FT.Attachment) {
      return `附件 ${cellValue.length}`;
    }
    const parts = cellValue
      .map((item) => formatCellValue(item, field))
      .filter((s) => s.length > 0);
    return parts.join('、');
  }

  if (typeof cellValue === 'object') {
    const obj = cellValue as Record<string, unknown>;
    if ('value' in obj && obj.value !== undefined) {
      return formatCellValue(obj.value, field);
    }
    if (typeof obj.text === 'string') return obj.text;
    if (typeof obj.name === 'string') return obj.name;
    if (typeof obj.full_address === 'string') return obj.full_address;
    if (typeof obj.link === 'string') return obj.link;
    if (Array.isArray(obj.text_arr)) {
      return obj.text_arr.filter((x): x is string => typeof x === 'string').join('、');
    }
  }

  return '';
}

/** Resolve field display label (uses custom alias if provided, otherwise original field name) */
export function getFieldLabel(
  fieldCfg: FieldDisplayConfig,
  fieldsMap: Map<string, SimpleFieldMeta>
): string {
  const trimmed = fieldCfg.alias.trim();
  if (trimmed) return trimmed;
  return fieldsMap.get(fieldCfg.fieldId)?.name || fieldCfg.fieldId;
}

/**
 * Fetch ALL records from a Feishu table using official paginated getRecordsByPage API.
 * Avoids the deprecated getRecords() 200-row hard cap.
 */
export async function fetchAllTableRecords(table: any): Promise<SimpleRecord[]> {
  const results: SimpleRecord[] = [];
  const seenIds = new Set<string>();
  const usePagedApi = typeof table.getRecordsByPage === 'function';
  let pageToken: any = undefined;
  let guard = 0;

  while (guard < 250) {
    guard += 1;
    const params: Record<string, any> = { pageSize: 200 };
    if (pageToken !== undefined && pageToken !== null && pageToken !== '') {
      params.pageToken = pageToken;
    }
    const res: any = usePagedApi
      ? await table.getRecordsByPage(params)
      : await table.getRecords(params);

    const list = res?.records || [];
    let addedInPage = 0;
    for (const r of list) {
      if (r?.recordId && !seenIds.has(r.recordId)) {
        seenIds.add(r.recordId);
        results.push({
          recordId: r.recordId,
          fields: (r.fields || {}) as Record<string, unknown>,
        });
        addedInPage += 1;
      }
    }

    const nextToken = res?.pageToken;
    const hasNextToken = nextToken !== undefined && nextToken !== null && nextToken !== '';
    if (!res?.hasMore || !hasNextToken || nextToken === pageToken || addedInPage === 0) {
      break;
    }
    pageToken = nextToken;
  }

  return results;
}

/** Check Feishu Bitable permissions for a table (Visible, Addable, Editable) */
export async function checkTablePermissions(
  baseInst: any,
  tableId: string
): Promise<LevelPermission> {
  const perm: LevelPermission = { readable: true, canAdd: true, canEdit: true };
  if (!tableId || !baseInst || typeof baseInst.getPermission !== 'function') {
    return perm;
  }
  try {
    const [vis, addable, editable] = await Promise.allSettled([
      withTimeout(
        baseInst.getPermission({
          entity: PermissionEntity.Table,
          param: { tableId },
          type: OperationType.Visible,
        }),
        3000
      ),
      withTimeout(
        baseInst.getPermission({
          entity: PermissionEntity.Record,
          param: { tableId },
          type: OperationType.Addable,
        }),
        3000
      ),
      withTimeout(
        baseInst.getPermission({
          entity: PermissionEntity.Record,
          param: { tableId },
          type: OperationType.Editable,
        }),
        3000
      ),
    ]);
    if (vis.status === 'fulfilled' && vis.value === false) {
      perm.readable = false;
      perm.canAdd = false;
      perm.canEdit = false;
      perm.error = '当前账号无该数据表查看权限，请在飞书应用权限中开启';
    }
    if (addable.status === 'fulfilled' && addable.value === false) {
      perm.canAdd = false;
    }
    if (editable.status === 'fulfilled' && editable.value === false) {
      perm.canEdit = false;
    }
  } catch {
    // ignore if host does not support getPermission
  }
  return perm;
}

/**
 * Load table metadata safely in both Config mode and View mode.
 * In View mode, NEVER calls getTableMetaList() (which throws "this api is only supported in config mode").
 */
export async function loadTablesSafely(
  baseInst: any,
  savedTableIds: string[],
  isConfigMode: boolean
): Promise<SimpleTableMeta[]> {
  const out: SimpleTableMeta[] = [];

  if (isConfigMode || savedTableIds.length === 0) {
    const metaList = await withTimeout<any[]>(baseInst.getTableMetaList(), 10000, 'TABLE_META_TIMEOUT');
    for (const tm of metaList) {
      try {
        const tbl = await baseInst.getTableById(tm.id);
        const fieldMetas = await tbl.getFieldMetaList();
        out.push({
          id: tm.id,
          name: tm.name,
          fields: fieldMetas.map((f: any) => ({
            id: f.id,
            name: f.name,
            type: f.type,
            isPrimary: Boolean(f.isPrimary),
            property: f.property,
          })),
        });
      } catch {
        // skip unreadable table
      }
    }
    return out;
  }

  // View mode: load ONLY the configured table IDs directly
  const uniqueIds = Array.from(new Set(savedTableIds.filter(Boolean)));
  await Promise.all(
    uniqueIds.map(async (tid) => {
      try {
        const tbl = await withTimeout<any>(baseInst.getTableById(tid), 10000, 'GET_TABLE_TIMEOUT');
        const [name, fieldMetas] = await Promise.all([
          tbl.getName().catch(() => tid),
          withTimeout<any[]>(tbl.getFieldMetaList(), 10000, 'GET_FIELDS_TIMEOUT'),
        ]);
        out.push({
          id: tid,
          name: String(name || tid),
          fields: fieldMetas.map((f: any) => ({
            id: f.id,
            name: f.name,
            type: f.type,
            isPrimary: Boolean(f.isPrimary),
            property: f.property,
          })),
        });
      } catch {
        // unreadable table handled by permission check
      }
    })
  );
  return out;
}

/** Parse saved customConfig (supports v2 flat serialized format and legacy nested format) */
export function parseSavedCustomConfig(rawCustom: any): FourTablePluginConfig | null {
  if (!rawCustom || typeof rawCustom !== 'object') return null;
  if (typeof rawCustom.cfg === 'string') {
    try {
      const parsed = JSON.parse(rawCustom.cfg);
      if (parsed?.levels?.length === 4) {
        return {
          ...parsed,
          baseToken: parsed.baseToken || rawCustom.baseToken || '',
        };
      }
    } catch {
      // ignore malformed
    }
  }
  if (Array.isArray(rawCustom.levels) && rawCustom.levels.length === 4) {
    return rawCustom as FourTablePluginConfig;
  }
  return null;
}

/** Save config to Feishu App Mode dashboard using flat customConfig + valid dataConditions */
export async function saveFourTableDashboardConfig(
  dash: any,
  config: FourTablePluginConfig,
  tables: SimpleTableMeta[]
): Promise<{ ok: boolean; error?: string; method?: string }> {
  if (!dash || typeof dash.saveConfig !== 'function') {
    return { ok: true, method: 'local-only' };
  }

  const primaryTableId = config.levels[1].tableId || config.levels[0].tableId || '';
  const primaryTable = tables.find((t) => t.id === primaryTableId);
  const safeGroupField =
    primaryTable?.fields.find(
      (f) =>
        f.id === config.levels[1].titleFieldId &&
        (f.type === FT.Text || f.type === FT.SingleSelect || f.type === FT.Number)
    ) ||
    primaryTable?.fields.find(
      (f) => f.type === FT.Text || f.type === FT.SingleSelect || f.type === FT.Number
    ) ||
    primaryTable?.fields[0];

  const flatCustomConfig: Record<string, string> = {
    v: '2',
    baseToken: config.baseToken || '',
    l1: config.levels[0].tableId || '',
    l2: config.levels[1].tableId || '',
    l3: config.levels[2].tableId || '',
    l4: config.levels[3].tableId || '',
    cfg: JSON.stringify({ ...config, configVersion: 2 }),
  };

  const primaryCondition: Record<string, any> = {
    tableId: primaryTableId,
    ...(config.baseToken ? { baseToken: config.baseToken } : {}),
    ...(safeGroupField?.id ? { groups: [{ fieldId: safeGroupField.id }] } : {}),
  };

  const payloads = [
    {
      name: 'cond',
      payload: {
        customConfig: flatCustomConfig,
        dataConditions: primaryTableId ? [primaryCondition] : [],
      },
    },
    {
      name: 'empty',
      payload: {
        customConfig: flatCustomConfig,
        dataConditions: [],
      },
    },
  ];

  const errors: string[] = [];
  for (const item of payloads) {
    try {
      const res = await withTimeout(dash.saveConfig(item.payload), 6000, 'SAVE_TIMEOUT');
      if (res === false) {
        errors.push(`${item.name}=false`);
        continue;
      }
      return { ok: true, method: item.name };
    } catch (err: any) {
      errors.push(`${item.name}:${err?.message || String(err)}`);
    }
  }

  return { ok: false, error: errors.join(' | ') || '保存未返回成功状态' };
}

/**
 * Dual-mode parent-child record matching:
 * - Mode A (Link field): matches via child->parent link IDs, parent->child forward link IDs, or primary-column text fallback.
 * - Mode B (Free field): matches normalized equal values between child[parentLinkFieldId] and parent[parentMatchFieldId || parentPrimary].
 */
export function matchChildrenByParent(
  parentRec: SimpleRecord,
  childRecords: SimpleRecord[],
  parentTable: SimpleTableMeta | undefined,
  childTable: SimpleTableMeta | undefined,
  childLevelCfg: LevelConfig
): SimpleRecord[] {
  const linkFid = childLevelCfg.parentLinkFieldId;
  if (!linkFid) return [];

  const childField = childTable?.fields.find((f) => f.id === linkFid);
  const parentPrimary = parentTable?.fields.find((f) => f.isPrimary) || parentTable?.fields[0];

  if (isLinkField(childField)) {
    // Also detect reverse/forward link field on parent table pointing to child table
    const forwardLinkField = parentTable?.fields.find(
      (f) => isLinkField(f) && getLinkTargetTableId(f) === childTable?.id
    );
    const parentForwardChildIds = new Set<string>(
      forwardLinkField ? extractLinkedRecordIds(parentRec.fields[forwardLinkField.id]) : []
    );
    const parentPrimaryText = parentPrimary
      ? formatCellValue(parentRec.fields[parentPrimary.id], parentPrimary).trim().toLowerCase()
      : '';

    return childRecords.filter((child) => {
      if (parentForwardChildIds.has(child.recordId)) return true;
      const pids = extractLinkedRecordIds(child.fields[linkFid]);
      if (pids.includes(parentRec.recordId)) return true;
      if (parentPrimaryText) {
        const childLinkText = formatCellValue(child.fields[linkFid], childField)
          .trim()
          .toLowerCase();
        if (
          childLinkText &&
          (childLinkText === parentPrimaryText ||
            childLinkText.split(/[、,，]/).some((p) => p.trim() === parentPrimaryText))
        ) {
          return true;
        }
      }
      return false;
    });
  }

  // Mode B: Free field equality matching
  const parentMatchFid = childLevelCfg.parentMatchFieldId || parentPrimary?.id || '';
  if (!parentMatchFid) return [];
  const parentMatchField = parentTable?.fields.find((f) => f.id === parentMatchFid);
  const parentVal = formatCellValue(parentRec.fields[parentMatchFid], parentMatchField)
    .trim()
    .toLowerCase();
  if (!parentVal) return [];

  return childRecords.filter((child) => {
    const childVal = formatCellValue(child.fields[linkFid], childField).trim().toLowerCase();
    return Boolean(childVal) && childVal === parentVal;
  });
}

/** Build Feishu SDK compatible fields payload for addRecord / setRecord */
export function buildFeishuFieldsPayload(
  table: SimpleTableMeta,
  valuesByFieldId: Record<string, any>,
  allowedFieldIds?: Set<string>,
  forUpdate = false
): Record<string, any> {
  const fieldMap = new Map(table.fields.map((f) => [f.id, f]));
  const out: Record<string, any> = {};

  for (const [fieldId, rawVal] of Object.entries(valuesByFieldId)) {
    if (allowedFieldIds && !allowedFieldIds.has(fieldId)) continue;
    const field = fieldMap.get(fieldId);
    if (!field || !EDITABLE_FIELD_TYPES.has(field.type)) continue;

    if (field.type === FT.Checkbox) {
      out[fieldId] = Boolean(rawVal);
    } else if (field.type === FT.Number) {
      if (rawVal === '' || rawVal === null || rawVal === undefined) {
        if (forUpdate) out[fieldId] = null;
      } else {
        const n = Number(rawVal);
        if (!Number.isNaN(n)) out[fieldId] = n;
      }
    } else if (field.type === FT.DateTime) {
      const ms = rawVal ? parseDateToMs(String(rawVal)) : null;
      if (ms !== null) out[fieldId] = ms;
      else if (forUpdate) out[fieldId] = null;
    } else if (field.type === FT.SingleSelect) {
      const opt = (field.property?.options || []).find(
        (o) => o.id === rawVal || o.name === rawVal
      );
      if (opt) out[fieldId] = { id: opt.id, text: opt.name };
      else if (forUpdate) out[fieldId] = null;
    } else if (field.type === FT.MultiSelect) {
      const arr = Array.isArray(rawVal) ? rawVal : [];
      const opts = arr
        .map((id) =>
          (field.property?.options || []).find((o) => o.id === id || o.name === id)
        )
        .filter((x): x is NonNullable<typeof x> => Boolean(x));
      if (opts.length > 0) out[fieldId] = opts.map((o) => ({ id: o.id, text: o.name }));
      else if (forUpdate) out[fieldId] = null;
    } else if (field.type === FT.User) {
      if (rawVal?.id) out[fieldId] = [{ id: rawVal.id, name: rawVal.name }];
      else if (forUpdate) out[fieldId] = null;
    } else {
      const str = String(rawVal ?? '').trim();
      if (str) out[fieldId] = [{ type: 'text', text: str }];
      else if (forUpdate) out[fieldId] = null;
    }
  }
  return out;
}

/** Extract user options discovered from existing records across tables */
export function collectUsersFromRecords(
  recordsList: SimpleRecord[][],
  tables: SimpleTableMeta[]
): UserOption[] {
  const map = new Map<string, UserOption>();
  const userFieldIds = new Set<string>();
  for (const t of tables) {
    for (const f of t.fields) {
      if (f.type === FT.User || f.type === FT.CreatedUser || f.type === FT.ModifiedUser) {
        userFieldIds.add(f.id);
      }
    }
  }
  for (const records of recordsList) {
    for (const rec of records) {
      for (const [fid, val] of Object.entries(rec.fields)) {
        if (!userFieldIds.has(fid) || !val) continue;
        const arr = Array.isArray(val) ? val : [val];
        for (const item of arr) {
          if (item && typeof item === 'object') {
            const u = item as Record<string, unknown>;
            const id = String(u.id || u.open_id || '');
            const name = String(u.name || u.en_name || '');
            if (id && name && !map.has(id)) {
              map.set(id, {
                id,
                name,
                enName: typeof u.en_name === 'string' ? u.en_name : undefined,
              });
            }
          }
        }
      }
    }
  }
  return Array.from(map.values());
}

/** Default short aliases for common field names */
const SMART_FIELD_ALIAS: Record<string, string> = {
  经销商名称: '经销商',
  交付楼栋户数: '户数',
  资源关联情况: '群数量',
  进群时间: '进群',
  排期时间: '排期',
  引流人数: '引流数',
  进群人员: '进群人',
  执行日期: '日期',
  执行效果: '效果',
  合作备注: '备注',
};

function buildDefaultDisplayFields(
  table: SimpleTableMeta,
  preferredNames: string[],
  maxDefaultVisible: number
): FieldDisplayConfig[] {
  const visibleIds = new Set<string>();
  const orderedFields: SimpleFieldMeta[] = [];

  for (const pname of preferredNames) {
    const found = table.fields.find((f) => f.name === pname);
    if (found && !orderedFields.some((x) => x.id === found.id)) {
      orderedFields.push(found);
      visibleIds.add(found.id);
    }
  }

  for (const f of table.fields) {
    if (!orderedFields.some((x) => x.id === f.id)) {
      orderedFields.push(f);
    }
  }

  if (visibleIds.size === 0) {
    let count = 0;
    for (const f of orderedFields) {
      if (!isLinkField(f) && count < maxDefaultVisible) {
        visibleIds.add(f.id);
        count += 1;
      }
    }
  }

  return orderedFields.map((f) => ({
    fieldId: f.id,
    alias: SMART_FIELD_ALIAS[f.name] || '',
    visible: visibleIds.has(f.id),
  }));
}

/** Automatically detect a 4-level linked table hierarchy from any Bitable */
export function detectFourTableConfig(
  baseToken: string,
  tables: SimpleTableMeta[]
): FourTablePluginConfig {
  const findByName = (keywords: string[]) =>
    tables.find((t) => keywords.some((k) => t.name.includes(k)));

  let t1 = findByName(['合作商场', '商场', '客户', '经销商']);
  let t2 = findByName(['项目', '楼盘', '订单']);
  let t3 = findByName(['资源', '群资源', '明细']);
  let t4 = findByName(['执行动作', '执行', '跟进', '动作', '记录']);

  const findLinkBetween = (child?: SimpleTableMeta, parent?: SimpleTableMeta): string => {
    if (!child || !parent) return '';
    const link = child.fields.find(
      (f) => isLinkField(f) && getLinkTargetTableId(f) === parent.id
    );
    return link?.id || '';
  };

  const usedIds = new Set<string>();
  const pickFallback = (current?: SimpleTableMeta): SimpleTableMeta | undefined => {
    if (current && !usedIds.has(current.id)) {
      usedIds.add(current.id);
      return current;
    }
    const next = tables.find((t) => !usedIds.has(t.id));
    if (next) usedIds.add(next.id);
    return next || tables[0];
  };

  t1 = pickFallback(t1);
  t2 = pickFallback(t2);
  t3 = pickFallback(t3);
  t4 = pickFallback(t4);

  const pickField = (
    table: SimpleTableMeta | undefined,
    names: string[],
    fallbackTypes?: number[]
  ) => {
    if (!table) return '';
    for (const n of names) {
      const f = table.fields.find((x) => x.name === n || x.name.includes(n));
      if (f) return f.id;
    }
    if (fallbackTypes) {
      const f = table.fields.find((x) => fallbackTypes.includes(x.type));
      if (f) return f.id;
    }
    return table.fields[0]?.id || '';
  };

  const makeLevel = (
    table: SimpleTableMeta | undefined,
    tableAlias: string,
    parentTable: SimpleTableMeta | undefined,
    titleNames: string[],
    groupNames: string[],
    statusNames: string[],
    preferredDisplayNames: string[],
    maxVisible: number,
    cardGridColumns: 2 | 3 | 4
  ): LevelConfig => {
    if (!table) {
      return {
        tableId: '',
        tableAlias,
        parentLinkFieldId: '',
        parentMatchFieldId: '',
        titleFieldId: '',
        groupOrFilterFieldId: '',
        statusFieldId: '',
        checkboxFieldId: '',
        displayFields: [],
        enableAdd: true,
        addButtonText: `新增${tableAlias}`,
        enableEdit: true,
        editableFieldIds: [],
        cardGridColumns,
      };
    }
    const editableIds = table.fields.filter(isWritableField).slice(0, 8).map((f) => f.id);
    const checkboxField = table.fields.find((f) => f.type === FT.Checkbox);
    const selfParentField =
      table.fields.find(
        (f) => isLinkField(f) && getLinkTargetTableId(f) === table.id && /父|上级|母/.test(f.name)
      ) ||
      table.fields.find((f) => isLinkField(f) && getLinkTargetTableId(f) === table.id);
    return {
      tableId: table.id,
      tableAlias,
      parentLinkFieldId: findLinkBetween(table, parentTable),
      selfParentFieldId: selfParentField?.id || '',
      parentMatchFieldId: parentTable?.fields.find((f) => f.isPrimary)?.id || parentTable?.fields[0]?.id || '',
      titleFieldId: pickField(table, titleNames, [FT.Text, FT.Lookup, FT.AutoNumber]),
      groupOrFilterFieldId: pickField(table, groupNames, [FT.SingleSelect]),
      statusFieldId: pickField(table, statusNames, [FT.SingleSelect, FT.Formula, FT.Checkbox]),
      checkboxFieldId: checkboxField?.id || '',
      displayFields: buildDefaultDisplayFields(table, preferredDisplayNames, maxVisible),
      enableAdd: true,
      addButtonText: `新增${tableAlias}`,
      enableEdit: true,
      editableFieldIds: editableIds,
      cardGridColumns,
    };
  };

  return {
    configVersion: 2,
    baseToken,
    l1Width: 230,
    rightPanelWidth: 390,
    l3HeightPercent: 52,
    l2ColumnWidths: {},
    levels: [
      makeLevel(
        t1,
        t1?.name.includes('商场') ? '商场' : t1?.name || '一级表',
        undefined,
        ['经销商名称', '外部合作名称', '商场名称', '名称'],
        ['优先级', '商场状态', '事业部'],
        ['优先级', '商场状态'],
        ['经销商名称', '优先级', '商场状态', '市区'],
        3,
        2
      ),
      makeLevel(
        t2,
        t2?.name === '项目' ? '项目看板' : t2?.name || '二级表',
        t1,
        ['楼盘名称', '项目名称', '名称'],
        ['资源情况', '重要程度', '项目状态'],
        ['重要程度', '资源情况'],
        ['楼盘名称', '重要程度', '资源情况', '资源关联情况', '交付楼栋户数', '创建时间'],
        6,
        3
      ),
      makeLevel(
        t3,
        t3?.name === '资源' ? '群资源' : t3?.name || '三级表',
        t2,
        ['进群人员', '人员', '资源编号'],
        ['资源状态'],
        ['资源状态', '是否进群'],
        ['进群时间', '群人数', '排期时间', '引流人数', '备注'],
        5,
        4
      ),
      makeLevel(
        t4,
        t4?.name || '执行动作',
        t3,
        ['执行动作', '动作编号'],
        ['执行动作'],
        ['执行动作'],
        ['执行动作', '引流人数', '执行日期', '执行人', '执行效果'],
        5,
        3
      ),
    ],
  };
}

/** Sync saved LevelConfig displayFields with latest table fields (preserves aliases & order) */
export function reconcileDisplayFields(
  saved: FieldDisplayConfig[],
  tableFields: SimpleFieldMeta[]
): FieldDisplayConfig[] {
  const validIds = new Set(tableFields.map((f) => f.id));
  const result: FieldDisplayConfig[] = [];
  const seen = new Set<string>();

  for (const item of saved) {
    if (validIds.has(item.fieldId) && !seen.has(item.fieldId)) {
      result.push(item);
      seen.add(item.fieldId);
    }
  }

  for (const f of tableFields) {
    if (!seen.has(f.id)) {
      result.push({
        fieldId: f.id,
        alias: SMART_FIELD_ALIAS[f.name] || '',
        visible: false,
      });
    }
  }
  return result;
}

const SEMI_TAG_COLORS = [
  'blue',
  'cyan',
  'green',
  'amber',
  'orange',
  'violet',
  'indigo',
  'teal',
] as const;

export function pickSemiTagColor(val: string) {
  if (!val) return 'grey' as const;
  if (/A|悬赏|紧急|取消|无资源/.test(val)) return 'red' as const;
  if (/B|加急|待开|待复引|重点/.test(val)) return 'orange' as const;
  if (/有资源|完成|运营|已进群|引流|正常|稳定/.test(val)) return 'green' as const;
  let hash = 0;
  for (let i = 0; i < val.length; i += 1) {
    hash = (hash * 31 + val.charCodeAt(i)) % SEMI_TAG_COLORS.length;
  }
  return SEMI_TAG_COLORS[Math.abs(hash) % SEMI_TAG_COLORS.length];
}


export interface SelfHierarchyNode {
  root: SimpleRecord;
  children: SimpleRecord[];
  /** 包含自身及所有子孙记录的扁平列表（用于聚合下级表数据） */
  allRecords: SimpleRecord[];
  /** 是否为同值聚合分组（非自关联字段） */
  isValueGroup: boolean;
}

export interface SelfHierarchyResult {
  nodes: SelfHierarchyNode[];
  childIdSet: Set<string>;
  parentIdByChild: Map<string, string>;
  /** 给定记录 ID，返回其全部子孙 ID（不含自身） */
  descendantsMap: Map<string, Set<string>>;
}

/**
 * 构建单表内部的父子记录层级结构：
 * 1) 若 selfParentFieldId 是指向本表的关联字段（如飞书原生「父记录」），按 recordId 构建父子关系；
 * 2) 否则按该字段同值聚合（如「组织编码」相同则归为同一父节点下展开）。
 */
export function buildSelfHierarchy(
  records: SimpleRecord[],
  table: SimpleTableMeta | undefined,
  selfParentFieldId?: string
): SelfHierarchyResult {
  const childIdSet = new Set<string>();
  const parentIdByChild = new Map<string, string>();
  const descendantsMap = new Map<string, Set<string>>();

  if (!selfParentFieldId || !table || records.length === 0) {
    return {
      nodes: records.map((r) => ({
        root: r,
        children: [],
        allRecords: [r],
        isValueGroup: false,
      })),
      childIdSet,
      parentIdByChild,
      descendantsMap,
    };
  }

  const field = table.fields.find((f) => f.id === selfParentFieldId);
  if (!field) {
    return {
      nodes: records.map((r) => ({
        root: r,
        children: [],
        allRecords: [r],
        isValueGroup: false,
      })),
      childIdSet,
      parentIdByChild,
      descendantsMap,
    };
  }

  const recById = new Map<string, SimpleRecord>();
  for (const r of records) recById.set(r.recordId, r);

  // 模式 A：自关联字段（如飞书原生「父记录」）
  if (isLinkField(field)) {
    const childrenByParent = new Map<string, SimpleRecord[]>();
    for (const r of records) {
      const linkedIds = extractLinkedRecordIds(r.fields?.[selfParentFieldId]);
      const validParentId = linkedIds.find((pid) => pid !== r.recordId && recById.has(pid));
      if (validParentId) {
        parentIdByChild.set(r.recordId, validParentId);
        childIdSet.add(r.recordId);
        if (!childrenByParent.has(validParentId)) childrenByParent.set(validParentId, []);
        childrenByParent.get(validParentId)!.push(r);
      }
    }

    // 递归收集子孙（带防环保护）
    const collectDescendants = (rootId: string): SimpleRecord[] => {
      const out: SimpleRecord[] = [];
      const visited = new Set<string>([rootId]);
      const queue = [...(childrenByParent.get(rootId) || [])];
      while (queue.length > 0) {
        const cur = queue.shift()!;
        if (visited.has(cur.recordId)) continue;
        visited.add(cur.recordId);
        out.push(cur);
        const sub = childrenByParent.get(cur.recordId);
        if (sub) queue.push(...sub);
      }
      descendantsMap.set(rootId, new Set(out.map((x) => x.recordId)));
      return out;
    };

    // 先为所有记录计算 descendantsMap（用于拖拽防环检查）
    for (const r of records) {
      if (!descendantsMap.has(r.recordId)) {
        collectDescendants(r.recordId);
      }
    }

    const roots = records.filter((r) => !childIdSet.has(r.recordId));
    // 如果存在纯环导致没有 root，兜底全部作为 root
    const effectiveRoots = roots.length > 0 ? roots : records;
    const nodes: SelfHierarchyNode[] = effectiveRoots.map((root) => {
      const desc = collectDescendants(root.recordId);
      return {
        root,
        children: desc,
        allRecords: [root, ...desc],
        isValueGroup: false,
      };
    });

    return { nodes, childIdSet, parentIdByChild, descendantsMap };
  }

  // 模式 B：非关联字段同值聚合（如组织编码 / 经销商编码）
  const groupOrder: string[] = [];
  const groups = new Map<string, SimpleRecord[]>();
  const singletons: SimpleRecord[] = [];

  for (const r of records) {
    const key = formatCellValue(r.fields?.[selfParentFieldId], field).trim();
    if (!key) {
      singletons.push(r);
      continue;
    }
    if (!groups.has(key)) {
      groups.set(key, []);
      groupOrder.push(key);
    }
    groups.get(key)!.push(r);
  }

  const nodes: SelfHierarchyNode[] = [];
  for (const key of groupOrder) {
    const items = groups.get(key)!;
    const [head, ...rest] = items;
    for (const c of rest) {
      childIdSet.add(c.recordId);
      parentIdByChild.set(c.recordId, head.recordId);
    }
    descendantsMap.set(head.recordId, new Set(rest.map((x) => x.recordId)));
    nodes.push({
      root: head,
      children: rest,
      allRecords: items,
      isValueGroup: rest.length > 0,
    });
  }
  for (const s of singletons) {
    nodes.push({
      root: s,
      children: [],
      allRecords: [s],
      isValueGroup: false,
    });
  }

  return { nodes, childIdSet, parentIdByChild, descendantsMap };
}
