import type { ProjectInterface, Instance, OptionValue, ActionConfig } from '@/types/interface';
import type {
  MxuConfig,
  WindowSize,
  WindowPosition,
  UpdateChannel,
  MirrorChyanSettings,
  ProxySettings,
  RecentlyClosedInstance,
  HotkeySettings,
} from '@/types/config';
import type { AccentColor, CustomAccent } from '@/themes';

/** 日志条目类型 */
export type LogType = 'info' | 'success' | 'warning' | 'error' | 'muted' | 'focus';

/** 日志条目 */
export interface LogEntry {
  id: string;
  timestamp: Date;
  type: LogType;
  message: string;
  /** 可选的富文本 HTML 内容（用于 focus 消息） */
  html?: string;
}

export type Theme = 'light' | 'dark' | 'system';
export type Language = 'system' | 'zh-CN' | 'zh-TW' | 'en-US' | 'ja-JP' | 'ko-KR' | 'ru-RU';
export type PageView = 'main' | 'settings';

// 定时执行状态信息
export interface ScheduleExecutionInfo {
  policyName: string;
  startTime: number; // timestamp
}

// 更新信息类型
export interface UpdateInfo {
  hasUpdate: boolean;
  versionName: string;
  releaseNote: string;
  downloadUrl?: string;
  updateType?: 'incremental' | 'full';
  channel?: string;
  fileSize?: number;
  filename?: string;
  downloadSource?: 'mirrorchyan' | 'github';
  // MirrorChyan API 错误信息
  errorCode?: number;
  errorMessage?: string;
}

// 下载进度类型
export interface DownloadProgress {
  downloadedSize: number;
  totalSize: number;
  speed: number;
  progress: number; // 0-100
}

// 下载状态类型
export type DownloadStatus = 'idle' | 'downloading' | 'completed' | 'failed';

// 安装状态类型
export type InstallStatus = 'idle' | 'installing' | 'completed' | 'failed';

// 更新完成信息（重启后显示）
export interface JustUpdatedInfo {
  previousVersion: string;
  newVersion: string;
  releaseNote: string;
  channel?: string;
}

export interface AppState {
  // 配置持久化保护（防止启动早期空状态覆盖用户配置）
  configPersistenceReady: boolean;
  setConfigPersistenceReady: (ready: boolean) => void;

  // 主题和语言
  theme: Theme;
  accentColor: AccentColor;
  language: Language;
  backgroundImage?: string;
  backgroundOpacity: number;
  /** 删除等危险操作是否需要二次确认 */
  confirmBeforeDelete: boolean;
  /** 每个实例最多保留的日志条数（超出自动丢弃最旧的） */
  maxLogsPerInstance: number;
  autoClearLogsOnLaunch: boolean;
  customAccents: CustomAccent[];
  setTheme: (theme: Theme) => void;
  setAccentColor: (accent: AccentColor) => void;
  setLanguage: (lang: Language) => void;
  setBackgroundImage: (path?: string) => void;
  setBackgroundOpacity: (opacity: number) => void;
  setConfirmBeforeDelete: (enabled: boolean) => void;
  setMaxLogsPerInstance: (value: number) => void;
  setAutoClearLogsOnLaunch: (enabled: boolean) => void;
  addCustomAccent: (accent: CustomAccent) => void;
  updateCustomAccent: (id: string, accent: CustomAccent) => void;
  removeCustomAccent: (id: string) => void;
  reorderCustomAccents: (oldIndex: number, newIndex: number) => void;

  // 当前页面
  currentPage: PageView;
  setCurrentPage: (page: PageView) => void;

  // 调试选项（不落盘，每次启动默认关闭）

  // Interface 数据
  projectInterface: ProjectInterface | null;
  interfaceTranslations: Record<string, Record<string, string>>;
  basePath: string; // exe 所在目录（资源路径）
  dataPath: string; // 数据目录（macOS: ~/Library/Application Support/MXU/，其他平台同 basePath）
  setProjectInterface: (pi: ProjectInterface) => void;
  setInterfaceTranslations: (lang: string, translations: Record<string, string>) => void;
  setBasePath: (path: string) => void;
  setDataPath: (path: string) => void;

  // 多开实例
  instances: Instance[];
  activeInstanceId: string | null;
  nextInstanceNumber: number;
  createInstance: (name?: string, exactName?: boolean) => string;
  removeInstance: (id: string) => void;
  setActiveInstance: (id: string) => void;
  updateInstance: (id: string, updates: Partial<Instance>) => void;
  renameInstance: (id: string, newName: string) => void;
  /** Mark an instance as the one used by the Explorer context menu (null clears it). Exclusive. */
  setContextMenuInstance: (id: string | null) => void;
  reorderInstances: (oldIndex: number, newIndex: number) => void;

