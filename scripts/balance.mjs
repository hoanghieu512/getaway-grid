import { writeFile } from 'node:fs/promises';
import { runnerImport } from 'vite';

const { module } = await runnerImport('./scripts/balance.ts');
const report = module.balanceReport(1000);
await writeFile('docs/balance-report.md', report);
console.log(report);
