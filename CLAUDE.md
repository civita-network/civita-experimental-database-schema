# CIVITA instructions for Claude Code

At session start, read and follow the current CIVITA Agent Development Policy. Its authoritative text is [`AGENT_DEVELOPMENT_POLICY.md`](https://github.com/civita-network/civita-project-management/blob/main/AGENT_DEVELOPMENT_POLICY.md) on GitHub `main` of `civita-network/civita-project-management`; always apply its latest revision, not a version recorded elsewhere. A local `civita-project-management` checkout in the CIVITA workspace, normally `%USERPROFILE%\Documents\CIVITA` on Windows, is a working copy: use it only after bringing it up to date with GitHub `main`. If the policy cannot be located, report the missing reference before editing.

- GitHub `main` is the authoritative development baseline. Local checkouts and remote environments are working copies. Before implementation, fetch the latest `main` and preserve any staged, unstaged, untracked, or otherwise unpublished work.
- Read applicable repository instructions.
- Consult the accepted CIVITA scientific decisions for the task.
- During pre-release development, work directly from `main` by default. Use a feature branch, pull request, separate worktree, or independent review only when justified by concurrent development, technical complexity, unresolved deficiencies, repository requirements, or substantive scientific risk.
- Implement, test, commit, and push approved, validated changes to `main` promptly, subject to repository protections. Before pushing, integrate the latest `main`; coordinate overlapping work, never overwrite another agent's work, and never force-push. Obtain explicit authorization for protected operations.
- Scientific approval, formal release, confidentiality, workbook, and repository-specific workflow requirements, including Overleaf, remain in force. Publication to `main` is not a formal component release; keep the CIVITA-ADR-0004 pre-release versioning conventions.
- Apply Section 9 of the central policy to `concrete_data_collection_template.xlsx`. Routine Git synchronization of the owner's stable saved revisions is authorized. Scientific edits require the applicable approval. Never restore, overwrite, regenerate, or discard workbook content to synchronize Git or clean a checkout. Leave Excel temporary files in place and excluded from Git.
- Run the relevant tests and report implementation results, test results, published commits, and unresolved blockers.

## Excel-to-JSON transition

Follow the transition procedure in `civita-project-management/workstreams/01-experimental-database.md` in the CIVITA workspace.

- Implement an entity after approval of its essential scientific structure, identifiers, associations, and constraints. Record unresolved scientific details, controlled vocabularies, and potential libraries for follow-up where they are outside the essential requirements.
- Validate the implementation and commit and push eligible routine changes directly to GitHub `main` under the standing authorization when the scientific scope, repository safeguards, and concurrent work permit. Use a separate branch or pull request when required by the central policy or repository protections.
- Keep the entity at version `1.0.0` and status `draft` during pre-release development under CIVITA-ADR-0004. Defer synthetic JSON examples until every Experimental Database entity completes the transition under CIVITA-ADR-EDB-0002.
- Add each newly published entity to the CIVITA Browser using authoritative JSON retrieved dynamically from GitHub. Geometry Standards terms are displayed through the common civita-schema vocabulary; do not duplicate its rules here.
