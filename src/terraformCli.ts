import * as cp from "child_process";
import * as vscode from "vscode";

export interface WorkspaceList {
  /** All workspace names, in the order terraform reports them. */
  names: string[];
  /** The currently selected workspace (terraform marks it with `*`). */
  current: string | undefined;
}

export class TerraformError extends Error {
  constructor(message: string, readonly stderr: string) {
    super(message);
    this.name = "TerraformError";
  }
}

/**
 * Thin wrapper around the `terraform workspace` sub-commands. Every call is
 * scoped to a working directory (a discovered root module) and shells out to
 * the terraform binary configured in settings.
 */
export class TerraformCli {
  private get binary(): string {
    return vscode.workspace
      .getConfiguration("terraformWorkspaceManager")
      .get<string>("terraformPath", "terraform");
  }

  /** Runs `terraform workspace list` and parses the output. */
  async list(cwd: string): Promise<WorkspaceList> {
    const { stdout } = await this.run(["workspace", "list"], cwd);
    const names: string[] = [];
    let current: string | undefined;

    for (const rawLine of stdout.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) {
        continue;
      }
      const isCurrent = line.startsWith("*");
      // Strip the leading "* " marker terraform prints for the active workspace.
      const name = line.replace(/^\*\s*/, "").trim();
      if (!name) {
        continue;
      }
      names.push(name);
      if (isCurrent) {
        current = name;
      }
    }

    return { names, current };
  }

  /** Selects an existing workspace. */
  async select(cwd: string, name: string): Promise<void> {
    await this.run(["workspace", "select", name], cwd);
  }

  /** Creates a new workspace (and selects it, per terraform's default behavior). */
  async create(cwd: string, name: string): Promise<void> {
    await this.run(["workspace", "new", name], cwd);
  }

  /** Deletes a workspace. `force` maps to terraform's `-force` for non-empty state. */
  async delete(cwd: string, name: string, force = false): Promise<void> {
    const args = ["workspace", "delete"];
    if (force) {
      args.push("-force");
    }
    args.push(name);
    await this.run(args, cwd);
  }

  private run(
    args: string[],
    cwd: string
  ): Promise<{ stdout: string; stderr: string }> {
    return new Promise((resolve, reject) => {
      cp.execFile(
        this.binary,
        args,
        { cwd, env: process.env, maxBuffer: 10 * 1024 * 1024 },
        (error, stdout, stderr) => {
          if (error) {
            const message =
              (error as NodeJS.ErrnoException).code === "ENOENT"
                ? `Could not find the terraform executable "${this.binary}". Set "terraformWorkspaceManager.terraformPath" in settings.`
                : `terraform ${args.join(" ")} failed: ${
                    stderr.trim() || error.message
                  }`;
            reject(new TerraformError(message, stderr));
            return;
          }
          resolve({ stdout, stderr });
        }
      );
    });
  }
}
