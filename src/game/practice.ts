import { sawModeNames } from './sawExperiment'

export const practiceNames = {
  'saw-immediate': sawModeNames.immediate,
  'saw-release': sawModeNames.release,
  'focus-exposure': '同焦曝光',
}
export type PracticeKind = keyof typeof practiceNames
