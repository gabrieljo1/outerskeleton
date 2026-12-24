#!/usr/bin/env node
'use strict';
// Test fixture: builds with OuterSkeleton core in place.
process.exitCode = require('../../../core/build.js').cli(process.argv, __dirname);
