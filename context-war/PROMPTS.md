# PROMPTS.md

## Runtime: no LLM prompts

The verification engine is deterministic: policy parsing, fact extraction, rule checks and evidence selection are plain code. **No language-model prompt runs in production**, so there is no prompt to tune, leak or inject into. Text inside uploaded documents is treated as untrusted data: instruction-like lines are stripped before fact extraction and reported (`app/extraction.py`, `INJECTION`). `Decision.ai_narrative` exists in the schema but is unused and is never allowed to change `status` or `mode`.

## Development prompts

The project was built with an AI coding assistant in phases. These are the briefs that drove it, kept so the work is reproducible.

### Phase 1: backend engine (previous session)
Build the Context War backend: a requirement analyzer, a document intelligence stage, an exact minimum-evidence selector capped at five records, and a deterministic verification engine, with an evaluation set of 12 scenarios (success, failure, missing and conflicting evidence, duplicates, more than five relevant records, unreadable files, prompt injection, ambiguous policy, wrong student).

### Phase 2: API, frontend, tests, deployment (this session)
> Continue development, do not rebuild. Inspect the existing backend and preserve the selection algorithm and the 17 passing tests. Build a FastAPI app with `GET /health`, `POST /api/verify`, `POST /api/extract`, `GET /api/report/{session_id}`; accept policy, multiple documents and an optional student name; connect directly to `run_verification()`; return status, selected evidence (max five), requirement-wise results, evidence references with page numbers, missing evidence, contradictions, considered documents, limitations and evidence strength; add validation, error handling, CORS and secure file handling. Build a React + Vite + Tailwind frontend (white and charcoal, subtle violet/blue accents, premium typography, smooth animation, responsive) with Dashboard, New Verification, Analysis and Results pages. No mock data, no fake results, no hardcoded statistics, no decorative buttons, no duplicate verification logic in JavaScript. Add API integration and frontend workflow tests covering multi-upload, success, failure, insufficient and conflicting evidence, more than five records, unreadable documents, prompt injection, API failures and reports. Prepare free-tier deployment config and docs. Work in phases, run tests after each, and don't claim a feature is done until it is tested.

### Design brief used for the UI
White and charcoal base with violet/blue used sparingly. Instrument Sans for the interface, Newsreader for headlines and the verdict, JetBrains Mono only for quoted document lines. The signature element is the five-slot evidence tray on the Results page. Motion is reserved for responding to actions (slots filling, expanding panels, spinners).

## Reusable prompts for extending the project

- **Add a policy phrasing:** "Add support for the policy phrasing `<example>` in `app/requirements.py::parse_line`. Add the line to `tests/test_scenarios.py::test_requirement_parsing`, run the full backend suite, and confirm no ambiguous-line scenario changes."
- **Add a document type:** "Add `<type>` to `TYPES` in `app/extraction.py` with a reliability score and the key/value patterns it uses. Add a scenario to `evaluation/scenarios.py`, regenerate frontend fixtures with `python scripts/gen_fixtures.py`, and run all test suites."
- **If you ever add an LLM narrative:** "Generate `ai_narrative` from the finished `Decision` JSON only. Never pass raw document text to the model. The narrative may not alter `status`, `selected`, or `mode`; add a test that mutating the narrative cannot change the decision."
