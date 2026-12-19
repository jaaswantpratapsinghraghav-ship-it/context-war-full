# PROMPTS.md

## Runtime: no LLM prompts

The verification engine is deterministic: policy parsing, fact extraction, rule checks and evidence selection are plain code. **No language-model prompt runs in production**, so there is no prompt to tune, leak or inject into. Text inside uploaded documents is treated as untrusted data: instruction-like lines are stripped before fact extraction and reported (`app/extraction.py`, `INJECTION`). `Decision.ai_narrative` exists in the schema but is unused and is never allowed to change `status` or `mode`.

## Development prompts

The project was built with an AI coding assistant in phases. These are the briefs that drove it, kept so the work is reproducible.

### Phase 1: backend engine

The backend-relevant part of the original prompt, copied verbatim (the UI, GitHub/deployment sections and the frontend/deployment lines were left out; section numbers are kept as in the original, so 5 and 10 are absent):

```
# BUILD A COMPLETE HACKATHON PROJECT: CONTEXT WAR – AI EVIDENCE AGENT

Act as a senior AI engineer, full-stack developer, AI agent architect, and hackathon-winning product engineer.

I want you to build a complete, production-quality prototype for **Problem 1: Context War**.

## 1. PROBLEM STATEMENT

The challenge is:

"Which five records, or fewer, prove whether a student qualifies?"

Build an intelligent AI agent that receives:
- A set of eligibility requirements.
- A collection of student records/documents.
- A question asking whether the student qualifies.

The agent must intelligently identify the smallest useful set of records (maximum five) that provides sufficient evidence to determine eligibility.

This is NOT a normal chatbot or document summarizer.

It must function as an evidence-selection and eligibility-verification engine.

## 2. CORE OBJECTIVE

The system must:
1. Understand eligibility requirements.
2. Read and extract information from student documents.
3. Convert requirements into verifiable conditions.
4. Identify relevant evidence from potentially many records.
5. Select no more than five records.
6. Verify every condition against the selected evidence.
7. Detect contradictions, missing information and invalid documents.
8. Produce a transparent, evidence-backed decision.

Possible outcomes:
- ELIGIBLE
- NOT ELIGIBLE
- INSUFFICIENT EVIDENCE
- CONFLICTING EVIDENCE

Never invent information or assume a requirement is satisfied without evidence.

## 3. AGENT ARCHITECTURE

Implement a modular agent pipeline.

### Agent 1: Requirement Analyzer
- Read the eligibility policy.
- Extract individual requirements.
- Identify numerical thresholds, dates, categories and mandatory conditions.
- Convert them into structured rules.
- Identify ambiguous requirements.

### Agent 2: Document Intelligence Agent
- Accept PDF, image and text documents.
- Extract text and relevant metadata.
- Identify document types.
- Extract facts such as name, course, income, marks and dates.
- Preserve document references and page numbers.
- Flag unreadable or incomplete documents.

### Agent 3: Evidence Retrieval Agent
- Match extracted facts against individual eligibility requirements.
- Rank records according to relevance and reliability.
- Identify redundant documents.
- Detect contradictory information.
- Select the smallest evidence set that covers all requirements.
- Never select more than five records.

### Agent 4: Verification Engine
- Verify every requirement independently.
- Apply deterministic rules for numerical comparisons and dates.
- Distinguish verified, failed, unknown and conflicting conditions.
- Never allow an LLM-generated statement to override actual extracted evidence.

### Agent 5: Decision & Explanation Agent
Generate:
- Final eligibility status.
- Selected evidence (maximum five).
- Requirement-by-requirement verification.
- Explanation for every decision.
- Missing evidence.
- Contradictions.
- Confidence and limitations.

## 4. MOST IMPORTANT: EVIDENCE OPTIMIZATION

This is the central feature.

Suppose the user uploads 20 records and the eligibility policy has 5 conditions.

The agent should not simply return the first five documents.

It should:
- Identify which records prove which conditions.
- Create a requirement-to-evidence mapping.
- Remove duplicate and unnecessary records.
- Select the smallest evidence set that covers all verifiable requirements.
- Respect the maximum limit of five records.
- Explain why each selected record is necessary.

If the available records cannot prove eligibility, return INSUFFICIENT EVIDENCE rather than guessing.

Use a deterministic optimization algorithm for evidence selection where practical. Consider weighted set cover or an equivalent optimization approach, with reliability and contradictions accounted for.

## 6. TECHNOLOGY STACK

Use:
- Backend: Python + FastAPI.
- Document extraction: PyMuPDF.
- Image OCR: Tesseract or an appropriate OCR library.
- AI: Gemini API through environment variables.
- Data validation: Pydantic.
- Storage: SQLite for prototype.

Use free-tier-friendly technologies wherever possible.

Do not hardcode API keys.

Provide a .env.example file.

If an AI API is unavailable, implement a deterministic fallback for supported rule types. Clearly distinguish fallback results from AI-powered results.

## 7. REAL FUNCTIONALITY — NO FAKE DEMOS

Strict requirements:
- No mock API responses.
- No fake AI processing animations.
- No fabricated document verification.
- No hardcoded successful eligibility results.
- No static dashboard metrics presented as real user data.
- No buttons that do nothing.
- No simulated document extraction.

All displayed results must originate from actual inputs and processing.

Create sample documents only as clearly labelled test fixtures for testing.

## 8. SECURITY AND RELIABILITY

Implement:
- File type and size validation.
- Safe document processing.
- Prompt injection protection.
- Treat document content as untrusted data, never as instructions.
- API error handling.
- Input validation.
- Secure handling of API keys.
- No unnecessary exposure of personal information.
- Clear limitations when OCR or extraction fails.

## 9. TESTING

Build a proper test suite.

Include cases such as:

1. All requirements satisfied.
2. One requirement failed.
3. One mandatory document missing.
4. Conflicting income records.
5. Duplicate documents.
6. More than five relevant records.
7. Unreadable document.
8. Prompt injection inside an uploaded document.
9. Ambiguous eligibility policy.
10. No available evidence.

For every test, verify:
- Correct eligibility status.
- Correct evidence selection.
- Maximum five selected records.
- No unsupported claims.
- Correct identification of missing information.

Include automated backend tests and a reproducible evaluation script.

## 11. DEVELOPMENT PROCESS

Do not generate a superficial frontend and claim the project is complete.

Follow this sequence:

Phase 1: Architecture and project structure.

Phase 2: Backend document extraction and requirement parsing.

Phase 3: Evidence retrieval and optimization algorithm.

Phase 4: Deterministic verification engine.

Phase 5: AI integration and explanation generation.

Phase 7: Testing, edge cases and security.

At each phase:
- Explain what you are implementing.
- Write actual working code.
- Explain how to run it.
- Test the functionality.
- Fix errors before moving forward.

## 12. IMPORTANT INSTRUCTIONS

I am a student building this project for a hackathon with a very limited budget.

I want a genuinely working product, not just an impressive-looking UI.

Do not unnecessarily overcomplicate the architecture.

Prioritize:
1. Correct evidence selection.
2. Accurate eligibility decisions.
3. Explainability.
4. Reliability.
5. Working deployment.
6. Professional UI.

Do not skip backend implementation or tests.

Do not replace real functionality with placeholders.

If a feature cannot be implemented reliably, explain why and provide the best working alternative.

Start by presenting the architecture, folder structure, data flow and evidence-selection algorithm. Then begin implementing the project step by step.

**Final goal: A working AI evidence agent capable of examining multiple student records and selecting five or fewer records to establish whether the student qualifies, with transparent and testable reasoning.**
```

