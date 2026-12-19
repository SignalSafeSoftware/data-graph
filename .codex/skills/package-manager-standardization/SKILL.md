---
name: package-manager-standardization
description: Choose or migrate JavaScript package managers, manage dependencies and lockfiles, or review Yarn version drift, peer conflicts, overrides and workspace installs. Prefer Yarn 4 for new projects and authorized migrations. Skip unrelated code changes and non-JavaScript tooling.
---

# Package manager standardization

## Identify the installation root

Read the owning instructions, manifests, workspace membership, lockfiles, manager configuration and CI commands before installing or changing dependencies. Check which directory the command actually runs in. A repository can contain independent packages, examples or consumers with different managers. An npm registry URL, a publishing command or a Dependabot ecosystem label alone does not identify the development manager.

Use one authoritative lockfile per independently installed dependency graph. Workspace members share the workspace root lockfile. Keep genuinely independent locks until their graphs have been intentionally combined and verified. If evidence conflicts, trace clean CI installs and package ownership before generating or deleting a lockfile.

## Prefer Yarn 4

### Keep the team pin consistent

The team pin is `yarn@4.19.0`. The shared copy at `~/.codex/skills/package-manager-standardization/SKILL.md` owns this pin. Use the repository copy when working independently. If copies disagree, report drift and reconcile the policy before changing pins. For new roots and authorized migrations, record the exact pin in the installation root's `packageManager` field. Preserve a verified integrity suffix. Change the team pin only through a coordinated, authorized update after checking supported Node versions, lockfile compatibility and CI.

During a manager or dependency review, compare each in-scope root's declared version, any `yarnPath`, Corepack or other provisioning, container and CI setup, and the effective `yarn --version` from that root. Check workspace members for contradictory pins. Report missing, floating or conflicting versions with the repository, path, expected and observed values. Mark unavailable checks unverified. Distinguish an existing npm or Classic root from a Yarn 4 pin mismatch.

For an exception, record the affected root, exact alternate version, concrete incompatibility and evidence, responsible owner and condition for returning to the team pin in the repository's existing guidance. Flag undocumented deviations. A review does not authorize realignment.

### Install and run

- Prefer `nodeLinker: node-modules` in `.yarnrc.yml` for compatibility with existing tooling. Preserve a verified alternative when the project requires it. Use Yarn workspaces for packages that share installation and resolution. Keep independently released packages' public identities and peer contracts intact.
- Use Yarn for dependency changes and scripts in Yarn projects. Target the owning workspace with `yarn workspace <name> <command>`. Commit intentional manifest and `yarn.lock` changes together. Use `yarn install --immutable` in CI. Preserve existing lifecycle-script restrictions and cache isolation.
- For an established npm, Yarn Classic or other project, use its current pinned toolchain for routine work. Recommend Yarn 4 when a migration is appropriate. A preference or skill installation alone does not authorize conversions, dependency upgrades or changes to publishers.

## Prevent dependency conflicts

Apply these checks to additions and upgrades, including automated proposals. In a read-only review, inspect the proposed graph and available CI evidence without rewriting tracked files.

1. **Before changing versions**, compare the candidate's engines, peer ranges and optional peers with the host, sibling workspaces and supported consumer matrix. Identify who provides shared runtimes such as React. Keep host-supplied peers external. Align coupled packages in one verified change when required. If supported ranges do not overlap, find a compatible release or report the blocker.
2. **Trace the installed graph.** Compare baseline and candidate lockfiles, warnings and audit results, including transitive dependencies. In Yarn 4 use `yarn explain peer-requirements` and inspect the relevant hash, `yarn why -R <package>` for parent paths and `yarn dedupe --check` for overlapping resolutions. In npm roots use `npm ls --all` and `npm explain <package>`. Match the provider and requester to the actual peer, including whether it is optional. If a workspace reports a placeholder version such as `0.0.0-use.local`, verify the packed version in an isolated consumer before diagnosing a range conflict. A successful install alone does not establish compatibility.
3. **Resolve conflicts at the owner.** Prefer compatible parent upgrades or aligned constraints. Investigate duplicate singletons even when their versions match. Consolidate avoidable copies only after verifying every consumer. Preserve justified separate majors, peer contexts and isolated examples. Report existing debt separately from regressions. Do not accept new unresolved peer conflicts or unnecessary duplicates.
4. **Justify overrides.** For each new or retained `resolutions`, `overrides` or patch affecting the change, document the parent path, reason, narrow scope, compatibility and security evidence, owner and removal condition. Prefer an upstream fix. Never force an incompatible version, use `--force` or `--legacy-peer-deps` to bypass conflicts, disable checks or suppress warnings.
5. **Verify the result.** Reinstall from the candidate lockfile in a clean environment, repeat the graph and security checks, and test affected builds and supported consumers. For shared libraries verify packed artifacts against each supported peer line. Keep unsupported updates blocked and report the exact conflicting paths and ranges.

## Retain justified npm uses

Keep verified npm publishing and trusted OIDC workflows, package archive checks and clean npm consumer tests. An isolated consumer may use npm to validate the actual packed artifact and peer resolution. Keep consumer lockfiles and installs outside the Yarn development graph. Preserve `npm ci` for independent npm roots. Never generate a competing npm lockfile in a Yarn workspace to satisfy an audit or tool.

## Verify an authorized migration

1. Record baseline Node and manager versions, resolved dependencies, peer warnings, security results and required checks. Identify nested installs, patches, overrides, registry authentication and lifecycle scripts.
2. Migrate one installation boundary at a time. Review resolution changes and translate required constraints deliberately. Update install commands, cache keys, containers, update automation, audits and contributor guidance together. Retire only the superseded lockfile after validating the replacement.
3. Verify a clean immutable install and repeat it without tracked drift. Check all workspaces and transitive dependencies with `yarn npm audit --all --recursive` and retain the owner's additional security checks. Apply the conflict checks above and reject security regressions.
4. Run applicable lint, type, test, coverage and build checks across supported runtimes. For libraries, verify packed contents, public entry points and clean consumer installs with supported peers. Report unresolved differences and any checks that could not run. Keep a blocked migration separate from unrelated work.
