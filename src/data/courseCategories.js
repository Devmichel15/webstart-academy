import { allVideoLessons } from './lessons/index.js'
import { trails } from './trails.js'

const COURSE_IDS_BY_CATEGORY = {
  frontend: [
    'fundamentos-web',
    'html',
    'html-exercises',
    'css',
    'javascript',
    'git-github',
    'react',
  ],
  backend: [
    'php',
    'python',
    'backend',
    'apis',
    'deploy',
    'java-spring',
  ],
  'banco-de-dados': ['database', 'sql-intensive'],
}

const COURSE_CATEGORY_BY_ID = new Map(
  Object.entries(COURSE_IDS_BY_CATEGORY).flatMap(([category, courseIds]) =>
    courseIds.map((courseId) => [courseId, category]),
  ),
)
const VIDEO_COURSE_IDS = new Set(allVideoLessons.map((lesson) => lesson.courseId))
const UPCOMING_COURSE_IDS = new Set(['mobile', 'cybersecurity'])

export function getCourseCategory(courseId) {
  return COURSE_CATEGORY_BY_ID.get(courseId) || null
}

export function getCoursesByCategory() {
  const groupedCourses = Object.fromEntries(
    Object.keys(COURSE_IDS_BY_CATEGORY).map((category) => [category, []]),
  )

  for (const course of trails) {
    const category = getCourseCategory(course.id)
    if (category) groupedCourses[category].push({ ...course, category })
  }

  return groupedCourses
}

export function getSelectableCourses() {
  return trails
    .filter((course) =>
      course.status === 'available' &&
      VIDEO_COURSE_IDS.has(course.id) &&
      !UPCOMING_COURSE_IDS.has(course.id) &&
      getCourseCategory(course.id),
    )
    .map((course) => ({
      id: course.id,
      title: course.title,
      status: course.status,
      category: getCourseCategory(course.id),
    }))
}
