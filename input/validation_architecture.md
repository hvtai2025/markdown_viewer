# Validation Architecture Blueprint (Automotive Chiplet System)

Ngày: 2026-03-07

## 1) Mục tiêu kiến trúc

Tài liệu này định nghĩa kiến trúc validation ở mức chương trình cho automotive chiplet system, nhằm đạt 4 đích:

- **Safety assurance** theo ISO 26262 / ASIL-driven validation.
- **Cybersecurity assurance** theo ISO/SAE 21434 (và bối cảnh WP.29).
- **Chiplet interoperability assurance** theo UCIe compliance + DFx.
- **Audit-ready evidence** với traceability đầy đủ Requirement -> Test -> Coverage -> Evidence -> Sign-off.

---

## 2) Cơ sở nghiên cứu (Research Basis)

Kiến trúc đề xuất dựa trên các kết quả đã tổng hợp trong `research.md`, `research_vn.md` và các nguồn chuẩn công khai:

- UCIe: nhấn mạnh compliance, interoperability, manageability, DFx.
- ISO 26262: lifecycle safety + ASIL-based risk control.
- ISO/SAE 21434: cybersecurity engineering toàn vòng đời.
- PSS/UVM ecosystem: scenario portability qua simulation/emulation/post-silicon.
- DFT/DFx practice: khả năng test/diagnostics phải được “design-in” từ đầu.

---

## 3) Nguyên tắc kiến trúc (Architecture Principles)

1. **Risk-first architecture**
   - Luồng test và gate bám theo mức độ rủi ro (P0/P1/P2) thay vì bám theo loại tool.

2. **Single source of evidence**
   - Mọi pipeline và lab run phải đổ về cùng schema evidence, cùng run manifest.

3. **Shift-left + shift-right continuity**
   - Cùng scenario intent chạy được từ pre-silicon đến post-silicon.

4. **Reproducibility by design**
   - Mỗi run có config hash, test artifact hash, tool version để replay chính xác.

5. **Fail-fast gates, deep triage loop**
   - Gate fail sớm cho P0; khi fail phải có auto triage và loop quay lại execution.

---

## 4) Kiến trúc tham chiếu (Reference Architecture)

## 4.1 Logical Architecture Layers

- **L0 – Requirement & Risk Layer**
  - Requirement repository (safety/security/system), ASIL mapping, risk tags.

- **L1 – Scenario & Test Intent Layer**
  - PSS/UVM test intent, reusable scenario model, test catalog.

- **L2 – Execution Layer**
  - Simulation farm, emulation, FPGA proto, lab runners, ATE hooks.

- **L3 – Data & Evidence Layer**
  - Artifact store, waveform store, log/telemetry store, coverage DB, immutable run manifests.

- **L4 – Orchestration & Gate Layer**
  - Scheduler, policy engine, quality gate service, approval workflows.

- **L5 – Analytics & Decision Layer**
  - KPI dashboard, defect leakage analytics, flaky test analytics, sign-off cockpit.

## 4.2 End-to-End Diagram

```mermaid
flowchart TB
  R["L0: Requirement & Risk\n(ASIL, Security Criticality, Interop Scope)"] --> S["L1: Scenario & Test Intent\n(PSS/UVM, Test Catalog)"]
  S --> E["L2: Execution\n(Sim/Emu/FPGA/Lab/ATE)"]
  E --> D["L3: Data & Evidence\n(Artifacts, Logs, Coverage, Manifests)"]
  D --> O["L4: Orchestration & Gates\n(P0/P1/P2 Policy, Stage Gates)"]
  O --> A["L5: Analytics & Decision\n(KPIs, Sign-off, Audit)"]

  O -->|Gate Fail| T["Auto Triage + Re-run"]
  T --> E
  A -->|Approved| REL["Release Sign-off"]
  A -->|Field Incident| FB["Feedback to Scenario Model"]
  FB --> S
```

---

## 5) Data Contracts bắt buộc

Mỗi test run phải phát sinh 1 `Run Manifest` với các trường tối thiểu:

- `run_id`
- `timestamp_utc`
- `program_increment` (milestone/release id)
- `requirement_ids[]`
- `risk_class` (P0/P1/P2)
- `asil_level` (nếu áp dụng)
- `security_tag` (nếu áp dụng)
- `test_ids[]`
- `env_fingerprint` (toolchain versions, seeds, configs)
- `artifact_hashes[]`
- `coverage_summary` (functional/code/assertion/fault/security)
- `result` (pass/fail/blocked)
- `defect_refs[]`
- `approver` và `approval_state`

