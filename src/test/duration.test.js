import { describe, expect, it } from 'vitest'
import {
  DEFAULT_LESSON_DURATION_MINUTES,
  durationToMinutes,
  formatLessonDuration,
} from '../utils/duration.js'

describe('duração de aulas', () => {
  it('usa a estimativa de 15 minutos para carga sem duração', () => {
    expect(durationToMinutes('', DEFAULT_LESSON_DURATION_MINUTES)).toBe(15)
  })

  it('não formata duração vazia ou zero como 0 min nem como texto vazio', () => {
    expect(formatLessonDuration('')).toBe('Duração indisponível')
    expect(formatLessonDuration(0)).toBe('Duração indisponível')
    expect(formatLessonDuration('0:00', '')).toBe('Duração indisponível')
  })

  it('preserva a duração em relógio das aulas de vídeo sem acrescentar unidade', () => {
    expect(formatLessonDuration('12:34', '')).toBe('12:34')
  })
})
