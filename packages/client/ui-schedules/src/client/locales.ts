/** Locale bundle for the schedules sidebar panel and its create-task form. */

/** Locale keys these surfaces render. */
export type SchedulesLocaleKey =
  | 'nav' | 'panelIntro' | 'panelEmpty' | 'createTask'
  | 'formTitle' | 'nameLabel' | 'namePlaceholder'
  | 'kindLabel' | 'kindInterval' | 'kindDaily'
  | 'minutesLabel' | 'minutesHint' | 'timeLabel' | 'timeHint'
  | 'promptLabel' | 'promptPlaceholder' | 'quotaHint'
  | 'submit' | 'submitting' | 'cancel'
  | 'retry' | 'loadFailed' | 'actionFailed'
  | 'runNow' | 'enable' | 'disable' | 'remove'
  | 'nextRun' | 'lastRun' | 'neverRun'
  | 'enabled' | 'disabled'
  | 'everyPrefix' | 'minutesUnit' | 'dailyPrefix'

/** Dictionary accessor bound to this plugin's namespace. */
export type Translate = (key: SchedulesLocaleKey) => string

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Schedules sidebar panel and create-task form copy. */
    'schedules.panel': SchedulesLocaleKey
  }
}

/** English copy. */
export const en: Record<SchedulesLocaleKey, string> = {
  nav: 'Schedules',
  panelIntro: 'Scheduled automation: each task submits its prompt to a fresh session on a cadence.',
  panelEmpty: 'No scheduled tasks yet. Create one to run a prompt on a cadence.',
  createTask: 'New task',
  formTitle: 'New scheduled task',
  nameLabel: 'Name',
  namePlaceholder: 'e.g. Nightly changelog digest',
  kindLabel: 'Cadence',
  kindInterval: 'Every N minutes',
  kindDaily: 'Daily at a fixed time',
  minutesLabel: 'Interval (minutes)',
  minutesHint: 'At least 5 minutes.',
  timeLabel: 'Time (HH:MM)',
  timeHint: 'Local time, 24-hour.',
  promptLabel: 'Prompt',
  promptPlaceholder: 'What the session should do on every run.',
  quotaHint: 'Every run starts a real session and consumes API quota.',
  submit: 'Create task',
  submitting: 'Creating…',
  cancel: 'Cancel',
  retry: 'Retry',
  loadFailed: 'The task list failed to load.',
  actionFailed: 'The action failed.',
  runNow: 'Run now',
  enable: 'Enable',
  disable: 'Disable',
  remove: 'Delete',
  nextRun: 'Next run',
  lastRun: 'Last run',
  neverRun: 'never run',
  enabled: 'Enabled',
  disabled: 'Disabled',
  everyPrefix: 'Every',
  minutesUnit: 'min',
  dailyPrefix: 'Daily at',
}

/** Simplified Chinese copy. */
export const zh: Record<SchedulesLocaleKey, string> = {
  nav: '自动化任务',
  panelIntro: '按计划把 prompt 提交给全新会话的自动化任务。',
  panelEmpty: '还没有自动化任务。创建一个，让 prompt 按计划自动运行。',
  createTask: '新建任务',
  formTitle: '新建自动化任务',
  nameLabel: '名称',
  namePlaceholder: '例如：每日变更摘要',
  kindLabel: '计划',
  kindInterval: '每 N 分钟',
  kindDaily: '每天固定时间',
  minutesLabel: '间隔（分钟）',
  minutesHint: '最小 5 分钟。',
  timeLabel: '时间（HH:MM）',
  timeHint: '本地时间，24 小时制。',
  promptLabel: 'Prompt',
  promptPlaceholder: '每次运行时会话要做什么。',
  quotaHint: '每次运行都会启动真实会话并消耗 API 配额。',
  submit: '创建任务',
  submitting: '创建中…',
  cancel: '取消',
  retry: '重试',
  loadFailed: '任务列表加载失败。',
  actionFailed: '操作失败。',
  runNow: '立即运行',
  enable: '启用',
  disable: '停用',
  remove: '删除',
  nextRun: '下次运行',
  lastRun: '上次运行',
  neverRun: '尚未运行',
  enabled: '已启用',
  disabled: '已停用',
  everyPrefix: '每',
  minutesUnit: '分钟',
  dailyPrefix: '每天',
}
