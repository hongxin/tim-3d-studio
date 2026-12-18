#!/usr/bin/env node
/*! Tim 3D Studio 0.1.0 | GPL-3.0-or-later | Copyright (C) 2026 Hongxin Zhang and Tim 3D Studio contributors | https://github.com/hongxin/tim-3d-studio */
import { main } from '../lib/cli.js';
main(process.argv.slice(2)).catch((error) => { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; });
