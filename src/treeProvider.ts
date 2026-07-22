import * as vscode from "vscode";
import { RootModule, RootModuleManager } from "./rootModuleManager";
import { TerraformCli, TerraformError } from "./terraformCli";

/** Tree node: either a root module directory or a workspace under it. */
export type TreeNode = RootModuleNode | WorkspaceNode | MessageNode;

export class RootModuleNode extends vscode.TreeItem {
  readonly kind = "rootModule";
  constructor(readonly module: RootModule, isActive: boolean) {
    super(
      module.label,
      isActive
        ? vscode.TreeItemCollapsibleState.Expanded
        : vscode.TreeItemCollapsibleState.Collapsed
    );
    this.contextValue = "rootModule";
    this.iconPath = new vscode.ThemeIcon(isActive ? "folder-active" : "folder");
    this.tooltip = module.fsPath;
    if (isActive) {
      this.description = "active";
    }
  }
}

export class WorkspaceNode extends vscode.TreeItem {
  readonly kind = "workspace";
  constructor(
    readonly module: RootModule,
    readonly name: string,
    isCurrent: boolean
  ) {
    super(name, vscode.TreeItemCollapsibleState.None);
    this.contextValue = "workspace";
    this.iconPath = new vscode.ThemeIcon(
      isCurrent ? "pass-filled" : "circle-outline"
    );
    if (isCurrent) {
      this.description = "current";
    }
    this.command = {
      command: "tfWorkspaceManager.selectWorkspaceFromItem",
      title: "Select Workspace",
      arguments: [this],
    };
  }
}

class MessageNode extends vscode.TreeItem {
  readonly kind = "message";
  constructor(message: string) {
    super(message, vscode.TreeItemCollapsibleState.None);
    this.contextValue = "message";
  }
}

export class WorkspaceTreeProvider
  implements vscode.TreeDataProvider<TreeNode>
{
  private readonly _onDidChangeTreeData = new vscode.EventEmitter<
    TreeNode | undefined | void
  >();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  constructor(
    private readonly modules: RootModuleManager,
    private readonly cli: TerraformCli
  ) {
    modules.onDidChange(() => this._onDidChangeTreeData.fire());
  }

  refresh(): void {
    this._onDidChangeTreeData.fire();
  }

  getTreeItem(element: TreeNode): vscode.TreeItem {
    return element;
  }

  async getChildren(element?: TreeNode): Promise<TreeNode[]> {
    if (!element) {
      const active = this.modules.getActiveModule();
      return this.modules
        .getModules()
        .map(
          (m) => new RootModuleNode(m, active?.fsPath === m.fsPath)
        );
    }

    if (element.kind === "rootModule") {
      try {
        const { names, current } = await this.cli.list(element.module.fsPath);
        return names.map(
          (name) =>
            new WorkspaceNode(element.module, name, name === current)
        );
      } catch (err) {
        const message =
          err instanceof TerraformError ? err.message : String(err);
        return [new MessageNode(message)];
      }
    }

    return [];
  }
}
