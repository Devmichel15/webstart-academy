import fs from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const LESSONS_DIR = path.resolve(process.cwd(), 'src', 'data', 'lessons')
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

function sleep(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}

export function parseArgs(args) {
  const unknown = args.filter((argument) => argument !== '--dry-run')
  if (unknown.length > 0) {
    throw new Error(`Argumentos desconhecidos: ${unknown.join(', ')}`)
  }

  return { dryRun: args.includes('--dry-run') }
}

function findClosingBrace(source, openIndex) {
  let depth = 0
  let quote = null
  let escaped = false
  let lineComment = false
  let blockComment = false

  for (let index = openIndex; index < source.length; index += 1) {
    const character = source[index]
    const nextCharacter = source[index + 1]

    if (lineComment) {
      if (character === '\n') lineComment = false
      continue
    }

    if (blockComment) {
      if (character === '*' && nextCharacter === '/') {
        blockComment = false
        index += 1
      }
      continue
    }

    if (quote) {
      if (escaped) {
        escaped = false
      } else if (character === '\\') {
        escaped = true
      } else if (character === quote) {
        quote = null
      }
      continue
    }

    if (character === '/' && nextCharacter === '/') {
      lineComment = true
      index += 1
      continue
    }

    if (character === '/' && nextCharacter === '*') {
      blockComment = true
      index += 1
      continue
    }

    if (character === "'" || character === '"' || character === '`') {
      quote = character
    } else if (character === '{') {
      depth += 1
    } else if (character === '}') {
      depth -= 1
      if (depth === 0) return index
    }
  }

  return -1
}

function readStringField(objectBody, fieldName) {
  const expression = new RegExp(`\\b${fieldName}\\s*:\\s*(['"])([^'"]*)\\1`)
  const match = expression.exec(objectBody)
  if (!match) return null

  const quoteOffset = match[0].indexOf(match[1])
  const valueStart = match.index + quoteOffset + 1
  return {
    value: match[2],
    valueStart,
    valueEnd: valueStart + match[2].length,
  }
}

