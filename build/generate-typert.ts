/**
 * Generate this workspace's Typert artifacts for the api controller package,
 * mirroring CosmosBot's scripts/generate-typert.ts semantics: analyze only the
 * named package and write its lib/typert.* outputs before bundling.
 * Run: tsx build/generate-typert.ts
 */
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { WorkspaceTypertGenerator, writePackageArtifacts } from '@deepseek-ai/dsh-typert-generator'

const root = resolve(import.meta.dirname, '..')
const packageDir = join(root, 'packages', 'api')
const manifest = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8')) as { name?: string }
if (manifest.name === undefined) throw new Error('generate-typert: packages/api/package.json declares no name')

const generator = new WorkspaceTypertGenerator(root, {
  checkDiagnostics: false,
  rejectBuildOutputs: true,
})
const artifacts = generator.generate([manifest.name])
writePackageArtifacts(packageDir, artifacts.filter(candidate => candidate.package === manifest.name))
console.log(`generate-typert: wrote artifacts for ${manifest.name}`)
