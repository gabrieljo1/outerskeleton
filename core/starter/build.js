#!/usr/bin/env node
'use strict';
// Builds one of this trade's shops. Uses the trade's own copy of core (./core)
// if it has one, otherwise the repo's shared core.
// Usage: node build.js <shop> [--preview]
const fs = require('fs');
const path = require('path');
const own = path.join(__dirname, 'core', 'build.js');
const core = fs.existsSync(own) ? own : path.join(__dirname, '..', '..', 'core', 'build.js');
process.exitCode = require(core).cli(process.argv, __dirname);