  // 获取活动实例
  getActiveInstance: () => Instance | null;

  // 任务操作
  addTaskToInstance: (
    instanceId: string,
    task: { name: string; option?: string[]; description?: string },
  ) => void;
  /** v2.3.0: 应用预设配置到实例 */
  applyPreset: (instanceId: string, presetName: string) => void;
  /** v2.3.0: 跳过预设选择（本次会话内该实例不再显示预设选择界面） */
  skipPreset: (instanceId: string) => void;
  /** v2.3.0: 记录本次会话中已跳过预设选择的实例 ID 集合（不持久化） */
  skippedPresetInstanceIds: Set<string>;
  /** v2.3.0: 是否已完成预设初始化（首次启动自动建立预设 tab） */
  presetInitialized: boolean;
  setPresetInitialized: (value: boolean) => void;
  /** @deprecated 使用 addMxuSpecialTask 代替 */
  addSleepTaskToInstance: (instanceId: string, sleepTime?: number) => string;
  /** 添加 MXU 特殊任务到实例 */
  addMxuSpecialTask: (
    instanceId: string,
    taskName: string,
    initialValues?: Record<string, string>,
    taskOptions?: {
      enabled?: boolean;
      expanded?: boolean;
      customName?: string;
      /** 覆盖 switch 选项的初始值（key 为选项 key，value 为 boolean） */
      switchOverrides?: Record<string, boolean>;
    },
  ) => string;
  removeTaskFromInstance: (instanceId: string, taskId: string) => void;
  reorderTasks: (instanceId: string, oldIndex: number, newIndex: number) => void;
  toggleTaskEnabled: (instanceId: string, taskId: string) => void;
  toggleTaskExpanded: (instanceId: string, taskId: string) => void;
  setTaskOptionValue: (
    instanceId: string,
    taskId: string,
    optionKey: string,
    value: OptionValue,
  ) => void;
  setGlobalOptionValue: (instanceId: string, optionKey: string, value: OptionValue) => void;
  clearGlobalOptionValues: (instanceId: string, optionKeys: string[]) => void;
  selectAllTasks: (instanceId: string, enabled: boolean) => void;
  collapseAllTasks: (instanceId: string, expanded: boolean) => void;
  renameTask: (instanceId: string, taskId: string, newName: string) => void;

  // 任务右键菜单操作
  duplicateTask: (instanceId: string, taskId: string) => void;
  moveTaskUp: (instanceId: string, taskId: string) => void;
  moveTaskDown: (instanceId: string, taskId: string) => void;
  moveTaskToTop: (instanceId: string, taskId: string) => void;
  moveTaskToBottom: (instanceId: string, taskId: string) => void;

  // 实例右键菜单操作
  duplicateInstance: (instanceId: string) => string;

  // 全局 UI 状态
  showAddTaskPanel: boolean;
  setShowAddTaskPanel: (show: boolean) => void;

  // 最近添加的任务 ID（用于自动滚动和展开）
  lastAddedTaskId: string | null;
  clearLastAddedTaskId: () => void;

  // 正在播放入场动画的任务 ID 列表
  animatingTaskIds: string[];
  removeAnimatingTaskId: (taskId: string) => void;

  // 标签页动画状态
  animatingTabIds: string[];
  closingTabIds: string[];
  removeAnimatingTabId: (tabId: string) => void;
  startTabCloseAnimation: (tabId: string) => void;

  // 新增任务名称列表
  newTaskNames: string[];
  setNewTaskNames: (names: string[]) => void;
  removeNewTaskName: (name: string) => void;
  clearNewTaskNames: () => void;

  // 国际化文本解析
  resolveI18nText: (text: string | undefined, lang: string) => string;

  // 配置导入
  importConfig: (config: MxuConfig) => void;

  addPreAction: (
    instanceId: string,
    action: ActionConfig,
    dedup?: { field: 'program'; value: string },
  ) => boolean;
  updatePreAction: (instanceId: string, actionId: string, updates: Partial<ActionConfig>) => void;
  removePreAction: (instanceId: string, actionId: string) => void;
  reorderPreActions: (instanceId: string, oldIndex: number, newIndex: number) => void;
  renamePreAction: (instanceId: string, actionId: string, name: string) => void;
  duplicatePreAction: (instanceId: string, actionId: string) => void;

  // 右侧面板宽度和折叠状态
  rightPanelWidth: number;
  rightPanelCollapsed: boolean;
  setRightPanelWidth: (width: number) => void;
  setRightPanelCollapsed: (collapsed: boolean) => void;

  // 添加任务面板高度
  addTaskPanelHeight: number;
  setAddTaskPanelHeight: (height: number) => void;

  gameSettingsExpanded: boolean;
  setGameSettingsExpanded: (expanded: boolean) => void;

