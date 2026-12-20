#!/usr/bin/env node
import {realpathSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {main} from '../skills/atlas/scripts/atlas.mjs';
export {main,decodeBundle} from '../skills/atlas/scripts/atlas.mjs';
if(process.argv[1]&&realpathSync(process.argv[1])===realpathSync(fileURLToPath(import.meta.url)))main().catch(e=>{console.error(e.message);process.exitCode=1;});
