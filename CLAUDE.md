# CIVITA instructions for Claude Code

The common workspace is the primary local CIVITA workspace, normally `%USERPROFILE%\Documents\CIVITA` on Windows. At session start, explicitly read `civita-project-management/AGENT_DEVELOPMENT_POLICY.md` from that workspace root. Follow the current CIVITA Agent Development Policy (v1.1). Use the primary workspace path when working from a separate Git worktree. If the workspace has moved, identify the verified CIVITA workspace root from the current project or task and resolve the same relative path there. If the policy cannot be located, report the missing reference before editing.

- Read the workspace root `AGENTS.md` and applicable repository instructions. Verify the checkout, branch, remote, and Git status before modifying files.
- Consult the accepted CIVITA scientific decisions for the task. Preserve staged, unstaged, and untracked work.
- Use separate branches and worktrees for concurrent development in this repository.
- Apply the central policy's standing authorization for eligible commits, pushes, and integrations. Obtain explicit authorization for protected operations.
- Apply Section 9 of the central policy to `concrete_data_collection_template.xlsx`. Routine Git synchronization of the owner's stable saved revisions is authorized. Scientific edits require the applicable approval. Never restore, overwrite, regenerate, or discard workbook content to synchronize Git or clean a checkout. Leave Excel temporary files in place and excluded from Git.
- Run the relevant tests and provide the development report required by the shared policy.

## Excel-to-JSON transition

Follow the transition procedure in `civita-project-management/workstreams/01-experimental-database.md` in the CIVITA workspace.

- Implement an entity after approval of its essential scientific structure, identifiers, associations, and constraints. Record unresolved scientific details, controlled vocabularies, and potential libraries for follow-up where they are outside the essential requirements.
- Validate the implementation and commit and push eligible routine changes directly to GitHub `main` under the standing authorization when the scientific scope, repository safeguards, and concurrent work permit. Use a separate branch or pull request when required by the central policy or repository protections.
- Keep the entity at version `1.0.0` and status `draft` during pre-release development under CIVITA-ADR-0004. Defer synthetic JSON examples until every Experimental Database entity completes the transition under CIVITA-ADR-EDB-0002.
- Add each newly published entity to the CIVITA Browser using authoritative JSON retrieved dynamically from GitHub. Defer search and display enhancements specific to standardized geometry identifiers until the Standardized Geometry Library has actual entries.
