import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { bitable, dashboard, DashboardState, ThemeModeType } from '@lark-base-open/js-sdk';
import {
  Button,
  Checkbox,
  Empty,
  Input,
  Popconfirm,
  Select,
  Spin,
  Tag,
  Toast,
  Tooltip,
  Typography,
} from '@douyinfe/semi-ui';
import {
  IconChevronLeft,
  IconChevronRight,
  IconDelete,
  IconEdit,
  IconPlus,
  IconSearch,
} from '@douyinfe/semi-icons';
import {
  BaseOption,
  FourTablePluginConfig,
  LevelIndex,
  LevelPermission,
  SimpleFieldMeta,
  SimpleRecord,
  SimpleTableMeta,
  UserOption,
} from './types/plugin';
import {
  buildFeishuFieldsPayload,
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

const STORAGE_KEY = 'feishu_four_table_plugin_cfg_v2';
const PAGE_SIZE = 100;

const DEFAULT_PERMS: [LevelPermission, LevelPermission, LevelPermission, LevelPermission] = [
  { readable: true, canAdd: true, canEdit: true },
  { readable: true, canAdd: true, canEdit: true },
  { readable: true, canAdd: true, canEdit: true },
  { readable: true, canAdd: true, canEdit: true },
];

function getDefaultColWidth(field?: SimpleFieldMeta, isTitle?: boolean): number {
  if (isTitle) return 156;
  if (!field) return 118;
  if (field.type === FT.Checkbox) return 80;
  if (field.type === FT.Number) return 94;
  if (field.type === FT.SingleSelect) return 102;
  if (field.type === FT.DateTime || field.type === FT.CreatedTime) return 106;
  return 126;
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

  // Active selections across the 4 levels (left -> right)
  const [selectedL1Id, setSelectedL1Id] = useState<string | null>(null);
  const [selectedL2Id, setSelectedL2Id] = useState<string | null>(null);
  const [selectedL3Id, setSelectedL3Id] = useState<string | null>(null);

  // Search & filter states
  const [l1Search, setL1Search] = useState('');
  const [l2Search, setL2Search] = useState('');
  const [l2FilterVal, setL2FilterVal] = useState<string>('');
  const [l2Page, setL2Page] = useState(1);
  const [l1Collapsed, setL1Collapsed] = useState(false);

  // Resizable layout states
  const [l1Width, setL1Width] = useState<number>(230);
  const [rightPanelWidth, setRightPanelWidth] = useState<number>(390);
  const [l3HeightPercent, setL3HeightPercent] = useState<number>(52);
  const [l2ColumnWidths, setL2ColumnWidths] = useState<Record<string, number>>({});
  const [isResizing, setIsResizing] = useState(false);

  // Add / Edit modal states
  const [modalState, setModalState] = useState<{
    mode: 'add' | 'edit';
    level: LevelIndex;
    record?: SimpleRecord | null;
  } | null>(null);
  const [submittingRecord, setSubmittingRecord] = useState(false);

  const activeBaseRef = useRef<any>(null);
  const activeDashRef = useRef<any>(null);
  const workbenchRef = useRef<HTMLDivElement | null>(null);
  const rightStackRef = useRef<HTMLDivElement | null>(null);

  // Sync Feishu host light/dark theme automatically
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

  /** Load records and permissions for all 4 configured tables */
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

  /** Full workspace initializer (safe in both Config/Create mode and View mode) */
  const initWorkspace = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const ws: any = (bitable as any).workspace;
      const topDash: any = (bitable as any).dashboard || dashboard;
      const dashState = topDash?.state;
      const inConfigMode =
        dashState === DashboardState.Create || dashState === DashboardState.Config;
      setIsAppConfigMode(inConfigMode);

      // 1. Read saved customConfig from Feishu Dashboard or localStorage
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

      // 2. Resolve Base instance WITHOUT calling getBaseList() in View mode if baseToken is known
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
          // fallback
        }
      }

      if (ws?.getBitable && (activeBaseToken || baseList.length > 0)) {
        if (!activeBaseToken && baseList.length > 0) {
          activeBaseToken = baseList[0].token;
        }
        const bitableInst = await ws.getBitable(activeBaseToken);
        baseInst = bitableInst?.base || bitableInst;
        activeDashRef.current = bitableInst?.dashboard || topDash;
      } else {
        baseInst = bitable.base;
        activeDashRef.current = topDash;
      }

      activeBaseRef.current = baseInst;

      // 3. Load table metadata safely (View mode skips getTableMetaList!)
      const savedTableIds = savedCfg ? savedCfg.levels.map((l) => l.tableId).filter(Boolean) : [];
      const tblList = await loadTablesSafely(baseInst, savedTableIds, inConfigMode);

      if (tblList.length === 0 && !savedCfg) {
        throw new Error('NO_FEISHU_HOST');
      }

      const finalCfg: FourTablePluginConfig =
        savedCfg && savedCfg.levels.some((l) => tblList.some((t) => t.id === l.tableId))
          ? {
              ...savedCfg,
              configVersion: 2,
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
      setL1Width(finalCfg.l1Width || 230);
      setRightPanelWidth(finalCfg.rightPanelWidth || 390);
      setL3HeightPercent(finalCfg.l3HeightPercent || 52);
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
        setTables(DEMO_TABLES);
        const demoCfg = detectFourTableConfig('demo_base', DEMO_TABLES);
        setConfig(demoCfg);
        setL1Width(demoCfg.l1Width || 230);
        setRightPanelWidth(demoCfg.rightPanelWidth || 390);
        setL3HeightPercent(demoCfg.l3HeightPercent || 52);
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

  /** Switch Bitable source in App Mode */
  const handleChangeBase = async (nextToken: string) => {
    const ws: any = (bitable as any).workspace;
    if (!ws?.getBitable || !nextToken) return;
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
      setSelectedL1Id(null);
      setSelectedL2Id(null);
      setSelectedL3Id(null);
      await loadRecordsAndPermissions(baseInst, autoCfg, tblList);
    } catch {
      Toast.error('切换多维表格失败，请检查权限');
    } finally {
      setLoading(false);
    }
  };

  /** Reload records when user changes bound table IDs in config */
  const handleConfigChange = async (nextCfg: FourTablePluginConfig) => {
    const prevIds = config?.levels.map((l) => l.tableId).join(',') || '';
    const nextIds = nextCfg.levels.map((l) => l.tableId).join(',');
    setConfig(nextCfg);
    persistLocal(nextCfg);
    if (prevIds !== nextIds && !isDemoMode && activeBaseRef.current) {
      await loadRecordsAndPermissions(activeBaseRef.current, nextCfg, tables);
    }
  };

  /** Save config to Feishu App Mode */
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

  // ===== Drag Resizers =====
  const startL1Resize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = l1Width;
    let latest = startW;
    setIsResizing(true);
    const onMove = (ev: MouseEvent) => {
      latest = Math.max(170, Math.min(360, Math.round(startW + (ev.clientX - startX))));
      setL1Width(latest);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      setIsResizing(false);
      patchConfig({ l1Width: latest });
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startRightResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = rightPanelWidth;
    const maxW = Math.max(420, Math.floor((workbenchRef.current?.clientWidth || window.innerWidth) * 0.58));
    let latest = startW;
    setIsResizing(true);
    const onMove = (ev: MouseEvent) => {
      latest = Math.max(290, Math.min(maxW, Math.round(startW + (startX - ev.clientX))));
      setRightPanelWidth(latest);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      setIsResizing(false);
      patchConfig({ rightPanelWidth: latest });
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startL3VerticalResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const rect = rightStackRef.current?.getBoundingClientRect();
    if (!rect || rect.height <= 0) return;
    let latest = l3HeightPercent;
    setIsResizing(true);
    const onMove = (ev: MouseEvent) => {
      const pct = ((ev.clientY - rect.top) / rect.height) * 100;
      latest = Math.max(24, Math.min(76, Math.round(pct)));
      setL3HeightPercent(latest);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      setIsResizing(false);
      patchConfig({ l3HeightPercent: latest });
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startL2ColResize = (e: React.MouseEvent, colKey: string, initialW: number) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    let latest = initialW;
    setIsResizing(true);
    const onMove = (ev: MouseEvent) => {
      latest = Math.max(60, Math.min(460, Math.round(initialW + (ev.clientX - startX))));
      setL2ColumnWidths((prev) => ({ ...prev, [colKey]: latest }));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      setIsResizing(false);
      setL2ColumnWidths((prev) => {
        const next = { ...prev, [colKey]: latest };
        patchConfig({ l2ColumnWidths: next });
        return next;
      });
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const resetL2ColWidth = (colKey: string) => {
    setL2ColumnWidths((prev) => {
      const next = { ...prev };
      delete next[colKey];
      patchConfig({ l2ColumnWidths: next });
      return next;
    });
  };

  // ===== Table & field maps =====
  const levelTables = useMemo(() => {
    if (!config) return [undefined, undefined, undefined, undefined];
    return config.levels.map((l) => tables.find((t) => t.id === l.tableId));
  }, [config, tables]);

  const levelFieldMaps = useMemo(
    () =>
      levelTables.map((tbl) => {
        const m = new Map<string, SimpleFieldMeta>();
        tbl?.fields.forEach((f) => m.set(f.id, f));
        return m;
      }),
    [levelTables]
  );

  const l1Records = useMemo(
    () => (config?.levels[0].tableId ? recordsByTable[config.levels[0].tableId] || [] : []),
    [config, recordsByTable]
  );
  const l2RecordsAll = useMemo(
    () => (config?.levels[1].tableId ? recordsByTable[config.levels[1].tableId] || [] : []),
    [config, recordsByTable]
  );
  const l3RecordsAll = useMemo(
    () => (config?.levels[2].tableId ? recordsByTable[config.levels[2].tableId] || [] : []),
    [config, recordsByTable]
  );
  const l4RecordsAll = useMemo(
    () => (config?.levels[3].tableId ? recordsByTable[config.levels[3].tableId] || [] : []),
    [config, recordsByTable]
  );

  const getRecordTitle = useCallback(
    (levelIdx: LevelIndex, rec: SimpleRecord): string => {
      if (!config) return rec.recordId;
      const lvl = config.levels[levelIdx];
      const fMap = levelFieldMaps[levelIdx];
      const tfId = lvl.titleFieldId || levelTables[levelIdx]?.fields[0]?.id || '';
      return formatCellValue(rec.fields[tfId], fMap.get(tfId)) || '(未命名)';
    },
    [config, levelFieldMaps, levelTables]
  );

  // ===== Level 1 -> Level 2 child counts (dual-mode) =====
  const l2CountByL1Id = useMemo(() => {
    const counts = new Map<string, number>();
    if (!config || !config.levels[1].parentLinkFieldId) return counts;
    for (const parentRec of l1Records) {
      const matched = matchChildrenByParent(
        parentRec,
        l2RecordsAll,
        levelTables[0],
        levelTables[1],
        config.levels[1]
      );
      counts.set(parentRec.recordId, matched.length);
    }
    return counts;
  }, [config, l1Records, l2RecordsAll, levelTables]);

  const l1Filtered = useMemo(() => {
    const kw = l1Search.trim().toLowerCase();
    if (!kw) return l1Records;
    return l1Records.filter((r) => {
      if (getRecordTitle(0, r).toLowerCase().includes(kw)) return true;
      return (config?.levels[0].displayFields || []).some(
        (df) =>
          df.visible &&
          formatCellValue(r.fields[df.fieldId], levelFieldMaps[0].get(df.fieldId))
            .toLowerCase()
            .includes(kw)
      );
    });
  }, [l1Records, l1Search, getRecordTitle, config, levelFieldMaps]);

  const l1Grouped = useMemo(() => {
    const groupFid = config?.levels[0].groupOrFilterFieldId;
    if (!groupFid) return [{ groupName: '', items: l1Filtered }];
    const groups = new Map<string, SimpleRecord[]>();
    for (const r of l1Filtered) {
      const g = formatCellValue(r.fields[groupFid], levelFieldMaps[0].get(groupFid)) || '未分组';
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g)!.push(r);
    }
    return Array.from(groups.entries()).map(([groupName, items]) => ({ groupName, items }));
  }, [l1Filtered, config, levelFieldMaps]);

  const selectedL1Record = useMemo(
    () => l1Records.find((r) => r.recordId === selectedL1Id),
    [l1Records, selectedL1Id]
  );

  // ===== Level 2 scoped by selected L1 =====
  const l2ScopedByL1 = useMemo(() => {
    if (!config || !selectedL1Record || !config.levels[1].parentLinkFieldId) return l2RecordsAll;
    return matchChildrenByParent(
      selectedL1Record,
      l2RecordsAll,
      levelTables[0],
      levelTables[1],
      config.levels[1]
    );
  }, [l2RecordsAll, selectedL1Record, config, levelTables]);

  const l2FilterOptions = useMemo(() => {
    const filterFid = config?.levels[1].groupOrFilterFieldId;
    if (!filterFid) return [];
    const counts = new Map<string, number>();
    for (const r of l2ScopedByL1) {
      const label =
        formatCellValue(r.fields[filterFid], levelFieldMaps[1].get(filterFid)) || '未分类';
      counts.set(label, (counts.get(label) || 0) + 1);
    }
    return Array.from(counts.entries()).map(([label, count]) => ({ label, count }));
  }, [l2ScopedByL1, config, levelFieldMaps]);

  const l2Filtered = useMemo(() => {
    const filterFid = config?.levels[1].groupOrFilterFieldId;
    const kw = l2Search.trim().toLowerCase();
    return l2ScopedByL1.filter((r) => {
      if (l2FilterVal && filterFid) {
        const label =
          formatCellValue(r.fields[filterFid], levelFieldMaps[1].get(filterFid)) || '未分类';
        if (label !== l2FilterVal) return false;
      }
      if (!kw) return true;
      if (getRecordTitle(1, r).toLowerCase().includes(kw)) return true;
      return (config?.levels[1].displayFields || []).some(
        (df) =>
          df.visible &&
          formatCellValue(r.fields[df.fieldId], levelFieldMaps[1].get(df.fieldId))
            .toLowerCase()
            .includes(kw)
      );
    });
  }, [l2ScopedByL1, l2FilterVal, l2Search, config, levelFieldMaps, getRecordTitle]);

  const l2TotalPages = Math.max(1, Math.ceil(l2Filtered.length / PAGE_SIZE));
  const safeL2Page = Math.min(l2Page, l2TotalPages);
  const l2PageItems = useMemo(() => {
    const start = (safeL2Page - 1) * PAGE_SIZE;
    return l2Filtered.slice(start, start + PAGE_SIZE);
  }, [l2Filtered, safeL2Page]);

  useEffect(() => {
    if (l2Filtered.length === 0) {
      setSelectedL2Id(null);
      return;
    }
    if (!selectedL2Id || !l2Filtered.some((r) => r.recordId === selectedL2Id)) {
      setSelectedL2Id(l2Filtered[0].recordId);
    }
  }, [l2Filtered, selectedL2Id]);

  const selectedL2Record = useMemo(
    () => l2RecordsAll.find((r) => r.recordId === selectedL2Id),
    [l2RecordsAll, selectedL2Id]
  );

  // ===== Level 3 scoped by selected L2 =====
  const l3Linked = useMemo(() => {
    if (!config || !selectedL2Record || !config.levels[2].parentLinkFieldId) return [];
    return matchChildrenByParent(
      selectedL2Record,
      l3RecordsAll,
      levelTables[1],
      levelTables[2],
      config.levels[2]
    );
  }, [l3RecordsAll, selectedL2Record, config, levelTables]);

  useEffect(() => {
    if (l3Linked.length === 0) {
      setSelectedL3Id(null);
      return;
    }
    if (!selectedL3Id || !l3Linked.some((r) => r.recordId === selectedL3Id)) {
      setSelectedL3Id(l3Linked[0].recordId);
    }
  }, [l3Linked, selectedL3Id]);

  const selectedL3Record = useMemo(
    () => l3Linked.find((r) => r.recordId === selectedL3Id),
    [l3Linked, selectedL3Id]
  );

  // ===== Level 4 scoped by selected L3 =====
  const l4Linked = useMemo(() => {
    if (!config || !selectedL3Record || !config.levels[3].parentLinkFieldId) return [];
    return matchChildrenByParent(
      selectedL3Record,
      l4RecordsAll,
      levelTables[2],
      levelTables[3],
      config.levels[3]
    );
  }, [l4RecordsAll, selectedL3Record, config, levelTables]);

  // ===== Create / Edit / Toggle Checkbox / Delete =====
  const handleSubmitModal = async (valuesByFieldId: Record<string, any>) => {
    if (!config || !modalState) return;
    const { mode, level, record } = modalState;
    const lvl = config.levels[level];
    const tblMeta = levelTables[level];
    if (!lvl.tableId || !tblMeta) return;

    setSubmittingRecord(true);
    try {
      if (mode === 'edit' && record) {
        const allowed = new Set(lvl.editableFieldIds || []);
        const fieldsToWrite = buildFeishuFieldsPayload(tblMeta, valuesByFieldId, allowed, true);
        if (isDemoMode) {
          setRecordsByTable((prev) => ({
            ...prev,
            [lvl.tableId]: (prev[lvl.tableId] || []).map((r) =>
              r.recordId === record.recordId
                ? { ...r, fields: { ...r.fields, ...fieldsToWrite } }
                : r
            ),
          }));
        } else if (activeBaseRef.current && Object.keys(fieldsToWrite).length > 0) {
          const tbl = await activeBaseRef.current.getTableById(lvl.tableId);
          await tbl.setRecord(record.recordId, { fields: fieldsToWrite });
          setRecordsByTable((prev) => ({
            ...prev,
            [lvl.tableId]: (prev[lvl.tableId] || []).map((r) =>
              r.recordId === record.recordId
                ? { ...r, fields: { ...r.fields, ...fieldsToWrite } }
                : r
            ),
          }));
        }
        Toast.success('已保存修改');
      } else {
        const fieldsToWrite = buildFeishuFieldsPayload(tblMeta, valuesByFieldId, undefined, false);
        const parentRec =
          level === 1
            ? selectedL1Record
            : level === 2
              ? selectedL2Record
              : level === 3
                ? selectedL3Record
                : undefined;

        if (parentRec && lvl.parentLinkFieldId) {
          const childLinkField = tblMeta.fields.find((f) => f.id === lvl.parentLinkFieldId);
          if (isLinkField(childLinkField)) {
            fieldsToWrite[lvl.parentLinkFieldId] = isDemoMode
              ? [{ record_id: parentRec.recordId }]
              : [parentRec.recordId];
          } else if (childLinkField && level > 0) {
            const pTable = levelTables[level - 1];
            const pMatchFid =
              lvl.parentMatchFieldId ||
              pTable?.fields.find((f) => f.isPrimary)?.id ||
              pTable?.fields[0]?.id ||
              '';
            const pVal = formatCellValue(
              parentRec.fields[pMatchFid],
              levelFieldMaps[level - 1].get(pMatchFid)
            );
            if (pVal) fieldsToWrite[lvl.parentLinkFieldId] = [{ type: 'text', text: pVal }];
          }
        }

        if (isDemoMode) {
          const newRec: SimpleRecord = {
            recordId: `demo_${Date.now()}`,
            fields: fieldsToWrite,
          };
          setRecordsByTable((prev) => ({
            ...prev,
            [lvl.tableId]: [newRec, ...(prev[lvl.tableId] || [])],
          }));
          if (level === 0) setSelectedL1Id(newRec.recordId);
          if (level === 1) setSelectedL2Id(newRec.recordId);
          if (level === 2) setSelectedL3Id(newRec.recordId);
        } else if (activeBaseRef.current) {
          const tbl = await activeBaseRef.current.getTableById(lvl.tableId);
          const newRecId = await tbl.addRecord({ fields: fieldsToWrite });
          await loadRecordsAndPermissions(activeBaseRef.current, config, tables);
          if (typeof newRecId === 'string') {
            if (level === 0) setSelectedL1Id(newRecId);
            if (level === 1) setSelectedL2Id(newRecId);
            if (level === 2) setSelectedL3Id(newRecId);
          }
        }
        Toast.success(`已新增${lvl.tableAlias || '记录'}并自动关联`);
      }
      setModalState(null);
    } catch (err: any) {
      Toast.error(`操作失败：${err?.message || '请检查权限'}`);
      throw err;
    } finally {
      setSubmittingRecord(false);
    }
  };

  const handleToggleCheckbox = async (levelIdx: LevelIndex, rec: SimpleRecord) => {
    if (!config) return;
    const lvl = config.levels[levelIdx];
    const fid = lvl.checkboxFieldId;
    if (!fid || !permissions[levelIdx].canEdit) return;
    const nextVal = !Boolean(rec.fields[fid]);
    try {
      if (!isDemoMode && activeBaseRef.current) {
        const tbl = await activeBaseRef.current.getTableById(lvl.tableId);
        await tbl.setCellValue(fid, rec.recordId, nextVal);
      }
      setRecordsByTable((prev) => ({
        ...prev,
        [lvl.tableId]: (prev[lvl.tableId] || []).map((r) =>
          r.recordId === rec.recordId ? { ...r, fields: { ...r.fields, [fid]: nextVal } } : r
        ),
      }));
    } catch {
      Toast.error('更新勾选状态失败，请检查权限');
    }
  };

  const handleDeleteRecord = async (levelIdx: LevelIndex, recordId: string) => {
    if (!config || !permissions[levelIdx].canEdit) return;
    const lvl = config.levels[levelIdx];
    if (!lvl.tableId) return;
    try {
      if (isDemoMode) {
        setRecordsByTable((prev) => ({
          ...prev,
          [lvl.tableId]: (prev[lvl.tableId] || []).filter((r) => r.recordId !== recordId),
        }));
      } else if (activeBaseRef.current) {
        const tbl = await activeBaseRef.current.getTableById(lvl.tableId);
        await tbl.deleteRecord(recordId);
        await loadRecordsAndPermissions(activeBaseRef.current, config, tables);
      }
      Toast.success('已删除记录');
    } catch {
      Toast.error('删除失败，请检查权限');
    }
  };

  if (loading && !config) {
    return (
      <div className="feishu-center-box" style={{ height: '100vh' }}>
        <Spin tip="正在从飞书多维表格加载四表联动数据..." />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="feishu-center-box" style={{ height: '100vh' }}>
        <Empty title="未能读取多维表格数据" description={loadError}>
          <Button theme="solid" type="primary" onClick={() => initWorkspace()}>
            重新加载
          </Button>
        </Empty>
      </div>
    );
  }

  if (!config) {
    return (
      <div className="feishu-center-box" style={{ height: '100vh' }}>
        <Empty title="未检测到多维表格数据" />
      </div>
    );
  }

  const [lvl1, lvl2, lvl3, lvl4] = config.levels;
  const l1VisibleFields = lvl1.displayFields.filter(
    (d) => d.visible && d.fieldId !== lvl1.titleFieldId && levelFieldMaps[0].has(d.fieldId)
  );
  const l2VisibleCols = lvl2.displayFields.filter(
    (d) => d.visible && levelFieldMaps[1].has(d.fieldId)
  );
  const l3VisibleFields = lvl3.displayFields.filter(
    (d) =>
      d.visible &&
      d.fieldId !== lvl3.titleFieldId &&
      d.fieldId !== lvl3.checkboxFieldId &&
      levelFieldMaps[2].has(d.fieldId)
  );
  const l4VisibleFields = lvl4.displayFields.filter(
    (d) =>
      d.visible &&
      d.fieldId !== lvl4.titleFieldId &&
      d.fieldId !== lvl4.checkboxFieldId &&
      levelFieldMaps[3].has(d.fieldId)
  );

  const canEditLevel = (idx: LevelIndex) =>
    config.levels[idx].enableEdit !== false &&
    permissions[idx].canEdit &&
    (config.levels[idx].editableFieldIds?.length || 0) > 0;

  const l2ResolvedWidths = (() => {
    const map: Record<string, number> = {};
    let total = 0;
    for (const col of l2VisibleCols) {
      const f = levelFieldMaps[1].get(col.fieldId);
      const w =
        l2ColumnWidths[col.fieldId] ||
        getDefaultColWidth(f, col.fieldId === lvl2.titleFieldId);
      map[col.fieldId] = w;
      total += w;
    }
    if (canEditLevel(1)) {
      total += 52;
    }
    return { map, total };
  })();

  const l2FilterFieldLabel = lvl2.groupOrFilterFieldId
    ? levelFieldMaps[1].get(lvl2.groupOrFilterFieldId)?.name || '筛选'
    : '';

  const renderCardList = (
    levelIdx: 2 | 3,
    records: SimpleRecord[],
    selectedId: string | null,
    onSelect?: (id: string) => void
  ) => {
    const lvl = config.levels[levelIdx];
    const fMap = levelFieldMaps[levelIdx];
    const perm = permissions[levelIdx];
    const visFields = levelIdx === 2 ? l3VisibleFields : l4VisibleFields;
    const gridCols = lvl.cardGridColumns || (levelIdx === 2 ? 4 : 3);
    const editable = canEditLevel(levelIdx);
    const checkboxFid = lvl.checkboxFieldId || '';
    const checkboxField = checkboxFid ? fMap.get(checkboxFid) : undefined;

    if (!perm.readable) {
      return (
        <div className="feishu-center-box" style={{ minHeight: 120 }}>
          <Empty
            title={`无权查看${lvl.tableAlias}`}
            description={perm.error || '请在飞书应用权限中开启查看权限'}
          />
        </div>
      );
    }

    if (records.length === 0) {
      return (
        <div className="feishu-center-box" style={{ minHeight: 110 }}>
          <Empty
            title={`暂无关联的${lvl.tableAlias}`}
            description={
              lvl.enableAdd !== false && perm.canAdd
                ? `点击右上角「${lvl.addButtonText || `新增${lvl.tableAlias}`}」新建`
                : undefined
            }
          />
        </div>
      );
    }

    return (
      <div className="card-list">
        {records.map((rec) => {
          const isSelected = selectedId === rec.recordId;
          const cardTitle = getRecordTitle(levelIdx, rec);
          const statusText = lvl.statusFieldId
            ? formatCellValue(rec.fields[lvl.statusFieldId], fMap.get(lvl.statusFieldId))
            : '';
          const checkedVal = checkboxFid ? Boolean(rec.fields[checkboxFid]) : false;

          return (
            <div
              key={rec.recordId}
              className={`feishu-detail-card ${isSelected ? 'card-active' : ''} ${onSelect ? 'clickable' : ''}`}
              onClick={() => onSelect?.(rec.recordId)}
            >
              <div className="resource-card-top">
                <div className="detail-title-pill">
                  <span className="detail-title-text" title={cardTitle}>
                    {cardTitle}
                  </span>
                  {editable && (
                    <Tooltip content="编辑记录">
                      <button
                        type="button"
                        className="detail-edit-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          setModalState({ mode: 'edit', level: levelIdx, record: rec });
                        }}
                      >
                        <IconEdit size="small" />
                      </button>
                    </Tooltip>
                  )}
                </div>

                <div className="resource-status-group">
                  {checkboxFid && (
                    <label
                      className={`detail-check-chip ${checkedVal ? 'checked' : ''}`}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Checkbox
                        checked={checkedVal}
                        disabled={!perm.canEdit}
                        onChange={() => handleToggleCheckbox(levelIdx, rec)}
                      />
                      <span>{checkboxField?.name || '已完成'}</span>
                    </label>
                  )}
                  {statusText && (
                    <Tag size="small" color={pickSemiTagColor(statusText)}>
                      {statusText}
                    </Tag>
                  )}
                  {levelIdx === 3 && perm.canEdit && (
                    <Popconfirm
                      title="确认删除该条记录？"
                      onConfirm={() => handleDeleteRecord(3, rec.recordId)}
                    >
                      <button
                        type="button"
                        className="detail-del-btn"
                        title="删除记录"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <IconDelete size="small" />
                      </button>
                    </Popconfirm>
                  )}
                </div>
              </div>

              {visFields.length > 0 && (
                <div
                  className="detail-kv-grid"
                  style={{ gridTemplateColumns: `repeat(${gridCols}, minmax(0, 1fr))` }}
                >
                  {visFields.map((df) => {
                    const f = fMap.get(df.fieldId);
                    const label = getFieldLabel(df, fMap);
                    const rawVal = formatCellValue(rec.fields[df.fieldId], f);
                    const isWide = rawVal.length > 24;
                    return (
                      <div
                        key={df.fieldId}
                        className={`detail-kv-item ${isWide ? 'wide' : ''}`}
                      >
                        <div className="metric-label" title={label}>
                          {label}
                        </div>
                        <div
                          className={`metric-val ${!rawVal ? 'is-empty' : ''}`}
                          title={rawVal}
                        >
                          {rawVal || '—'}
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
    );
  };

  const modalParentTitle =
    modalState?.mode === 'add'
      ? modalState.level === 1 && selectedL1Record
        ? getRecordTitle(0, selectedL1Record)
        : modalState.level === 2 && selectedL2Record
          ? getRecordTitle(1, selectedL2Record)
          : modalState.level === 3 && selectedL3Record
            ? getRecordTitle(2, selectedL3Record)
            : undefined
      : undefined;

  const modalParentAlias =
    modalState && modalState.level > 0
      ? config.levels[modalState.level - 1].tableAlias
      : undefined;

  const workbenchContent = (
    <div className={`feishu-app-shell ${isResizing ? 'is-resizing' : ''}`}>
      <div className="workbench-4" ref={workbenchRef}>
        {/* ================= 一级表（最左导航） ================= */}
        <section
          className={`feishu-panel l1-panel ${l1Collapsed ? 'collapsed' : ''}`}
          style={l1Collapsed ? undefined : { flex: `0 0 ${l1Width}px` }}
        >
          {l1Collapsed ? (
            <div className="l1-collapsed-bar">
              <Button
                size="small"
                theme="borderless"
                icon={<IconChevronRight />}
                onClick={() => setL1Collapsed(false)}
              />
              <span className="vertical-label">{lvl1.tableAlias || '一级表'}</span>
            </div>
          ) : (
            <>
              <div className="feishu-panel-header">
                <div className="panel-title-group">
                  <Typography.Title heading={6} style={{ margin: 0 }}>
                    {lvl1.tableAlias || '一级表'}
                  </Typography.Title>
                  <span className="detail-count-pill">{l1Records.length}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  {lvl1.enableAdd !== false && permissions[0].canAdd && (
                    <Tooltip content={lvl1.addButtonText || `新增${lvl1.tableAlias}`}>
                      <Button
                        size="small"
                        theme="borderless"
                        icon={<IconPlus size="small" />}
                        onClick={() => setModalState({ mode: 'add', level: 0 })}
                      />
                    </Tooltip>
                  )}
                  <Tooltip content="收起左侧栏">
                    <Button
                      size="small"
                      theme="borderless"
                      type="tertiary"
                      icon={<IconChevronLeft size="small" />}
                      onClick={() => setL1Collapsed(true)}
                    />
                  </Tooltip>
                </div>
              </div>

              <div className="l1-search-bar">
                <Input
                  size="small"
                  prefix={<IconSearch />}
                  showClear
                  placeholder={`搜索${lvl1.tableAlias || '一级表'}...`}
                  value={l1Search}
                  onChange={setL1Search}
                />
              </div>

              <div className="l1-list">
                {!permissions[0].readable ? (
                  <div className="feishu-center-box">
                    <Empty title={`无权查看${lvl1.tableAlias}`} />
                  </div>
                ) : (
                  <>
                    <div
                      className={`l1-item l1-all-item ${selectedL1Id === null ? 'active' : ''}`}
                      onClick={() => {
                        setSelectedL1Id(null);
                        setL2Page(1);
                        setL2FilterVal('');
                      }}
                    >
                      <div className="l1-item-top">
                        <span className="l1-item-title">全部{lvl1.tableAlias}</span>
                        <span className="detail-count-pill">{l2RecordsAll.length}</span>
                      </div>
                      <div className="l1-item-meta">
                        共 {l1Records.length} 个{lvl1.tableAlias}
                      </div>
                    </div>

                    {l1Grouped.map((grp) => (
                      <div key={grp.groupName || '__flat__'} className="l1-group">
                        {grp.groupName && (
                          <div className="l1-group-header">
                            <span>{grp.groupName}</span>
                            <span className="l1-group-count">{grp.items.length}</span>
                          </div>
                        )}
                        {grp.items.map((rec) => {
                          const active = selectedL1Id === rec.recordId;
                          const childCount = l2CountByL1Id.get(rec.recordId) || 0;
                          return (
                            <div
                              key={rec.recordId}
                              className={`l1-item ${active ? 'active' : ''}`}
                              onClick={() => {
                                setSelectedL1Id(rec.recordId);
                                setL2Page(1);
                                setL2FilterVal('');
                              }}
                            >
                              <div className="l1-item-top">
                                <span className="l1-item-title" title={getRecordTitle(0, rec)}>
                                  {getRecordTitle(0, rec)}
                                </span>
                                <span className="detail-count-pill">{childCount}</span>
                              </div>
                              {l1VisibleFields.length > 0 && (
                                <div className="l1-item-meta">
                                  {l1VisibleFields.map((df) => {
                                    const val = formatCellValue(
                                      rec.fields[df.fieldId],
                                      levelFieldMaps[0].get(df.fieldId)
                                    );
                                    if (!val) return null;
                                    return (
                                      <span key={df.fieldId} className="l1-meta-chip">
                                        {val}
                                      </span>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ))}
                  </>
                )}
              </div>
            </>
          )}
        </section>

        {!l1Collapsed && (
          <div
            className="split-resizer"
            title="拖动调整一级栏宽度"
            onMouseDown={startL1Resize}
          >
            <span className="split-resizer-grip" />
          </div>
        )}

        {/* ================= 二级表（中间主列表） ================= */}
        <section className="feishu-panel l2-panel">
          <div className="feishu-panel-header">
            <div className="panel-title-group">
              <Typography.Title heading={6} style={{ margin: 0 }}>
                {lvl2.tableAlias || '二级表'}
              </Typography.Title>
              <span className="detail-count-pill">{l2Filtered.length} 条</span>
              {selectedL1Record && (
                <Tag size="small" color="blue" closable onClose={() => setSelectedL1Id(null)}>
                  {getRecordTitle(0, selectedL1Record)}
                </Tag>
              )}
            </div>
            {lvl2.enableAdd !== false && permissions[1].canAdd && (
              <Button
                size="small"
                theme="solid"
                type="primary"
                icon={<IconPlus />}
                onClick={() => setModalState({ mode: 'add', level: 1 })}
              >
                {lvl2.addButtonText || `新增${lvl2.tableAlias}`}
              </Button>
            )}
          </div>

          {/* 顶部横向筛选栏（无导出、无刷新、无表配置） */}
          <div className="l2-filter-bar">
            <Input
              size="small"
              prefix={<IconSearch />}
              showClear
              style={{ width: 190 }}
              placeholder={`搜索${lvl2.tableAlias || '记录'}...`}
              value={l2Search}
              onChange={(v) => {
                setL2Search(v);
                setL2Page(1);
              }}
            />
            {lvl2.groupOrFilterFieldId && (
              <Select
                size="small"
                filter
                showClear
                style={{ minWidth: 130, maxWidth: 185 }}
                placeholder={`${l2FilterFieldLabel}：全部`}
                value={l2FilterVal || undefined}
                onChange={(v) => {
                  setL2FilterVal(v ? String(v) : '');
                  setL2Page(1);
                }}
                optionList={l2FilterOptions.map((o) => ({
                  value: o.label,
                  label: `${l2FilterFieldLabel}：${o.label} (${o.count})`,
                }))}
              />
            )}
            {(l2Search || l2FilterVal) && (
              <Button
                size="small"
                theme="borderless"
                type="tertiary"
                onClick={() => {
                  setL2Search('');
                  setL2FilterVal('');
                }}
              >
                重置
              </Button>
            )}
          </div>

          <div className="table-scroll">
            {!permissions[1].readable ? (
              <div className="feishu-center-box" style={{ minHeight: 200 }}>
                <Empty
                  title={`无权查看${lvl2.tableAlias}`}
                  description={permissions[1].error}
                />
              </div>
            ) : (
              <table
                className="data-table"
                style={{ width: Math.max(l2ResolvedWidths.total, 100), minWidth: '100%' }}
              >
                <colgroup>
                  {l2VisibleCols.map((col) => (
                    <col
                      key={col.fieldId}
                      style={{ width: l2ResolvedWidths.map[col.fieldId] }}
                    />
                  ))}
                  {canEditLevel(1) && <col style={{ width: 52 }} />}
                </colgroup>
                <thead>
                  <tr>
                    {l2VisibleCols.map((col) => {
                      const f = levelFieldMaps[1].get(col.fieldId);
                      const isNum = f?.type === FT.Number;
                      const label = getFieldLabel(col, levelFieldMaps[1]);
                      return (
                        <th key={col.fieldId} className={isNum ? 'num' : ''} title={label}>
                          <div className="th-inner ellipsis">{label}</div>
                          <span
                            className="col-resize-handle"
                            title="拖动调整列宽，双击恢复默认"
                            onMouseDown={(e) =>
                              startL2ColResize(e, col.fieldId, l2ResolvedWidths.map[col.fieldId])
                            }
                            onDoubleClick={() => resetL2ColWidth(col.fieldId)}
                          />
                        </th>
                      );
                    })}
                    {canEditLevel(1) && (
                      <th style={{ textAlign: 'center' }}>
                        <div className="th-inner">操作</div>
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {l2PageItems.length === 0 ? (
                    <tr>
                      <td
                        colSpan={l2VisibleCols.length + (canEditLevel(1) ? 1 : 0)}
                        className="table-empty"
                      >
                        暂无符合条件的{lvl2.tableAlias}
                      </td>
                    </tr>
                  ) : (
                    l2PageItems.map((rec) => {
                      const active = selectedL2Id === rec.recordId;
                      return (
                        <tr
                          key={rec.recordId}
                          className={active ? 'row-active' : ''}
                          onClick={() => setSelectedL2Id(rec.recordId)}
                        >
                          {l2VisibleCols.map((col) => {
                            const f = levelFieldMaps[1].get(col.fieldId);
                            const val = formatCellValue(rec.fields[col.fieldId], f);
                            const isNum = f?.type === FT.Number;
                            const isSelect = f?.type === FT.SingleSelect;
                            const isTitle = col.fieldId === lvl2.titleFieldId;
                            return (
                              <td
                                key={col.fieldId}
                                className={
                                  isNum ? 'num' : isTitle ? 'ellipsis title-cell' : 'ellipsis'
                                }
                                title={val}
                              >
                                {isSelect && val ? (
                                  <Tag size="small" color={pickSemiTagColor(val)}>
                                    {val}
                                  </Tag>
                                ) : (
                                  val || <span className="muted">—</span>
                                )}
                              </td>
                            );
                          })}
                          {canEditLevel(1) && (
                            <td style={{ textAlign: 'center' }}>
                              <Tooltip content="编辑">
                                <button
                                  type="button"
                                  className="detail-edit-btn"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setModalState({ mode: 'edit', level: 1, record: rec });
                                  }}
                                >
                                  <IconEdit size="small" />
                                </button>
                              </Tooltip>
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            )}
          </div>

          {l2TotalPages > 1 && (
            <div className="pagination">
              <Typography.Text type="tertiary" size="small">
                第 {safeL2Page} / {l2TotalPages} 页（共 {l2Filtered.length} 条）
              </Typography.Text>
              <div className="page-btns">
                <Button
                  size="small"
                  disabled={safeL2Page <= 1}
                  onClick={() => setL2Page((p) => Math.max(1, p - 1))}
                >
                  上一页
                </Button>
                <Button
                  size="small"
                  disabled={safeL2Page >= l2TotalPages}
                  onClick={() => setL2Page((p) => Math.min(l2TotalPages, p + 1))}
                >
                  下一页
                </Button>
              </div>
            </div>
          )}
        </section>

        {/* 左右分栏分隔条 */}
        <div
          className="split-resizer"
          title="左右拖动调整右侧面板宽度"
          onMouseDown={startRightResize}
        >
          <span className="split-resizer-grip" />
        </div>

        {/* ================= 右侧上下联动：三级表（上） + 四级表（下） ================= */}
        <div
          className="right-stack"
          ref={rightStackRef}
          style={{ flex: `0 0 ${rightPanelWidth}px` }}
        >
          {/* 三级表（右上） */}
          <section
            className="feishu-panel l3-panel"
            style={{ flex: `0 0 ${l3HeightPercent}%` }}
          >
            <div className="feishu-panel-header">
              <div className="panel-title-group">
                <Typography.Title heading={6} style={{ margin: 0 }}>
                  {lvl3.tableAlias || '三级表'}
                </Typography.Title>
                <span className="detail-count-pill">{l3Linked.length} 条</span>
              </div>
              {lvl3.enableAdd !== false && permissions[2].canAdd && (
                <Button
                  size="small"
                  theme="solid"
                  type="primary"
                  icon={<IconPlus />}
                  disabled={!selectedL2Record}
                  onClick={() => setModalState({ mode: 'add', level: 2 })}
                >
                  {lvl3.addButtonText || `新增${lvl3.tableAlias}`}
                </Button>
              )}
            </div>

            {selectedL2Record && (
              <div className="selected-context-bar">
                <Typography.Text type="tertiary" size="small">
                  当前{lvl2.tableAlias}：
                </Typography.Text>
                <Typography.Text strong size="small">
                  {getRecordTitle(1, selectedL2Record)}
                </Typography.Text>
              </div>
            )}

            <div className="detail-body">
              {selectedL2Record ? (
                renderCardList(2, l3Linked, selectedL3Id, (id) => setSelectedL3Id(id))
              ) : (
                <div className="feishu-center-box" style={{ minHeight: 110 }}>
                  <Typography.Text type="tertiary">
                    请在中间选择一条{lvl2.tableAlias}
                  </Typography.Text>
                </div>
              )}
            </div>
          </section>

          {/* 上下分栏分隔条 */}
          <div
            className="split-resizer-h"
            title="上下拖动调整三级/四级高度比例"
            onMouseDown={startL3VerticalResize}
          >
            <span className="split-resizer-grip-h" />
          </div>

          {/* 四级表（右下） */}
          <section className="feishu-panel l4-panel">
            <div className="feishu-panel-header">
              <div className="panel-title-group">
                <Typography.Title heading={6} style={{ margin: 0 }}>
                  {lvl4.tableAlias || '四级表'}
                </Typography.Title>
                <span className="detail-count-pill">{l4Linked.length} 条</span>
              </div>
              {lvl4.enableAdd !== false && permissions[3].canAdd && (
                <Button
                  size="small"
                  theme="solid"
                  type="primary"
                  icon={<IconPlus />}
                  disabled={!selectedL3Record}
                  onClick={() => setModalState({ mode: 'add', level: 3 })}
                >
                  {lvl4.addButtonText || `新增${lvl4.tableAlias}`}
                </Button>
              )}
            </div>

            {selectedL3Record && (
              <div className="selected-context-bar">
                <Typography.Text type="tertiary" size="small">
                  当前{lvl3.tableAlias}：
                </Typography.Text>
                <Typography.Text strong size="small">
                  {getRecordTitle(2, selectedL3Record)}
                </Typography.Text>
              </div>
            )}

            <div className="detail-body">
              {selectedL3Record ? (
                renderCardList(3, l4Linked, null)
              ) : (
                <div className="feishu-center-box" style={{ minHeight: 110 }}>
                  <Typography.Text type="tertiary">
                    请在上方选择一条{lvl3.tableAlias}
                  </Typography.Text>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>

      {/* 新增 / 二次编辑通用弹窗 */}
      {modalState && (
        <AddRecordModal
          open={Boolean(modalState)}
          mode={modalState.mode}
          table={levelTables[modalState.level]}
          levelCfg={config.levels[modalState.level]}
          initialRecord={modalState.record}
          parentTitle={modalParentTitle}
          parentAlias={modalParentAlias}
          users={users}
          submitting={submittingRecord}
          onClose={() => setModalState(null)}
          onSubmit={handleSubmitModal}
        />
      )}
    </div>
  );

  // Feishu App Plugin Create / Config state: Left live preview + 340px right config panel
  if (isAppConfigMode) {
    return (
      <div className="config-widget-dialog-container">
        <div className="config-widget-dialog-preview">{workbenchContent}</div>
        <ConfigSidebar
          config={config}
          bases={bases}
          tables={tables}
          saving={savingConfig}
          configError={configError}
          onChangeBase={handleChangeBase}
          onChangeConfig={handleConfigChange}
          onAutoDetect={() => {
            const auto = detectFourTableConfig(config.baseToken, tables);
            handleConfigChange(auto);
            Toast.info('已重新自动识别四表关联');
          }}
          onSave={handleSaveConfig}
        />
      </div>
    );
  }

  return workbenchContent;
}

export default App;
