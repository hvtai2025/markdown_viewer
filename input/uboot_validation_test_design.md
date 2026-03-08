# Design Document: Extend U-Boot Unit Test to `validation_test` for CI Automation

Date: 2026-03-07
Author: Validation Lead
Status: Draft v1

---

## 1) Purpose

Design an extension on top of U-Boot unit tests (`ut`) to create a `validation_test` execution layer that:

1. Runs U-Boot tests in sandbox mode.
2. Emits structured per-test results.
3. Provides enough metadata for Jenkins to generate reliable reports, trends, and quality gates.

---

## 2) Scope

## In Scope
- Test execution model for sandbox U-Boot.
- Structured result schema for each test case.
- Output contracts and exit-code policy for CI.
- Jenkins integration design (JUnit + artifacts + summary).

## Out of Scope (Phase 1)
- New test content for all subsystems.
- Hardware-board execution and lab orchestration.
- Replacement of existing U-Boot test frameworks.

---

## 3) Current State Review (U-Boot Unit Test)

U-Boot currently supports unit test execution (e.g., through `ut` command groups in sandbox). This is effective for local validation, but CI integration usually needs additional parsing and metadata handling.

### Observed strengths
- Fast execution in sandbox.
- Existing test grouping and command-based invocation.
- Good for smoke and nightly tiers.

### Gaps for automation reporting
- Console-oriented output is not always structured enough for robust CI ingestion.
- Metadata (requirement ID, risk class, owner, campaign tier) is not consistently available per test.
- Failure classification (test failure vs infra/tool failure) may be ambiguous in raw logs.

---

## 4) Target Architecture

`validation_test` is a thin orchestration/reporting layer over existing test invocation.

```mermaid
flowchart LR
  A[U-Boot Sandbox Binary] --> B[validation_test Runner]
  B --> C[Execute Test Groups / Cases]
  C --> D[Capture Raw Output + Timing + Exit]
  D --> E[Normalize to Structured Records]
  E --> F[Generate Artifacts: JSONL + Summary + JUnit XML]
  F --> G[Jenkins Publish + Gate Decision]
```

---

## 5) `validation_test` Functional Requirements

1. Support test selection by:
   - suite/group
   - exact case
   - campaign profile (`smoke`, `nightly`, `weekly`)
2. Emit one structured record per test case.
3. Emit run-level summary and final status.
4. Distinguish at least 3 result classes:
   - `PASS`
   - `FAIL_TEST` (functional failure)
   - `FAIL_INFRA` (timeout/env/runner issues)
5. Output deterministic timestamps and durations.
6. Exit code policy must be CI-friendly.

---

## 6) Reporting Contract (Per-Test Record)

Each test case must produce one record with mandatory fields:

- `run_id`: unique run identifier
- `build_id`: CI build number/reference
- `git_commit`: commit SHA
- `target`: `sandbox`
- `suite`: test suite/group name
- `test_case`: test case name
- `test_id`: stable ID (`suite.case`)
- `campaign`: `smoke|nightly|weekly`
- `risk_class`: `P0|P1|P2`
- `requirement_ids`: array (can be empty initially, but field mandatory)
- `owner`: responsible person/team
- `start_time_utc`
- `end_time_utc`
- `duration_ms`
- `result`: `PASS|FAIL_TEST|FAIL_INFRA|SKIP`
- `failure_reason`: short machine-readable code/string
- `failure_message`: concise human-readable summary
- `log_path`: path to test log artifact
- `seed_or_context`: reproducibility context (if applicable)

---

## 7) Output Files

For each CI run, `validation_test` must generate:

1. `validation_results.jsonl` (mandatory)
   - One JSON object per test case.

2. `validation_summary.json` (mandatory)
   - Totals by result class, duration, suite breakdown.

3. `validation_results.xml` (mandatory for Jenkins JUnit plugin)
   - Converted/produced JUnit-compatible report.

4. `validation_runner.log` (mandatory)
   - Full runner operation logs.

5. `raw_ut_console.log` (mandatory)
   - Raw U-Boot console output for debug.

---

## 8) Exit Code Policy

- `0`: all executed tests PASS (or SKIP only by approved policy).
- `1`: one or more `FAIL_TEST`.
- `2`: one or more `FAIL_INFRA`.
- `3`: runner usage/configuration error.

