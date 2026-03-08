# Execution Platform & Automation Setup Plan
## Jenkins + Sandbox U-Boot (U-Boot Unit Test Framework)

Date: 2026-03-07
Owner: Validation Lead
Scope: Only **Execution Platform & Automation Setup** (no full-system validation expansion yet)

---

## 1) Goal (What you can start now)

Build a stable CI foundation that can:

1. Automatically build U-Boot for `sandbox` target.
2. Run U-Boot unit tests (`ut`) in sandbox mode.
3. Publish machine-readable test reports and artifacts.
4. Enforce a basic pass/fail quality gate in Jenkins.

This gives you a low-cost, fast feedback loop before scaling to hardware labs.

---

## 2) Target Architecture (MVP)

- **Jenkins Controller**: pipeline orchestration, credentials, artifact/report UI.
- **Jenkins Agent (Linux)**: executes builds/tests in isolated workspace.
- **Source Repo**: U-Boot code + CI scripts + Jenkinsfile.
- **Sandbox Runner**: executes `u-boot` binary and runs unit tests.
- **Report Layer**: JUnit XML + logs + build artifacts.

Recommended first target:
- 1 Jenkins controller + 1 Linux agent is enough for MVP.

---

## 3) Prerequisites Checklist

## 3.1 Infrastructure
- Linux host (Ubuntu 22.04+ recommended) for Jenkins agent.
- Stable network access to source repository.
- Minimum 4 vCPU / 8 GB RAM / 50 GB free disk for agent.

## 3.2 Jenkins
- Jenkins LTS installed.
- Plugins:
  - Pipeline
  - Git
  - Credentials Binding
  - JUnit
  - Timestamper
  - Workspace Cleanup
  - Warnings NG (optional but recommended)

## 3.3 Build dependencies on Agent
- `git`, `gcc`, `make`, `python3`, `python3-pip`, `bison`, `flex`, `swig`, `pkg-config`, `libssl-dev`.
- Optional: `ccache` to reduce build time.

## 3.4 Repo conventions
- Dedicated CI folder, e.g.:
  - `ci/scripts/`
  - `ci/reports/`
  - `Jenkinsfile`

---

## 4) Delivery Phases (2-week startup)

## Phase 1 (Day 1–2): Jenkins Baseline

### Tasks
- Create Jenkins folder/job naming standard (`uboot-sandbox-*`).
- Configure one Linux agent label (e.g. `uboot-sandbox`).
- Configure credentials for repo checkout.
- Enable log retention and artifact retention policy.

### Exit Criteria
- Jenkins can check out repository on target agent.
- Manual shell command can run on agent from Jenkins job.

---

## Phase 2 (Day 3–4): Build Automation (Sandbox)

### Tasks
- Add build script `ci/scripts/build_sandbox.sh`.
- Build flow:
  1. `make sandbox_defconfig`
  2. `make -j$(nproc)`
- Archive outputs:
  - `u-boot`
  - build logs
  - `.config`

### Exit Criteria
- Jenkins pipeline builds sandbox binary successfully from clean workspace.
- Artifacts available in Jenkins build page.

---

## Phase 3 (Day 5–7): Unit Test Automation (`ut`)

### Tasks
- Add test script `ci/scripts/run_ut_sandbox.sh`.
- Execute `ut` command groups in sandbox binary (start with stable subset):
  - smoke subset first, then expand to `ut all` once stable.
- Parse output and generate JUnit XML for Jenkins test trend.
- Publish:
  - raw console logs
  - parsed JUnit report

### Exit Criteria
- Jenkins shows test count/pass/fail trend over multiple runs.
- Pipeline fails on test failures.

---

## Phase 4 (Day 8–10): Quality Gates + Stability

### Tasks
- Gate policy for MVP:
  - Build must succeed.
  - Unit test pass rate threshold (initially 100% for approved smoke set).
- Add retry policy only for known flaky infra failures (not test failures).
- Add timeout per stage.
- Add workspace cleanup post-build.

### Exit Criteria
- 10 consecutive nightly runs with stable behavior.
- No manual intervention needed for normal success path.

---

## 5) Jenkins Pipeline Design (Recommended Stages)

1. **Checkout**
2. **Preflight** (tool versions, disk, env sanity)
3. **Build Sandbox**
4. **Run U-Boot Unit Tests**
5. **Publish Reports** (JUnit + logs + artifacts)
6. **Gate Decision**
7. **Cleanup**

---

## 6) Starter Jenkinsfile (Reference)

