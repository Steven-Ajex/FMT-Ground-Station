import { useEffect, useId, useRef, useState } from 'react'
import { attitudeSceneTransform, interpolateAttitude, type FlightAttitude } from '../view-models/flightAttitude'
import { shortestAngleDelta } from '../view-models/overview'

function AnimatedAttitude({ attitude }: { attitude: FlightAttitude }) {
  const clipId = useId()
  const [display, setDisplay] = useState(attitude)
  const current = useRef(attitude)
  const { rollDeg, pitchDeg } = attitude
  useEffect(() => {
    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0
    let previousTime = 0
    const animate = (time: number) => {
      const elapsed = previousTime ? time - previousTime : 16.67
      previousTime = time
      const target = { rollDeg, pitchDeg }
      let next = interpolateAttitude(current.current, target,
        motionPreference.matches ? 1 : 1 - Math.exp(-elapsed / 70))
      const settled = Math.abs(shortestAngleDelta(next.rollDeg, rollDeg)) < 0.05 && Math.abs(next.pitchDeg - pitchDeg) < 0.05
      if (settled) next = interpolateAttitude(next, target, 1)
      current.current = next
      setDisplay(next)
      if (!settled) frame = requestAnimationFrame(animate)
    }
    frame = requestAnimationFrame(animate)
    return () => cancelAnimationFrame(frame)
  }, [rollDeg, pitchDeg])

  return (
    <svg className="navigation-attitude-dial" viewBox="0 0 160 160" role="img"
      aria-label={`Attitude: roll ${rollDeg.toFixed(1)} degrees, pitch ${pitchDeg.toFixed(1)} degrees`}>
      <title>{`Roll ${rollDeg.toFixed(1)}° · Pitch ${pitchDeg.toFixed(1)}°`}</title>
      <defs><clipPath id={clipId}><circle cx="80" cy="80" r="67" /></clipPath></defs>
      <g clipPath={`url(#${clipId})`}>
        <g transform={attitudeSceneTransform(display)} data-attitude-scene="true">
          <rect className="attitude-sky" x="-300" y="-400" width="760" height="480" />
          <rect className="attitude-earth" x="-300" y="80" width="760" height="480" />
          <path className="attitude-horizon" d="M -300 80 H 460" />
          {[-30, -20, -10, 10, 20, 30].map((pitch) => (
            <g key={pitch} transform={`translate(80 ${80 - pitch * 2})`}>
              <path className="attitude-pitch-tick" d={`M ${pitch % 20 === 0 ? -22 : -14} 0 H ${pitch % 20 === 0 ? 22 : 14}`} />
              <text className="attitude-pitch-label" x="29" y="3">{pitch}</text>
            </g>
          ))}
        </g>
      </g>
      <circle className="attitude-bezel" cx="80" cy="80" r="68" />
      {[-60, -30, 0, 30, 60].map((angle) => (
        <path key={angle} className="attitude-roll-tick" d="M 80 5 V 11" transform={`rotate(${angle} 80 80)`} />
      ))}
      <path className="attitude-bank-pointer" d="M 80 15 L 76 22 H 84 Z" transform={`rotate(${-display.rollDeg} 80 80)`} />
      <path className="attitude-reference" d="M 38 80 H 65 L 72 87 M 122 80 H 95 L 88 87" />
      <circle className="attitude-reference-center" cx="80" cy="80" r="2.5" />
    </svg>
  )
}

export function FlightAttitudeInstrument({ attitude, status }: {
  attitude: FlightAttitude | null
  status: string
}) {
  return (
    <div className={`navigation-attitude ${attitude ? 'is-live' : 'is-unavailable'}`}>
      <div className="navigation-attitude-title"><span>ATTITUDE</span><i title={status} /></div>
      {attitude ? <AnimatedAttitude attitude={attitude} /> : (
        <div className="navigation-attitude-empty" role="img" aria-label={status}>
          <span>—</span><small>{status}</small>
        </div>
      )}
      <div className="navigation-attitude-angles">
        <span>R <strong>{attitude ? `${attitude.rollDeg.toFixed(1)}°` : '—'}</strong></span>
        <span>P <strong>{attitude ? `${attitude.pitchDeg.toFixed(1)}°` : '—'}</strong></span>
      </div>
    </div>
  )
}
