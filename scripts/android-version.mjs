import { appendFileSync, readFileSync } from 'node:fs'
const version = JSON.parse(readFileSync(new URL('../project/riff-workbench/package.json', import.meta.url))).version
const run = Number(process.env.GITHUB_RUN_NUMBER), attempt = Number(process.env.GITHUB_RUN_ATTEMPT), sha = process.env.GITHUB_SHA
if (!Number.isSafeInteger(run) || run < 1 || !Number.isSafeInteger(attempt) || attempt < 1 || attempt > 99 || !/^[a-f0-9]{40}$/i.test(sha ?? '')) throw Error('Invalid GitHub version inputs')
// Keep Yui releases above the legacy signed-apk-10-1 versionCode (31001).
const code = 31000 + run * 100 + attempt
if (code > 2100000000) throw Error('Android versionCode overflow')
appendFileSync(process.env.GITHUB_ENV, `RIFF_VERSION_CODE=${code}\nRIFF_VERSION_NAME=${version}+${run}.${attempt}.${sha.slice(0, 7)}\n`)
console.log(`Android versionCode ${code}`)