function catalogEntries(source, filePath) {
  const entries = []
  const callPattern = /\bcreateVideoLesson\s*\(\s*\{/g
  let match

  while ((match = callPattern.exec(source)) !== null) {
    const openBrace = source.indexOf('{', match.index)
    const closeBrace = findClosingBrace(source, openBrace)
    if (closeBrace === -1) {
      throw new Error(`Objeto createVideoLesson sem fecho em ${filePath}`)
    }

    const bodyStart = openBrace + 1
    const body = source.slice(bodyStart, closeBrace)
    const idField = readStringField(body, 'id')
    const urlField = readStringField(body, 'youtubeUrl')
    const durationField = readStringField(body, 'duration')

    if (idField && urlField) {
      entries.push({
        filePath,
        id: idField.value,
        youtubeUrl: urlField.value,
        duration: durationField?.value ?? '',
        durationRange: durationField
          ? {
              start: bodyStart + durationField.valueStart,
              end: bodyStart + durationField.valueEnd,
            }
          : null,
        youtubeUrlRange: {
          start: bodyStart + urlField.valueStart,
          end: bodyStart + urlField.valueEnd,
        },
      })
    }

    callPattern.lastIndex = closeBrace + 1
  }

  return entries
}

function getVideoId(youtubeUrl) {
  let parsedUrl
  try {
    parsedUrl = new URL(youtubeUrl)
  } catch {
    return null
  }

  const hostname = parsedUrl.hostname.toLowerCase()
  let videoId = null

  if (hostname === 'youtu.be') {
    videoId = parsedUrl.pathname.split('/').filter(Boolean)[0]
  } else if (
    hostname === 'youtube.com' ||
    hostname.endsWith('.youtube.com') ||
    hostname === 'youtube-nocookie.com' ||
    hostname.endsWith('.youtube-nocookie.com')
  ) {
    videoId =
      parsedUrl.searchParams.get('v') ||
      parsedUrl.pathname.match(/\/(?:embed|shorts|live)\/([^/?]+)/)?.[1]
  }

  return videoId && /^[A-Za-z0-9_-]{11}$/.test(videoId) ? videoId : null
}

function secondsToDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return null

  const totalSeconds = Math.floor(seconds)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const remainingSeconds = totalSeconds % 60

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(remainingSeconds).padStart(2, '0')}`
  }

  return `${minutes}:${String(remainingSeconds).padStart(2, '0')}`
}

function isoDurationToDuration(value) {
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(value)
  if (!match || !match.slice(1).some(Boolean)) return null

  const seconds =
    Number(match[1] || 0) * 3600 +
    Number(match[2] || 0) * 60 +
    Number(match[3] || 0)
  return secondsToDuration(seconds)
}

function pageDurationToDuration(html) {
  const normalizedHtml = html
    .replace(/\\u0026/g, '&')
    .replace(/\\"/g, '"')
    .replace(/&quot;/g, '"')
  const match = /"lengthSeconds"\s*:\s*"?(\d+)"?/.exec(normalizedHtml)
  return match ? secondsToDuration(Number(match[1])) : null
}

function isConsentPage(responseUrl, html) {
  let hostname = ''
  try {
    hostname = new URL(responseUrl).hostname.toLowerCase()
  } catch {
    // The response URL can be missing in a mocked or nonstandard fetch response.
  }

  return (
    hostname === 'consent.youtube.com' ||
    hostname === 'consent.google.com' ||
    /consent\.youtube\.com|before you continue to youtube/i.test(html)
  )
}

async function lookupWithApi(videoIds, apiKey, fetchImpl) {
  const results = new Map()

  for (let offset = 0; offset < videoIds.length; offset += 50) {
    const batch = videoIds.slice(offset, offset + 50)
    const url = new URL('https://www.googleapis.com/youtube/v3/videos')
    url.searchParams.set('part', 'contentDetails')
    url.searchParams.set('id', batch.join(','))
    url.searchParams.set('key', apiKey)

    try {
      const response = await fetchImpl(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': USER_AGENT,
        },
      })
      if (!response.ok) {
        throw new Error(`YouTube API respondeu HTTP ${response.status}`)
      }

      const payload = await response.json()
      const returnedIds = new Set()
      for (const item of payload.items || []) {
        if (!batch.includes(item.id)) continue
        returnedIds.add(item.id)
        const duration = isoDurationToDuration(item.contentDetails?.duration || '')
        results.set(
          item.id,
          duration ? { duration } : { error: 'API não devolveu uma duração válida' },
        )
      }

      for (const videoId of batch) {
        if (!returnedIds.has(videoId)) {
          results.set(videoId, { error: 'Vídeo não encontrado na resposta da API' })
        }
      }
    } catch (error) {
      for (const videoId of batch) {
        results.set(videoId, { error: error.message })
      }
    }
  }

  return results
}

async function lookupWithPages(videoIds, fetchImpl, sleepImpl, randomImpl) {
  const results = new Map()

  for (let index = 0; index < videoIds.length; index += 1) {
    const videoId = videoIds[index]

    try {
      if (index > 0) {
        const randomValue = Math.min(1, Math.max(0, randomImpl()))
        await sleepImpl(1000 + Math.floor(randomValue * 1001))
      }

      const url = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`
      const response = await fetchImpl(url, {
        headers: {
          Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
          'User-Agent': USER_AGENT,
        },
        redirect: 'follow',
      })
      const html = await response.text()

      if (isConsentPage(response.url || url, html)) {
        throw new Error('YouTube devolveu a página de consentimento')
      }
      if (!response.ok) {
        throw new Error(`Página do YouTube respondeu HTTP ${response.status}`)
      }

      const duration = pageDurationToDuration(html)
      results.set(
        videoId,
        duration ? { duration } : { error: 'Campo lengthSeconds não encontrado' },
      )
    } catch (error) {
      results.set(videoId, { error: error.message })
    }
  }

  return results
}

function insertDurationPatch(source, entry, duration) {
  if (entry.durationRange) {
    return {
      start: entry.durationRange.start,
      end: entry.durationRange.end,
      value: duration,
    }
  }

  const lineEnd = source.indexOf('\n', entry.youtubeUrlRange.end)
  if (lineEnd === -1) {
    return {
      start: entry.youtubeUrlRange.end,
      end: entry.youtubeUrlRange.end,
      value: `, duration: '${duration}'`,
    }
  }

  const lineStart = source.lastIndexOf('\n', entry.youtubeUrlRange.start) + 1
  const indentation = source.slice(lineStart, entry.youtubeUrlRange.start).match(/^\s*/)?.[0] || ''
  const lineEnding = source.includes('\r\n') ? '\r\n' : '\n'
  return {
    start: lineEnd + 1,
    end: lineEnd + 1,
    value: `${indentation}duration: '${duration}',${lineEnding}`,
  }
}

