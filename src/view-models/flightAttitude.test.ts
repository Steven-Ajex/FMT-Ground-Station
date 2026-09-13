import { describe, expect, it } from 'vitest'
import { attitudeSceneTransform, interpolateAttitude } from './flightAttitude'

describe('attitude instrument', () => {
  it('moves the horizon down for nose-up pitch and banks opposite the aircraft', () => {
    expect(attitudeSceneTransform({ rollDeg: 30, pitchDeg: 10 })).toBe('rotate(-30 80 80) translate(0 20)')
    expect(attitudeSceneTransform({ rollDeg: -20, pitchDeg: -5 })).toBe('rotate(20 80 80) translate(0 -10)')
  })
  it('takes the short roll path through the inverted boundary without a full spin', () => {
    expect(interpolateAttitude({ rollDeg: 179, pitchDeg: 0 }, { rollDeg: -179, pitchDeg: 10 }, 0.5)).toEqual({ rollDeg: 180, pitchDeg: 5 })
    expect(interpolateAttitude({ rollDeg: 181, pitchDeg: 10 }, { rollDeg: -179, pitchDeg: 10 }, 1)).toEqual({ rollDeg: 181, pitchDeg: 10 })
  })
})