This enables Jenkins to separate product quality failures from platform failures.

---

## 9) Jenkins Integration Design

## Jenkins Stage Flow
1. Checkout
2. Build sandbox U-Boot
3. Run `validation_test`
4. Publish artifacts (`jsonl`, `summary`, raw logs)
5. Publish JUnit XML
6. Gate decision

## Gate Rules (MVP)
- Build must succeed.
- Any `FAIL_TEST` -> fail build.
- Any `FAIL_INFRA` -> mark unstable/fail per policy.
- Missing mandatory report file -> fail build.

## Report Visibility
- Jenkins test trend from JUnit.
- Artifact download for deep triage.
- Optional custom dashboard from JSON summary.

---

## 10) Test Taxonomy Mapping (for reporting)

Map existing test groups to taxonomy tags:

- `functional`
- `safety`
- `security`
- `interop`
- `stress`
- `dft`

Each executed test case in `validation_test` must include:
- `taxonomy_domain`
- `risk_class`
- `campaign`

This ensures downstream KPI calculations are consistent.

---

## 11) Suggested CLI Design

Example commands:

- `validation_test run --target sandbox --campaign smoke --output ci/reports`
- `validation_test run --target sandbox --suite ut_dm --output ci/reports`
- `validation_test run --target sandbox --test ut_dm.pci --output ci/reports`

Optional flags:
- `--timeout-sec`
- `--requirement-map <file>`
- `--owner-map <file>`
- `--junit`

---

## 12) Example `validation_results.jsonl` Record

```json
{
    "run_id":"20260307-001",
    "build_id":"jenkins-245",
    "git_commit":"abc1234",
    "target":"sandbox",
    "suite":"ut_dm",
    "test_case":"pci",
    "test_id":"ut_dm.pci",
    "campaign":"smoke",
    "risk_class":"P1",
    "requirement_ids":["REQ-BOOT-PCI-001"],
    "owner":"boot-validation",
    "start_time_utc":"2026-03-07T10:00:01Z",
    "end_time_utc":"2026-03-07T10:00:03Z",
    "duration_ms":2012,
    "result":"PASS",
    "failure_reason":"",
    "failure_message":"",
    "log_path":"ci/reports/tests/ut_dm.pci.log",
    "seed_or_context":"sandbox"
}
```

---

## 13) Rollout Plan

## Phase 1 (Week 1): Contract + Wrapper MVP
- Define schema and output file contracts.
- Implement wrapper around existing `ut` execution.
- Generate JSONL + summary + basic JUnit XML.

## Phase 2 (Week 2): Jenkins Integration
- Integrate into Jenkins pipeline stages.
- Enforce mandatory artifact checks.
- Add basic gate policies and failure classification.

## Phase 3 (Week 3–4): Stabilization
- Add flaky/infra classification refinement.
- Improve mapping coverage (requirement/owner/risk).
- Baseline KPI trend and tune thresholds.

---

## 14) Acceptance Criteria

Design is accepted when:

1. Every executed test case produces a structured record with mandatory fields.
2. Jenkins consumes JUnit XML and displays test trends.
3. Build result deterministically reflects `PASS/FAIL_TEST/FAIL_INFRA` policy.
4. Triage team can reproduce failures using stored artifacts and context.
5. At least 10 consecutive nightly runs complete with report generation intact.

---

## 15) Risks and Mitigation

- **Risk:** Inconsistent test naming across suites.  
  **Mitigation:** enforce stable `test_id` generation (`suite.case`) in wrapper.

- **Risk:** JUnit conversion loses failure detail.  
  **Mitigation:** keep full JSONL + raw logs as source of truth.

- **Risk:** Infra failures contaminate product quality metrics.  
  **Mitigation:** separate `FAIL_INFRA` from `FAIL_TEST` in summary and gate policy.

---

## 16) Next Implementation Artifacts

Recommended files to create next:

- `ci/scripts/validation_test_runner.py`
- `ci/scripts/ut_output_parser.py`
- `ci/scripts/jsonl_to_junit.py`
- `ci/config/test_mapping.yaml` (suite/case -> taxonomy/risk/owner/requirements)
- `ci/config/gate_policy.yaml`

These artifacts directly realize the design and can be integrated into existing Jenkins pipeline stages.
