import { SimpleRecord, SimpleTableMeta } from '../types/plugin';
import { FT } from './bitableHelpers';

export const DEMO_TABLES: SimpleTableMeta[] = [
  {
    id: 'tbl_mall',
    name: '合作商场',
    fields: [
      { id: 'f_m_code', name: '商场编号', type: FT.AutoNumber },
      { id: 'f_m_name', name: '经销商名称', type: FT.Text },
      {
        id: 'f_m_prio',
        name: '优先级',
        type: FT.SingleSelect,
        property: {
          options: [
            { id: 'o1', name: 'A0' },
            { id: 'o2', name: 'A1' },
            { id: 'o3', name: 'B类' },
          ],
        },
      },
      { id: 'f_m_city', name: '市区', type: FT.Text },
      { id: 'f_m_note', name: '合作备注', type: FT.Text },
    ],
  },
  {
    id: 'tbl_proj',
    name: '项目',
    fields: [
      { id: 'f_p_name', name: '楼盘名称', type: FT.Text },
      {
        id: 'f_p_mall',
        name: '所属商场',
        type: FT.DuplexLink,
        property: { tableId: 'tbl_mall', multiple: true },
      },
      {
        id: 'f_p_imp',
        name: '重要程度',
        type: FT.SingleSelect,
        property: {
          options: [
            { id: 'i1', name: 'A悬赏' },
            { id: 'i2', name: 'B加急' },
            { id: 'i3', name: 'C重点' },
            { id: 'i4', name: 'D近期' },
          ],
        },
      },
      {
        id: 'f_p_res_status',
        name: '资源情况',
        type: FT.SingleSelect,
        property: {
          options: [
            { id: 'r1', name: '有资源' },
            { id: 'r2', name: '无资源' },
            { id: 'r3', name: '以往有' },
          ],
        },
      },
      { id: 'f_p_deliver', name: '交付时间', type: FT.DateTime },
      { id: 'f_p_units', name: '交付楼栋户数', type: FT.Text },
      { id: 'f_p_review', name: '项目复查', type: FT.Text },
    ],
  },
  {
    id: 'tbl_res',
    name: '资源',
    fields: [
      {
        id: 'f_r_proj',
        name: '关联项目',
        type: FT.DuplexLink,
        property: { tableId: 'tbl_proj', multiple: true },
      },
      { id: 'f_r_person', name: '进群人员', type: FT.Text },
      { id: 'f_r_joined', name: '是否进群', type: FT.Checkbox },
      {
        id: 'f_r_status',
        name: '资源状态',
        type: FT.SingleSelect,
        property: {
          options: [
            { id: 's1', name: '待复引' },
            { id: 's2', name: '待开展' },
            { id: 's3', name: '完成' },
          ],
        },
      },
      { id: 'f_r_date', name: '进群时间', type: FT.DateTime },
      { id: 'f_r_members', name: '群人数', type: FT.Number },
      { id: 'f_r_schedule', name: '排期时间', type: FT.DateTime },
      { id: 'f_r_leads', name: '引流人数', type: FT.Number },
      { id: 'f_r_note', name: '备注', type: FT.Text },
    ],
  },
  {
    id: 'tbl_act',
    name: '执行动作',
    fields: [
      {
        id: 'f_a_res',
        name: '关联资源',
        type: FT.DuplexLink,
        property: { tableId: 'tbl_res', multiple: true },
      },
      {
        id: 'f_a_type',
        name: '执行动作',
        type: FT.SingleSelect,
        property: {
          options: [
            { id: 'a1', name: '引流' },
            { id: 'a2', name: '导微' },
            { id: 'a3', name: '复盘' },
          ],
        },
      },
      { id: 'f_a_leads', name: '引流人数', type: FT.Number },
      { id: 'f_a_date', name: '执行日期', type: FT.DateTime },
      { id: 'f_a_owner', name: '执行人', type: FT.Text },
      { id: 'f_a_effect', name: '执行效果', type: FT.Text },
    ],
  },
];

