import { shortestAngleDelta } from './overview'

export interface FlightAttitude {
  rollDeg: number
  pitchDeg: number
}

export function interpolateAttitude(current: FlightAttitude, target: FlightAttitude, blend: number): FlightAttitude {
  return {
    rollDeg: current.rollDeg + shortestAngleDelta(current.rollDeg, target.rollDeg) * blend,
    pitchDeg: current.pitchDeg + (target.pitchDeg - current.pitchDeg) * blend,
  }
}

export function attitudeSceneTransform(attitude: FlightAttitude) {
  // Rotate in aircraft coordinates, then move the horizon down for nose-up pitch.
  return `rotate(${-attitude.rollDeg} 80 80) translate(0 ${attitude.pitchDeg * 2})`
}