Quy tắc:
- Không có `requirement_ids` -> run không hợp lệ cho sign-off.
- Không có `env_fingerprint` -> không được tính reproducible evidence.
- P0 fail -> auto block merge/release.

---

## 6) Quality Gate Architecture

## Gate theo chiều dọc (maturity stage)
- **G1:** IP -> Chiplet
- **G2:** Chiplet -> SiP
- **G3:** SiP -> ECU/System
- **G4:** Pre-release Sign-off

## Gate theo chiều ngang (risk class)
- **P0 (Safety/Security):** fail-fast, bắt buộc pass trước mọi gate release.
- **P1 (Compliance/Interop):** bắt buộc đạt threshold coverage/completion.
- **P2 (Stress/Long-haul):** chạy theo budget nhưng bắt buộc đạt mức tối thiểu đã cam kết.

## Gate Decision Diagram

```mermaid
flowchart LR
  X["Regression Results"] --> C1{"P0 Pass?"}
  C1 -->|No| B["Block + Auto Triage"]
  C1 -->|Yes| C2{"P1 Threshold Met?"}
  C2 -->|No| B
  C2 -->|Yes| C3{"P2 Minimum Met?"}
  C3 -->|No| W["Conditional Hold / Waiver Review"]
  C3 -->|Yes| G["Gate Pass"]
  B --> R["Fix + Re-run"]
  R --> X
```

---

## 7) NFRs cho Validation Platform (Non-Functional Requirements)

- **Scalability:** hỗ trợ song song nhiều campaign (P0/P1/P2) và nhiều target platform.
- **Availability:** pipeline và evidence services có SLA rõ (ví dụ >= 99.5% cho core services).
- **Integrity:** artifacts và manifests phải immutable sau sign-off.
- **Security:** RBAC + least privilege cho test data/evidence/sign-off actions.
- **Traceability:** truy vết hai chiều từ requirement đến release decision.
- **Reproducibility:** cùng manifest + seed + config phải replay được.

---

## 8) Tổ chức trách nhiệm (Validation Architecture Operating Model)

## Vai trò chính
- **Validation Architect (owner):** định nghĩa architecture standards, data contracts, gate policy.
- **Verification Leads:** ownership cho test intent và coverage closure từng domain.
- **DevOps/Infra Lead:** vận hành execution platform + storage + observability.
- **Safety/Security Leads:** xác thực compliance logic cho P0 và sign-off constraints.

## Cadence
- **Weekly Architecture Review:** thay đổi schema/gate/tooling.
- **Bi-weekly Gate Tuning:** điều chỉnh threshold theo leakage & false positives.
- **Release Architecture Checkpoint:** xác nhận readiness của evidence chain.

---

## 9) Lộ trình triển khai kiến trúc (30/60/90)

## 30 ngày đầu
- Chốt architecture baseline + data contracts + stage gates.
- Kết nối tối thiểu 2 execution backends (simulation + lab replay).
- Ra dashboard KPI bản đầu (coverage + latency + defect aging).

## 60 ngày
- Mở rộng full P0 automation cho safety/security.
- Chuẩn hóa interop matrix và gate thresholds.
- Bật auto triage loop và flaky detection.

## 90 ngày
- Hoàn tất unified evidence pipeline pre/post silicon.
- Tạo audit-ready evidence package tự động theo milestone.
- Đạt vận hành ổn định cho go/no-go decisions dựa trên data.

---

## 10) Kiểm soát rủi ro kiến trúc

- **Rủi ro:** toolchain rời rạc, khó hợp nhất evidence  
  **Giảm thiểu:** bắt buộc run manifest schema và ingestion adapter chuẩn.

- **Rủi ro:** gate quá chặt gây nghẽn release  
  **Giảm thiểu:** tách hard-gate cho P0, soft-gate có waiver workflow cho P2.

- **Rủi ro:** dữ liệu nhiều nhưng không ra quyết định nhanh  
  **Giảm thiểu:** giới hạn KPI điều hành cốt lõi + sign-off cockpit.

---

## 11) Deliverables bạn nên ban hành ngay

1. `Validation Architecture Standard v1`
2. `Run Manifest Schema v1`
3. `Quality Gate Policy v1`
4. `Interop Matrix Template`
5. `Release Evidence Package Template`
6. `Architecture Decision Record (ADR) Template`

---

## 12) Kết luận

Với vai trò Validation Architecture, trọng tâm không phải “viết thêm test case”, mà là xây **hệ thống kỹ thuật có khả năng mở rộng, truy vết, ra quyết định và audit**. Blueprint này giúp bạn chuyển từ mô hình test rời rạc sang một validation platform chuẩn hóa cho automotive chiplet program.