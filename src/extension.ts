import * as vscode from "vscode";
import { RootModule, RootModuleManager } from "./rootModuleManager";
import { StatusBarController } from "./statusBar";
import { TerraformCli, TerraformError } from "./terraformCli";
import {
  RootModuleNode,
  WorkspaceNode,
  WorkspaceTreeProvider,
} from "./treeProvider";

export function activate(context: vscode.ExtensionContext): void {
  const cli = new TerraformCli();
  const modules = new RootModuleManager(context);
  const tree = new WorkspaceTreeProvider(modules, cli);
  const statusBar = new StatusBarController(modules, cli);

  context.subscriptions.push(
    modules,
    statusBar,
    vscode.window.createTreeView("tfWorkspaceManager.rootModules", {
      treeDataProvider: tree,
    })
  );

  // Keep the status bar in sync whenever the module list / active module changes.
  modules.onDidChange(() => void statusBar.update());

  const refresh = async (): Promise<void> => {
    await modules.refresh();
    tree.refresh();
    await statusBar.update();
  };

  context.subscriptions.push(
    vscode.commands.registerCommand("tfWorkspaceManager.refresh", refresh),

    vscode.commands.registerCommand(
      "tfWorkspaceManager.selectRootModule",
      async (node?: RootModuleNode) => {
        const module = node?.module ?? (await pickModule(modules));
        if (module) {
          await modules.setActiveModule(module);
        }
      }
    ),

    vscode.commands.registerCommand(
      "tfWorkspaceManager.switchWorkspace",
      async (node?: RootModuleNode) => {
        const module = node?.module ?? modules.getActiveModule();
        if (!module) {
          vscode.window.showWarningMessage(
            "No Terraform root module is active. Run 'Terraform: Refresh Root Modules'."
          );
          return;
        }
        await switchWorkspace(cli, module, refresh);
      }
    ),

    vscode.commands.registerCommand(
      "tfWorkspaceManager.selectWorkspaceFromItem",
      async (node: WorkspaceNode) => {
        await runCli(
          () => cli.select(node.module.fsPath, node.name),
          `Switched to workspace "${node.name}"`,
          refresh
        );
        // Selecting a workspace also makes its module the active one.
        await modules.setActiveModule(node.module);
      }
    ),

    vscode.commands.registerCommand(
      "tfWorkspaceManager.newWorkspace",
      async (node?: RootModuleNode) => {
        const module = node?.module ?? modules.getActiveModule();
        if (!module) {
          vscode.window.showWarningMessage("No active Terraform root module.");
          return;
        }
        const name = await vscode.window.showInputBox({
          prompt: `New workspace name for ${module.label}`,
          validateInput: (v) =>
            /^[A-Za-z0-9_-]+$/.test(v.trim())
              ? undefined
              : "Use letters, numbers, dashes or underscores.",
        });
        if (!name) {
          return;
        }
        await runCli(
          () => cli.create(module.fsPath, name.trim()),
          `Created workspace "${name.trim()}"`,
          refresh
        );
        await modules.setActiveModule(module);
      }
    ),

    vscode.commands.registerCommand(
      "tfWorkspaceManager.deleteWorkspace",
      async (node: WorkspaceNode) => {
        const confirm = await vscode.window.showWarningMessage(
          `Delete Terraform workspace "${node.name}"? This cannot be undone.`,
          { modal: true },
          "Delete"
        );
        if (confirm !== "Delete") {
          return;
        }
        try {
          await cli.delete(node.module.fsPath, node.name);
          vscode.window.showInformationMessage(
            `Deleted workspace "${node.name}"`
          );
        } catch (err) {
          // Offer force-delete when state is non-empty rather than dead-ending.
          if (
            err instanceof TerraformError &&
            /not empty|-force/i.test(err.stderr)
          ) {
            const force = await vscode.window.showWarningMessage(
              `Workspace "${node.name}" has a non-empty state. Force delete?`,
              { modal: true },
              "Force Delete"
            );
            if (force === "Force Delete") {
              await runCli(
                () => cli.delete(node.module.fsPath, node.name, true),
                `Force-deleted workspace "${node.name}"`,
                refresh
              );
            }
            return;
          }
          showError(err);
        }
        await refresh();
      }
    )
  );

  // Initial scan.
  void refresh();
}

export function deactivate(): void {
  // Subscriptions are disposed by VS Code.
}

async function pickModule(
  modules: RootModuleManager
): Promise<RootModule | undefined> {
  const items = modules.getModules().map((m) => ({
    label: m.label,
    description: m.fsPath,
    module: m,
  }));
  if (items.length === 0) {
    vscode.window.showWarningMessage("No Terraform root modules found.");
    return undefined;
  }
  const pick = await vscode.window.showQuickPick(items, {
    placeHolder: "Select the active Terraform root module",
  });
  return pick?.module;
}

async function switchWorkspace(
  cli: TerraformCli,
  module: RootModule,
  refresh: () => Promise<void>
): Promise<void> {
  let list;
  try {
    list = await cli.list(module.fsPath);
  } catch (err) {
    showError(err);
    return;
  }

  const CREATE = "$(add) Create new workspace…";
  const items: vscode.QuickPickItem[] = list.names.map((name) => ({
    label: name,
    description: name === list.current ? "current" : undefined,
    iconPath:
      name === list.current
        ? new vscode.ThemeIcon("pass-filled")
        : new vscode.ThemeIcon("circle-outline"),
  }));
  items.push({ label: CREATE });

  const pick = await vscode.window.showQuickPick(items, {
    placeHolder: `Switch workspace for ${module.label} (current: ${
      list.current ?? "default"
    })`,
  });
  if (!pick) {
    return;
  }

  if (pick.label === CREATE) {
    const name = await vscode.window.showInputBox({
      prompt: "New workspace name",
      validateInput: (v) =>
        /^[A-Za-z0-9_-]+$/.test(v.trim())
          ? undefined
          : "Use letters, numbers, dashes or underscores.",
    });
    if (!name) {
      return;
    }
    await runCli(
      () => cli.create(module.fsPath, name.trim()),
      `Created workspace "${name.trim()}"`,
      refresh
    );
    return;
  }

  if (pick.label === list.current) {
    return;
  }

  await runCli(
    () => cli.select(module.fsPath, pick.label),
    `Switched to workspace "${pick.label}"`,
    refresh
  );
}

async function runCli(
  action: () => Promise<void>,
  successMessage: string,
  refresh: () => Promise<void>
): Promise<void> {
  try {
    await action();
    vscode.window.showInformationMessage(successMessage);
  } catch (err) {
    showError(err);
  } finally {
    await refresh();
  }
}

function showError(err: unknown): void {
  const message = err instanceof TerraformError ? err.message : String(err);
  vscode.window.showErrorMessage(message);
}
