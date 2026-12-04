'use strict';

const { createServer } = require('node:http');
const settings = require('./settings.js');
const nodeRed = require(require.resolve('node-red', { paths: [process.cwd()] }));

// Java's cleartext HTTP client advertises h2c. Treat that request as ordinary HTTP/1.1.
const server = createServer({ shouldUpgradeCallback: () => false }, (req, res) => nodeRed.httpNode(req, res));
nodeRed.init(server, settings);
nodeRed.start().then(() => {
    server.listen(1880, '0.0.0.0');
}).catch(error => {
    console.error(error);
    process.exit(1);
});