export const DEMO_RECORDS: Record<string, SimpleRecord[]> = {
  tbl_mall: [
    {
      recordId: 'rec_m1',
      fields: {
        f_m_code: 'A001',
        f_m_name: '北京市零售大家居店',
        f_m_prio: { id: 'o1', text: 'A0' },
        f_m_city: '北京市',
        f_m_note: '核心直营合作',
      },
    },
    {
      recordId: 'rec_m2',
      fields: {
        f_m_code: 'A002',
        f_m_name: '西安市橱柜衣柜综合经销商',
        f_m_prio: { id: 'o1', text: 'A0' },
        f_m_city: '西安市',
        f_m_note: '社群活跃度高',
      },
    },
    {
      recordId: 'rec_m3',
      fields: {
        f_m_code: 'A003',
        f_m_name: '长沙市橱柜衣柜综合经销商',
        f_m_prio: { id: 'o2', text: 'A1' },
        f_m_city: '长沙市',
        f_m_note: '重点开发区域',
      },
    },
  ],
  tbl_proj: [
    {
      recordId: 'rec_p1',
      fields: {
        f_p_name: '中建方圆壹号',
        f_p_mall: [{ record_id: 'rec_m1', text: '北京市零售大家居店' }],
        f_p_imp: { id: 'i2', text: 'B加急' },
        f_p_res_status: { id: 'r1', text: '有资源' },
        f_p_deliver: new Date('2026-08-15').getTime(),
        f_p_units: '638户',
        f_p_review: '重点跟进小区',
      },
    },
    {
      recordId: 'rec_p2',
      fields: {
        f_p_name: '丰台招商臻园',
        f_p_mall: [{ record_id: 'rec_m1', text: '北京市零售大家居店' }],
        f_p_imp: { id: 'i2', text: 'B加急' },
        f_p_res_status: { id: 'r1', text: '有资源' },
        f_p_deliver: new Date('2026-06-20').getTime(),
        f_p_units: '480户',
        f_p_review: '已进业主群',
      },
    },
    {
      recordId: 'rec_p3',
      fields: {
        f_p_name: '西安曲江云松间',
        f_p_mall: [{ record_id: 'rec_m2', text: '西安市橱柜衣柜综合经销商' }],
        f_p_imp: { id: 'i3', text: 'C重点' },
        f_p_res_status: { id: 'r2', text: '无资源' },
        f_p_deliver: new Date('2026-10-01').getTime(),
        f_p_units: '920户',
        f_p_review: '待寻群资源',
      },
    },
    {
      recordId: 'rec_p4',
      fields: {
        f_p_name: '绿城招商·桂语雲峯',
        f_p_mall: [{ record_id: 'rec_m3', text: '长沙市橱柜衣柜综合经销商' }],
        f_p_imp: { id: 'i3', text: 'C重点' },
        f_p_res_status: { id: 'r1', text: '有资源' },
        f_p_deliver: new Date('2026-09-12').getTime(),
        f_p_units: '1120户',
        f_p_review: '交付前重点铺排',
      },
    },
  ],
  tbl_res: [
    {
      recordId: 'rec_r1',
      fields: {
        f_r_proj: [{ record_id: 'rec_p1', text: '中建方圆壹号' }],
        f_r_person: '杨镇浩',
        f_r_joined: true,
        f_r_status: { id: 's1', text: '待复引' },
        f_r_date: new Date('2026-04-28').getTime(),
        f_r_members: 251,
        f_r_schedule: new Date('2026-12-24').getTime(),
        f_r_leads: 18,
        f_r_note: '原：已导微信',
      },
    },
    {
      recordId: 'rec_r2',
      fields: {
        f_r_proj: [{ record_id: 'rec_p2', text: '丰台招商臻园' }],
        f_r_person: '陈伊倩',
        f_r_joined: true,
        f_r_status: { id: 's2', text: '待开展' },
        f_r_date: new Date('2026-06-10').getTime(),
        f_r_members: 168,
        f_r_leads: 6,
        f_r_note: '业主讨论装修中',
      },
    },
  ],
  tbl_act: [
    {
      recordId: 'rec_a1',
      fields: {
        f_a_res: [{ record_id: 'rec_r1', text: '杨镇浩' }],
        f_a_type: { id: 'a1', text: '引流' },
        f_a_leads: 12,
        f_a_date: new Date('2026-12-10').getTime(),
        f_a_owner: '杨镇浩',
        f_a_effect: '12.10 小红书引流业主，互动率高',
      },
    },
    {
      recordId: 'rec_a2',
      fields: {
        f_a_res: [{ record_id: 'rec_r1', text: '杨镇浩' }],
        f_a_type: { id: 'a2', text: '导微' },
        f_a_leads: 6,
        f_a_date: new Date('2026-04-28').getTime(),
        f_a_owner: '杨镇浩',
        f_a_effect: '原：已导微信，意向客户3组',
      },
    },
  ],
};
