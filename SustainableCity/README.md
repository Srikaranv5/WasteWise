# WasteWise

WasteWise is an offline browser simulator for predictive municipal waste collection. All city data and results are simulated.

Use Node.js 22.12 or newer in the Node 22 release line. `.nvmrc` specifies the tested version.

On Windows, double-click `run.bat`. It finds Node, installs dependencies on the first run, starts the app, and opens your browser. Run `run.bat preview` to serve the production build instead. If Node is installed somewhere unusual, set `WASTEWISE_NODE` to the folder that contains `node.exe`.

Manual setup:

```sh
nvm use
npm ci
npm run dev
```

See the [milestone tracker](docs/PROGRESS.md) and [M00 agent handoff](docs/HANDOFF_M00.md).
