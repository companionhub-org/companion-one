# Cross-platform qualification update — 2026-12-11

This is a private release candidate, not an approved public release.

Changes: platform-specific Python fallback (Windows python, macOS/Linux python3), preserving ONE_PYTHON override, at eight StdioTransport call sites across seven files including engineering benchmark. No changes to the core or protocol. Six of these files were patched and tested on the physical Windows machine; benchmark fix is additional and has not been exercised there. The consolidated archive passed 357/357 regression tests in a Linux container (Node 22.16.0, Python 3.13.5). Run fresh regression on physical macOS and Windows for the consolidated archive.

Physical evidence from earlier candidate: macOS ARM64 and Windows x64 each 357/357 regression passes; 1100/1100 simulated body transfers per host, 44 checkpoint restorations each. 1000-transfer medians: 32.757125 ms macOS, 46.7053 ms Windows. MacOS one-hour soak: 3503 cycles, 60 periodic goals completed, 61.53125 MiB peak Node RSS, no reported failures. One successful offline Mac-to-Windows state migration, pending synthetic report completed on Windows. Reverse migration pending at packaging time. These are local developer tests, not third-party evidence, and no physical robot was used. No claim of network migration or total system memory usage. Linux physical machine unavailable. Long-duration soak, fresh consolidated physical regression, visual product check, public licensing/deployment, independent users remain open.

Linux regression log: docs/cross-platform-linux-regression.txt.
