import { describe, it, expect } from 'vitest'
import { SYSTEM_PROMPT } from '../../lib/system-prompt'

describe('SYSTEM_PROMPT', () => {
  it('is a non-empty string', () => {
    expect(typeof SYSTEM_PROMPT).toBe('string')
    expect(SYSTEM_PROMPT.length).toBeGreaterThan(100)
  })

  it('contains core behavioral instructions', () => {
    expect(SYSTEM_PROMPT).toContain('create_elements')
    expect(SYSTEM_PROMPT).toContain('get_scene_summary')
    expect(SYSTEM_PROMPT).toContain('snake_case')
  })
})
