# Security

Companion One is an experimental local agent runtime, not a multi-user service or a physical robot safety controller.

- Keep runtime and language servers on loopback. Do not expose them to LAN, internet, reverse proxies or untrusted local applications.
- Use only trusted local executable adapters and model providers. Capability checks are not an operating-system sandbox.
- Use synthetic data for demos and bug reports. Portable bundles and logs may contain private memory and goals; checksums are not encryption or authentication.
- Stop the source before transferring state. Dirty external effects require verified offline reconciliation; exactly-once execution is not guaranteed.

See [local runtime](docs/local-runtime.md), [device protocol](docs/wire-protocol-v3.md) and [continuity operations](docs/continuity-operations.md). See the private reporting instructions below.

## Reporting a vulnerability

Use the repository's **Security → Report a vulnerability** option after private vulnerability reporting has been enabled by the maintainer. Do not disclose exploit details, credentials, private state, or personal information in public issues. If private reporting is not available, ask the maintainer to establish a private channel without including sensitive details.