```groovy
pipeline {
  agent { label 'uboot-sandbox' }
  options {
    timestamps()
    timeout(time: 45, unit: 'MINUTES')
    buildDiscarder(logRotator(numToKeepStr: '50'))
  }
  stages {
    stage('Checkout') {
      steps { checkout scm }
    }
    stage('Preflight') {
      steps {
        sh 'mkdir -p ci/reports ci/artifacts'
        sh 'python3 --version && gcc --version && make --version'
      }
    }
    stage('Build Sandbox') {
      steps {
        sh 'bash ci/scripts/build_sandbox.sh | tee ci/reports/build.log'
      }
    }
    stage('Run U-Boot Unit Tests') {
      steps {
        sh 'bash ci/scripts/run_ut_sandbox.sh | tee ci/reports/ut.log'
      }
    }
    stage('Publish Reports') {
      steps {
        junit testResults: 'ci/reports/*.xml', allowEmptyResults: false
        archiveArtifacts artifacts: 'ci/reports/**, ci/artifacts/**, u-boot, .config', fingerprint: true
      }
    }
  }
  post {
    always {
      cleanWs()
    }
  }
}
```

Note: adjust scripts to your repository structure and chosen UT subset.

---

## 7) Script Expectations (MVP)

## `build_sandbox.sh`
- Must fail fast (`set -euo pipefail`).
- Clean or controlled incremental strategy.
- Output deterministic logs.

## `run_ut_sandbox.sh`
- Runs selected UT groups first (smoke).
- Captures exit code and converts to JUnit XML.
- Distinguishes:
  - test failure
  - infra failure (timeout, env missing)

---

## 8) Test Scope Strategy (Start small, then scale)

## Week-1 scope (recommended)
- Smoke UT subset only (fast and deterministic).
- Run on every commit/PR.

## Week-2 scope
- Nightly extended UT set.
- Keep separate jobs:
  - `uboot-sandbox-smoke`
  - `uboot-sandbox-nightly`

## Later expansion (after MVP stability)
- Add `test/py` integration.
- Add matrix build across configs.
- Add static checks (format/lint/security scan).

---

## 9) Definition of Done for this Setup

This setup is considered “Done” when:

1. Jenkins pipeline is fully automated and version-controlled.
2. Sandbox build + UT runs with no manual step.
3. JUnit reports are visible and trendable in Jenkins.
4. Gate behavior is deterministic (fail on build/test failure).
5. At least 10 stable consecutive nightly runs.

---

## 10) KPI for the First Month

- Build success rate (%)
- UT pass rate (%)
- Median pipeline duration
- Flaky run rate (infra-induced reruns)
- Time-to-triage for failed runs

Target (MVP month-1):
- Build success >= 95%
- UT pass >= 95% (for approved smoke set)
- Flaky run rate < 5%

---

## 11) Risks and Mitigations

- **Risk:** UT set is unstable at start.  
  **Mitigation:** begin with curated smoke set; promote tests gradually.

- **Risk:** Infrastructure noise causes false failures.  
  **Mitigation:** isolate agent, add preflight checks, classify infra failures separately.

- **Risk:** Slow pipelines reduce adoption.  
  **Mitigation:** split smoke vs nightly, enable `ccache`, optimize logs/artifacts.

---

## 12) Week-1 Action List (Start immediately)

1. Stand up Jenkins agent label `uboot-sandbox`.
2. Add `Jenkinsfile` skeleton to repo.
3. Add `build_sandbox.sh` and verify build artifact.
4. Add `run_ut_sandbox.sh` with smoke UT subset.
5. Enable JUnit publishing + artifact retention.
6. Run first 5 consecutive nightly builds and record failure causes.

---

## 13) Workflow Diagram

```mermaid
flowchart LR
  A[Plan Scope: Execution Platform & Automation] --> B[Set up Jenkins Controller + Agent]
  B --> C[Repo Checkout + Preflight]
  C --> D[Build U-Boot Sandbox]
  D --> E[Run U-Boot Unit Tests]
  E --> F[Parse Results to JUnit]
  F --> G{Gate Pass?}
  G -->|No| H[Triage: Infra vs Test Failure]
  H --> I[Fix + Re-run]
  I --> D
  G -->|Yes| J[Publish Artifacts + Trend]
  J --> K[Nightly Stability Monitoring]
```

---

## 14) Next Step after MVP

After this platform is stable, extend to:
- broader UT coverage,
- `test/py` scenarios,
- security-focused boot tests,
- and eventual hardware lab integration.
