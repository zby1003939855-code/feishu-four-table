import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  bitable,
  workspace,
  dashboard,
  DashboardState,
  ThemeModeType,
} from '@lark-base-open/js-sdk';
import {
  Button,
  Checkbox,
  Empty,
  Input,
  Popconfirm,
  Popover,
  Select,
  Spin,
  Tag,
  Toast,
  Tooltip,
} from '@douyinfe/semi-ui';
import {
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconDelete,
  IconDownload,
  IconEdit,
  IconList,
  IconPlus,
  IconRefresh,
  IconSearch,
} from '@douyinfe/semi-icons';
import {
  BaseOption,
  FieldDisplayConfig,
  FourTablePluginConfig,
  LevelIndex,
  LevelPermission,
  SimpleFieldMeta,
  SimpleRecord,
  SimpleTableMeta,
  TopFilterFieldConfig,
  UserOption,
} from './types/plugin';
import {
  buildFeishuFieldsPayload,
  buildSelfHierarchy,
  SelfHierarchyNode,
  checkTablePermissions,
  collectUsersFromRecords,
  detectFourTableConfig,
  fetchAllTableRecords,
  formatCellValue,
  FT,
  getFieldLabel,
  isLinkField,
  loadTablesSafely,
  matchChildrenByParent,
  parseSavedCustomConfig,
  pickSemiTagColor,
  reconcileDisplayFields,
  saveFourTableDashboardConfig,
} from './utils/bitableHelpers';
import { DEMO_RECORDS, DEMO_TABLES } from './utils/demoData';
import { ConfigSidebar } from './components/ConfigSidebar';
import { AddRecordModal } from './components/AddRecordModal';
import { DetailModal } from './components/DetailModal';

const STORAGE_KEY = 'feishu_four_table_plugin_cfg_v3';
const PAGE_SIZE = 60;

const DEFAULT_PERMS: [LevelPermission, LevelPermission, LevelPermission, LevelPermission] = [
  { readable: true, canAdd: true, canEdit: true },
  { readable: true, canAdd: true, canEdit: true },
  { readable: true, canAdd: true, canEdit: true },
  { readable: true, canAdd: true, canEdit: true },
];

function getDefaultColWidth(field?: SimpleFieldMeta, isTitle?: boolean): number {
  if (isTitle) return 150;
  if (!field) return 108;
  if (field.type === FT.Checkbox) return 68;
  if (field.type === FT.Number) return 86;
  if (field.type === FT.SingleSelect) return 96;
  if (field.type === FT.DateTime || field.type === FT.CreatedTime) return 94;
  return 118;
}

