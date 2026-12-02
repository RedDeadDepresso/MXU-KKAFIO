// ProjectInterface V2 协议类型定义

export interface ProjectInterface {
  interface_version: 2;
  languages?: Record<string, string>;
  name: string;
  label?: string;
  title?: string;
  icon?: string;
  mirrorchyan_rid?: string;
  mirrorchyan_multiplatform?: boolean;
  github?: string;
  /** 文档链接（http/https URL，可选；支持 `$` 开头的国际化 key，以便按语言提供不同链接） */
  documentation?: string;
  version?: string;
  contact?: string;
  license?: string;
  welcome?: string;
  description?: string;
  /** v2.4.0: 任务分组声明 */
  group?: GroupItem[];
  task: TaskItem[];
  option?: Record<string, OptionDefinition>;
  /** v2.3.0: 全局选项配置，参与到所有任务的 pipeline override 中 */
  /** v2.2.0: 导入其他 PI 文件的路径数组 */
  import?: string[];
  /** v2.3.0: 预设配置 */
  preset?: PresetItem[];
}

/** v2.4.0: 任务分组声明 */
export interface GroupItem {
  name: string;
  label?: string;
  description?: string;
  icon?: string;
  default_expand?: boolean;
}

export interface TaskItem {
  name: string;
  label?: string;
  entry: string;
  default_check?: boolean;
  description?: string;
  icon?: string;
  /** v2.4.0: 任务所属分组列表 */
  group?: string[];
  option?: string[];
}

export interface CaseItem {
  name: string;
  label?: string;
  description?: string;
  icon?: string;
  option?: string[];
}

export interface InputItem {
  name: string;
  label?: string;
  description?: string;
  icon?: string;
  default?: string;
  pipeline_type?: 'string' | 'int' | 'bool';
  verify?: string;
  pattern_msg?: string;
  /**
   * MXU 扩展：输入控件类型，'file' 会渲染文件选择器，'time' 会渲染时间选择器
   */
  input_type?: 'text' | 'file' | 'time';
  /** MXU 扩展：输入框占位提示文本（i18n key） */
  placeholder?: string;
}

export interface SelectOption {
  type?: 'select';
  label?: string;
  description?: string;
  icon?: string;
  /** v2.3.0: 指定适用的资源包列表 */
  cases: CaseItem[];
  default_case?: string;
}

/** v2.3.0: 多选框类型 */
export interface CheckboxOption {
  type: 'checkbox';
  label?: string;
  description?: string;
  icon?: string;
  cases: CaseItem[];
  default_case?: string[];
}

/** MXU 扩展：可拖拽排序的多选框。
 *  与 checkbox 相同，但用户可以通过拖拽调整 cases 的顺序；
 *  初始顺序为 cases 的定义顺序，default_case 决定默认选中哪些。 */
export interface OrderedCheckboxOption {
  type: 'ordered_checkbox';
  label?: string;
  description?: string;
  icon?: string;
  cases: CaseItem[];
  default_case?: string[];
}

export interface SwitchOption {
  type: 'switch';
  label?: string;
  description?: string;
  icon?: string;
  cases: [CaseItem, CaseItem];
  default_case?: string;
}

export interface InputOption {
  type: 'input';
  label?: string;
  description?: string;
  icon?: string;
  inputs: InputItem[];
}

/** Folder picker — renders a text field with a Browse button. */
export interface FolderOption {
  type: 'folder';
  label?: string;
  description?: string;
  icon?: string;
  /** Name of the pipeline key this value is written to */
  name: string;
  default?: string;
  placeholder?: string;
}

/** Multi-file picker — renders a list where users can add/remove file paths. */
export interface FileListOption {
  type: 'file_list';
  label?: string;
  description?: string;
  icon?: string;
  name: string;
  /** Glob-style filter shown in the native file dialog, e.g. "PNG files (*.png)" */
  file_filter?: string;
  default?: string[];
}

/**
 * A game folder the user can add to a folder_list / path_list with one click. `name` is a constant
 * token (e.g. "$game:charaFemale") that the CLI resolves against the current game path
 * when a task runs, so the saved setting keeps working when the game path changes.
 */
export interface GameFolderItem {
  name: string;
  label?: string;
  description?: string;
  icon?: string;
}

/**
 * Multi-folder list — every row is a folder input (text field, "⋯" menu, remove button).
 * Rows are either real paths or game folder tokens from `game_folders`.
 */
export interface FolderListOption {
  type: 'folder_list';
  label?: string;
  description?: string;
  icon?: string;
  name: string;
  default?: string[];
  /** Offered in the "Game folders" dropdown next to the Add button */
  game_folders?: GameFolderItem[];
}