  // 窗口大小
  windowSize: WindowSize;
  setWindowSize: (size: WindowSize) => void;

  // 窗口位置
  windowPosition: WindowPosition | undefined;
  setWindowPosition: (position: WindowPosition | undefined) => void;

  // 窗口是否最大化
  windowMaximized: boolean;
  setWindowMaximized: (maximized: boolean) => void;

  // MirrorChyan 更新设置
  mirrorChyanSettings: MirrorChyanSettings;
  setMirrorChyanCdk: (cdk: string) => void;
  setMirrorChyanChannel: (channel: UpdateChannel) => void;

  // 代理设置
  proxySettings: ProxySettings | undefined;
  setProxySettings: (settings: ProxySettings | undefined) => void;

  // 快捷键设置
  hotkeys: HotkeySettings;
  setHotkeys: (hotkeys: HotkeySettings) => void;

  // 任务选项预览显示设置
  showOptionPreview: boolean;
  setShowOptionPreview: (show: boolean) => void;

  // Welcome 弹窗显示记录
  welcomeShownHash: string;
  setWelcomeShownHash: (hash: string) => void;

  // 开发模式
  devMode: boolean;
  setDevMode: (devMode: boolean) => void;

  // 通信兼容模式

  /** Web UI 允许局域网访问（绑定 0.0.0.0，重启生效） */
  allowLanAccess: boolean;
  setAllowLanAccess: (enabled: boolean) => void;

  /** Web 服务器监听端口（默认 12701，重启生效） */
  webServerPort: number;
  setWebServerPort: (port: number) => void;

  // 托盘设置
  minimizeToTray: boolean;
  setMinimizeToTray: (enabled: boolean) => void;

  // 是否为开机自启动模式（无人值守，跳过阻塞式弹窗）
  isAutoStartMode: boolean;
  setIsAutoStartMode: (mode: boolean) => void;

  // 启动后自动执行的实例 ID
  autoStartInstanceId: string | undefined;
  setAutoStartInstanceId: (id: string | undefined) => void;

  // 被删除的自动执行实例名称（用于提示用户）
  autoStartRemovedInstanceName: string | undefined;
  setAutoStartRemovedInstanceName: (name: string | undefined) => void;

  // 手动启动时是否也自动执行
  autoRunOnLaunch: boolean;
  setAutoRunOnLaunch: (enabled: boolean) => void;

  // 新用户引导
  onboardingCompleted: boolean;
  setOnboardingCompleted: (completed: boolean) => void;

  /** 前置动作轮询设备就绪后、连接前的额外延迟秒数（默认 5，仅通过编辑 mxu.json 修改） */

  // 更新检查状态
  updateInfo: UpdateInfo | null;
  updateCheckLoading: boolean;
  showUpdateDialog: boolean;
  setUpdateInfo: (info: UpdateInfo | null) => void;
  setUpdateCheckLoading: (loading: boolean) => void;
  setShowUpdateDialog: (show: boolean) => void;

  // 下载状态
  downloadStatus: DownloadStatus;
  downloadProgress: DownloadProgress | null;
  downloadSavePath: string | null;
  setDownloadStatus: (status: DownloadStatus) => void;
  setDownloadProgress: (progress: DownloadProgress | null) => void;
  setDownloadSavePath: (path: string | null) => void;
  resetDownloadState: () => void;

  // 安装状态
  showInstallConfirmModal: boolean;
  installStatus: InstallStatus;
  installError: string | null;
  justUpdatedInfo: JustUpdatedInfo | null;
  /** 自动安装待执行标记（由 tryAutoInstallUpdate 设置，InstallConfirmModal 消费） */
  autoInstallPending: boolean;
  setShowInstallConfirmModal: (show: boolean) => void;
  setInstallStatus: (status: InstallStatus) => void;
  setInstallError: (error: string | null) => void;
  setJustUpdatedInfo: (info: JustUpdatedInfo | null) => void;
  setAutoInstallPending: (pending: boolean) => void;
  resetInstallState: () => void;

  // 最近关闭的实例
  recentlyClosed: RecentlyClosedInstance[];
  reopenRecentlyClosed: (id: string) => string | null;
  removeFromRecentlyClosed: (id: string) => void;
  clearRecentlyClosed: () => void;

  // 定时执行状态
  scheduleExecutions: Record<string, ScheduleExecutionInfo>;
  setScheduleExecution: (instanceId: string, info: ScheduleExecutionInfo | null) => void;
  clearScheduleExecution: (instanceId: string) => void;

  // 日志管理
  instanceLogs: Record<string, LogEntry[]>;
  addLog: (instanceId: string, log: Omit<LogEntry, 'id' | 'timestamp'>) => void;
  clearLogs: (instanceId: string) => void;
}
