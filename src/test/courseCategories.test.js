import { describe, expect, it } from 'vitest'
import { allVideoLessons } from '../data/lessons/index.js'
import { getCourseCategory, getCoursesByCategory, getSelectableCourses } from '../data/courseCategories.js'
import { trails } from '../data/trails.js'

describe('categorias do catálogo de cursos', () => {
  it('categoriza cada curso do catálogo e mantém os cursos futuros fora da seleção', () => {
    const groups = getCoursesByCategory()
    const groupedCourses = Object.values(groups).flat()

    expect(groupedCourses.map((course) => course.id).sort()).toEqual(
      trails.map((course) => course.id).sort(),
    )
    expect(groupedCourses.every((course) =>
      course.category === getCourseCategory(course.id),
    )).toBe(true)
    expect(getCourseCategory('html')).toBe('frontend')
    expect(getCourseCategory('java-spring')).toBe('backend')
    expect(getCourseCategory('sql-intensive')).toBe('banco-de-dados')
    expect(getCourseCategory('mobile')).toBeNull()
    expect(getCourseCategory('cybersecurity')).toBeNull()

    const catalogVideoIds = new Set(allVideoLessons.map((lesson) => lesson.courseId))
    expect(getSelectableCourses().every((course) =>
      catalogVideoIds.has(course.id) && course.status === 'available',
    )).toBe(true)
    expect(getSelectableCourses().some((course) =>
      ['mobile', 'cybersecurity'].includes(course.id),
    )).toBe(false)
  })
})
