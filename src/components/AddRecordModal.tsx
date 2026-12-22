import React, { useEffect, useMemo, useState } from 'react';
import {
  Checkbox,
  Input,
  InputNumber,
  Modal,
  Select,
  Tag,
  TextArea,
  Typography,
} from '@douyinfe/semi-ui';
import {
  LevelConfig,
  SimpleFieldMeta,
  SimpleRecord,
  SimpleTableMeta,
  UserOption,
} from '../types/plugin';
import {
  FT,
  formatCellValue,
  formatIsoDateInput,
  getFieldLabel,
  isWritableField,
} from '../utils/bitableHelpers';

interface AddRecordModalProps {
  open: boolean;
  mode: 'add' | 'edit';
  table: SimpleTableMeta | undefined;
  levelCfg: LevelConfig;
  initialRecord?: SimpleRecord | null;
  parentTitle?: string;
  parentAlias?: string;
  users: UserOption[];
  submitting: boolean;
  onClose: () => void;
  onSubmit: (valuesByFieldId: Record<string, any>) => Promise<void>;
}

function extractInitialVal(field: SimpleFieldMeta, rec: SimpleRecord): any {
  const raw = rec.fields?.[field.id];
  const display = formatCellValue(raw, field);

  if (field.type === FT.Checkbox) return Boolean(raw);
  if (field.type === FT.DateTime) {
    if (typeof raw === 'number' && !Number.isNaN(raw)) {
      return formatIsoDateInput(new Date(raw));
    }
    if (typeof raw === 'string' && /^\d{10,13}$/.test(raw.trim())) {
      const n = Number(raw.trim());
      return formatIsoDateInput(new Date(n < 1e12 ? n * 1000 : n));
    }
    return '';
  }
  if (field.type === FT.Number) {
    if (raw === null || raw === undefined || raw === '') return '';
    const n = Number(raw);
    return Number.isNaN(n) ? '' : n;
  }
  if (field.type === FT.SingleSelect) {
    if (raw && typeof raw === 'object' && 'id' in (raw as any)) {
      return String((raw as any).id || '');
    }
    const text =
      raw && typeof raw === 'object' && 'text' in (raw as any)
        ? String((raw as any).text || '')
        : display;
    const hit = (field.property?.options || []).find((o) => o.id === text || o.name === text);
    return hit ? hit.id : '';
  }
  if (field.type === FT.MultiSelect) {
    const arr = Array.isArray(raw) ? raw : [];
    const ids: string[] = [];
    for (const item of arr) {
      if (item && typeof item === 'object' && 'id' in (item as any) && (item as any).id) {
        ids.push(String((item as any).id));
      } else {
        const t = typeof item === 'string' ? item : String((item as any)?.text || '');
        const hit = (field.property?.options || []).find((o) => o.id === t || o.name === t);
        if (hit) ids.push(hit.id);
      }
    }
    return ids;
  }
  if (field.type === FT.User) {
    const first = Array.isArray(raw) ? raw[0] : raw;
    if (first && typeof first === 'object' && (first as any).id) {
      return {
        id: String((first as any).id),
        name: String((first as any).name || (first as any).en_name || (first as any).id),
      };
    }
    return '';
  }
  if (Array.isArray(raw)) {
    return raw
      .map((seg: any) => (typeof seg === 'string' ? seg : seg?.text || seg?.link || ''))
      .join('');
  }
  if (raw && typeof raw === 'object' && 'text' in (raw as any)) {
    return String((raw as any).text || '');
  }
  return display;
}

