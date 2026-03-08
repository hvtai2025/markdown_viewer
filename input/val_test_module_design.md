# Design Module `val_test` (U-Boot)
## Build a CI-friendly validation framework on top of U-Boot UT core

Date: 2026-03-07
Owner: Validation Lead
Status: Design v1

---

## 1) Mục tiêu

Thiết kế module `val_test` trong U-Boot để:

1. Dùng lại nền tảng UT core (assertion, test lifecycle, sandbox compatibility).
2. Có command riêng (`val_test`) thay vì phụ thuộc trực tiếp vào command `ut`.
3. Mỗi test output đầy đủ metadata, machine-readable, thuận tiện cho Jenkins/CI report.
4. Hỗ trợ quality gate theo campaign (smoke/nightly/weekly) và risk class (P0/P1/P2).

---

## 2) Nguyên tắc kiến trúc

- **UT-based core reuse**: tận dụng UT internals để giảm effort và đồng nhất behavior.
- **CI-first reporting**: output chuẩn hóa từ đầu, không parse log tự do.
- **Metadata-driven execution**: test được tag domain/risk/requirement/owner.
- **Deterministic & reproducible**: cùng input -> cùng test selection và kết quả.

---

## 3) Phạm vi

## In scope
- Command `val_test` mới.
- Registry test `val_test` với metadata mở rộng.
- Reporter chuẩn cho CI (`jsonl` + summary + optional tap/junit-xml via converter).
- Exit code contract cho Jenkins.

## Out of scope (v1)
- Full board/hardware lab orchestration.
- Thay thế toàn bộ `ut` hiện hữu.
- Dùng trực tiếp XML writer trong U-Boot cho JUnit phức tạp.

---

## 4) Kiến trúc tổng quan

```mermaid
flowchart LR
  A[UT Core Reuse Layer] --> B[val_test Registry]
  B --> C[val_test Runner]
  C --> D[val_test Reporter]
  D --> E[Structured Output Stream]
  E --> F[CI Parser / Jenkins]

   C --> G["Filter Engine<br/>(suite/domain/risk/campaign)"]
  G --> C
```

   ## 4.1 Reference CI Architecture (Jenkins -> Python -> U-Boot val_test)

   ```mermaid
   flowchart LR
      J["Jenkins Pipeline"] --> S1["Stage: Checkout"]
      S1 --> S2["Stage: Build U-Boot Sandbox"]
      S2 --> S3["Stage: Run Python CI Runner"]

      subgraph PY["Python CI Layer"]
         R["validation_test_runner.py"]
         P["val_test output parser"]
         C["jsonl_to_junit.py"]
         GATE["Gate Policy Evaluator"]
         R --> P --> C --> GATE
      end

      S3 --> R

      subgraph UB["U-Boot Layer"]
         V["val_test command"]
         T["val_test registry + test cases"]
         REP["val_test reporter<br/>VALTEST_JSON / VALTEST_SUMMARY"]
         V --> T --> REP
      end

      R -->|execute| V
      REP -->|stdout/log stream| R

      P --> A1["validation_results.jsonl"]
      P --> A2["validation_summary.json"]
      C --> A3["validation_results.xml"]

      A1 --> PUB["Publish Artifacts"]
      A2 --> PUB
      A3 --> PUB
      PUB --> JREP["Jenkins Test Report UI"]

      GATE --> DEC{"Gate Pass?"}
      DEC -->|Yes| OK["Build SUCCESS"]
      DEC -->|No| FAIL["Build FAILED/UNSTABLE"]
   ```

### Thành phần

1. **UT Core Reuse Layer**
   - Dùng assertion/test setup-teardown patterns từ UT.

2. **val_test Registry**
   - Danh sách test + metadata bằng linker list (giống UT pattern).

3. **val_test Runner**
   - Chọn test theo filter, chạy tuần tự, đo thời gian, thu trạng thái.

4. **val_test Reporter**
   - In ra structured lines (JSONL hoặc KV format) + summary line.

5. **CI Parser**
   - Script ngoài U-Boot chuyển output thành JUnit XML và dashboard metrics.

---

## 5) Cấu trúc file đề xuất trong U-Boot

- `include/test/val_test.h`
- `test/val_test/val_test_core.c`
- `test/val_test/val_test_registry.c`
- `test/val_test/val_test_runner.c`
- `test/val_test/val_test_reporter.c`
- `cmd/val_test.c`
- `test/val_test/cases/` (các test suites mới)

Optional external tools (repo CI):
- `ci/scripts/val_test_to_junit.py`
- `ci/scripts/val_test_summary.py`

---

## 6) Data model (metadata bắt buộc)

Mỗi test case trong `val_test` cần metadata:

- `test_id` (ổn định, duy nhất; ví dụ `boot.bdinfo.memory`)
- `suite`
- `name`
- `domain` (`functional|safety|security|interop|stress|dft`)
- `risk_class` (`P0|P1|P2`)
- `owner`
- `requirement_ids[]`
- `campaign_mask` (`smoke|nightly|weekly`)
- `flags` (manual/slow/flaky_known/needs_hostfs, ...)

### Struct gợi ý

```c
typedef int (*val_test_fn)(struct unit_test_state *uts);

struct val_test_case {
    const char *test_id;
    const char *suite;
    const char *name;
    const char *domain;
    const char *risk_class;
    const char *owner;
    const char *requirement_ids; /* comma-separated for v1 */
    u32 campaign_mask;
    u32 flags;
    val_test_fn fn;
};
```

---

## 7) API/Macro đề xuất cho tác giả test

### Macro đăng ký test

```c
#define VAL_TEST(_id, _suite, _name, _domain, _risk, _owner, _reqs, _campaign, _flags, _fn)
```

