# Companion One

A local-first agent architecture that separates an agent's memory, goals and learned experience from its embodiment. Agents can move between simulated environments and resume from portable checkpoints.

## Try it

Open `index.html` to explore simulated embodiments, or `learning-lab.html` to compare learned behavior before and after experience transfer.

Node.js 22+ and Python 3.11+ are recommended for the local runtime and device examples.

```sh
npm test
npm run build
npm run demo:intelligence
```

## Results

- 379 regression tests passed on Linux in the December 13, 2026 maintenance cycle.
- In a prior synthetic search experiment, failed dispatches decreased from 182 to 63 compared with the previous transferred agent, and from 81 to 63 compared with the new agent without transferred experience.
- A prior 1,000-goal scheduler benchmark reduced median tick time from 197.77 to 7.51 ms (26.3×).
- Earlier physical tests included two offline state handoffs between macOS and Windows computers running simulated embodiments.

Results are workload-specific; current physical and performance checks have not been repeated. No physical robot support is claimed.

## Learn more

[SDK](sdk/README.md) · [Device protocol](docs/wire-protocol-v3.md) · [Portable checkpoints](docs/continuity-operations.md) · [Technical report](docs/intelligence-report.md) · [Security](SECURITY.md) · [License](LICENSE)

Use trusted local adapters and keep runtime servers on loopback.

[Reproducing the checks](REPRODUCIBILITY.md).
