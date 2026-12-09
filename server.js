#!/usr/bin/env node
import { serve } from './src/server/main.js';

try {
  await serve();
} catch (e) {
  console.error(`Error: ${e.message}`);
  process.exitCode = 1;
}
