import path from 'node:path'
import ts from 'typescript'

const tsconfigPath = path.resolve(process.cwd(), process.argv[2] ?? 'tsconfig.json')
const configFile = ts.readConfigFile(tsconfigPath, ts.sys.readFile)
if (configFile.error) {
  console.error(ts.flattenDiagnosticMessageText(configFile.error.messageText, '\n'))
  process.exit(1)
}

const parsed = ts.parseJsonConfigFileContent(
  configFile.config,
  ts.sys,
  path.dirname(tsconfigPath)
)
const program = ts.createProgram(parsed.fileNames, parsed.options)
const allDiagnostics = ts.getPreEmitDiagnostics(program)

const vendorSegment = `${path.sep}vendor${path.sep}genshin-optimizer${path.sep}`
const ownDiagnostics = allDiagnostics.filter((d) => {
  if (!d.file) return true
  const norm = path.normalize(d.file.fileName)
  return !norm.includes(vendorSegment)
})

if (ownDiagnostics.length > 0) {
  const formatted = ts.formatDiagnosticsWithColorAndContext(ownDiagnostics, {
    getCurrentDirectory: () => process.cwd(),
    getCanonicalFileName: (f) => f,
    getNewLine: () => '\n',
  })
  console.error(formatted)
  process.exit(1)
}

console.log(`Typecheck passed with 0 errors across ${parsed.fileNames.length} project files.`)