/**
 * Folders and single files in one list. Every row is a real path: a folder, or a file whose
 * extension is one of `file_extensions`. "Add folders…" picks folders; "Add files…" picks files
 * (the native dialog is limited to `file_extensions`).
 */
export interface PathListOption {
  type: 'path_list';
  label?: string;
  description?: string;
  icon?: string;
  name: string;
  /** Extensions (without the dot) a single file row may have, e.g. ["png"] */
  file_extensions?: string[];
  default?: string[];
  /** Offered in the "Game folders" dropdown next to the Add buttons (same as folder_list) */
  game_folders?: GameFolderItem[];
}

/** Large text area — renders a resizable textarea. */
export interface TextAreaOption {
  type: 'textarea';
  label?: string;
  description?: string;
  icon?: string;
  name: string;
  placeholder?: string;
  default?: string;
}

export type OptionDefinition =
  | SelectOption
  | CheckboxOption
  | OrderedCheckboxOption
  | SwitchOption
  | InputOption
  | FolderOption
  | FileListOption
  | FolderListOption
  | PathListOption
  | TextAreaOption;

// 运行时状态类型
export interface SelectedTask {
  id: string;
  taskName: string;
  customName?: string; // 用户自定义名称
  enabled: boolean;
  optionValues: Record<string, OptionValue>;
  expanded: boolean;
}

export type OptionValue =
  | {
      type: 'select';
      caseName: string;
    }
  | {
      type: 'checkbox';
      caseNames: string[];
    }
  | {
      type: 'ordered_checkbox';
      /** 所有 case 的用户排序（包含未选中的） */
      order: string[];
      /** 选中的 case，按 order 的顺序排列 */
      checked: string[];
    }
  | {
      type: 'switch';
      value: boolean;
    }
  | {
      type: 'input';
      values: Record<string, string>;
    }
  | {
      type: 'folder';
      path: string;
    }
  | {
      type: 'file_list';
      paths: string[];
    }
  | {
      type: 'folder_list';
      /** Real folder paths and/or game folder tokens ("$game:...") */
      paths: string[];
    }
  | {
      type: 'path_list';
      /** Folder paths, single file paths and/or game folder tokens ("$game:...") */
      paths: string[];
    }
  | {
      type: 'textarea';
      text: string;
    };

// 定时执行策略
export interface SchedulePolicy {
  id: string;
  name: string; // 策略名称
  enabled: boolean; // 是否启用
  weekdays: number[]; // 重复日期 (0-6, 0=周日)
  hours: number[]; // 开始时间 (0-23)
}

// pre-action config
export interface ActionConfig {
  id: string; // 唯一标识（用于排序和识别）
  customName?: string; // 用户自定义名称
  enabled: boolean; // 是否启用
  program: string; // 程序路径
  args: string; // 附加参数
  waitForExit: boolean; // 是否等待进程退出（默认 true）
  skipIfRunning: boolean; // 程序已运行时跳过执行（默认 true）
  useCmd: boolean; // 通过 cmd /c 启动（仅 Windows，默认 false）
}

// 多开实例状态
export interface Instance {
  id: string;
  name: string;
  selectedTasks: SelectedTask[];
  isRunning: boolean;
  /** Per-instance settings shown at the top of the task list (GamePath, GameType) */
  globalOptionValues?: Record<string, OptionValue>;
  schedulePolicies?: SchedulePolicy[];
  preActions?: ActionConfig[];
  /** When true, the KKAFIO Explorer context menu runs with this instance's config (only one instance holds this) */
  useInContextMenu?: boolean;
}

/** v2.3.0: 预设中的任务配置 */
export interface PresetTaskItem {
  name: string;
  enabled?: boolean;
  option?: Record<string, PresetOptionValue>;
}

/** v2.3.0: 预设中的选项值 */
export type PresetOptionValue =
  | string // select / switch / folder / textarea
  | string[] // checkbox / ordered_checkbox（按顺序选中的 case）/ file_list / folder_list / path_list
  | Record<string, string>; // input

/** v2.3.0: 预设配置项 */
export interface PresetItem {
  name: string;
  label?: string;
  description?: string;
  icon?: string;
  task: PresetTaskItem[];
  /**
   * 首次初始化预设时，是否将本预设自动创建的实例标记为
   * "Explorer 右键菜单" 使用的实例（对应 Instance.useInContextMenu）。
   * 同一 interface.json 中应最多只有一个预设设置为 true；
   * 若有多个，实际生效的是数组中最后一个被处理的预设。
   */
  use_in_context_menu?: boolean;
}
