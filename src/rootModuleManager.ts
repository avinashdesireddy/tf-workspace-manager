import * as path from "path";
import * as vscode from "vscode";

const ACTIVE_MODULE_KEY = "tfWorkspaceManager.activeRootModule";

/** A discovered Terraform root module (a directory containing `.tf` files). */
export interface RootModule {
  /** Absolute path to the directory. */
  fsPath: string;
  /** Path relative to the closest workspace folder, for display. */
  label: string;
}

/**
 * Discovers Terraform root modules in the open workspace and tracks which one
 * is "active" (the target of workspace commands and the status bar). The active
 * selection is persisted per-workspace in workspaceState.
 */
export class RootModuleManager {
  private readonly _onDidChange = new vscode.EventEmitter<void>();
  /** Fires when the module list or active selection changes. */
  readonly onDidChange = this._onDidChange.event;

  private modules: RootModule[] = [];

  constructor(private readonly context: vscode.ExtensionContext) {}

  getModules(): readonly RootModule[] {
    return this.modules;
  }

  getActiveModule(): RootModule | undefined {
    const active = this.context.workspaceState.get<string>(ACTIVE_MODULE_KEY);
    if (active) {
      const match = this.modules.find((m) => m.fsPath === active);
      if (match) {
        return match;
      }
    }
    // Fall back to the first discovered module so the UI is never empty-handed.
    return this.modules[0];
  }

  async setActiveModule(module: RootModule): Promise<void> {
    await this.context.workspaceState.update(ACTIVE_MODULE_KEY, module.fsPath);
    this._onDidChange.fire();
  }

  /** Rescans the workspace for directories containing `.tf` files. */
  async refresh(): Promise<void> {
    const excludeGlobs = vscode.workspace
      .getConfiguration("terraformWorkspaceManager")
      .get<string[]>("excludeGlobs", []);
    const exclude = excludeGlobs.length
      ? `{${excludeGlobs.join(",")}}`
      : undefined;

    const files = await vscode.workspace.findFiles("**/*.tf", exclude);

    const dirs = new Set<string>();
    for (const file of files) {
      dirs.add(path.dirname(file.fsPath));
    }

    this.modules = [...dirs]
      .map((fsPath) => ({ fsPath, label: this.toLabel(fsPath) }))
      .sort((a, b) => a.label.localeCompare(b.label));

    this._onDidChange.fire();
  }

  private toLabel(fsPath: string): string {
    const folder = vscode.workspace.getWorkspaceFolder(
      vscode.Uri.file(fsPath)
    );
    if (folder) {
      const rel = path.relative(folder.uri.fsPath, fsPath);
      return rel === "" ? path.basename(fsPath) : rel;
    }
    return fsPath;
  }

  dispose(): void {
    this._onDidChange.dispose();
  }
}
