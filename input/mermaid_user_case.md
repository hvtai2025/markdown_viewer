# Mermaid User Case

```mermaid
flowchart LR
  J["Scheduler(Automation System)"] --> O["Python CI Orchestrator"]

  O --> EP["Test Endpoints Layer"]
  O --> ENV["External Environment Hooks"]
  O --> REP["Reporting & Artifacts"]
  O --> GATE["Gate Decision"]

  EP --> U["U-Boot"]
  EP --> L["Linux"]
  EP --> T["JTAG"]

  ENV --> PWR["Power Control"]
  ENV --> TMP["Temperature Control"]
  ENV --> REL["Relay / GPIO / Mux"]
  ENV --> CON["Console / Routing"]

  REP --> R1["JSONL"]
  REP --> R2["JUnit XML"]
  REP --> R3["Run Summary"]

  GATE --> D{"Pass?"}
  D -->|Yes| S["SUCCESS"]
  D -->|No| F["FAILED / UNSTABLE"]
```
