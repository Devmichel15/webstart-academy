import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { parseArgs, runDurationSync } from '../../scripts/fill-youtube-durations.mjs'

describe('preenchimento das durações YouTube', () => {
  let catalogDir

  beforeEach(async () => {
    catalogDir = await mkdtemp(path.join(os.tmpdir(), 'webstart-youtube-durations-'))
    await writeFile(
      path.join(catalogDir, 'alpha.js'),
      `export const lessons = [
  createVideoLesson({
    id: 'blank',
    youtubeUrl: 'https://www.youtube.com/watch?v=abcdefghijk',
    duration: '',
    order: 1,
  }),
  createVideoLesson({
    id: 'kept',
    youtubeUrl: 'https://youtu.be/lmnopqrstuv',
    duration: '7:05',
    order: 2,
  }),
]
`,
    )
    await writeFile(
      path.join(catalogDir, 'beta.js'),
      `export const lessons = [
  createVideoLesson({
    id: 'consent',
    youtubeUrl: 'https://www.youtube.com/watch?v=zyxwvutsrq0',
    duration: '',
    order: 1,
  }),
]
`,
    )
    await writeFile(
      path.join(catalogDir, 'gamma.js'),
      `export const lessons = [
  createVideoLesson({
    id: 'no-duration-property',
    youtubeUrl: 'https://www.youtube.com/watch?v=0123456789A',
    order: 1,
  }),
]
`,
    )
  })

  afterEach(async () => {
    await rm(catalogDir, { recursive: true, force: true })
  })

  it('interpreta --dry-run e não escreve, mesmo com falhas por vídeo', async () => {
    const { dryRun } = parseArgs(['--dry-run'])
    const fetchImpl = vi.fn(async (input, options) => {
      const url = new URL(String(input))
      if (url.searchParams.get('v') === 'zyxwvutsrq0') {
        return {
          ok: true,
          status: 200,
          url: 'https://consent.youtube.com/m?continue=youtube',
          text: async () => '<html>consent</html>',
        }
      }

      expect(options.headers['User-Agent']).toContain('Mozilla/5.0')
      return {
        ok: true,
        status: 200,
        url: String(input),
        text: async () => '<script>{"lengthSeconds":"125"}</script>',
      }
    })
    const writeFileMock = vi.fn()
    const logger = { error: vi.fn(), log: vi.fn() }

    const report = await runDurationSync({
      catalogDir,
      apiKey: '',
      dryRun,
      fetchImpl,
      sleepImpl: vi.fn(),
      randomImpl: () => 0.5,
      fileSystem: { readdir, readFile, writeFile: writeFileMock },
      logger,
    })

    expect(report).toMatchObject({
      filled: 0,
      wouldFill: 2,
      failed: 1,
      skipped: 1,
      dryRun: true,
    })
    expect(fetchImpl).toHaveBeenCalledTimes(3)
    expect(writeFileMock).not.toHaveBeenCalled()
    expect(logger.error).toHaveBeenCalledTimes(1)
  })

  it('usa a API com chave e só grava durações vazias ou ausentes', async () => {
    const fetchImpl = vi.fn(async (input) => {
      const url = new URL(String(input))
      expect(url.hostname).toBe('www.googleapis.com')
      expect(url.searchParams.get('key')).toBe('test-key')
      return {
        ok: true,
        status: 200,
        json: async () => ({
          items: [
            { id: 'abcdefghijk', contentDetails: { duration: 'PT1M35S' } },
            { id: 'zyxwvutsrq0', contentDetails: { duration: 'PT2H3M4S' } },
            { id: '0123456789A', contentDetails: { duration: 'PT45S' } },
          ],
        }),
      }
    })
    const logger = { error: vi.fn(), log: vi.fn() }

    const report = await runDurationSync({
      catalogDir,
      apiKey: 'test-key',
      fetchImpl,
      fileSystem: { readdir, readFile, writeFile },
      logger,
    })

    expect(report).toMatchObject({ filled: 3, wouldFill: 3, failed: 0, skipped: 1 })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(await readFile(path.join(catalogDir, 'alpha.js'), 'utf8')).toContain(
      "duration: '1:35'",
    )
    expect(await readFile(path.join(catalogDir, 'alpha.js'), 'utf8')).toContain(
      "duration: '7:05'",
    )
    expect(await readFile(path.join(catalogDir, 'beta.js'), 'utf8')).toContain(
      "duration: '2:03:04'",
    )
    expect(await readFile(path.join(catalogDir, 'gamma.js'), 'utf8')).toContain(
      "duration: '0:45'",
    )
  })

  it('rejeita argumentos desconhecidos', () => {
    expect(() => parseArgs(['--overwrite'])).toThrow('Argumentos desconhecidos')
  })
})