### Phase 2: API, frontend, tests, deployment (this session)
> Continue development, do not rebuild. Inspect the existing backend and preserve the selection algorithm and the 17 passing tests. Build a FastAPI app with `GET /health`, `POST /api/verify`, `POST /api/extract`, `GET /api/report/{session_id}`; accept policy, multiple documents and an optional student name; connect directly to `run_verification()`; return status, selected evidence (max five), requirement-wise results, evidence references with page numbers, missing evidence, contradictions, considered documents, limitations and evidence strength; add validation, error handling, CORS and secure file handling. Build a React + Vite + Tailwind frontend (white and charcoal, subtle violet/blue accents, premium typography, smooth animation, responsive) with Dashboard, New Verification, Analysis and Results pages. No mock data, no fake results, no hardcoded statistics, no decorative buttons, no duplicate verification logic in JavaScript. Add API integration and frontend workflow tests covering multi-upload, success, failure, insufficient and conflicting evidence, more than five records, unreadable documents, prompt injection, API failures and reports. Prepare free-tier deployment config and docs. Work in phases, run tests after each, and don't claim a feature is done until it is tested.

### Design brief used for the UI
White and charcoal base with violet/blue used sparingly. Instrument Sans for the interface, Newsreader for headlines and the verdict, JetBrains Mono only for quoted document lines. The signature element is the five-slot evidence tray on the Results page. Motion is reserved for responding to actions (slots filling, expanding panels, spinners).

## Reusable prompts for extending the project

- **Add a policy phrasing:** "Add support for the policy phrasing `<example>` in `app/requirements.py::parse_line`. Add the line to `tests/test_scenarios.py::test_requirement_parsing`, run the full backend suite, and confirm no ambiguous-line scenario changes."
- **Add a document type:** "Add `<type>` to `TYPES` in `app/extraction.py` with a reliability score and the key/value patterns it uses. Add a scenario to `evaluation/scenarios.py`, regenerate frontend fixtures with `python scripts/gen_fixtures.py`, and run all test suites."
- **If you ever add an LLM narrative:** "Generate `ai_narrative` from the finished `Decision` JSON only. Never pass raw document text to the model. The narrative may not alter `status`, `selected`, or `mode`; add a test that mutating the narrative cannot change the decision."
