# Changelog

All notable changes to the "Terraform Workspace Manager" extension are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.1] - 2026-07-22

### Fixed

- Corrected the `repository`, `bugs`, and `homepage` links to point at the
  public GitHub repository so the "Repository" link on the Marketplace listing
  resolves.

## [0.1.0] - 2026-07-22

### Added

- Automatic discovery of Terraform root modules (directories containing `.tf` files).
- Status bar indicator showing `<module>: <workspace>` for the active root module,
  click to switch workspaces.
- "Terraform Workspaces" activity-bar tree view listing every root module with its
  workspaces nested underneath; active module and current workspace are highlighted.
- Commands to switch, create, and delete `terraform workspace` state environments.
- Force-delete prompt when deleting a workspace with non-empty state.
- Configurable terraform executable path and discovery exclude globs.