export function App() {
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [isAppConfigMode, setIsAppConfigMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);
  const [configError, setConfigError] = useState('');

  const [bases, setBases] = useState<BaseOption[]>([]);
  const [tables, setTables] = useState<SimpleTableMeta[]>([]);
  const [config, setConfig] = useState<FourTablePluginConfig | null>(null);
  const [recordsByTable, setRecordsByTable] = useState<Record<string, SimpleRecord[]>>({});
  const [users, setUsers] = useState<UserOption[]>([]);
  const [permissions, setPermissions] =
    useState<[LevelPermission, LevelPermission, LevelPermission, LevelPermission]>(DEFAULT_PERMS);

  // 1 -> 2 -> 3 选中态（支持父子聚合模式与单条模式）
  const [selectedL1Id, setSelectedL1Id] = useState<string | null>(null);
  const [selectedL1Scope, setSelectedL1Scope] = useState<'aggregate' | 'single'>('aggregate');
  const [selectedL2Id, setSelectedL2Id] = useState<string | null>(null);
  const [selectedL2Scope, setSelectedL2Scope] = useState<'aggregate' | 'single'>('aggregate');
  const [selectedL3Id, setSelectedL3Id] = useState<string | null>(null);

  // 搜索、顶部多维筛选、二级切片、折叠状态
  const [globalSearch, setGlobalSearch] = useState('');
  const [topFilterValues, setTopFilterValues] = useState<Record<string, string>>({});
  const [l1Search, setL1Search] = useState('');
  const [activeSlicerFieldIdx, setActiveSlicerFieldIdx] = useState(0);
  const [l2SlicerVal, setL2SlicerVal] = useState<string>('');
  const [l2Page, setL2Page] = useState(1);
  const [l1Collapsed, setL1Collapsed] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [expandedL1Parents, setExpandedL1Parents] = useState<Record<string, boolean>>({});
  const [expandedL2Parents, setExpandedL2Parents] = useState<Record<string, boolean>>({});
  const [collapsedL3Cards, setCollapsedL3Cards] = useState<Record<string, boolean>>({});

  // 表2拖拽成子记录状态
  const [draggingL2Id, setDraggingL2Id] = useState<string | null>(null);
  const [dropTargetL2Id, setDropTargetL2Id] = useState<string | null>(null);

  // 可拖拽宽度
  const [l1Width, setL1Width] = useState<number>(232);
  const [rightPanelWidth, setRightPanelWidth] = useState<number>(380);
  const [l2ColumnWidths, setL2ColumnWidths] = useState<Record<string, number>>({});
  const [isResizing, setIsResizing] = useState(false);

  // 弹窗状态
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [modalState, setModalState] = useState<{
    mode: 'add' | 'edit';
    level: LevelIndex;
    record?: SimpleRecord | null;
    overrideParentL3Id?: string;
  } | null>(null);
  const [submittingRecord, setSubmittingRecord] = useState(false);

  const activeBaseRef = useRef<any>(null);
  const activeDashRef = useRef<any>(null);
  const workbenchRef = useRef<HTMLDivElement | null>(null);

  // 同步飞书浅色/深色主题
  useEffect(() => {
    const applyTheme = (mode?: ThemeModeType) => {
      if (mode === ThemeModeType.DARK) {
        document.body.setAttribute('theme-mode', 'dark');
      } else {
        document.body.removeAttribute('theme-mode');
      }
    };
    dashboard
      .getTheme()
      .then((t) => applyTheme(t?.theme))
      .catch(() => {});
    let unsub: (() => void) | undefined;
    try {
      unsub = dashboard.onThemeChange((res) => applyTheme(res?.data?.theme));
    } catch {
      // ignore outside host
    }
    return () => {
      try {
        unsub?.();
      } catch {
        // ignore
      }
    };
  }, []);

  const persistLocal = (next: FourTablePluginConfig) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  /** 加载四张表的数据与权限 */
  const loadRecordsAndPermissions = useCallback(
    async (baseInst: any, cfg: FourTablePluginConfig, tblList: SimpleTableMeta[]) => {
      const levelPerms = (await Promise.all(
        cfg.levels.map((l) => checkTablePermissions(baseInst, l.tableId))
      )) as [LevelPermission, LevelPermission, LevelPermission, LevelPermission];
      setPermissions(levelPerms);

      const readableIds = Array.from(
        new Set(
          cfg.levels
            .map((l, idx) => (l.tableId && levelPerms[idx].readable ? l.tableId : ''))
            .filter(Boolean)
        )
      );

      const nextMap: Record<string, SimpleRecord[]> = {};
      await Promise.all(
        readableIds.map(async (tid) => {
          try {
            const tbl = await baseInst.getTableById(tid);
            nextMap[tid] = await fetchAllTableRecords(tbl);
          } catch (err) {
            console.warn('Failed to fetch records for table', tid, err);
            nextMap[tid] = [];
          }
        })
      );
      setRecordsByTable(nextMap);
      setUsers(collectUsersFromRecords(Object.values(nextMap), tblList));
    },
    []
  );

  /** 初始化工作区（正确使用顶层导出的 workspace API 获取多维表格列表） */
  const initWorkspace = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const ws: any = workspace || (bitable as any).workspace;
      const topDash: any = (bitable as any).dashboard || dashboard;
      const dashState = topDash?.state;
      const inConfigMode =
        dashState === DashboardState.Create || dashState === DashboardState.Config;
      setIsAppConfigMode(inConfigMode);

      // 1. 读取已保存配置
      let savedCfg: FourTablePluginConfig | null = null;
      let dataCondBaseToken = '';
      try {
        if (topDash?.getConfig && dashState !== DashboardState.Create) {
          const rawCfg = await topDash.getConfig();
          savedCfg = parseSavedCustomConfig(rawCfg?.customConfig);
          dataCondBaseToken = rawCfg?.dataConditions?.[0]?.baseToken || '';
        }
      } catch {
        // ignore outside dashboard
      }
      if (!savedCfg) {
        try {
          const localStr = localStorage.getItem(STORAGE_KEY);
          if (localStr) {
            const parsed = JSON.parse(localStr);
            if (parsed?.levels?.length === 4) savedCfg = parsed;
          }
        } catch {
          // ignore
        }
      }

      // 2. 获取可用多维表格列表（Create/Config 模式或未知 baseToken 时）
      let baseList: BaseOption[] = [];
      let baseInst: any = null;
      let activeBaseToken = savedCfg?.baseToken || dataCondBaseToken || '';

      if (ws?.getBaseList && (inConfigMode || !activeBaseToken)) {
        try {
          const res = await ws.getBaseList({});
          const items = res?.base_list || res?.baseList || [];
          baseList = items.map((b: any) => ({
            token: b.token || b.app_token,
            name: b.name || b.token,
          }));
        } catch {
          // 常规多维表格内无 getBaseList，降级使用当前 base
        }
      }

      if (ws?.getBitable && (activeBaseToken || baseList.length > 0)) {
        if (!activeBaseToken && baseList.length > 0) {
          activeBaseToken = baseList[0].token;
        }
        try {
          const bitableInst = await ws.getBitable(activeBaseToken);
          baseInst = bitableInst?.base || bitableInst;
          activeDashRef.current = bitableInst?.dashboard || topDash;
        } catch {
          baseInst = bitable.base;
          activeDashRef.current = topDash;
        }
      } else {
        baseInst = bitable.base;
        activeDashRef.current = topDash;
      }

      activeBaseRef.current = baseInst;

      // 3. 安全加载表元数据
      const savedTableIds = savedCfg ? savedCfg.levels.map((l) => l.tableId).filter(Boolean) : [];
      const tblList = await loadTablesSafely(baseInst, savedTableIds, inConfigMode);

      if (tblList.length === 0 && !savedCfg) {
        throw new Error('NO_FEISHU_HOST');
      }

      const finalCfg: FourTablePluginConfig =
        savedCfg && savedCfg.levels.some((l) => tblList.some((t) => t.id === l.tableId))
          ? {
              ...savedCfg,
              configVersion: 3,
              baseToken: activeBaseToken,
              levels: savedCfg.levels.map((lvl) => {
                const tbl = tblList.find((t) => t.id === lvl.tableId);
                return tbl
                  ? {
                      ...lvl,
                      displayFields: reconcileDisplayFields(lvl.displayFields, tbl.fields),
                    }
                  : lvl;
              }) as FourTablePluginConfig['levels'],
            }
          : detectFourTableConfig(activeBaseToken, tblList);

      setIsDemoMode(false);
      setBases(baseList);
      setTables(tblList);
      setConfig(finalCfg);
      setL1Width(finalCfg.l1Width || 232);
      setRightPanelWidth(finalCfg.rightPanelWidth || 380);
      setL2ColumnWidths(finalCfg.l2ColumnWidths || {});

      await loadRecordsAndPermissions(baseInst, finalCfg, tblList);

      try {
        await (activeDashRef.current || dashboard).setRendered();
      } catch {
        // ignore
      }
    } catch (err: any) {
      const isHost = Boolean((window as any).lark || (bitable as any)?.dashboard?.state);
      if (isHost && err?.message !== 'NO_FEISHU_HOST') {
        setLoadError(err?.message || '读取多维表格失败，请检查数据源权限');
      } else {
        setIsDemoMode(true);
        setBases([
          { token: 'demo_base', name: '社群项目工作台（演示数据）' },
          { token: 'demo_base_2', name: '本地云店项目汇总表（演示）' },
        ]);
        setTables(DEMO_TABLES);
        const demoCfg = detectFourTableConfig('demo_base', DEMO_TABLES);
        setConfig(demoCfg);
        setL1Width(demoCfg.l1Width || 232);
        setRightPanelWidth(demoCfg.rightPanelWidth || 380);
        setRecordsByTable(DEMO_RECORDS);
        setPermissions(DEFAULT_PERMS);
        setUsers([
          { id: 'u1', name: '杨镇浩' },
          { id: 'u2', name: '陈伊倩' },
          { id: 'u3', name: '黄嘉亮' },
        ]);
      }
    } finally {
      setLoading(false);
    }
  }, [loadRecordsAndPermissions]);

  useEffect(() => {
    initWorkspace();
    const unsubs: Array<() => void> = [];
    try {
      const targetDash = activeDashRef.current || dashboard;
      if (typeof targetDash.onConfigChange === 'function') {
        unsubs.push(targetDash.onConfigChange(() => initWorkspace()));
      }
      if (activeBaseRef.current && typeof activeBaseRef.current.onPermissionChange === 'function') {
        unsubs.push(activeBaseRef.current.onPermissionChange(() => initWorkspace()));
      }
    } catch {
      // ignore
    }
    return () => {
      unsubs.forEach((fn) => {
        try {
          fn();
        } catch {
          // ignore
        }
      });
    };
  }, [initWorkspace]);

  const patchConfig = useCallback((patch: Partial<FourTablePluginConfig>) => {
    setConfig((prev) => {
      if (!prev) return prev;
      const next = { ...prev, ...patch };
      persistLocal(next);
      return next;
    });
  }, []);

  /** 切换多维表格数据源（先选多维表，再自动加载该多维表内各子表） */
  const handleChangeBase = async (nextToken: string) => {
    if (!nextToken) return;
    if (isDemoMode) {
      patchConfig({ baseToken: nextToken });
      Toast.info('演示模式下已切换数据源标识');
      return;
    }
    const ws: any = workspace || (bitable as any).workspace;
    if (!ws?.getBitable) {
      Toast.warning('当前环境不支持切换多维表格');
      return;
    }
    setLoading(true);
    try {
      const bitableInst = await ws.getBitable(nextToken);
      const baseInst = bitableInst?.base || bitableInst;
      activeBaseRef.current = baseInst;
      activeDashRef.current = bitableInst?.dashboard || dashboard;
      const tblList = await loadTablesSafely(baseInst, [], true);
      const autoCfg = detectFourTableConfig(nextToken, tblList);
      setTables(tblList);
      setConfig(autoCfg);
      persistLocal(autoCfg);
      setSelectedL1Id(null);
      setSelectedL2Id(null);
      setSelectedL3Id(null);
      setTopFilterValues({});
      setL2SlicerVal('');
      setActiveSlicerFieldIdx(0);
      setGlobalSearch('');
      setL1Search('');
      setL2Page(1);
      await loadRecordsAndPermissions(baseInst, autoCfg, tblList);
      Toast.success(`已切换多维表格，读取到 ${tblList.length} 张数据表`);
    } catch {
      Toast.error('切换多维表格失败，请检查该表访问权限');
    } finally {
      setLoading(false);
    }
  };

  const handleConfigChange = async (nextCfg: FourTablePluginConfig) => {
    const prevIds = config?.levels.map((l) => l.tableId).join(',') || '';
    const nextIds = nextCfg.levels.map((l) => l.tableId).join(',');
    setConfig(nextCfg);
    persistLocal(nextCfg);
    if (prevIds !== nextIds && !isDemoMode && activeBaseRef.current) {
      await loadRecordsAndPermissions(activeBaseRef.current, nextCfg, tables);
    }
  };

  const handleSaveConfig = async () => {
    if (!config) return;
    setSavingConfig(true);
    setConfigError('');
    try {
      persistLocal(config);
      const res = await saveFourTableDashboardConfig(
        activeDashRef.current || dashboard,
        config,
        tables
      );
      if (res.ok) {
        Toast.success('配置已保存');
      } else {
        const msg = `保存失败：${res.error || '请检查数据源权限'}`;
        setConfigError(msg);
        Toast.error(msg);
      }
    } finally {
      setSavingConfig(false);
    }
  };

  // ===== 4 级表元数据与字段映射 =====
  const tablesByLevel = useMemo((): [
    SimpleTableMeta | undefined,
    SimpleTableMeta | undefined,
    SimpleTableMeta | undefined,
    SimpleTableMeta | undefined,
  ] => {
    if (!config) return [undefined, undefined, undefined, undefined];
    return config.levels.map((l) => tables.find((t) => t.id === l.tableId)) as any;
  }, [config, tables]);

  const fieldsMapByLevel = useMemo((): [
    Map<string, SimpleFieldMeta>,
    Map<string, SimpleFieldMeta>,
    Map<string, SimpleFieldMeta>,
    Map<string, SimpleFieldMeta>,
  ] => {
    return tablesByLevel.map((tbl) => {
      const m = new Map<string, SimpleFieldMeta>();
      tbl?.fields.forEach((f) => m.set(f.id, f));
      return m;
    }) as any;
  }, [tablesByLevel]);

  const visibleFieldsByLevel = useMemo((): [
    FieldDisplayConfig[],
    FieldDisplayConfig[],
    FieldDisplayConfig[],
    FieldDisplayConfig[],
  ] => {
    if (!config) return [[], [], [], []];
    return config.levels.map((lvl, idx) => {
      const tbl = tablesByLevel[idx];
      if (!tbl) return [];
      return reconcileDisplayFields(lvl.displayFields, tbl.fields).filter((d) => d.visible);
    }) as any;
  }, [config, tablesByLevel]);

  const recordsByLevel = useMemo((): [
    SimpleRecord[],
    SimpleRecord[],
    SimpleRecord[],
    SimpleRecord[],
  ] => {
    if (!config) return [[], [], [], []];
    return config.levels.map((l) => (l.tableId ? recordsByTable[l.tableId] || [] : [])) as any;
  }, [config, recordsByTable]);

  // ===== 顶部全局筛选条字段定义 =====
  const topFilterDefs = useMemo(() => {
    if (!config) return [] as Array<{ key: string; level: 0 | 1; field: SimpleFieldMeta; options: string[] }>;
    let chosen: TopFilterFieldConfig[] = config.topFilterFields || [];
    if (chosen.length === 0) {
      // 自动推荐常用单选/人员字段（L1 + L2 共最多 6 个）
      const auto: TopFilterFieldConfig[] = [];
      for (const lvl of [0, 1] as const) {
        const tbl = tablesByLevel[lvl];
        if (!tbl) continue;
        for (const f of tbl.fields) {
          if (
            (f.type === FT.SingleSelect || f.type === FT.User) &&
            auto.length < 6 &&
            !auto.some((x) => x.level === lvl && x.fieldId === f.id)
          ) {
            auto.push({ level: lvl, fieldId: f.id });
          }
        }
      }
      chosen = auto;
    }

    return chosen
      .map((item) => {
        const field = fieldsMapByLevel[item.level].get(item.fieldId);
        if (!field) return null;
        const recs = recordsByLevel[item.level];
        const set = new Set<string>();
        for (const r of recs) {
          const val = formatCellValue(r.fields?.[field.id], field).trim();
          if (val) set.add(val);
        }
        return {
          key: `${item.level}:${field.id}`,
          level: item.level,
          field,
          options: Array.from(set).sort((a, b) => a.localeCompare(b, 'zh-CN')),
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [config, tablesByLevel, fieldsMapByLevel, recordsByLevel]);

  // ===== 二级看板切片器字段列表 =====
  const l2SlicerFields = useMemo(() => {
    if (!config) return [] as SimpleFieldMeta[];
    const l2Cfg = config.levels[1];
    const l2Map = fieldsMapByLevel[1];
    const ids =
      l2Cfg.slicerFieldIds && l2Cfg.slicerFieldIds.length > 0
        ? l2Cfg.slicerFieldIds
        : l2Cfg.groupOrFilterFieldId
          ? [l2Cfg.groupOrFilterFieldId]
          : [];
    return ids.map((id) => l2Map.get(id)).filter((f): f is SimpleFieldMeta => Boolean(f));
  }, [config, fieldsMapByLevel]);

  const activeSlicerField = l2SlicerFields[activeSlicerFieldIdx] || l2SlicerFields[0] || undefined;

  useEffect(() => {
    if (activeSlicerFieldIdx >= l2SlicerFields.length && l2SlicerFields.length > 0) {
      setActiveSlicerFieldIdx(0);
    }
  }, [activeSlicerFieldIdx, l2SlicerFields.length]);

  // ===== 预计算 1→2、2→3、3→4 子记录索引 =====
  const l2ByL1Id = useMemo(() => {
    const map = new Map<string, SimpleRecord[]>();
    if (!config) return map;
    const [l1Recs, l2Recs] = recordsByLevel;
    const l2Cfg = config.levels[1];
    for (const r1 of l1Recs) {
      map.set(
        r1.recordId,
        matchChildrenByParent(
          r1,
          l2Recs,
          tablesByLevel[0],
          tablesByLevel[1],
          l2Cfg
        )
      );
    }
    return map;
  }, [config, recordsByLevel, fieldsMapByLevel]);

  const l3ByL2Id = useMemo(() => {
    const map = new Map<string, SimpleRecord[]>();
    if (!config) return map;
    const [, l2Recs, l3Recs] = recordsByLevel;
    const l3Cfg = config.levels[2];
    for (const r2 of l2Recs) {
      map.set(
        r2.recordId,
        matchChildrenByParent(
          r2,
          l3Recs,
          tablesByLevel[1],
          tablesByLevel[2],
          l3Cfg
        )
      );
    }
    return map;
  }, [config, recordsByLevel, fieldsMapByLevel]);

  const l4ByL3Id = useMemo(() => {
    const map = new Map<string, SimpleRecord[]>();
    if (!config) return map;
    const [, , l3Recs, l4Recs] = recordsByLevel;
    const l4Cfg = config.levels[3];
    for (const r3 of l3Recs) {
      map.set(
        r3.recordId,
        matchChildrenByParent(
          r3,
          l4Recs,
          tablesByLevel[2],
          tablesByLevel[3],
          l4Cfg
        )
      );
    }
    return map;
  }, [config, recordsByLevel, fieldsMapByLevel]);

  const getL4RecordsForL3 = useCallback(
    (r3: SimpleRecord) => l4ByL3Id.get(r3.recordId) || [],
    [l4ByL3Id]
  );

  // 辅助：检查某条记录是否满足顶部筛选条（指定 level）
  const matchesTopFilters = useCallback(
    (rec: SimpleRecord, level: 0 | 1) => {
      for (const def of topFilterDefs) {
        if (def.level !== level) continue;
        const selectedVal = topFilterValues[def.key];
        if (!selectedVal) continue;
        const cellVal = formatCellValue(rec.fields?.[def.field.id], def.field).trim();
        if (cellVal !== selectedVal) return false;
      }
      return true;
    },
    [topFilterDefs, topFilterValues]
  );

  // ===== Level 1 过滤与分组 =====
  const filteredL1Records = useMemo(() => {
    if (!config) return [];
    const l1Recs = recordsByLevel[0];
    const l1Map = fieldsMapByLevel[0];
    const kw = (l1Search || '').trim().toLowerCase();
    return l1Recs.filter((r) => {
      if (!matchesTopFilters(r, 0)) return false;
      if (!kw) return true;
      return Object.entries(r.fields || {}).some(([fid, val]) =>
        formatCellValue(val, l1Map.get(fid)).toLowerCase().includes(kw)
      );
    });
  }, [config, recordsByLevel, fieldsMapByLevel, l1Search, matchesTopFilters]);

  // ===== Level 1 父子聚合层级 =====
  const l1Hierarchy = useMemo(() => {
    if (!config) return buildSelfHierarchy([], undefined, undefined);
    return buildSelfHierarchy(
      filteredL1Records,
      tablesByLevel[0],
      config.levels[0].selfParentFieldId
    );
  }, [config, filteredL1Records, tablesByLevel]);

  const l1NodeByRootId = useMemo(() => {
    const m = new Map<string, SelfHierarchyNode>();
    for (const n of l1Hierarchy.nodes) m.set(n.root.recordId, n);
    return m;
  }, [l1Hierarchy]);

  const groupedL1 = useMemo(() => {
    if (!config) return [] as Array<{ groupName: string; nodes: SelfHierarchyNode[] }>;
    const grpFid = config.levels[0].groupOrFilterFieldId;
    const grpField = fieldsMapByLevel[0].get(grpFid);
    const map = new Map<string, SelfHierarchyNode[]>();
    for (const node of l1Hierarchy.nodes) {
      const g =
        (grpFid ? formatCellValue(node.root.fields?.[grpFid], grpField).trim() : '') || '未分组';
      if (!map.has(g)) map.set(g, []);
      map.get(g)!.push(node);
    }
    return Array.from(map.entries()).map(([groupName, nodes]) => ({ groupName, nodes }));
  }, [config, l1Hierarchy, fieldsMapByLevel]);

  const selectedL1Record = useMemo(
    () => recordsByLevel[0].find((r) => r.recordId === selectedL1Id) || null,
    [recordsByLevel, selectedL1Id]
  );

  // 当前选中的一级记录集合（父子聚合模式下包含父记录 + 全部子记录）
  const activeL1Records = useMemo(() => {
    if (!selectedL1Record) return [] as SimpleRecord[];
    if (selectedL1Scope === 'aggregate') {
      const node = l1NodeByRootId.get(selectedL1Record.recordId);
      if (node) return node.allRecords;
    }
    return [selectedL1Record];
  }, [selectedL1Record, selectedL1Scope, l1NodeByRootId]);

  // ===== Level 2 过滤（先应用 L1 父子聚合归属 + 顶部筛选 + 全局搜索 -> 计算切片计数 -> 再应用切片值） =====
  const l2BasePool = useMemo(() => {
    if (!config) return [];
    const l1FilteredIds = new Set(filteredL1Records.map((r) => r.recordId));
    const hasL1TopFilter = topFilterDefs.some((d) => d.level === 0 && topFilterValues[d.key]);

    let list: SimpleRecord[];
    if (activeL1Records.length > 0) {
      const merged = new Map<string, SimpleRecord>();
      for (const r1 of activeL1Records) {
        for (const r2 of l2ByL1Id.get(r1.recordId) || []) {
          merged.set(r2.recordId, r2);
        }
      }
      list = Array.from(merged.values());
    } else if (hasL1TopFilter) {
      const merged = new Map<string, SimpleRecord>();
      for (const r1Id of l1FilteredIds) {
        for (const r2 of l2ByL1Id.get(r1Id) || []) {
          merged.set(r2.recordId, r2);
        }
      }
      list = Array.from(merged.values());
    } else {
      list = recordsByLevel[1];
    }

    const l2Map = fieldsMapByLevel[1];
    const gkw = globalSearch.trim().toLowerCase();

    return list.filter((r) => {
      if (!matchesTopFilters(r, 1)) return false;
      if (!gkw) return true;
      return Object.entries(r.fields || {}).some(([fid, val]) =>
        formatCellValue(val, l2Map.get(fid)).toLowerCase().includes(gkw)
      );
    });
  }, [
    config,
    filteredL1Records,
    topFilterDefs,
    topFilterValues,
    activeL1Records,
    l2ByL1Id,
    recordsByLevel,
    fieldsMapByLevel,
    globalSearch,
    matchesTopFilters,
  ]);

  /** 二级看板切片胶囊及实时计数 */
  const l2SlicerOptions = useMemo(() => {
    if (!activeSlicerField) return [] as Array<{ label: string; count: number }>;
    const countMap = new Map<string, number>();

    if (activeSlicerField.property?.options?.length) {
      for (const opt of activeSlicerField.property.options) {
        countMap.set(opt.name, 0);
      }
    }

    for (const r of l2BasePool) {
      const val = formatCellValue(r.fields?.[activeSlicerField.id], activeSlicerField).trim();
      if (!val) continue;
      countMap.set(val, (countMap.get(val) || 0) + 1);
    }

    return Array.from(countMap.entries())
      .filter(
        ([label, cnt]) =>
          Boolean(label) &&
          (cnt > 0 || activeSlicerField.property?.options?.some((o) => o.name === label))
      )
      .map(([label, count]) => ({ label, count }));
  }, [activeSlicerField, l2BasePool]);

  /** 应用二级切片后的最终二级列表 */
  const filteredL2Records = useMemo(() => {
    if (!l2SlicerVal || !activeSlicerField) return l2BasePool;
    return l2BasePool.filter(
      (r) =>
        formatCellValue(r.fields?.[activeSlicerField.id], activeSlicerField).trim() === l2SlicerVal
    );
  }, [l2BasePool, l2SlicerVal, activeSlicerField]);

  // ===== Level 2 父子聚合层级（支持展开子记录与拖拽成子记录） =====
  const l2Hierarchy = useMemo(() => {
    if (!config) return buildSelfHierarchy([], undefined, undefined);
    return buildSelfHierarchy(
      filteredL2Records,
      tablesByLevel[1],
      config.levels[1].selfParentFieldId
    );
  }, [config, filteredL2Records, tablesByLevel]);

  const l2NodeByRootId = useMemo(() => {
    const m = new Map<string, SelfHierarchyNode>();
    for (const n of l2Hierarchy.nodes) m.set(n.root.recordId, n);
    return m;
  }, [l2Hierarchy]);

  const l2TotalPages = Math.max(1, Math.ceil(l2Hierarchy.nodes.length / PAGE_SIZE));
  const pagedL2Nodes = useMemo(() => {
    const start = (l2Page - 1) * PAGE_SIZE;
    return l2Hierarchy.nodes.slice(start, start + PAGE_SIZE);
  }, [l2Hierarchy.nodes, l2Page]);

  useEffect(() => {
    setL2Page(1);
  }, [selectedL1Id, selectedL1Scope, globalSearch, l2SlicerVal, topFilterValues]);

  // 当二级列表变化时自动选中第一条
  useEffect(() => {
    if (filteredL2Records.length === 0) {
      setSelectedL2Id(null);
      return;
    }
    if (!selectedL2Id || !filteredL2Records.some((r) => r.recordId === selectedL2Id)) {
      const firstId = l2Hierarchy.nodes[0]?.root.recordId || filteredL2Records[0].recordId;
      setSelectedL2Id(firstId);
      setSelectedL2Scope('aggregate');
    }
  }, [filteredL2Records, l2Hierarchy.nodes, selectedL2Id]);

  const selectedL2Record = useMemo(
    () => recordsByLevel[1].find((r) => r.recordId === selectedL2Id) || null,
    [recordsByLevel, selectedL2Id]
  );

  // 当前选中的二级记录集合（选中父记录时自动汇总父+全部子记录的三四级数据）
  const activeL2Records = useMemo(() => {
    if (!selectedL2Record) return [] as SimpleRecord[];
    if (selectedL2Scope === 'aggregate') {
      const node = l2NodeByRootId.get(selectedL2Record.recordId);
      if (node) return node.allRecords;
    }
    return [selectedL2Record];
  }, [selectedL2Record, selectedL2Scope, l2NodeByRootId]);

  // 反查当前二级记录所属的一级记录（用于全览弹窗）
  const parentL1OfSelectedL2 = useMemo(() => {
    if (selectedL1Record) return selectedL1Record;
    if (!selectedL2Record) return null;
    for (const r1 of recordsByLevel[0]) {
      if ((l2ByL1Id.get(r1.recordId) || []).some((r2) => r2.recordId === selectedL2Record.recordId)) {
        return r1;
      }
    }
    return null;
  }, [selectedL1Record, selectedL2Record, recordsByLevel, l2ByL1Id]);

  // ===== Level 3 列表（聚合当前选中二级父记录及其全部子记录下的三级数据） =====
  const filteredL3Records = useMemo(() => {
    if (activeL2Records.length === 0) return [];
    const merged = new Map<string, SimpleRecord>();
    for (const r2 of activeL2Records) {
      for (const r3 of l3ByL2Id.get(r2.recordId) || []) {
        merged.set(r3.recordId, r3);
      }
    }
    return Array.from(merged.values());
  }, [activeL2Records, l3ByL2Id]);

  const selectedL3Record = useMemo(
    () => filteredL3Records.find((r) => r.recordId === selectedL3Id) || null,
    [filteredL3Records, selectedL3Id]
  );

  // ===== 辅助：为一组 L1 记录计算微缩状态统计（如 "3商场 · 99项目 · 待找60 · 运营25"） =====
  const buildL1SummaryForRecords = useCallback(
    (l1List: SimpleRecord[], includeStoreCount: boolean) => {
      if (!config) return '';
      const merged = new Map<string, SimpleRecord>();
      for (const r1 of l1List) {
        for (const r2 of l2ByL1Id.get(r1.recordId) || []) {
          merged.set(r2.recordId, r2);
        }
      }
      const children = Array.from(merged.values());
      const l1Alias = config.levels[0].tableAlias || '项';
      const l2Alias = config.levels[1].tableAlias.replace('看板', '') || '项';
      const prefix = includeStoreCount ? `${l1List.length}${l1Alias} · ` : '';

      if (children.length === 0) return `${prefix}0${l2Alias}`;
      if (!activeSlicerField) return `${prefix}${children.length}${l2Alias}`;
      const counts = new Map<string, number>();
      for (const c of children) {
        const v = formatCellValue(c.fields?.[activeSlicerField.id], activeSlicerField).trim();
        if (v) counts.set(v, (counts.get(v) || 0) + 1);
      }
      const topParts = Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([k, v]) => `${k}${v}`);
      return topParts.length > 0
        ? `${prefix}${children.length}${l2Alias} · ${topParts.join(' · ')}`
        : `${prefix}${children.length}${l2Alias}`;
    },
    [l2ByL1Id, config, activeSlicerField]
  );

  /** 表2拖拽放置为子记录（或移出父级恢复为顶级记录） */
  const handleDropL2AsChild = async (draggedId: string, targetParentId: string | null) => {
    setDraggingL2Id(null);
    setDropTargetL2Id(null);
    if (!config || !permissions[1].canEdit) return;
    const l2Cfg = config.levels[1];
    const selfFid = l2Cfg.selfParentFieldId;
    const l2Table = tablesByLevel[1];
    if (!selfFid || !l2Table) return;
    if (targetParentId === draggedId) return;
    if (targetParentId && l2Hierarchy.descendantsMap.get(draggedId)?.has(targetParentId)) {
      Toast.warning('不能将父记录拖入自己的子记录中');
      return;
    }

    const field = l2Table.fields.find((f) => f.id === selfFid);
    if (!field) return;

    const targetRec = targetParentId
      ? recordsByLevel[1].find((r) => r.recordId === targetParentId)
      : null;
    const draggedRec = recordsByLevel[1].find((r) => r.recordId === draggedId);
    if (!draggedRec) return;

    // 构造写回飞书的字段值
    let nextVal: any = null;
    if (targetRec) {
      if (isLinkField(field)) {
        nextVal = [targetRec.recordId];
      } else {
        const tVal = formatCellValue(targetRec.fields?.[selfFid], field).trim();
        const fallbackTitle = formatCellValue(
          targetRec.fields?.[l2Cfg.titleFieldId],
          fieldsMapByLevel[1].get(l2Cfg.titleFieldId)
        ).trim();
        nextVal = tVal || fallbackTitle || targetRec.recordId;
      }
    } else {
      nextVal = isLinkField(field) ? [] : null;
    }

    // 乐观更新本地数据
    setRecordsByTable((prev) => ({
      ...prev,
      [l2Cfg.tableId]: (prev[l2Cfg.tableId] || []).map((r) =>
        r.recordId === draggedId ? { ...r, fields: { ...r.fields, [selfFid]: nextVal } } : r
      ),
    }));

    if (targetParentId) {
      setExpandedL2Parents((prev) => ({ ...prev, [targetParentId]: true }));
    }

    const dTitle =
      formatCellValue(
        draggedRec.fields?.[l2Cfg.titleFieldId],
        fieldsMapByLevel[1].get(l2Cfg.titleFieldId)
      ) || '该记录';
    const tTitle = targetRec
      ? formatCellValue(
          targetRec.fields?.[l2Cfg.titleFieldId],
          fieldsMapByLevel[1].get(l2Cfg.titleFieldId)
        ) || '目标记录'
      : '';

    if (isDemoMode || !activeBaseRef.current) {
      Toast.success(
        targetParentId
          ? `已将「${dTitle}」设为「${tTitle}」的子记录（演示）`
          : `已将「${dTitle}」移出为顶级记录（演示）`
      );
      return;
    }

    try {
      const tbl = await activeBaseRef.current.getTableById(l2Cfg.tableId);
      await tbl.setRecord(draggedId, { fields: { [selfFid]: nextVal } });
      Toast.success(
        targetParentId
          ? `已将「${dTitle}」设为「${tTitle}」的子记录`
          : `已将「${dTitle}」移出为顶级记录`
      );
    } catch (err: any) {
      Toast.error(err?.message || '更新父子关系失败，请检查表格编辑权限');
      await loadRecordsAndPermissions(activeBaseRef.current, config, tables);
    }
  };

  // ===== 快捷操作：重置筛选 / 导出 CSV / 切换列显隐 =====
  const handleResetAllFilters = () => {
    setGlobalSearch('');
    setTopFilterValues({});
    setL1Search('');
    setL2SlicerVal('');
    setL2Page(1);
  };

  const hasAnyActiveFilter =
    Boolean(globalSearch.trim()) ||
    Boolean(l1Search.trim()) ||
    Boolean(l2SlicerVal) ||
    Object.values(topFilterValues).some(Boolean);

  const handleToggleL2Column = (fieldId: string, visible: boolean) => {
    if (!config || !tablesByLevel[1]) return;
    const synced = reconcileDisplayFields(config.levels[1].displayFields, tablesByLevel[1].fields);
    const nextDisplay = synced.map((d) => (d.fieldId === fieldId ? { ...d, visible } : d));
    const nextLevels = [...config.levels] as FourTablePluginConfig['levels'];
    nextLevels[1] = { ...nextLevels[1], displayFields: nextDisplay };
    patchConfig({ levels: nextLevels });
  };

  const handleExportL2Csv = () => {
    if (!config) return;
    const cols = visibleFieldsByLevel[1];
    const l2Map = fieldsMapByLevel[1];
    const header = cols.map((c) => `"${getFieldLabel(c, l2Map).replace(/"/g, '""')}"`).join(',');
    const rows = filteredL2Records.map((r) =>
      cols
        .map((c) => {
          const v = formatCellValue(r.fields?.[c.fieldId], l2Map.get(c.fieldId));
          return `"${String(v).replace(/"/g, '""')}"`;
        })
        .join(',')
    );
    const csv = '\uFEFF' + [header, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${config.levels[1].tableAlias || '数据导出'}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    Toast.success(`已导出 ${filteredL2Records.length} 条记录`);
  };

  // ===== 拖拽调整左右栏宽度与二级列宽 =====
  const startResize = (
    e: React.MouseEvent,
    type: 'l1' | 'right' | 'col',
    colFieldId?: string,
    startColW?: number
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setIsResizing(true);
    const startX = e.clientX;
    const initL1 = l1Width;
    const initRight = rightPanelWidth;

    const onMove = (ev: MouseEvent) => {
      const dx = ev.clientX - startX;
      if (type === 'l1') {
        setL1Width(Math.max(180, Math.min(340, initL1 + dx)));
      } else if (type === 'right') {
        setRightPanelWidth(Math.max(300, Math.min(540, initRight - dx)));
      } else if (type === 'col' && colFieldId) {
        const nextW = Math.max(64, Math.min(420, (startColW || 110) + dx));
        setL2ColumnWidths((prev) => ({ ...prev, [colFieldId]: nextW }));
      }
    };

    const onUp = () => {
      setIsResizing(false);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      if (type === 'l1') patchConfig({ l1Width });
      if (type === 'right') patchConfig({ rightPanelWidth });
      if (type === 'col') patchConfig({ l2ColumnWidths });
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // ===== CRUD：勾选框快捷回写 / 新增 / 编辑 / 删除 =====
  const handleToggleCheckbox = async (
    level: LevelIndex,
    rec: SimpleRecord,
    fieldId: string,
    checked: boolean
  ) => {
    if (!config || !permissions[level].canEdit) return;
    const tid = config.levels[level].tableId;
    if (!tid) return;

    setRecordsByTable((prev) => ({
      ...prev,
      [tid]: (prev[tid] || []).map((r) =>
        r.recordId === rec.recordId ? { ...r, fields: { ...r.fields, [fieldId]: checked } } : r
      ),
    }));

    if (isDemoMode || !activeBaseRef.current) return;
    try {
      const tbl = await activeBaseRef.current.getTableById(tid);
      await tbl.setRecord(rec.recordId, { fields: { [fieldId]: checked } });
    } catch {
      Toast.error('回写勾选状态失败，请检查编辑权限');
      await loadRecordsAndPermissions(activeBaseRef.current, config, tables);
    }
  };

  const handleDeleteRecord = async (level: LevelIndex, rec: SimpleRecord) => {
    if (!config) return;
    const tid = config.levels[level].tableId;
    if (!tid) return;
    try {
      if (!isDemoMode && activeBaseRef.current) {
        const tbl = await activeBaseRef.current.getTableById(tid);
        await tbl.deleteRecord(rec.recordId);
      }
      setRecordsByTable((prev) => ({
        ...prev,
        [tid]: (prev[tid] || []).filter((r) => r.recordId !== rec.recordId),
      }));
      Toast.success('已删除记录');
    } catch {
      Toast.error('删除失败，请检查表格删除权限');
    }
  };

  const openAddModal = (level: LevelIndex, overrideParentL3Id?: string) => {
    if (overrideParentL3Id) setSelectedL3Id(overrideParentL3Id);
    setModalState({ mode: 'add', level, record: null, overrideParentL3Id });
  };

  const openEditModal = (level: LevelIndex, rec: SimpleRecord) => {
    setModalState({ mode: 'edit', level, record: rec });
  };

  const handleSubmitModal = async (valuesByFieldId: Record<string, any>) => {
    if (!config || !modalState) return;
    const { mode, level, record, overrideParentL3Id } = modalState;
    const lvlCfg = config.levels[level];
    const tblMeta = tablesByLevel[level];
    if (!lvlCfg.tableId || !tblMeta) return;

    setSubmittingRecord(true);
    try {
      // 自动注入上级关联值
      const payloadValues: Record<string, any> = { ...valuesByFieldId };
      let parentRec: SimpleRecord | null = null;
      if (mode === 'add' && level > 0 && lvlCfg.parentLinkFieldId) {
        if (level === 1) parentRec = selectedL1Record;
        else if (level === 2) parentRec = selectedL2Record;
        else if (level === 3) {
          parentRec = overrideParentL3Id
            ? filteredL3Records.find((r) => r.recordId === overrideParentL3Id) || selectedL3Record
            : selectedL3Record;
        }
      }

      const fieldsPayload = buildFeishuFieldsPayload(tblMeta, payloadValues, undefined, mode === 'edit');

      if (mode === 'add' && level > 0 && lvlCfg.parentLinkFieldId && parentRec) {
        const linkField = fieldsMapByLevel[level].get(lvlCfg.parentLinkFieldId);
        if (linkField && isLinkField(linkField)) {
          fieldsPayload[linkField.id] = [parentRec.recordId];
        } else if (linkField && lvlCfg.parentMatchFieldId) {
          const pField = fieldsMapByLevel[level - 1].get(lvlCfg.parentMatchFieldId);
          const matchVal = formatCellValue(parentRec.fields?.[lvlCfg.parentMatchFieldId], pField);
          if (matchVal) fieldsPayload[linkField.id] = matchVal;
        }
      }

      if (isDemoMode || !activeBaseRef.current) {
        const newId = mode === 'edit' && record ? record.recordId : `demo_${Date.now()}`;
        setRecordsByTable((prev) => {
          const list = prev[lvlCfg.tableId] || [];
          if (mode === 'edit' && record) {
            return {
              ...prev,
              [lvlCfg.tableId]: list.map((r) =>
                r.recordId === record.recordId
                  ? { ...r, fields: { ...r.fields, ...fieldsPayload } }
                  : r
              ),
            };
          }
          return {
            ...prev,
            [lvlCfg.tableId]: [{ recordId: newId, fields: fieldsPayload }, ...list],
          };
        });
        Toast.success(mode === 'edit' ? '已保存修改（演示）' : '已新增记录（演示）');
        setModalState(null);
        return;
      }

      const tbl = await activeBaseRef.current.getTableById(lvlCfg.tableId);
      if (mode === 'edit' && record) {
        await tbl.setRecord(record.recordId, { fields: fieldsPayload });
        Toast.success('修改已保存');
      } else {
        await tbl.addRecord({ fields: fieldsPayload });
        Toast.success('新增成功');
      }
      setModalState(null);
      await loadRecordsAndPermissions(activeBaseRef.current, config, tables);
    } catch (err: any) {
      Toast.error(err?.message || '提交失败，请检查字段格式或编辑权限');
    } finally {
      setSubmittingRecord(false);
    }
  };

  // ===== 渲染状态 =====
  if (loading && !config) {
    return (
      <div className="wb-loading-screen">
        <Spin size="large" tip="正在加载四表联动作业台..." />
      </div>
    );
  }

  if (loadError && !config) {
    return (
      <div className="wb-loading-screen">
        <Empty description={loadError} />
        <Button onClick={initWorkspace} icon={<IconRefresh />}>
          重新加载
        </Button>
      </div>
    );
  }

  if (!config) return null;

  const [l1Cfg, l2Cfg, l3Cfg, l4Cfg] = config.levels;
  const [l1FieldsMap, l2FieldsMap, l3FieldsMap, l4FieldsMap] = fieldsMapByLevel;
  const [l1VisFields, l2VisFields, l3VisFields, l4VisFields] = visibleFieldsByLevel;

  const selectedL1Title = selectedL1Record
    ? formatCellValue(selectedL1Record.fields?.[l1Cfg.titleFieldId], l1FieldsMap.get(l1Cfg.titleFieldId)) || '未命名'
    : '';
  const selectedL2Title = selectedL2Record
    ? formatCellValue(selectedL2Record.fields?.[l2Cfg.titleFieldId], l2FieldsMap.get(l2Cfg.titleFieldId)) || '未命名'
    : '';

  const totalL4ForSelectedL2 = filteredL3Records.reduce(
    (sum, r3) => sum + getL4RecordsForL3(r3).length,
    0
  );

  // 计算弹窗上级上下文
  const modalParentContext = (() => {
    if (!modalState || modalState.level === 0) return { title: undefined, alias: undefined };
    if (modalState.level === 1) return { title: selectedL1Title, alias: l1Cfg.tableAlias };
    if (modalState.level === 2) return { title: selectedL2Title, alias: l2Cfg.tableAlias };
    const p3 = modalState.overrideParentL3Id
      ? filteredL3Records.find((r) => r.recordId === modalState.overrideParentL3Id) || selectedL3Record
      : selectedL3Record;
    const p3Title = p3
      ? formatCellValue(p3.fields?.[l3Cfg.titleFieldId], l3FieldsMap.get(l3Cfg.titleFieldId))
      : '';
    return { title: p3Title, alias: l3Cfg.tableAlias };
  })();

  // 列管理浮层内容
  const columnManagerContent = (
    <div className="col-mgr-pop">
      <div className="col-mgr-hd">显示列设置（{l2Cfg.tableAlias}）</div>
      <div className="col-mgr-list">
        {tablesByLevel[1] &&
          reconcileDisplayFields(l2Cfg.displayFields, tablesByLevel[1].fields)
            .filter((d) => !isLinkField(l2FieldsMap.get(d.fieldId)))
            .map((df) => (
              <label key={df.fieldId} className="col-mgr-item">
                <Checkbox
                  checked={df.visible}
                  onChange={(e) => handleToggleL2Column(df.fieldId, Boolean(e.target.checked))}
                />
                <span>{getFieldLabel(df, l2FieldsMap)}</span>
              </label>
            ))}
      </div>
    </div>
  );

  return (
    <div className={`wb-root ${isResizing ? 'is-resizing' : ''}`}>
      {/* 主内容区（含顶部筛选条 + 三栏工作台） */}
      <div className="wb-main-shell">
        {/* ===== 顶部全局筛选条（参考小区团购工作台 V2.1.0 rc25） ===== */}
        <header className="wb-topbar">
          <div className="wb-topbar-search">
            <Input
              size="small"
              prefix={<IconSearch size="small" />}
              showClear
              placeholder={`搜索${l2Cfg.tableAlias}名称/备注...`}
              value={globalSearch}
              onChange={setGlobalSearch}
              style={{ width: 170 }}
            />
            <button
              type="button"
              className={`wb-reset-btn ${hasAnyActiveFilter ? 'active' : ''}`}
              onClick={handleResetAllFilters}
            >
              重置
            </button>
          </div>

          <div className="wb-topbar-filters">
            {topFilterDefs.map((def) => {
              const val = topFilterValues[def.key] || '';
              return (
                <Select
                  key={def.key}
                  size="small"
                  showClear
                  filter
                  placeholder={def.field.name}
                  value={val || undefined}
                  onChange={(v) =>
                    setTopFilterValues((prev) => ({
                      ...prev,
                      [def.key]: v ? String(v) : '',
                    }))
                  }
                  className={`wb-top-filter-select ${val ? 'has-val' : ''}`}
                  optionList={def.options.map((opt) => ({ value: opt, label: opt }))}
                />
              );
            })}
          </div>
        </header>

        {/* ===== 三栏 1 → 2 → (3+4嵌套) 工作台 ===== */}
        <div className="wb-columns" ref={workbenchRef}>
          {/* ===== 第 1 栏：一级表左侧导航（商场） ===== */}
          <aside
            className={`wb-panel wb-l1-panel ${l1Collapsed ? 'collapsed' : ''}`}
            style={{ width: l1Collapsed ? 42 : l1Width }}
          >
            {l1Collapsed ? (
              <div className="wb-l1-collapsed-strip">
                <Tooltip content={`展开${l1Cfg.tableAlias}`} position="right">
                  <Button
                    size="small"
                    theme="borderless"
                    icon={<IconChevronRight />}
                    onClick={() => setL1Collapsed(false)}
                  />
                </Tooltip>
                <div className="wb-l1-vertical-label">{l1Cfg.tableAlias}</div>
              </div>
            ) : (
              <>
                <div className="wb-l1-hd">
                  <span className="wb-l1-title">{l1Cfg.tableAlias}</span>
                  <Input
                    size="small"
                    showClear
                    placeholder="搜索..."
                    value={l1Search}
                    onChange={setL1Search}
                    className="wb-l1-search-input"
                  />
                  <div className="wb-l1-hd-ops">
                    {l1Cfg.enableAdd && permissions[0].canAdd && (
                      <Tooltip content={l1Cfg.addButtonText || `新增${l1Cfg.tableAlias}`}>
                        <button
                          type="button"
                          className="wb-icon-btn accent"
                          onClick={() => openAddModal(0)}
                        >
                          <IconPlus size="small" />
                        </button>
                      </Tooltip>
                    )}
                    <Tooltip content="收起左侧栏">
                      <button
                        type="button"
                        className="wb-icon-btn"
                        onClick={() => setL1Collapsed(true)}
                      >
                        <IconChevronLeft size="small" />
                      </button>
                    </Tooltip>
                  </div>
                </div>

                {/* 全部一级汇总卡片 */}
                <div
                  className={`wb-l1-all-card ${selectedL1Id === null ? 'active' : ''}`}
                  onClick={() => setSelectedL1Id(null)}
                >
                  <div className="wb-l1-all-top">
                    <span>全部{l1Cfg.tableAlias}</span>
                    <span className="wb-count-pill">{recordsByLevel[1].length}</span>
                  </div>
                  <div className="wb-l1-all-sub">
                    {filteredL1Records.length} {l1Cfg.tableAlias} · {recordsByLevel[1].length}{' '}
                    {l2Cfg.tableAlias.replace('看板', '')}
                  </div>
                </div>

                {/* 可折叠分组列表 */}
                <div className="wb-l1-list">
                  {groupedL1.length === 0 ? (
                    <Empty description={`暂无${l1Cfg.tableAlias}`} style={{ padding: 24 }} />
                  ) : (
                    groupedL1.map((grp) => {
                      const isFolded = Boolean(collapsedGroups[grp.groupName]);
                      return (
                        <div key={grp.groupName} className="wb-l1-group">
                          <button
                            type="button"
                            className="wb-l1-group-hd"
                            onClick={() =>
                              setCollapsedGroups((prev) => ({
                                ...prev,
                                [grp.groupName]: !prev[grp.groupName],
                              }))
                            }
                          >
                            <span className="wb-l1-group-name">
                              {isFolded ? (
                                <IconChevronRight size="extra-small" />
                              ) : (
                                <IconChevronDown size="extra-small" />
                              )}
                              <span>{grp.groupName}</span>
                            </span>
                            <span className="wb-l1-group-cnt">{grp.nodes.length}</span>
                          </button>

                          {!isFolded && (
                            <div className="wb-l1-group-items">
                              {grp.nodes.map((node) => {
                                const rec = node.root;
                                const hasChildren = node.children.length > 0;
                                const isExpanded = Boolean(expandedL1Parents[rec.recordId]);
                                const title =
                                  formatCellValue(
                                    rec.fields?.[l1Cfg.titleFieldId],
                                    l1FieldsMap.get(l1Cfg.titleFieldId)
                                  ) || '未命名';
                                const isAggSel =
                                  selectedL1Id === rec.recordId && selectedL1Scope === 'aggregate';
                                const summary = buildL1SummaryForRecords(
                                  node.allRecords,
                                  hasChildren
                                );

                                return (
                                  <div key={rec.recordId} className="wb-l1-node">
                                    <div
                                      className={`wb-l1-item ${isAggSel ? 'active' : ''}`}
                                      onClick={() => {
                                        setSelectedL1Id(rec.recordId);
                                        setSelectedL1Scope('aggregate');
                                        if (hasChildren) {
                                          setExpandedL1Parents((prev) => ({
                                            ...prev,
                                            [rec.recordId]: !prev[rec.recordId],
                                          }));
                                        }
                                      }}
                                    >
                                      <div className="wb-l1-item-row">
                                        <span className="wb-l1-item-title" title={title}>
                                          {title}
                                        </span>
                                        {hasChildren ? (
                                          isExpanded ? (
                                            <IconChevronDown
                                              size="extra-small"
                                              className="wb-l1-item-arrow"
                                            />
                                          ) : (
                                            <IconChevronRight
                                              size="extra-small"
                                              className="wb-l1-item-arrow"
                                            />
                                          )
                                        ) : (
                                          <IconChevronRight
                                            size="extra-small"
                                            className="wb-l1-item-arrow"
                                          />
                                        )}
                                      </div>
                                      <div className="wb-l1-item-sub" title={summary}>
                                        {summary}
                                      </div>
                                    </div>

                                    {hasChildren && isExpanded && (
                                      <div className="wb-l1-children-branch">
                                        {node.allRecords.map((subRec) => {
                                          const subTitle =
                                            formatCellValue(
                                              subRec.fields?.[l1Cfg.titleFieldId],
                                              l1FieldsMap.get(l1Cfg.titleFieldId)
                                            ) || '未命名';
                                          const subSummary = buildL1SummaryForRecords(
                                            [subRec],
                                            false
                                          );
                                          const isSubSel =
                                            selectedL1Id === subRec.recordId &&
                                            selectedL1Scope === 'single';
                                          return (
                                            <div
                                              key={subRec.recordId}
                                              className={`wb-l1-subitem ${isSubSel ? 'active' : ''}`}
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                setSelectedL1Id(subRec.recordId);
                                                setSelectedL1Scope('single');
                                              }}
                                            >
                                              <div className="wb-l1-subitem-title" title={subTitle}>
                                                {subTitle}
                                              </div>
                                              <div className="wb-l1-subitem-sub" title={subSummary}>
                                                {subSummary}
                                              </div>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="wb-l1-footer">
                  共 {filteredL1Records.length} 条{l1Cfg.tableAlias}
                </div>
              </>
            )}
          </aside>

          {/* 拖拽条 1 */}
          {!l1Collapsed && (
            <div
              className="wb-splitter"
              onMouseDown={(e) => startResize(e, 'l1')}
              title="拖动调整左侧宽度"
            />
          )}

          {/* ===== 第 2 栏：二级主看板（含可配置切片器） ===== */}
          <main className="wb-panel wb-l2-panel">
            {/* 看板顶部工具栏 + 切片胶囊 */}
            <div className="wb-l2-hd">
              <div className="wb-l2-hd-left">
                <span className="wb-l2-title">{l2Cfg.tableAlias}</span>
                {l2Cfg.enableAdd && permissions[1].canAdd && (
                  <Button
                    size="small"
                    className="wb-primary-btn"
                    icon={<IconPlus size="small" />}
                    onClick={() => openAddModal(1)}
                  >
                    {l2Cfg.addButtonText || `新增${l2Cfg.tableAlias}`}
                  </Button>
                )}

                {/* 可配置二级切片器（胶囊计数） */}
                {activeSlicerField && (
                  <div className="wb-slicer-bar">
                    {l2SlicerFields.length > 1 && (
                      <Select
                        size="small"
                        value={activeSlicerFieldIdx}
                        onChange={(v) => {
                          setActiveSlicerFieldIdx(Number(v) || 0);
                          setL2SlicerVal('');
                        }}
                        className="wb-slicer-dim-select"
                        optionList={l2SlicerFields.map((f, idx) => ({
                          value: idx,
                          label: f.name,
                        }))}
                      />
                    )}
                    <button
                      type="button"
                      className={`wb-slicer-pill ${l2SlicerVal === '' ? 'active' : ''}`}
                      onClick={() => setL2SlicerVal('')}
                    >
                      <span>全部</span>
                      <span className="wb-slicer-cnt">{l2BasePool.length}</span>
                    </button>
                    {l2SlicerOptions.map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        className={`wb-slicer-pill ${l2SlicerVal === opt.label ? 'active' : ''}`}
                        onClick={() =>
                          setL2SlicerVal((prev) => (prev === opt.label ? '' : opt.label))
                        }
                      >
                        <span>{opt.label}</span>
                        <span className="wb-slicer-cnt">{opt.count}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="wb-l2-hd-right">
                <Popover content={columnManagerContent} trigger="click" position="bottomRight">
                  <button type="button" className="wb-tool-btn">
                    <IconList size="small" />
                    <span>管理列</span>
                  </button>
                </Popover>
                <button type="button" className="wb-tool-btn" onClick={handleExportL2Csv}>
                  <IconDownload size="small" />
                  <span>导出</span>
                </button>
              </div>
            </div>

            {/* 选中一级表时的上下文横条 */}
            {selectedL1Record && (
              <div className="wb-l2-context-bar">
                <span className="wb-ctx-title">{selectedL1Title}</span>
                <span className="wb-ctx-meta">{buildL1SummaryForRecords(activeL1Records, activeL1Records.length > 1)}</span>
                <button
                  type="button"
                  className="wb-ctx-clear"
                  onClick={() => setSelectedL1Id(null)}
                >
                  查看全部
                </button>
              </div>
            )}

            {/* 拖拽子记录移出父级提示条 */}
            {draggingL2Id && l2Hierarchy.childIdSet.has(draggingL2Id) && (
              <div
                className={`wb-unnest-dropzone ${dropTargetL2Id === '__ROOT__' ? 'active' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDropTargetL2Id('__ROOT__');
                }}
                onDragLeave={() => setDropTargetL2Id(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDropL2AsChild(draggingL2Id, null);
                }}
              >
                松开鼠标：移出父级，恢复为顶级记录
              </div>
            )}

            {/* 高密度数据表（支持父子聚合展开与拖拽放到子记录） */}
            <div className="wb-l2-table-wrap">
              {pagedL2Nodes.length === 0 ? (
                <div className="wb-empty-center">
                  <Empty description={`暂无符合条件的${l2Cfg.tableAlias}`} />
                </div>
              ) : (
                <table className="wb-table">
                  <thead>
                    <tr>
                      {l2VisFields.map((df) => {
                        const field = l2FieldsMap.get(df.fieldId);
                        const isTitleCol = df.fieldId === l2Cfg.titleFieldId;
                        const w =
                          l2ColumnWidths[df.fieldId] || getDefaultColWidth(field, isTitleCol);
                        return (
                          <th key={df.fieldId} style={{ width: w, minWidth: w }}>
                            <div className="wb-th-inner">
                              <span className="wb-th-text">{getFieldLabel(df, l2FieldsMap)}</span>
                              <span
                                className="wb-col-resizer"
                                onMouseDown={(e) => startResize(e, 'col', df.fieldId, w)}
                              />
                            </div>
                          </th>
                        );
                      })}
                      <th style={{ width: 68, minWidth: 68 }} className="wb-th-right">
                        {l3Cfg.tableAlias.slice(0, 2)}/{l4Cfg.tableAlias.slice(0, 2)}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedL2Nodes.map((node) => {
                      const canDragL2 = Boolean(l2Cfg.selfParentFieldId && permissions[1].canEdit);
                      const hasKids = node.children.length > 0;
                      const isExpanded = Boolean(expandedL2Parents[node.root.recordId]);

                      const renderL2Row = (
                        rec: SimpleRecord,
                        isChildRow: boolean,
                        aggregatePool: SimpleRecord[]
                      ) => {
                        const isSel =
                          selectedL2Id === rec.recordId &&
                          (isChildRow
                            ? selectedL2Scope === 'single'
                            : selectedL2Scope === 'aggregate');
                        const mergedL3 = new Map<string, SimpleRecord>();
                        for (const item of aggregatePool) {
                          for (const r3 of l3ByL2Id.get(item.recordId) || []) {
                            mergedL3.set(r3.recordId, r3);
                          }
                        }
                        const childL3s = Array.from(mergedL3.values());
                        const childL4Cnt = childL3s.reduce(
                          (s, r3) => s + getL4RecordsForL3(r3).length,
                          0
                        );
                        const isDropTarget =
                          dropTargetL2Id === rec.recordId &&
                          draggingL2Id !== null &&
                          draggingL2Id !== rec.recordId;

                        return (
                          <tr
                            key={`${isChildRow ? 'c_' : 'r_'}${rec.recordId}`}
                            draggable={canDragL2}
                            onDragStart={(e) => {
                              if (!canDragL2) return;
                              setDraggingL2Id(rec.recordId);
                              e.dataTransfer.effectAllowed = 'move';
                              e.dataTransfer.setData('text/plain', rec.recordId);
                            }}
                            onDragOver={(e) => {
                              if (!canDragL2 || !draggingL2Id || draggingL2Id === rec.recordId) return;
                              if (l2Hierarchy.descendantsMap.get(draggingL2Id)?.has(rec.recordId)) return;
                              e.preventDefault();
                              e.dataTransfer.dropEffect = 'move';
                              if (dropTargetL2Id !== rec.recordId) {
                                setDropTargetL2Id(rec.recordId);
                              }
                            }}
                            onDragLeave={() => {
                              if (dropTargetL2Id === rec.recordId) setDropTargetL2Id(null);
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              if (!canDragL2 || !draggingL2Id) return;
                              handleDropL2AsChild(draggingL2Id, rec.recordId);
                            }}
                            onDragEnd={() => {
                              setDraggingL2Id(null);
                              setDropTargetL2Id(null);
                            }}
                            className={`wb-tr ${isSel ? 'selected' : ''} ${
                              isChildRow ? 'wb-tr-child' : ''
                            } ${isDropTarget ? 'wb-tr-drop-target' : ''}`}
                            onClick={() => {
                              setSelectedL2Id(rec.recordId);
                              setSelectedL2Scope(isChildRow ? 'single' : 'aggregate');
                            }}
                            onDoubleClick={() => {
                              setSelectedL2Id(rec.recordId);
                              setSelectedL2Scope(isChildRow ? 'single' : 'aggregate');
                              setDetailModalOpen(true);
                            }}
                          >
                            {l2VisFields.map((df, colIdx) => {
                              const field = l2FieldsMap.get(df.fieldId);
                              const raw = rec.fields?.[df.fieldId];
                              const val = formatCellValue(raw, field);
                              const isTitleCol = df.fieldId === l2Cfg.titleFieldId;
                              const showTreeCtrl = isTitleCol || (colIdx === 0 && !l2VisFields.some((x) => x.fieldId === l2Cfg.titleFieldId));

                              if (field?.type === FT.Checkbox) {
                                return (
                                  <td key={df.fieldId} onClick={(e) => e.stopPropagation()}>
                                    <Checkbox
                                      checked={Boolean(raw)}
                                      disabled={!permissions[1].canEdit}
                                      onChange={(e) =>
                                        handleToggleCheckbox(
                                          1,
                                          rec,
                                          field.id,
                                          Boolean(e.target.checked)
                                        )
                                      }
                                    />
                                  </td>
                                );
                              }

                              if (
                                field &&
                                (field.type === FT.SingleSelect || field.type === FT.MultiSelect) &&
                                val
                              ) {
                                return (
                                  <td key={df.fieldId}>
                                    <Tag
                                      size="small"
                                      type="light"
                                      color={pickSemiTagColor(val)}
                                      className="wb-cell-tag"
                                    >
                                      {val}
                                    </Tag>
                                  </td>
                                );
                              }

                              if (showTreeCtrl) {
                                return (
                                  <td
                                    key={df.fieldId}
                                    className={isTitleCol ? 'wb-td-title' : ''}
                                    title={val}
                                  >
                                    <div className={`wb-l2-tree-cell ${isChildRow ? 'is-child' : ''}`}>
                                      {canDragL2 && (
                                        <span className="wb-drag-grip" title="拖动到其他行可设为子记录">
                                          ⋮⋮
                                        </span>
                                      )}
                                      {!isChildRow && hasKids ? (
                                        <button
                                          type="button"
                                          className="wb-tree-toggle"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setExpandedL2Parents((prev) => ({
                                              ...prev,
                                              [rec.recordId]: !prev[rec.recordId],
                                            }));
                                          }}
                                        >
                                          {isExpanded ? (
                                            <IconChevronDown size="extra-small" />
                                          ) : (
                                            <IconChevronRight size="extra-small" />
                                          )}
                                        </button>
                                      ) : isChildRow ? (
                                        <span className="wb-child-elbow">└</span>
                                      ) : null}
                                      <span className="wb-l2-title-text">
                                        {val || <span className="wb-muted">-</span>}
                                      </span>
                                      {!isChildRow && hasKids && (
                                        <span className="wb-sub-count-chip">
                                          +{node.children.length}
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                );
                              }

                              return (
                                <td key={df.fieldId} title={val}>
                                  {val || <span className="wb-muted">-</span>}
                                </td>
                              );
                            })}
                            <td className="wb-td-ratio">
                              <span
                                className={`wb-ratio-badge ${childL3s.length > 0 ? 'has-data' : ''}`}
                                title={`${childL3s.length} 条${l3Cfg.tableAlias} / ${childL4Cnt} 条${l4Cfg.tableAlias}`}
                              >
                                {childL3s.length}/{childL4Cnt}
                              </span>
                            </td>
                          </tr>
                        );
                      };

                      return (
                        <React.Fragment key={node.root.recordId}>
                          {renderL2Row(node.root, false, node.allRecords)}
                          {hasKids &&
                            isExpanded &&
                            node.children.map((childRec) =>
                              renderL2Row(childRec, true, [childRec])
                            )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            {/* 看板底部分页条 */}
            <div className="wb-l2-footer">
              <div className="wb-pagination">
                <span>
                  {filteredL2Records.length === 0
                    ? '0 / 0'
                    : `${(l2Page - 1) * PAGE_SIZE + 1}–${Math.min(
                        l2Page * PAGE_SIZE,
                        filteredL2Records.length
                      )} / ${filteredL2Records.length}`}
                </span>
                <button
                  type="button"
                  className="wb-page-btn"
                  disabled={l2Page <= 1}
                  onClick={() => setL2Page((p) => Math.max(1, p - 1))}
                >
                  <IconChevronLeft size="extra-small" />
                </button>
                <span className="wb-page-num">
                  {l2Page} / {l2TotalPages}
                </span>
                <button
                  type="button"
                  className="wb-page-btn"
                  disabled={l2Page >= l2TotalPages}
                  onClick={() => setL2Page((p) => Math.min(l2TotalPages, p + 1))}
                >
                  <IconChevronRight size="extra-small" />
                </button>
              </div>
              <span className="wb-footer-tip">{l2Cfg.selfParentFieldId ? "支持拖动行设为子记录 · 行双击查看关联资料" : "行双击可查看四级关联资料"}</span>
            </div>
          </main>

          {/* 拖拽条 2 */}
          <div
            className="wb-splitter"
            onMouseDown={(e) => startResize(e, 'right')}
            title="拖动调整右侧宽度"
          />

          {/* ===== 第 3 栏：右侧三级卡片 + 内嵌四级列表（1→2→3→4 纵向降级嵌套） ===== */}
          <section className="wb-panel wb-right-panel" style={{ width: rightPanelWidth }}>
            <div className="wb-right-hd">
              <div className="wb-right-hd-top">
                <div>
                  <div className="wb-right-title">{l3Cfg.tableAlias}</div>
                  <div className="wb-right-sub" title={selectedL2Title}>
                    {selectedL2Title
                      ? activeL2Records.length > 1
                        ? `${selectedL2Title}（含 ${activeL2Records.length - 1} 条子记录汇总）`
                        : selectedL2Title
                      : `请在中间选择一条${l2Cfg.tableAlias}`}
                  </div>
                </div>
                {selectedL2Record && (
                  <button
                    type="button"
                    className="wb-link-btn"
                    onClick={() => setDetailModalOpen(true)}
                  >
                    关联资料 <IconChevronRight size="extra-small" />
                  </button>
                )}
              </div>

              {selectedL2Record && (
                <div className="wb-right-hd-bar">
                  <span className="wb-right-count">
                    {filteredL3Records.length} 条{l3Cfg.tableAlias} · {totalL4ForSelectedL2} 条
                    {l4Cfg.tableAlias}
                  </span>
                  {l3Cfg.enableAdd && permissions[2].canAdd && (
                    <button
                      type="button"
                      className="wb-soft-add-btn"
                      onClick={() => openAddModal(2)}
                    >
                      <IconPlus size="extra-small" />
                      <span>添加{l3Cfg.tableAlias}</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="wb-right-body">
              {!selectedL2Record ? (
                <div className="wb-empty-center">
                  <Empty description={`请在中间选择一条${l2Cfg.tableAlias}`} />
                </div>
              ) : filteredL3Records.length === 0 ? (
                <div className="wb-empty-center">
                  <Empty description={`暂无${l3Cfg.tableAlias}记录`} />
                  {l3Cfg.enableAdd && permissions[2].canAdd && (
                    <Button
                      size="small"
                      className="wb-primary-btn"
                      icon={<IconPlus size="small" />}
                      onClick={() => openAddModal(2)}
                    >
                      {l3Cfg.addButtonText || `新增${l3Cfg.tableAlias}`}
                    </Button>
                  )}
                </div>
              ) : (
                <div className="wb-l3-cards">
                  {filteredL3Records.map((r3) => {
                    const r3Title =
                      formatCellValue(
                        r3.fields?.[l3Cfg.titleFieldId],
                        l3FieldsMap.get(l3Cfg.titleFieldId)
                      ) || '未命名';
                    const r3Status = l3Cfg.statusFieldId
                      ? formatCellValue(
                          r3.fields?.[l3Cfg.statusFieldId],
                          l3FieldsMap.get(l3Cfg.statusFieldId)
                        )
                      : '';
                    const childL4s = getL4RecordsForL3(r3);
                    const isL4Folded = Boolean(collapsedL3Cards[r3.recordId]);
                    const isL3Sel = selectedL3Id === r3.recordId;

                    // 分离普通紧凑字段与备注类长文本字段
                    const regularL3Fields: FieldDisplayConfig[] = [];
                    const noteL3Fields: FieldDisplayConfig[] = [];
                    for (const df of l3VisFields) {
                      if (
                        df.fieldId === l3Cfg.titleFieldId ||
                        df.fieldId === l3Cfg.statusFieldId ||
                        df.fieldId === l3Cfg.checkboxFieldId
                      ) {
                        continue;
                      }
                      const fname = getFieldLabel(df, l3FieldsMap);
                      if (/备注|说明|复盘|详情|记录/.test(fname)) {
                        noteL3Fields.push(df);
                      } else {
                        regularL3Fields.push(df);
                      }
                    }

                    const gridCols = l3Cfg.cardGridColumns || 4;

                    return (
                      <div
                        key={r3.recordId}
                        className={`wb-l3-card ${isL3Sel ? 'active' : ''}`}
                        onClick={() => setSelectedL3Id(r3.recordId)}
                      >
                        {/* 三级卡片头部 */}
                        <div className="wb-l3-card-hd">
                          <div className="wb-l3-card-title-wrap">
                            <span className="wb-l3-card-title">{r3Title}</span>
                          </div>
                          <div
                            className="wb-l3-card-badges"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {l3Cfg.checkboxFieldId && (
                              <label className="wb-inline-check">
                                <Checkbox
                                  checked={Boolean(r3.fields?.[l3Cfg.checkboxFieldId])}
                                  disabled={!permissions[2].canEdit}
                                  onChange={(e) =>
                                    handleToggleCheckbox(
                                      2,
                                      r3,
                                      l3Cfg.checkboxFieldId!,
                                      Boolean(e.target.checked)
                                    )
                                  }
                                />
                                <span>
                                  {l3FieldsMap.get(l3Cfg.checkboxFieldId)?.name || '完成'}
                                </span>
                              </label>
                            )}
                            {r3Status && (
                              <Tag
                                size="small"
                                type="light"
                                color={pickSemiTagColor(r3Status)}
                              >
                                {r3Status}
                              </Tag>
                            )}
                            {l3Cfg.enableEdit && permissions[2].canEdit && (
                              <button
                                type="button"
                                className="wb-mini-icon-btn"
                                title="编辑"
                                onClick={() => openEditModal(2, r3)}
                              >
                                <IconEdit size="extra-small" />
                              </button>
                            )}
                            {permissions[2].canEdit && (
                              <Popconfirm
                                title={`确认删除这条${l3Cfg.tableAlias}？`}
                                onConfirm={() => handleDeleteRecord(2, r3)}
                              >
                                <button
                                  type="button"
                                  className="wb-mini-icon-btn danger"
                                  title="删除"
                                >
                                  <IconDelete size="extra-small" />
                                </button>
                              </Popconfirm>
                            )}
                          </div>
                        </div>

                        {/* 三级紧凑网格字段 */}
                        {regularL3Fields.length > 0 && (
                          <div
                            className="wb-l3-grid"
                            style={{ gridTemplateColumns: `repeat(${gridCols}, minmax(0, 1fr))` }}
                          >
                            {regularL3Fields.map((df) => {
                              const val = formatCellValue(
                                r3.fields?.[df.fieldId],
                                l3FieldsMap.get(df.fieldId)
                              );
                              return (
                                <div key={df.fieldId} className="wb-l3-kv">
                                  <div className="wb-l3-k">{getFieldLabel(df, l3FieldsMap)}</div>
                                  <div className="wb-l3-v" title={val}>
                                    {val || <span className="wb-muted">-</span>}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* 三级备注灰条 */}
                        {noteL3Fields.map((df) => {
                          const val = formatCellValue(
                            r3.fields?.[df.fieldId],
                            l3FieldsMap.get(df.fieldId)
                          );
                          if (!val) return null;
                          return (
                            <div key={df.fieldId} className="wb-l3-note">
                              <span className="wb-l3-note-k">
                                {getFieldLabel(df, l3FieldsMap)}：
                              </span>
                              <span>{val}</span>
                            </div>
                          );
                        })}

                        {/* ===== 内嵌四级表区域（就在三级卡片内部！） ===== */}
                        <div
                          className="wb-l4-nested"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="wb-l4-nested-hd">
                            <button
                              type="button"
                              className="wb-l4-toggle"
                              onClick={() =>
                                setCollapsedL3Cards((prev) => ({
                                  ...prev,
                                  [r3.recordId]: !prev[r3.recordId],
                                }))
                              }
                            >
                              {isL4Folded ? (
                                <IconChevronRight size="extra-small" />
                              ) : (
                                <IconChevronDown size="extra-small" />
                              )}
                              <span>
                                {l4Cfg.tableAlias} · {childL4s.length}
                              </span>
                            </button>

                            {l4Cfg.enableAdd && permissions[3].canAdd && (
                              <button
                                type="button"
                                className="wb-l4-add-link"
                                onClick={() => openAddModal(3, r3.recordId)}
                              >
                                + 添加{l4Cfg.tableAlias}
                              </button>
                            )}
                          </div>

                          {!isL4Folded && (
                            <div className="wb-l4-list">
                              {childL4s.length === 0 ? (
                                <div className="wb-l4-empty">
                                  暂无{l4Cfg.tableAlias}
                                </div>
                              ) : (
                                childL4s.map((r4) => {
                                  const r4Title =
                                    formatCellValue(
                                      r4.fields?.[l4Cfg.titleFieldId],
                                      l4FieldsMap.get(l4Cfg.titleFieldId)
                                    ) || '未命名';
                                  const r4Regular: FieldDisplayConfig[] = [];
                                  const r4Notes: FieldDisplayConfig[] = [];
                                  for (const df of l4VisFields) {
                                    if (df.fieldId === l4Cfg.titleFieldId) continue;
                                    const lbl = getFieldLabel(df, l4FieldsMap);
                                    if (/效果|备注|说明|详情|内容/.test(lbl)) {
                                      r4Notes.push(df);
                                    } else {
                                      r4Regular.push(df);
                                    }
                                  }

                                  return (
                                    <div key={r4.recordId} className="wb-l4-item">
                                      <div className="wb-l4-item-top">
                                        <div className="wb-l4-item-meta">
                                          <span className="wb-l4-item-title">{r4Title}</span>
                                          {r4Regular.slice(0, 3).map((df) => {
                                            const v = formatCellValue(
                                              r4.fields?.[df.fieldId],
                                              l4FieldsMap.get(df.fieldId)
                                            );
                                            if (!v) return null;
                                            return (
                                              <span
                                                key={df.fieldId}
                                                className="wb-l4-chip"
                                                title={getFieldLabel(df, l4FieldsMap)}
                                              >
                                                {v}
                                              </span>
                                            );
                                          })}
                                        </div>
                                        <div className="wb-l4-item-ops">
                                          {l4Cfg.enableEdit && permissions[3].canEdit && (
                                            <button
                                              type="button"
                                              className="wb-mini-icon-btn"
                                              title="编辑"
                                              onClick={() => openEditModal(3, r4)}
                                            >
                                              <IconEdit size="extra-small" />
                                            </button>
                                          )}
                                          {permissions[3].canEdit && (
                                            <Popconfirm
                                              title={`确认删除这条${l4Cfg.tableAlias}？`}
                                              onConfirm={() => handleDeleteRecord(3, r4)}
                                            >
                                              <button
                                                type="button"
                                                className="wb-mini-icon-btn danger"
                                                title="删除"
                                              >
                                                <IconDelete size="extra-small" />
                                              </button>
                                            </Popconfirm>
                                          )}
                                        </div>
                                      </div>

                                      {r4Notes.map((df) => {
                                        const v = formatCellValue(
                                          r4.fields?.[df.fieldId],
                                          l4FieldsMap.get(df.fieldId)
                                        );
                                        if (!v) return null;
                                        return (
                                          <div key={df.fieldId} className="wb-l4-item-note">
                                            {v}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  );
                                })
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>

      {/* ===== 配置模式右侧边栏 ===== */}
      {isAppConfigMode && (
        <ConfigSidebar
          config={config}
          bases={bases}
          tables={tables}
          saving={savingConfig}
          configError={configError}
          onChangeBase={handleChangeBase}
          onChangeConfig={handleConfigChange}
          onAutoDetect={() => {
            const next = detectFourTableConfig(config.baseToken, tables);
            handleConfigChange(next);
            Toast.success('已重新自动识别四表关联');
          }}
          onSave={handleSaveConfig}
        />
      )}

      {/* ===== 新增 / 编辑记录弹窗 ===== */}
      {modalState && (
        <AddRecordModal
          open={Boolean(modalState)}
          mode={modalState.mode}
          table={tablesByLevel[modalState.level]}
          levelCfg={config.levels[modalState.level]}
          initialRecord={modalState.record}
          parentTitle={modalParentContext.title}
          parentAlias={modalParentContext.alias}
          users={users}
          submitting={submittingRecord}
          onClose={() => setModalState(null)}
          onSubmit={handleSubmitModal}
        />
      )}

      {/* ===== 1 → 2 → 3 → 4 全景关联资料弹窗 ===== */}
      <DetailModal
        open={detailModalOpen}
        config={config}
        tablesByLevel={tablesByLevel}
        fieldsMapByLevel={fieldsMapByLevel}
        visibleFieldsByLevel={visibleFieldsByLevel}
        permissions={permissions}
        l1Record={parentL1OfSelectedL2}
        l2Record={selectedL2Record}
        l3Records={filteredL3Records}
        getL4RecordsForL3={getL4RecordsForL3}
        onClose={() => setDetailModalOpen(false)}
        onAddRecord={(lvl, p3Id) => openAddModal(lvl, p3Id)}
        onEditRecord={(lvl, rec) => openEditModal(lvl, rec)}
        onDeleteRecord={(lvl, rec) => handleDeleteRecord(lvl, rec)}
      />
    </div>
  );
}

export default App;
