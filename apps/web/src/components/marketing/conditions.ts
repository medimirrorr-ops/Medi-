// Must match the class contract in ml/train_ham10000.py (order and groups).
export const CONDITIONS = [
  { id: 'mel', group: 'urgent' },
  { id: 'bcc', group: 'urgent' },
  { id: 'akiec', group: 'monitor' },
  { id: 'vasc', group: 'monitor' },
  { id: 'nv', group: 'low' },
  { id: 'bkl', group: 'low' },
  { id: 'df', group: 'low' },
] as const;

export type ConditionId = (typeof CONDITIONS)[number]['id'];
export type Group = (typeof CONDITIONS)[number]['group'];
export const isCondition = (x: string): x is ConditionId => CONDITIONS.some((c) => c.id === x);

export const GROUP_STYLE: Record<Group, { pill: string; dot: string; card: string }> = {
  urgent: { pill: 'bg-urgent-bg text-urgent', dot: 'bg-urgent', card: 'border-urgent-line bg-urgent-bg' },
  monitor: { pill: 'bg-monitor-bg text-monitor', dot: 'bg-monitor', card: 'border-monitor-line bg-monitor-bg' },
  low: { pill: 'bg-low-bg text-low', dot: 'bg-low', card: 'border-low-line bg-low-bg' },
};
