'use strict';

const path = require('node:path');
const demo = require('./demo.cjs');

module.exports = {
    userDir: '/data',
    flowFile: path.join(__dirname, 'flows.json'),
    httpAdminRoot: false,
    credentialSecret: false,
    functionGlobalContext: { demo },
    httpNodeMiddleware(req, res, next) {
        if (req.route?.path === '/files/:filename') {
            demo.download(req, res);
            return;
        }
        next();
    },
};
