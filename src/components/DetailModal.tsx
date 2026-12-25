import React, { useState } from 'react';
import { Button, Empty, Modal, Popconfirm, Tag, Typography } from '@douyinfe/semi-ui';
import { IconDelete, IconEdit, IconPlus } from '@douyinfe/semi-icons';
import {
  FieldDisplayConfig,
  FourTablePluginConfig,
  LevelIndex,
  LevelPermission,
  SimpleFieldMeta,
  SimpleRecord,
  SimpleTableMeta,
} from '../types/plugin';
import {
  formatCellValue,
  FT,
  getFieldLabel,
  pickSemiTagColor,
} from '../utils/bitableHelpers';

interface DetailModalProps {
  open: boolean;
  config: FourTablePluginConfig;
  tablesByLevel: [
    SimpleTableMeta | undefined,
    SimpleTableMeta | undefined,
    SimpleTableMeta | undefined,
    SimpleTableMeta | undefined
  ];
  fieldsMapByLevel: [
    Map<string, SimpleFieldMeta>,
    Map<string, SimpleFieldMeta>,
    Map<string, SimpleFieldMeta>,
    Map<string, SimpleFieldMeta>
  ];
  visibleFieldsByLevel: [
    FieldDisplayConfig[],
    FieldDisplayConfig[],
    FieldDisplayConfig[],
    FieldDisplayConfig[]
  ];
  permissions: [LevelPermission, LevelPermission, LevelPermission, LevelPermission];
  l1Record: SimpleRecord | null;
  l2Record: SimpleRecord | null;
  l3Records: SimpleRecord[];
  getL4RecordsForL3: (l3Rec: SimpleRecord) => SimpleRecord[];
  onClose: () => void;
  onAddRecord: (level: LevelIndex, parentL3Id?: string) => void;
  onEditRecord: (level: LevelIndex, rec: SimpleRecord) => void;
  onDeleteRecord: (level: LevelIndex, rec: SimpleRecord) => void;
}

