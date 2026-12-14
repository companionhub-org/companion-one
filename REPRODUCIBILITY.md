# Reproducing the checks

Recorded Linux environment: Node.js 22.16.0 and Python 3.13.5. Core tests and the browser bundle have no npm dependencies. Optional Rapier 3D version 0.19.3 is pinned in the physics installation script and is outside the core test profile.

```sh
npm test
npm run build
npm run test:learning-lab
```

The last command is a scripted DOM check, not a native browser test. Real browser and physical transfer qualification remain separate. Historical performance measurements apply to their recorded configurations.