export const AddRecordModal: React.FC<AddRecordModalProps> = ({
  open,
  mode,
  table,
  levelCfg,
  initialRecord,
  parentTitle,
  parentAlias,
  users,
  submitting,
  onClose,
  onSubmit,
}) => {
  const isEdit = mode === 'edit';

  const fieldsMap = useMemo(() => {
    const m = new Map<string, SimpleFieldMeta>();
    table?.fields.forEach((f) => m.set(f.id, f));
    return m;
  }, [table]);

  const formFields = useMemo(() => {
    if (!table) return [];
    const list: { field: SimpleFieldMeta; label: string }[] = [];
    const seen = new Set<string>();

    const labelOf = (fid: string, fallback: string) => {
      const cfg = levelCfg.displayFields.find((d) => d.fieldId === fid);
      return cfg ? getFieldLabel(cfg, fieldsMap) : fallback;
    };

    if (isEdit) {
      const configured = Array.isArray(levelCfg.editableFieldIds)
        ? levelCfg.editableFieldIds
        : table.fields.filter(isWritableField).slice(0, 8).map((f) => f.id);
      for (const fid of configured) {
        const f = fieldsMap.get(fid);
        if (f && isWritableField(f) && !seen.has(f.id)) {
          list.push({ field: f, label: labelOf(f.id, f.name) });
          seen.add(f.id);
        }
      }
      return list;
    }

    // Add mode: title field first, then visible writable fields, then up to 10 writable fields
    if (levelCfg.titleFieldId) {
      const tf = fieldsMap.get(levelCfg.titleFieldId);
      if (tf && isWritableField(tf)) {
        list.push({ field: tf, label: labelOf(tf.id, tf.name) });
        seen.add(tf.id);
      }
    }
    for (const df of levelCfg.displayFields) {
      if (!df.visible || seen.has(df.fieldId)) continue;
      const f = fieldsMap.get(df.fieldId);
      if (f && isWritableField(f)) {
        list.push({ field: f, label: getFieldLabel(df, fieldsMap) });
        seen.add(f.id);
      }
    }
    for (const f of table.fields) {
      if (list.length >= 10) break;
      if (seen.has(f.id) || !isWritableField(f)) continue;
      list.push({ field: f, label: f.name });
      seen.add(f.id);
    }
    return list;
  }, [table, levelCfg, fieldsMap, isEdit]);

  const readOnlySummary = useMemo(() => {
    if (!isEdit || !initialRecord || !table) return [];
    const editableSet = new Set(formFields.map((x) => x.field.id));
    const seen = new Set<string>();
    const items: Array<{ id: string; label: string; val: string }> = [];

    const push = (fid?: string, alias?: string) => {
      if (!fid || editableSet.has(fid) || seen.has(fid)) return;
      const f = fieldsMap.get(fid);
      if (!f) return;
      seen.add(fid);
      items.push({
        id: fid,
        label: (alias && alias.trim()) || f.name,
        val: formatCellValue(initialRecord.fields[fid], f) || '—',
      });
    };

    push(levelCfg.titleFieldId);
    push(levelCfg.statusFieldId);
    for (const df of levelCfg.displayFields) {
      if (df.visible) push(df.fieldId, df.alias);
    }
    return items;
  }, [isEdit, initialRecord, table, formFields, fieldsMap, levelCfg]);

  const [values, setValues] = useState<Record<string, any>>({});
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    const init: Record<string, any> = {};
    if (isEdit && initialRecord) {
      for (const { field } of formFields) {
        init[field.id] = extractInitialVal(field, initialRecord);
      }
    } else {
      const today = formatIsoDateInput(new Date());
      for (const { field } of formFields) {
        if (field.type === FT.DateTime) init[field.id] = today;
        else if (field.type === FT.Checkbox) init[field.id] = false;
        else if (field.type === FT.MultiSelect) init[field.id] = [];
        else init[field.id] = '';
      }
    }
    setValues(init);
  }, [open, isEdit, initialRecord?.recordId, formFields]);

  const setFieldValue = (fid: string, val: any) => {
    setValues((prev) => ({ ...prev, [fid]: val }));
  };

  const handleOk = async () => {
    setError('');
    try {
      await onSubmit(values);
    } catch (err: any) {
      setError(err?.message || '写入失败，请检查多维表格编辑权限');
    }
  };

  const titleText = isEdit
    ? `编辑${levelCfg.tableAlias || table?.name || '记录'}`
    : levelCfg.addButtonText || `新增${levelCfg.tableAlias || table?.name || '记录'}`;

  return (
    <Modal
      visible={open}
      title={titleText}
      onCancel={onClose}
      onOk={handleOk}
      okText={isEdit ? '保存修改' : '确认提交'}
      cancelText="取消"
      okButtonProps={{ disabled: isEdit && formFields.length === 0 }}
      confirmLoading={submitting}
      width={520}
      centered
      maskClosable
    >
      {parentTitle && !isEdit && (
        <Typography.Text type="tertiary" size="small" style={{ display: 'block', marginBottom: 12 }}>
          将自动关联{parentAlias ? `「${parentAlias}」` : '上级'}：{parentTitle}
        </Typography.Text>
      )}
      {isEdit && (
        <Typography.Text type="tertiary" size="small" style={{ display: 'block', marginBottom: 12 }}>
          仅展示已配置允许编辑的字段，未勾选的字段保持只读
        </Typography.Text>
      )}

      {formFields.length === 0 ? (
        <Typography.Text type="tertiary">
          {isEdit
            ? '当前表未配置允许编辑的字段，请在插件配置中勾选可编辑字段。'
            : '当前表暂无可直接填写的字段，点击提交将创建记录并自动关联上级。'}
        </Typography.Text>
      ) : (
        <div className="semi-dynamic-form">
          {formFields.map(({ field, label }) => {
            const val = values[field.id];
            const isLong =
              field.type === FT.Text && /备注|说明|详情|效果|总结|内容|描述|计划/.test(field.name);

            const userOptions =
              field.type === FT.User
                ? (() => {
                    const list = users.map((u) => ({ value: u.id, label: u.name }));
                    if (val?.id && !list.some((o) => o.value === val.id)) {
                      list.unshift({ value: val.id, label: val.name || val.id });
                    }
                    return list;
                  })()
                : [];

            return (
              <div key={field.id} className="semi-field-row">
                <div className="semi-field-label">{label}</div>

                {field.type === FT.Checkbox ? (
                  <Checkbox
                    checked={Boolean(val)}
                    onChange={(e) => setFieldValue(field.id, e.target.checked)}
                  >
                    是
                  </Checkbox>
                ) : field.type === FT.DateTime ? (
                  <Input
                    type="date"
                    value={val || ''}
                    onChange={(v) => setFieldValue(field.id, v)}
                  />
                ) : field.type === FT.Number ? (
                  <InputNumber
                    style={{ width: '100%' }}
                    placeholder={`请输入${label}`}
                    value={val === '' || val === undefined ? undefined : Number(val)}
                    onChange={(v) => setFieldValue(field.id, v === '' || v === null ? '' : v)}
                  />
                ) : field.type === FT.SingleSelect ? (
                  <Select
                    filter
                    showClear
                    style={{ width: '100%' }}
                    placeholder={`请选择${label}`}
                    value={val || undefined}
                    onChange={(v) => setFieldValue(field.id, v || '')}
                    optionList={(field.property?.options || []).map((o) => ({
                      value: o.id,
                      label: o.name,
                    }))}
                  />
                ) : field.type === FT.MultiSelect ? (
                  <Select
                    multiple
                    filter
                    showClear
                    style={{ width: '100%' }}
                    placeholder={`请选择${label}`}
                    value={Array.isArray(val) ? val : []}
                    onChange={(v) => setFieldValue(field.id, Array.isArray(v) ? v : [])}
                    optionList={(field.property?.options || []).map((o) => ({
                      value: o.id,
                      label: o.name,
                    }))}
                  />
                ) : field.type === FT.User ? (
                  <Select
                    filter
                    showClear
                    style={{ width: '100%' }}
                    placeholder={
                      userOptions.length > 0 ? `请选择${label}` : '暂无可选人员（可留空）'
                    }
                    value={val?.id || undefined}
                    onChange={(v) => {
                      const hit = userOptions.find((u) => u.value === v);
                      setFieldValue(field.id, hit ? { id: hit.value, name: hit.label } : '');
                    }}
                    optionList={userOptions}
                  />
                ) : isLong ? (
                  <TextArea
                    rows={2}
                    placeholder={`请输入${label}`}
                    value={val || ''}
                    onChange={(v) => setFieldValue(field.id, v)}
                  />
                ) : (
                  <Input
                    placeholder={`请输入${label}`}
                    value={val || ''}
                    onChange={(v) => setFieldValue(field.id, v)}
                  />
                )}
              </div>
            );
          })}

          {isEdit && readOnlySummary.length > 0 && (
            <div className="readonly-preview-box">
              <div className="readonly-preview-title">
                <span>以下字段已设为不可编辑（只读）</span>
                <Tag size="small" color="grey">
                  只读
                </Tag>
              </div>
              <div className="readonly-preview-grid">
                {readOnlySummary.map((item) => (
                  <div key={item.id} className="readonly-preview-item">
                    <span className="readonly-preview-label">{item.label}</span>
                    <span className="readonly-preview-val">{item.val}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {error && (
        <Typography.Text type="danger" size="small" style={{ display: 'block', marginTop: 10 }}>
          {error}
        </Typography.Text>
      )}
    </Modal>
  );
};
