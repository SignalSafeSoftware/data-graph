# data-graph · Engineering review backlog

18 December 2026 · [Scanned revision `a45e698cf805`](https://github.com/SignalSafeSoftware/data-graph/commit/a45e698cf8052587347fdae7377a13f2f7f8bb2e) · `main`

## How to review

Start with the highest severity below. This snapshot has 7 review items, 7 grouped job diagnostics and no GitHub Code Quality inventory. See the scope decision below.

Check the linked evidence at the scanned revision before comparing current behavior. Each nested job checkbox covers repeated log lines in that job and step. Repetition does not establish multiple defects. Confidence is high that the recorded messages occurred. Impact remains a hypothesis until the suggested validation is complete.

Check a box only after recording the reviewer, date, decision and supporting link under the item. Keep deferred work unchecked with a reason and a review trigger. Retain existing warnings, thresholds and security controls during verification.

## Review order

- [Medium · 1](#medium-priority)
- [Low · 6](#low-priority)

## Medium priority

### PY-PATH · Verify Python extraction after the dynload warning

- [ ] **Medium · Review** — CodeQL reported “Failed to find dynload path”. Python 3 extraction continued. The warning alone cannot establish whether any import or file was missed.
- **Review** — Check the extractor version, interpreter search path and indexed project files. Compare source roots with the analysis inventory. If this is a hosted runner issue, record the runner image and upstream tracking link.
- **Verify** — Show a completed Python analysis for the same source roots and evidence that expected files were extracted. Keep the warning visible while an upstream fix is pending.

- [ ] `PY-PATH-01` · [CodeQL (python) · 155576833197](https://github.com/SignalSafeSoftware/data-graph/actions/runs/50422762006/job/155576833197) · `github/codeql-action/analyze` · 5 lines

## Low priority

### CA-BUNDLE · Check the Dependabot certificate rehash notice

- [ ] **Low · Review** — The updater skipped a combined CA file during rehash. A combined bundle can contain multiple certificates.
- **Review** — Inspect the same job for registry TLS failures and confirm the update or dependency graph completed. Never disable certificate validation.
- **Verify** — Record the job result and either confirm normal bundle behavior or track the failing registry and runner.

- [ ] `CA-BUNDLE-01` · [Dependabot · 155577363060](https://github.com/SignalSafeSoftware/data-graph/actions/runs/50422920639/job/155577363060) · `github/dependabot-action` · 1 line
- [ ] `CA-BUNDLE-02` · [Dependabot · 155577362352](https://github.com/SignalSafeSoftware/data-graph/actions/runs/50422920662/job/155577362352) · `github/dependabot-action` · 1 line

### DEBCONF · Verify noninteractive image installation

- [ ] **Low · Review** — The container build fell back to another debconf frontend. An unexpected prompt could stall an unattended build.
- **Review** — Inspect the image layer and package configuration. Keep any required noninteractive setting limited to the install step.
- **Verify** — Show an unattended build with the expected package versions and no unanswered prompts.

- [ ] `DEBCONF-01` · [verify · 155576833860](https://github.com/SignalSafeSoftware/data-graph/actions/runs/50422761908/job/155576833860) · `npm run test:tls:coverage` · 3 lines

### PY-PROBE · Classify the Python 2 discovery message

- [ ] **Low · Review** — The discovery probe failed to find Python 2 before the scanner continued with Python 3. This can be normal on current runners.
- **Review** — Confirm this is an optional probe and that no repository task requires Python 2. Do not reinstall an obsolete interpreter.
- **Verify** — Link the successful Python 3 extraction and record the probe as expected if coverage is intact.

- [ ] `PY-PROBE-01` · [CodeQL (python) · 155576833197](https://github.com/SignalSafeSoftware/data-graph/actions/runs/50422762006/job/155576833197) · `github/codeql-action/analyze` · 1 line

### PY-VERSION · Confirm the Python version used by CodeQL

- [ ] **Low · Review** — The discovery step selected Python 3 by default. Its minor version can differ from the package test runtime.
- **Review** — Compare the logged interpreter with the supported Python versions and syntax in the scanned files.
- **Verify** — Record the selected interpreter and confirm that extraction had no unsupported syntax or missing files.

- [ ] `PY-VERSION-01` · [CodeQL (python) · 155576833197](https://github.com/SignalSafeSoftware/data-graph/actions/runs/50422762006/job/155576833197) · `github/codeql-action/analyze` · 1 line

### QUALITY-SCOPE · Record the Code Quality coverage decision

- [ ] **Low · Decision pending** — GitHub Code Quality was off at the time of the scan. There is no finding count for this service. CodeQL security checks have a separate scope.
- **Review** — Consider the coverage already supplied by lint, tests and Sonar. Review cost and owner approval before changing settings.
- **Verify** — Document the decision and compensating checks, or link a complete first inventory if later enabled.

### SIGNATURE · Verify the scanner signing key

- [ ] **Low · Review** — GPG reported a locally uncertified signing key during scanner installation. An uncertified trust chain alone does not establish a bad signature.
- **Review** — Check the action revision, the successful signature result and the fingerprint against the publisher’s documented key. Keep the signature check enabled.
- **Verify** — Record the verified signer and action revision. Escalate a mismatch or a failed signature before running the scanner again.

- [ ] `SIGNATURE-01` · [SonarCloud analysis · 155578967073](https://github.com/SignalSafeSoftware/data-graph/actions/runs/50422761908/job/155578967073) · `SonarSource/sonarqube-scan-action` · 1 line

## Evidence and limits

The scan recorded 5 successful runs at this revision. Failing open PRs numbered 0. GitHub reported 0 open Dependabot security alerts. Job links may require repository access. A successful workflow can contain retries, scanner errors or intentionally skipped checks.

[SonarCloud evidence](https://github.com/SignalSafeSoftware/data-graph/actions/runs/50422761908) for `SignalSafeSoftware_data-graph` matched the scanned branch and commit. The gate passed with 3829 measured lines and 4551 conditions. The report showed zero uncovered lines or conditions, zero code issues and zero security hotspots. Dependency dispositions included 4 fixed and 8 marked safe. These results apply to the analyzed scope only.

## Review record

| Item ID | Reviewer and date | Decision or next review trigger | Evidence |
| --- | --- | --- | --- |
| | | | |
