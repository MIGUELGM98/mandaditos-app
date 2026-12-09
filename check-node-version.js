/* eslint-env node */
// Same guard as the Nooku repos: fail fast when the Node version is too old.
const { engines } = require('./package.json');

const required = Number(engines.node.replace(/[^\d.]/g, '').split('.')[0]);
const current = Number(process.versions.node.split('.')[0]);

if (current < required) {
  throw new Error(
    `Node ${process.version} no es compatible. Se requiere ${engines.node}. Ejecuta "nvm use".`
  );
}