export const DetailModal: React.FC<DetailModalProps> = ({
  open,
  config,
  fieldsMapByLevel,
  visibleFieldsByLevel,
  permissions,
  l1Record,
  l2Record,
  l3Records,
  getL4RecordsForL3,
  onClose,
  onAddRecord,
  onEditRecord,
  onDeleteRecord,
}) => {
  const [activeAnchor, setActiveAnchor] = useState<'all' | 'l1' | 'l2' | 'l34'>('all');

  if (!l2Record) return null;

  const [l1Cfg, l2Cfg, l3Cfg, l4Cfg] = config.levels;
  const [l1Fields, l2Fields, l3Fields, l4Fields] = fieldsMapByLevel;
  const [l1Vis, l2Vis, l3Vis, l4Vis] = visibleFieldsByLevel;

  const l1Title = l1Record
    ? formatCellValue(l1Record.fields?.[l1Cfg.titleFieldId], l1Fields.get(l1Cfg.titleFieldId)) || '未命名'
    : '';
  const l2Title =
    formatCellValue(l2Record.fields?.[l2Cfg.titleFieldId], l2Fields.get(l2Cfg.titleFieldId)) || '未命名';

  const totalL4 = l3Records.reduce((sum, r) => sum + getL4RecordsForL3(r).length, 0);

  const renderVal = (rec: SimpleRecord, fid: string, fmap: Map<string, SimpleFieldMeta>) => {
    const field = fmap.get(fid);
    const val = formatCellValue(rec.fields?.[fid], field);
    if (!val) return <span className="wb-muted">-</span>;
    if (field && (field.type === FT.SingleSelect || field.type === FT.MultiSelect)) {
      return (
        <Tag size="small" type="light" color={pickSemiTagColor(val)}>
          {val}
        </Tag>
      );
    }
    return <span>{val}</span>;
  };

  return (
    <Modal
      visible={open}
      onCancel={onClose}
      footer={
        <div className="detail-modal-footer">
          <Typography.Text type="tertiary" size="small">
            1 → 2 → 3 → 4 级联全景视图 · 可直接新增或编辑各层级记录
          </Typography.Text>
          <Button onClick={onClose}>关闭</Button>
        </div>
      }
      width={980}
      bodyStyle={{ padding: '14px 20px', maxHeight: '76vh', overflowY: 'auto' }}
      title={
        <div className="detail-modal-hd">
          <div className="detail-modal-hd-left">
            <span className="detail-modal-badge">关联资料</span>
            <span className="detail-modal-title">{l2Title}</span>
            {l1Title && <span className="detail-modal-sub">{l1Title}</span>}
          </div>
          <div className="detail-modal-tabs">
            <button
              type="button"
              className={`detail-tab-pill ${activeAnchor === 'all' ? 'active' : ''}`}
              onClick={() => setActiveAnchor('all')}
            >
              全部层级
            </button>
            {l1Record && (
              <button
                type="button"
                className={`detail-tab-pill ${activeAnchor === 'l1' ? 'active' : ''}`}
                onClick={() => setActiveAnchor('l1')}
              >
                {l1Cfg.tableAlias}
              </button>
            )}
            <button
              type="button"
              className={`detail-tab-pill ${activeAnchor === 'l2' ? 'active' : ''}`}
              onClick={() => setActiveAnchor('l2')}
            >
              {l2Cfg.tableAlias}
            </button>
            <button
              type="button"
              className={`detail-tab-pill ${activeAnchor === 'l34' ? 'active' : ''}`}
              onClick={() => setActiveAnchor('l34')}
            >
              {l3Cfg.tableAlias}与{l4Cfg.tableAlias} ({l3Records.length}/{totalL4})
            </button>
          </div>
        </div>
      }
    >
      <div className="detail-sections">
        {/* 一级表区块 */}
        {l1Record && (activeAnchor === 'all' || activeAnchor === 'l1') && (
          <div className="detail-section-card">
            <div className="detail-section-hd">
              <div className="detail-section-title">
                <span className="detail-lvl-dot l1">1</span>
                <span>{l1Cfg.tableAlias}</span>
              </div>
              {l1Cfg.enableEdit && permissions[0].canEdit && (
                <Button
                  size="small"
                  theme="borderless"
                  icon={<IconEdit size="small" />}
                  onClick={() => onEditRecord(0, l1Record)}
                >
                  编辑
                </Button>
              )}
            </div>
            <div className="detail-kv-grid">
              <div className="detail-kv-cell">
                <div className="detail-kv-label">
                  {l1Fields.get(l1Cfg.titleFieldId)?.name || '名称'}
                </div>
                <div className="detail-kv-val strong">{l1Title}</div>
              </div>
              {l1Vis
                .filter((df) => df.fieldId !== l1Cfg.titleFieldId)
                .map((df) => (
                  <div key={df.fieldId} className="detail-kv-cell">
                    <div className="detail-kv-label">{getFieldLabel(df, l1Fields)}</div>
                    <div className="detail-kv-val">
                      {renderVal(l1Record, df.fieldId, l1Fields)}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* 二级表区块 */}
        {(activeAnchor === 'all' || activeAnchor === 'l2') && (
          <div className="detail-section-card">
            <div className="detail-section-hd">
              <div className="detail-section-title">
                <span className="detail-lvl-dot l2">2</span>
                <span>{l2Cfg.tableAlias}</span>
              </div>
              {l2Cfg.enableEdit && permissions[1].canEdit && (
                <Button
                  size="small"
                  theme="borderless"
                  icon={<IconEdit size="small" />}
                  onClick={() => onEditRecord(1, l2Record)}
                >
                  编辑
                </Button>
              )}
            </div>
            <div className="detail-kv-grid">
              <div className="detail-kv-cell">
                <div className="detail-kv-label">
                  {l2Fields.get(l2Cfg.titleFieldId)?.name || '名称'}
                </div>
                <div className="detail-kv-val strong">{l2Title}</div>
              </div>
              {l2Vis
                .filter((df) => df.fieldId !== l2Cfg.titleFieldId)
                .map((df) => (
                  <div key={df.fieldId} className="detail-kv-cell">
                    <div className="detail-kv-label">{getFieldLabel(df, l2Fields)}</div>
                    <div className="detail-kv-val">
                      {renderVal(l2Record, df.fieldId, l2Fields)}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* 三级与四级嵌套区块 */}
        {(activeAnchor === 'all' || activeAnchor === 'l34') && (
          <div className="detail-section-card">
            <div className="detail-section-hd">
              <div className="detail-section-title">
                <span className="detail-lvl-dot l3">3</span>
                <span>
                  {l3Cfg.tableAlias}与{l4Cfg.tableAlias}
                </span>
                <span className="detail-section-meta">
                  {l3Records.length} 条{l3Cfg.tableAlias} · {totalL4} 条{l4Cfg.tableAlias}
                </span>
              </div>
              {l3Cfg.enableAdd && permissions[2].canAdd && (
                <Button
                  size="small"
                  className="wb-primary-btn"
                  icon={<IconPlus size="small" />}
                  onClick={() => onAddRecord(2)}
                >
                  {l3Cfg.addButtonText || `新增${l3Cfg.tableAlias}`}
                </Button>
              )}
            </div>

            {l3Records.length === 0 ? (
              <div style={{ padding: '20px 0' }}>
                <Empty description={`暂无${l3Cfg.tableAlias}记录`} />
              </div>
            ) : (
              <div className="detail-l34-list">
                {l3Records.map((r3) => {
                  const r3Title =
                    formatCellValue(r3.fields?.[l3Cfg.titleFieldId], l3Fields.get(l3Cfg.titleFieldId)) ||
                    '未命名';
                  const r3Status = l3Cfg.statusFieldId
                    ? formatCellValue(r3.fields?.[l3Cfg.statusFieldId], l3Fields.get(l3Cfg.statusFieldId))
                    : '';
                  const childL4s = getL4RecordsForL3(r3);

                  return (
                    <div key={r3.recordId} className="detail-l3-block">
                      <div className="detail-l3-row">
                        <div className="detail-l3-main">
                          <span className="detail-l3-name">{r3Title}</span>
                          {r3Status && (
                            <Tag size="small" type="light" color={pickSemiTagColor(r3Status)}>
                              {r3Status}
                            </Tag>
                          )}
                          <div className="detail-l3-inline-fields">
                            {l3Vis
                              .filter(
                                (df) =>
                                  df.fieldId !== l3Cfg.titleFieldId &&
                                  df.fieldId !== l3Cfg.statusFieldId
                              )
                              .map((df) => {
                                const v = formatCellValue(
                                  r3.fields?.[df.fieldId],
                                  l3Fields.get(df.fieldId)
                                );
                                if (!v) return null;
                                return (
                                  <span key={df.fieldId} className="detail-inline-kv">
                                    <em>{getFieldLabel(df, l3Fields)}：</em>
                                    {v}
                                  </span>
                                );
                              })}
                          </div>
                        </div>
                        <div className="detail-l3-ops">
                          {l4Cfg.enableAdd && permissions[3].canAdd && (
                            <Button
                              size="small"
                              theme="light"
                              className="wb-soft-btn"
                              icon={<IconPlus size="small" />}
                              onClick={() => onAddRecord(3, r3.recordId)}
                            >
                              添加{l4Cfg.tableAlias}
                            </Button>
                          )}
                          {l3Cfg.enableEdit && permissions[2].canEdit && (
                            <Button
                              size="small"
                              theme="borderless"
                              icon={<IconEdit size="small" />}
                              onClick={() => onEditRecord(2, r3)}
                            />
                          )}
                          {permissions[2].canEdit && (
                            <Popconfirm
                              title={`确认删除这条${l3Cfg.tableAlias}？`}
                              onConfirm={() => onDeleteRecord(2, r3)}
                            >
                              <Button
                                size="small"
                                theme="borderless"
                                type="danger"
                                icon={<IconDelete size="small" />}
                              />
                            </Popconfirm>
                          )}
                        </div>
                      </div>

                      {/* 嵌套四级表记录 */}
                      {childL4s.length > 0 && (
                        <div className="detail-l4-subtable">
                          <div className="detail-l4-subhead">
                            {l4Vis.slice(0, 5).map((df) => (
                              <div key={df.fieldId} className="detail-l4-col">
                                {getFieldLabel(df, l4Fields)}
                              </div>
                            ))}
                            <div className="detail-l4-col ops">操作</div>
                          </div>
                          {childL4s.map((r4) => (
                            <div key={r4.recordId} className="detail-l4-subrow">
                              {l4Vis.slice(0, 5).map((df) => (
                                <div key={df.fieldId} className="detail-l4-col">
                                  {renderVal(r4, df.fieldId, l4Fields)}
                                </div>
                              ))}
                              <div className="detail-l4-col ops">
                                {l4Cfg.enableEdit && permissions[3].canEdit && (
                                  <Button
                                    size="small"
                                    theme="borderless"
                                    icon={<IconEdit size="small" />}
                                    onClick={() => onEditRecord(3, r4)}
                                  />
                                )}
                                {permissions[3].canEdit && (
                                  <Popconfirm
                                    title={`确认删除这条${l4Cfg.tableAlias}？`}
                                    onConfirm={() => onDeleteRecord(3, r4)}
                                  >
                                    <Button
                                      size="small"
                                      theme="borderless"
                                      type="danger"
                                      icon={<IconDelete size="small" />}
                                    />
                                  </Popconfirm>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};
