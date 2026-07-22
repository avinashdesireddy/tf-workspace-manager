import * as vscode from "vscode";
import { RootModuleManager } from "./rootModuleManager";
import { TerraformCli } from "./terraformCli";

/**
 * Status bar item showing "<module>: <workspace>" for the active root module.
 * Clicking it runs the switch-workspace command.
 */
export class StatusBarController {
  private readonly item: vscode.StatusBarItem;

  constructor(
    private readonly modules: RootModuleManager,
    private readonly cli: TerraformCli
  ) {
    this.item = vscode.window.createStatusBarItem(
      vscode.StatusBarAlignment.Left,
      100
    );
    this.item.command = "tfWorkspaceManager.switchWorkspace";
    modules.onDidChange(() => void this.update());
  }

  async update(): Promise<void> {
    const active = this.modules.getActiveModule();
    if (!active) {
      this.item.hide();
      return;
    }

    try {
      const { current } = await this.cli.list(active.fsPath);
      const workspace = current ?? "default";
      this.item.text = `$(terminal) ${active.label}: ${workspace}`;
      this.item.tooltip = `Terraform workspace "${workspace}" in ${active.fsPath}\nClick to switch workspace`;
    } catch {
      this.item.text = `$(warning) ${active.label}: tf error`;
      this.item.tooltip = "Failed to read terraform workspace. Click to retry.";
    }
    this.item.show();
  }

  dispose(): void {
    this.item.dispose();
  }
}