export async function runDurationSync({
  catalogDir = LESSONS_DIR,
  apiKey = process.env.YOUTUBE_DATA_API_KEY || '',
  dryRun = false,
  fetchImpl = globalThis.fetch,
  sleepImpl = sleep,
  randomImpl = Math.random,
  fileSystem = fs,
  logger = console,
} = {}) {
  if (typeof fetchImpl !== 'function') {
    throw new Error('fetch não está disponível neste ambiente')
  }

  const filenames = (await fileSystem.readdir(catalogDir))
    .filter((filename) => filename.endsWith('.js') && filename !== 'index.js')
    .sort()
  const sourceByPath = new Map()
  const entries = []

  for (const filename of filenames) {
    const filePath = path.join(catalogDir, filename)
    const source = await fileSystem.readFile(filePath, 'utf8')
    sourceByPath.set(filePath, source)
    entries.push(...catalogEntries(source, filePath))
  }

  const report = {
    filled: 0,
    failed: 0,
    skipped: 0,
    wouldFill: 0,
    failures: [],
    dryRun,
  }
  const pending = []

  for (const entry of entries) {
    if (entry.duration.trim()) {
      report.skipped += 1
      continue
    }

    const videoId = getVideoId(entry.youtubeUrl)
    if (!videoId) {
      report.failed += 1
      report.failures.push({
        id: entry.id,
        filePath: entry.filePath,
        reason: 'URL do YouTube inválido ou sem ID de vídeo',
      })
      continue
    }

    pending.push({ ...entry, videoId })
  }

  const uniqueVideoIds = [...new Set(pending.map((entry) => entry.videoId))]
  const results = apiKey.trim()
    ? await lookupWithApi(uniqueVideoIds, apiKey.trim(), fetchImpl)
    : await lookupWithPages(uniqueVideoIds, fetchImpl, sleepImpl, randomImpl)

  const patchesByPath = new Map()
  for (const entry of pending) {
    const result = results.get(entry.videoId)
    if (!result?.duration) {
      report.failed += 1
      report.failures.push({
        id: entry.id,
        filePath: entry.filePath,
        reason: result?.error || 'Não foi possível obter a duração',
      })
      continue
    }

    report.wouldFill += 1
    if (!patchesByPath.has(entry.filePath)) patchesByPath.set(entry.filePath, [])
    patchesByPath
      .get(entry.filePath)
      .push(insertDurationPatch(sourceByPath.get(entry.filePath), entry, result.duration))
  }

  if (!dryRun) {
    for (const [filePath, patches] of patchesByPath) {
      let updatedSource = sourceByPath.get(filePath)
      patches.sort((first, second) => second.start - first.start)
      for (const patch of patches) {
        updatedSource =
          updatedSource.slice(0, patch.start) +
          patch.value +
          updatedSource.slice(patch.end)
      }
      await fileSystem.writeFile(filePath, updatedSource, 'utf8')
      report.filled += patches.length
    }
  }

  for (const failure of report.failures) {
    logger.error(
      `Falha ${failure.id} (${path.basename(failure.filePath)}): ${failure.reason}`,
    )
  }

  logger.log(
    `Durações: preenchidas ${report.filled}; ${
      dryRun ? `previstas ${report.wouldFill}; ` : ''
    }falhadas ${report.failed}; puladas ${report.skipped}.`,
  )

  return report
}

async function main() {
  const { dryRun } = parseArgs(process.argv.slice(2))
  if (dryRun) {
    console.log('Dry-run: nenhuma alteração será escrita; as consultas de leitura continuam ativas.')
  }

  const report = await runDurationSync({ dryRun })
  if (report.failed > 0) process.exitCode = 1
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main().catch((error) => {
    console.error(`Não foi possível sincronizar as durações: ${error.message}`)
    process.exitCode = 1
  })
}
