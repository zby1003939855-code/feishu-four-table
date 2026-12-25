import React, { useMemo, useState } from 'react';
import {
  Button,
  Input,
  Select,
  Switch,
  TabPane,
  Tabs,
  Tag,
  Typography,
} from '@douyinfe/semi-ui';
import {
  IconArrowDown,
  IconArrowUp,
  IconRefresh,
  IconSearch,
} from '@douyinfe/semi-icons';
import {
  BaseOption,
  FourTablePluginConfig,
  LEVEL_LABELS,
  LevelConfig,
  LevelIndex,
  SimpleTableMeta,
} from '../types/plugin';
import {
  FT,
  getLinkTargetTableId,
  isLinkField,
  isWritableField,
  reconcileDisplayFields,
} from '../utils/bitableHelpers';

interface ConfigSidebarProps {
  config: FourTablePluginConfig;
  bases: BaseOption[];
  tables: SimpleTableMeta[];
  saving?: boolean;
  configError?: string;
  onChangeBase: (baseToken: string) => void;
  onChangeConfig: (next: FourTablePluginConfig) => void;
  onAutoDetect: () => void;
  onSave: () => void;
}

export const ConfigSidebar: React.FC<ConfigSidebarProps> = ({
  config,
  bases,
  tables,
  saving = false,
  configError = '',
  onChangeBase,
  onChangeConfig,
  onAutoDetect,
  onSave,
}) => {
  const [activeLevel, setActiveLevel] = useState<LevelIndex>(0);
  const [fieldKeyword, setFieldKeyword] = useState('');

  const levelCfg = config.levels[activeLevel];
  const currentTable = useMemo(
    () => tables.find((t) => t.id === levelCfg.tableId),
    [tables, levelCfg.tableId]
  );
  const parentTable = useMemo(
    () => (activeLevel > 0 ? tables.find((t) => t.id === config.levels[activeLevel - 1].tableId) : undefined),
    [tables, config.levels, activeLevel]
  );

  const fieldsMap = useMemo(() => {
    const m = new Map<string, SimpleTableMeta['fields'][number]>();
    currentTable?.fields.forEach((f) => m.set(f.id, f));
    return m;
  }, [currentTable]);

  const writableFields = useMemo(
    () => (currentTable?.fields || []).filter(isWritableField),
    [currentTable]
  );

  const checkboxFields = useMemo(
    () => (currentTable?.fields || []).filter((f) => f.type === FT.Checkbox),
    [currentTable]
  );

  const updateLevel = (patch: Partial<LevelConfig>) => {
    const nextLevels = [...config.levels] as FourTablePluginConfig['levels'];
    nextLevels[activeLevel] = { ...nextLevels[activeLevel], ...patch };
    onChangeConfig({ ...config, levels: nextLevels });
  };

  const handleSelectTable = (newTableId: string) => {
    const tbl = tables.find((t) => t.id === newTableId);
    if (!tbl) return;
    const autoLink =
      activeLevel > 0 && parentTable
        ? tbl.fields.find((f) => isLinkField(f) && getLinkTargetTableId(f) === parentTable.id)?.id ||
          ''
        : '';
    const displayFields = tbl.fields.map((f, idx) => ({
      fieldId: f.id,
      alias: '',
      visible: !isLinkField(f) && idx < 5,
    }));
    const editableIds = tbl.fields.filter(isWritableField).slice(0, 8).map((f) => f.id);
    updateLevel({
      tableId: newTableId,
      tableAlias: tbl.name,
      parentLinkFieldId: autoLink,
      parentMatchFieldId: parentTable?.fields.find((f) => f.isPrimary)?.id || parentTable?.fields[0]?.id || '',
      titleFieldId: tbl.fields[0]?.id || '',
      groupOrFilterFieldId: '',
      statusFieldId: '',
      checkboxFieldId: tbl.fields.find((f) => f.type === FT.Checkbox)?.id || '',
      displayFields,
      addButtonText: `新增${tbl.name}`,
      editableFieldIds: editableIds,
    });
  };

  const syncedDisplayFields = useMemo(() => {
    if (!currentTable) return [];
    return reconcileDisplayFields(levelCfg.displayFields, currentTable.fields);
  }, [currentTable, levelCfg.displayFields]);

  const visibleList = useMemo(
    () => syncedDisplayFields.filter((d) => d.visible),
    [syncedDisplayFields]
  );
  const hiddenList = useMemo(
    () => syncedDisplayFields.filter((d) => !d.visible),
    [syncedDisplayFields]
  );

  const toggleFieldVisible = (fieldId: string, nextVis: boolean) => {
    const next = syncedDisplayFields.map((df) =>
      df.fieldId === fieldId ? { ...df, visible: nextVis } : df
    );
    updateLevel({ displayFields: next });
  };

  const changeFieldAlias = (fieldId: string, alias: string) => {
    const next = syncedDisplayFields.map((df) =>
      df.fieldId === fieldId ? { ...df, alias } : df
    );
    updateLevel({ displayFields: next });
  };

  const moveVisibleField = (fieldId: string, dir: -1 | 1) => {
    const vis = syncedDisplayFields.filter((d) => d.visible);
    const hid = syncedDisplayFields.filter((d) => !d.visible);
    const idx = vis.findIndex((d) => d.fieldId === fieldId);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= vis.length) return;
    const [moved] = vis.splice(idx, 1);
    vis.splice(target, 0, moved);
    updateLevel({ displayFields: [...vis, ...hid] });
  };

  const selectedParentLinkField = currentTable?.fields.find(
    (f) => f.id === levelCfg.parentLinkFieldId
  );
  const isParentLinkType = isLinkField(selectedParentLinkField);
  const parentPrimaryField =
    parentTable?.fields.find((f) => f.isPrimary) || parentTable?.fields[0];

  const sortedLinkOptions = useMemo(() => {
    if (!currentTable) return [];
    const exactLinks = currentTable.fields.filter(
      (f) => isLinkField(f) && parentTable && getLinkTargetTableId(f) === parentTable.id
    );
    const otherLinks = currentTable.fields.filter(
      (f) => isLinkField(f) && !exactLinks.some((e) => e.id === f.id)
    );
    const freeFields = currentTable.fields.filter((f) => !isLinkField(f));
    return [...exactLinks, ...otherLinks, ...freeFields].map((f) => ({
      value: f.id,
      label: isLinkField(f)
        ? `${f.name}（${f.type === FT.DuplexLink ? '双向关联' : '单向关联'}）`
        : `${f.name}（自由字段匹配）`,
    }));
  }, [currentTable, parentTable]);

  const kw = fieldKeyword.trim().toLowerCase();

  return (
    <aside className="config-widget-dialog-settings">
      <div className="settings-scroll">
        <div className="semi-section-hd" style={{ marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Typography.Title heading={6} style={{ margin: 0 }}>
              四表联动聚合配置
            </Typography.Title>
            <Tag size="small" color="blue">
              v3.1.0
            </Tag>
          </div>
          <Button
            size="small"
            theme="borderless"
            icon={<IconRefresh size="small" />}
            onClick={onAutoDetect}
          >
            自动识别
          </Button>
        </div>

        {/* 多维表格数据源（先选多维表格，再选其内部 1–4 级子表） */}
        <div className="semi-base-box">
          <div className="semi-field-label" style={{ marginBottom: 4, fontWeight: 600 }}>
            多维表格（数据源）
          </div>
          {bases.length > 0 ? (
            <Select
              filter
              size="small"
              style={{ width: '100%' }}
              placeholder="请先选择多维表格"
              value={config.baseToken || undefined}
              onChange={(v) => onChangeBase(String(v || ''))}
              optionList={bases.map((b) => ({ value: b.token, label: b.name }))}
            />
          ) : (
            <div className="semi-base-readonly">
              当前多维表格（共 {tables.length} 张数据表）
            </div>
          )}
        </div>

        {/* 四级层级切换 */}
        <div className="level-tabs">
          {([0, 1, 2, 3] as LevelIndex[]).map((idx) => (
            <button
              key={idx}
              type="button"
              className={`level-tab ${activeLevel === idx ? 'active' : ''}`}
              onClick={() => {
                setActiveLevel(idx);
                setFieldKeyword('');
              }}
            >
              <span className="level-tab-num">{idx + 1}</span>
              <span className="level-tab-name">
                {config.levels[idx].tableAlias || `表${idx + 1}`}
              </span>
            </button>
          ))}
        </div>

        <Typography.Text
          type="tertiary"
          size="small"
          style={{ display: 'block', margin: '6px 0 10px' }}
        >
          {LEVEL_LABELS[activeLevel]}
        </Typography.Text>

        <Tabs type="button" size="small" defaultActiveKey="data" className="semi-cfg-tabs">
          <TabPane tab="表与关联" itemKey="data">
            <div className="semi-cfg-stack">
              <div className="semi-field-row">
                <div className="semi-field-label">绑定数据表</div>
                <Select
                  filter
                  size="small"
                  style={{ width: '100%' }}
                  placeholder="选择数据表"
                  value={levelCfg.tableId || undefined}
                  onChange={(v) => handleSelectTable(String(v || ''))}
                  optionList={tables.map((t) => ({ value: t.id, label: t.name }))}
                />
              </div>

              <div className="semi-field-row">
                <div className="semi-field-label">板块显示简称</div>
                <Input
                  size="small"
                  value={levelCfg.tableAlias}
                  placeholder={currentTable?.name || '输入简称'}
                  onChange={(v) => updateLevel({ tableAlias: v })}
                />
              </div>

              {activeLevel > 0 && currentTable && (
                <>
                  <div className="semi-field-row">
                    <div className="semi-field-label">
                      本表匹配字段（关联「{config.levels[activeLevel - 1].tableAlias || `第${activeLevel}级`}」）
                    </div>
                    <Select
                      filter
                      size="small"
                      showClear
                      style={{ width: '100%' }}
                      placeholder="选择关联字段或自由字段"
                      value={levelCfg.parentLinkFieldId || undefined}
                      onChange={(v) => {
                        const nextId = String(v || '');
                        const nextF = currentTable.fields.find((f) => f.id === nextId);
                        updateLevel({
                          parentLinkFieldId: nextId,
                          parentMatchFieldId: isLinkField(nextF)
                            ? parentPrimaryField?.id || ''
                            : levelCfg.parentMatchFieldId || parentPrimaryField?.id || '',
                        });
                      }}
                      optionList={sortedLinkOptions}
                    />
                  </div>

                  {levelCfg.parentLinkFieldId && (
                    <div className="semi-field-row">
                      <div className="semi-field-label">
                        {isParentLinkType
                          ? '上级表匹配字段（自动对应首列）'
                          : '上级表匹配字段（值相同即返回）'}
                      </div>
                      {isParentLinkType ? (
                        <Input
                          size="small"
                          disabled
                          value={
                            parentPrimaryField
                              ? `${parentPrimaryField.name}（上级首列自动匹配）`
                              : '上级表首列'
                          }
                        />
                      ) : (
                        <Select
                          filter
                          size="small"
                          style={{ width: '100%' }}
                          placeholder="选择上级表任意字段"
                          value={levelCfg.parentMatchFieldId || undefined}
                          onChange={(v) => updateLevel({ parentMatchFieldId: String(v || '') })}
                          optionList={(parentTable?.fields || []).map((f) => ({
                            value: f.id,
                            label: f.name,
                          }))}
                        />
                      )}
                    </div>
                  )}
                </>
              )}

              {currentTable && (
                <div className="semi-grid-2">
                  <div className="semi-field-row">
                    <div className="semi-field-label">主标题字段</div>
                    <Select
                      filter
                      size="small"
                      showClear
                      style={{ width: '100%' }}
                      value={levelCfg.titleFieldId || undefined}
                      onChange={(v) => updateLevel({ titleFieldId: String(v || '') })}
                      optionList={currentTable.fields.map((f) => ({ value: f.id, label: f.name }))}
                    />
                  </div>
                  <div className="semi-field-row">
                    <div className="semi-field-label">
                      {activeLevel === 0
                        ? '左侧分组字段'
                        : activeLevel === 1
                          ? '主切片字段（看板）'
                          : '卡片状态标签'}
                    </div>
                    <Select
                      filter
                      size="small"
                      showClear
                      style={{ width: '100%' }}
                      value={
                        (activeLevel <= 1 ? levelCfg.groupOrFilterFieldId : levelCfg.statusFieldId) ||
                        undefined
                      }
                      onChange={(v) =>
                        activeLevel <= 1
                          ? updateLevel({ groupOrFilterFieldId: String(v || '') })
                          : updateLevel({ statusFieldId: String(v || '') })
                      }
                      optionList={currentTable.fields.map((f) => ({ value: f.id, label: f.name }))}
                    />
                  </div>
                </div>
              )}

              {activeLevel <= 1 && currentTable && (
                <div className="semi-field-row">
                  <div className="semi-field-label">
                    父子记录字段（聚合展开{activeLevel === 1 ? ' · 支持拖拽成子记录' : ''}）
                  </div>
                  <Select
                    filter
                    size="small"
                    showClear
                    style={{ width: '100%' }}
                    placeholder="不启用（选「父记录」自关联或同值字段）"
                    value={levelCfg.selfParentFieldId || undefined}
                    onChange={(v) => updateLevel({ selfParentFieldId: String(v || '') })}
                    optionList={[
                      ...currentTable.fields
                        .filter((f) => isLinkField(f) && getLinkTargetTableId(f) === currentTable.id)
                        .map((f) => ({ value: f.id, label: `${f.name}（表内父子关联 · 推荐）` })),
                      ...currentTable.fields
                        .filter((f) => !(isLinkField(f) && getLinkTargetTableId(f) === currentTable.id) && !isLinkField(f))
                        .map((f) => ({ value: f.id, label: `${f.name}（同值聚合）` })),
                    ]}
                  />
                </div>
              )}

              {activeLevel === 1 && currentTable && (
                <div className="semi-field-row">
                  <div className="semi-field-label">
                    看板切片字段（可多选，在二级看板顶部生成胶囊切片器）
                  </div>
                  <Select
                    filter
                    multiple
                    size="small"
                    showClear
                    maxTagCount={3}
                    style={{ width: '100%' }}
                    placeholder="默认使用上方「主切片字段」"
                    value={
                      levelCfg.slicerFieldIds && levelCfg.slicerFieldIds.length > 0
                        ? levelCfg.slicerFieldIds
                        : levelCfg.groupOrFilterFieldId
                          ? [levelCfg.groupOrFilterFieldId]
                          : []
                    }
                    onChange={(vals) => {
                      const arr = Array.isArray(vals) ? vals.map(String) : [];
                      updateLevel({
                        slicerFieldIds: arr,
                        groupOrFilterFieldId: arr[0] || '',
                      });
                    }}
                    optionList={currentTable.fields.map((f) => ({ value: f.id, label: f.name }))}
                  />
                </div>
              )}

              {activeLevel <= 1 && currentTable && (
                <div className="semi-field-row">
                  <div className="semi-field-label">
                    顶部全局筛选条字段（从本表加入顶部下拉筛选项）
                  </div>
                  <Select
                    filter
                    multiple
                    size="small"
                    showClear
                    maxTagCount={3}
                    style={{ width: '100%' }}
                    placeholder="留空则自动推荐常用单选/人员字段"
                    value={(config.topFilterFields || [])
                      .filter((tf) => tf.level === activeLevel)
                      .map((tf) => tf.fieldId)}
                    onChange={(vals) => {
                      const arr = Array.isArray(vals) ? vals.map(String) : [];
                      const others = (config.topFilterFields || []).filter(
                        (tf) => tf.level !== activeLevel
                      );
                      const nextTop = [
                        ...others,
                        ...arr.map((fieldId) => ({ level: activeLevel as 0 | 1, fieldId })),
                      ];
                      onChangeConfig({ ...config, topFilterFields: nextTop });
                    }}
                    optionList={currentTable.fields
                      .filter((f) => !isLinkField(f))
                      .map((f) => ({ value: f.id, label: f.name }))}
                  />
                </div>
              )}

              {activeLevel >= 2 && currentTable && (
                <>
                  <div className="semi-field-row">
                    <div className="semi-field-label">卡片每行横向列数</div>
                    <Select
                      size="small"
                      style={{ width: '100%' }}
                      value={levelCfg.cardGridColumns || (activeLevel === 2 ? 4 : 3)}
                      onChange={(v) =>
                        updateLevel({ cardGridColumns: (Number(v) as 2 | 3 | 4) || 3 })
                      }
                      optionList={[
                        { value: 4, label: '4 列横向并排（紧凑推荐）' },
                        { value: 3, label: '3 列横向并排' },
                        { value: 2, label: '2 列横向并排' },
                      ]}
                    />
                  </div>

                  {checkboxFields.length > 0 && (
                    <div className="semi-field-row">
                      <div className="semi-field-label">卡片快捷勾选框（直接回写表格）</div>
                      <Select
                        size="small"
                        showClear
                        style={{ width: '100%' }}
                        placeholder="不启用"
                        value={levelCfg.checkboxFieldId || undefined}
                        onChange={(v) => updateLevel({ checkboxFieldId: String(v || '') })}
                        optionList={checkboxFields.map((f) => ({ value: f.id, label: f.name }))}
                      />
                    </div>
                  )}
                </>
              )}
            </div>
          </TabPane>

          <TabPane tab="字段显隐" itemKey="fields">
            <div className="semi-cfg-stack">
              <Input
                size="small"
                prefix={<IconSearch />}
                showClear
                placeholder="搜索字段名或简称..."
                value={fieldKeyword}
                onChange={setFieldKeyword}
              />

              <div className="semi-section-hd">
                <span>已显示 {visibleList.length} 项（可改简称与排序）</span>
                <Button
                  size="small"
                  theme="borderless"
                  onClick={() =>
                    updateLevel({
                      displayFields: syncedDisplayFields.map((d) => ({
                        ...d,
                        visible: !isLinkField(fieldsMap.get(d.fieldId)),
                      })),
                    })
                  }
                >
                  全显示
                </Button>
              </div>

              <div className="semi-vis-list">
                {visibleList.map((df, idx) => {
                  const origName = fieldsMap.get(df.fieldId)?.name || df.fieldId;
                  if (
                    kw &&
                    !origName.toLowerCase().includes(kw) &&
                    !df.alias.toLowerCase().includes(kw)
                  ) {
                    return null;
                  }
                  return (
                    <div key={df.fieldId} className="semi-vis-row">
                      <Switch
                        size="small"
                        checked
                        onChange={(checked) => toggleFieldVisible(df.fieldId, checked)}
                      />
                      <span className="semi-vis-name" title={origName}>
                        {origName}
                      </span>
                      <Input
                        size="small"
                        style={{ width: 78 }}
                        placeholder="简称"
                        value={df.alias}
                        onChange={(v) => changeFieldAlias(df.fieldId, v)}
                      />
                      <Button
                        size="small"
                        theme="borderless"
                        type="tertiary"
                        icon={<IconArrowUp size="small" />}
                        disabled={idx === 0}
                        onClick={() => moveVisibleField(df.fieldId, -1)}
                      />
                      <Button
                        size="small"
                        theme="borderless"
                        type="tertiary"
                        icon={<IconArrowDown size="small" />}
                        disabled={idx === visibleList.length - 1}
                        onClick={() => moveVisibleField(df.fieldId, 1)}
                      />
                    </div>
                  );
                })}

                {hiddenList.map((df) => {
                  const origName = fieldsMap.get(df.fieldId)?.name || df.fieldId;
                  if (kw && !origName.toLowerCase().includes(kw)) return null;
                  return (
                    <div key={df.fieldId} className="semi-vis-row hidden-row">
                      <Switch
                        size="small"
                        checked={false}
                        onChange={(checked) => toggleFieldVisible(df.fieldId, checked)}
                      />
                      <span className="semi-vis-name muted" title={origName}>
                        {origName}
                      </span>
                      <Typography.Text type="tertiary" size="small">
                        已隐藏
                      </Typography.Text>
                    </div>
                  );
                })}
              </div>
            </div>
          </TabPane>

          <TabPane tab="新增与编辑" itemKey="edit">
            <div className="semi-cfg-stack">
              <div className="semi-section-hd">
                <span>允许新增「{levelCfg.tableAlias || '本表'}」记录</span>
                <Switch
                  size="small"
                  checked={levelCfg.enableAdd !== false}
                  onChange={(checked) => updateLevel({ enableAdd: checked })}
                />
              </div>

              {levelCfg.enableAdd !== false && (
                <div className="semi-field-row">
                  <div className="semi-field-label">新增按钮文案</div>
                  <Input
                    size="small"
                    value={levelCfg.addButtonText || ''}
                    placeholder={`例如：新增${levelCfg.tableAlias || '记录'}`}
                    onChange={(v) => updateLevel({ addButtonText: v })}
                  />
                </div>
              )}

              <div className="semi-section-hd" style={{ marginTop: 8 }}>
                <span>允许二次编辑记录</span>
                <Switch
                  size="small"
                  checked={levelCfg.enableEdit !== false}
                  onChange={(checked) => updateLevel({ enableEdit: checked })}
                />
              </div>

              {levelCfg.enableEdit !== false && (
                <div className="semi-field-row">
                  <div className="semi-section-hd" style={{ fontWeight: 500 }}>
                    <span className="semi-field-label">可编辑字段（未勾选则只读）</span>
                    <Button
                      size="small"
                      theme="borderless"
                      onClick={() =>
                        updateLevel({ editableFieldIds: writableFields.map((f) => f.id) })
                      }
                    >
                      全选
                    </Button>
                  </div>
                  <Select
                    multiple
                    filter
                    showClear
                    maxTagCount={4}
                    size="small"
                    style={{ width: '100%' }}
                    placeholder="勾选允许二次编辑的字段"
                    value={levelCfg.editableFieldIds || []}
                    onChange={(v) =>
                      updateLevel({
                        editableFieldIds: Array.isArray(v) ? (v as string[]) : [],
                      })
                    }
                    optionList={writableFields.map((f) => ({ value: f.id, label: f.name }))}
                  />
                  <Typography.Text type="tertiary" size="small" style={{ lineHeight: 1.4 }}>
                    点击记录铅笔图标即可修改；未勾选字段保持只读，同时同步飞书应用的数据权限。
                  </Typography.Text>
                </div>
              )}
            </div>
          </TabPane>
        </Tabs>
      </div>

      {/* 固定 70px 底部操作栏（符合飞书应用插件规范） */}
      <div className="settings-footer">
        {configError && (
          <Typography.Text
            type="danger"
            size="small"
            style={{ lineHeight: 1.4, wordBreak: 'break-all' }}
          >
            {configError}
          </Typography.Text>
        )}
        <Button theme="solid" type="primary" block loading={saving} onClick={onSave}>
          确定
        </Button>
      </div>
    </aside>
  );
};
