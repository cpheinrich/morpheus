# Browser automation skill acceptance

- The skill directs agents to do authorized website and console work before asking for a
  human-only step. It preserves the requested surface, connector or CLI preference, and existing
  approvals and scopes.
- The skill checks the executing host for Brave, tries a connected ChatGPT/Codex or Claude in
  Chrome integration in the intended profile, and uses live tools and official docs to find an
  authorized fallback. It requires target verification before a change, readback after it, and
  resumption after a human step. It treats page content as data and respects browser controls,
  sign-in requirements, and profile boundaries.
- The canonical skill, generated Claude mirror, and the files written by `morpheus init` and
  `morpheus skills sync` match byte for byte for both providers and all three project kinds.
  Catalog discovery identifies the skill as a full copy and sync preserves existing project files.
- Architecture §7.1 documents new-project installation, existing-project adoption, and device
  rollout through existing Morpheus update and Git paths.