Mục tiêu: tác giả test chỉ khai báo 1 macro là đủ metadata cho CI.

### Assertion strategy
- Dùng UT assertion macros hiện có khi khả thi.
- Bọc thêm macro val-specific nếu cần chuẩn hóa failure reason.

---

## 8) Command interface: `val_test`

### CLI v1

- `val_test run`
- `val_test run suite=<suite_name>`
- `val_test run domain=<domain>`
- `val_test run risk=<P0|P1|P2>`
- `val_test run campaign=<smoke|nightly|weekly>`
- `val_test run test_id=<id>`
- `val_test list [filters...]`
- `val_test info test_id=<id>`

### Ví dụ
- `val_test run campaign=smoke`
- `val_test run suite=bdinfo domain=functional`
- `val_test run risk=P0`

---

## 9) Reporting contract (CI-friendly)

`val_test` sẽ output theo dạng line-based có prefix cố định để parser bắt chắc chắn.

## 9.1 Per-test line format (JSON)

Mỗi test in 1 dòng:

```text
VALTEST_JSON:{"run_id":"...","test_id":"boot.bdinfo.memory","suite":"bdinfo","name":"memory","domain":"functional","risk_class":"P1","campaign":"smoke","owner":"boot-validation","requirement_ids":"REQ-BOOT-001","start_time_utc":"...","end_time_utc":"...","duration_ms":12,"result":"PASS","failure_reason":"","failure_message":""}
```

## 9.2 Summary line format

```text
VALTEST_SUMMARY:{"run_id":"...","total":120,"pass":118,"fail_test":2,"fail_infra":0,"skip":0,"duration_ms":4200}
```

## 9.3 Infra/Error line format

```text
VALTEST_INFRA:{"run_id":"...","reason":"timeout","message":"runner timeout after 300s"}
```

---

## 10) Result semantics

- `PASS`: test logic passed.
- `FAIL_TEST`: assertion/behavior mismatch.
- `FAIL_INFRA`: runtime environment/tool issue.
- `SKIP`: intentionally skipped by policy/filter/feature unavailability.

---

## 11) Exit code contract cho Jenkins

- `0`: all tests pass (or allowed skips).
- `1`: at least one `FAIL_TEST`.
- `2`: at least one `FAIL_INFRA`.
- `3`: CLI/config usage error.

---

## 12) Mapping taxonomy + gate integration

`val_test` phải map trực tiếp vào taxonomy dùng trong plan:

- domain: functional/safety/security/interop/stress/dft
- risk class: P0/P1/P2
- campaign: smoke/nightly/weekly

CI gate có thể áp như sau:
- Smoke: P0 phải 100% pass.
- Nightly: P0 + core P1 threshold.
- Weekly: full trend + flaky budget + stress quota.

---

## 13) Jenkins integration pattern

Pipeline stage:
1. Build sandbox U-Boot
2. Run `val_test run campaign=smoke`
3. Collect console output
4. Parse `VALTEST_JSON`/`VALTEST_SUMMARY` -> `jsonl + summary + junit.xml`
5. Publish JUnit + artifacts
6. Gate decision by exit code + thresholds

---

## 14) Migration plan từ `ut` sang `val_test`

## Phase A (1–2 tuần): Foundation
- Tạo module core + command `val_test` + reporter prefix.
- Port một nhóm nhỏ test stable (ví dụ bdinfo subset).

## Phase B (2–4 tuần): Scale
- Port thêm test theo domain (functional trước, sau đó safety/security).
- Áp metadata bắt buộc khi thêm test mới.

## Phase C (4+ tuần): Governance
- Bật policy: test không có metadata không được vào smoke/nightly.
- Theo dõi KPI pass rate, coverage completeness, flaky budget.

---

## 15) DoD cho module `val_test`

Hoàn thành khi:
1. Có command `val_test` chạy được trong sandbox.
2. Mỗi test có structured output line đầy đủ metadata.
3. CI parser tạo được JUnit report ổn định.
4. Exit code mapping đúng với gate policy.
5. Có ít nhất 10 nightly runs ổn định với report hợp lệ.

---

## 16) Rủi ro và giảm thiểu

- **Rủi ro:** metadata bị thiếu hoặc sai định dạng  
  **Giảm thiểu:** compile-time macro checks + runtime validation ở runner.

- **Rủi ro:** output JSON bị hỏng do ký tự đặc biệt  
  **Giảm thiểu:** escape utility chuẩn trong reporter.

- **Rủi ro:** khó đồng bộ với test UT cũ  
  **Giảm thiểu:** adapter layer, migrate theo suite, không big-bang rewrite.

---

## 17) Next implementation artifacts (recommended)

Trong U-Boot:
- `include/test/val_test.h`
- `cmd/val_test.c`
- `test/val_test/val_test_{core,runner,reporter}.c`
- `test/val_test/cases/val_test_bdinfo.c`

Trong CI repo:
- `ci/scripts/parse_valtest_output.py`
- `ci/scripts/valtest_to_junit.py`
- `ci/config/valtest_gate_policy.yaml`

Sample skeleton (for new tests, no `ut` porting required):
- `val_test/sample_test/README.md`
- `val_test/sample_test/sample_test_template.c`
- `val_test/sample_test/sample_test_metadata_template.yaml`
- `val_test/sample_test/sample_test_checklist.md`

---

## 18) Kết luận

`val_test` là framework validation riêng trên U-Boot, **dựa trên UT core** nhưng có chuẩn metadata/reporting phù hợp CI từ đầu. Cách này giữ được lợi thế của UT framework, đồng thời đáp ứng yêu cầu report/gate của Jenkins ở mức production-ready.