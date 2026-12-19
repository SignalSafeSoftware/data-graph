---
name: package-manager-standardization
description: Choose or migrate JavaScript package managers, manage dependencies and lockfiles, or review workspace installs and CI package commands. Prefer Yarn 4 for new projects and authorized migrations. Skip unrelated code changes and non-JavaScript tooling.
---

# Package manager standardization

## Identify the installation root

Read the owning instructions, manifests, workspace membership, lockfiles, manager configuration and CI commands before installing or changing dependencies. Check which directory the command actually runs in. A repository can contain independent packages, examples or consumers with different managers. An npm registry URL, a publishing command or a Dependabot ecosystem label alone does not identify the development manager.

Use one authoritative lockfile per independently installed dependency graph. Workspace members share the workspace root lockfile. Keep genuinely independent locks until their graphs have been intentionally combined and verified. If evidence conflicts, trace clean CI installs and package ownership before generating or deleting a lockfile.

## Prefer Yarn 4

- For a new JavaScript installation root, choose a supported Yarn 4 release compatible with the project's Node versions. Reuse the verified team pin when compatible. Record an exact version in the root manifest's `packageManager` field, provision it reproducibly and verify `yarn --version` locally and in CI.
- Prefer `nodeLinker: node-modules` in `.yarnrc.yml` for compatibility with existing tooling. Preserve a verified alternative when the project requires it. Use Yarn workspaces for packages that share installation and resolution. Keep independently released packages' public identities and peer contracts intact.
- Use Yarn for dependency changes and scripts in Yarn projects. Target the owning workspace with `yarn workspace <name> <command>`. Commit intentional manifest and `yarn.lock` changes together. Use `yarn install --immutable` in CI. Preserve existing lifecycle-script restrictions and cache isolation.
- For an established npm, Yarn Classic or other project, use its current pinned toolchain for routine work. Recommend Yarn 4 when a migration is appropriate. A preference or skill installation alone does not authorize conversions, dependency upgrades or changes to publishers.

## Retain justified npm uses

Keep verified npm publishing and trusted OIDC workflows, package archive checks and clean npm consumer tests. An isolated consumer may use npm to validate the actual packed artifact and peer resolution. Keep consumer lockfiles and installs outside the Yarn development graph. Preserve `npm ci` for independent npm roots. Never generate a competing npm lockfile in a Yarn workspace to satisfy an audit or tool.

## Verify an authorized migration

1. Record baseline Node and manager versions, resolved dependencies, peer warnings, security results and required checks. Identify nested installs, patches, overrides, registry authentication and lifecycle scripts.
2. Migrate one installation boundary at a time. Review resolution changes and translate required constraints deliberately. Update install commands, cache keys, containers, update automation, audits and contributor guidance together. Retire only the superseded lockfile after validating the replacement.
3. Verify a clean immutable install and repeat it without tracked drift. Check all workspaces and transitive dependencies with `yarn npm audit --all --recursive` and retain the owner's additional security checks. Investigate peer warnings with `yarn explain peer-requirements`. Resolve conflicts at their owner. Do not hide warnings, weaken checks or restore vulnerable versions.
4. Run applicable lint, type, test, coverage and build checks across supported runtimes. For libraries, verify packed contents, public entry points and clean consumer installs with supported peers. Report unresolved differences and any checks that could not run. Keep a blocked migration separate from unrelated work.
