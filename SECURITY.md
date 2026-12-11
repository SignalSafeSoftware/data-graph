# Security policy

This policy covers Data Graph's source code and the official
`ghcr.io/signalsafesoftware/data-graph` container images.

## Supported releases

Security fixes target the latest patch release in the `0.1.x` release line.
Upgrade to the latest supported patch when a fix is released. Other release
lines are not currently supported.

## Report a vulnerability

Use [GitHub's private vulnerability reporting](https://github.com/SignalSafeSoftware/data-graph/security/advisories/new)
to report a suspected vulnerability in the application, its dependencies, or its
container image. Keep vulnerability details out of public issues and pull requests
until a coordinated disclosure is agreed.

Include the affected version or image digest, impact, reproduction steps, and a
minimal example when possible. Remove database credentials, personal data, and
other secrets from reports and attachments.

## Security automation

- CodeQL runs `security-extended` queries for JavaScript/TypeScript and GitHub
  Actions on pull requests, pushes to `main`, and weekly.
- Dependency review blocks pull requests that introduce dependencies with high
  or critical vulnerabilities.
- Container scans cover Linux AMD64 and ARM64. SARIF reports retain all
  severities and unfixed findings. The container gate blocks high or critical
  vulnerabilities with an available fix.
- Container publishing requires successful Verify checks, CodeQL analysis, and
  both architecture-specific container scan gates.

## Dependency maintenance

Dependabot checks registry packages, Docker base images, and GitHub Actions.
Bundled `file:vendor` component archives require updates from their owning
repositories and replacement of the packaged archive in this repository.
