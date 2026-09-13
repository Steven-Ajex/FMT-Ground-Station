import type { buildOperatorTelemetry } from '../view-models/operatorWorkspace'
import { FlightAttitudeInstrument } from './FlightAttitudeInstrument'
import '../styles/flight-navigation.css'

type NavigationReadings = ReturnType<typeof buildOperatorTelemetry>['navigation']

export function FlightNavigationHud({ navigation }: { navigation: NavigationReadings }) {
  const metrics = [
    { label: 'Ground speed', short: 'GS · m/s', value: navigation.groundSpeed, unit: 'm/s' },
    { label: 'Altitude MSL', short: 'MSL · m', value: navigation.altitude, unit: 'm' },
    { label: 'Vertical speed', short: 'VS · m/s', value: navigation.verticalSpeed, unit: 'm/s' },
    { label: 'Heading', short: 'HDG · °', value: navigation.heading, unit: '°' },
  ]
  return (
    <section className="flight-navigation-hud" aria-label="Navigation instruments" tabIndex={0}>
      <div className="navigation-instrument-group">
        <FlightAttitudeInstrument attitude={navigation.attitude} status={navigation.attitudeStatus} />
        <div className={`navigation-battery-compact ${navigation.batteryLow ? 'is-low-battery' : ''}`}>
          <span>Battery</span>
          <strong>{navigation.battery}<small>%</small></strong>
        </div>
      </div>
      <div className="navigation-readings">
        <dl className="navigation-metrics">
          {metrics.map(({ label, short, value, unit }) => (
            <div key={label} data-available={value !== '—'}>
              <dt aria-label={label}>
                <span className="navigation-metric-label">{label}</span>
                <span className="navigation-metric-short" title={label}>{short}</span>
              </dt>
              <dd>
                <span
                  className={`navigation-value ${value.length > 5 ? 'is-long' : ''} ${value.length > 6 ? 'is-very-long' : ''}`}
                  title={`${value} ${unit}`}
                >
                  {value}
                </span>
                <small>{unit}</small>
              </dd>
            </div>
          ))}
        </dl>
        <dl className="navigation-position" aria-label="Aircraft position">
          <div><dt>LAT</dt><dd>{navigation.latitude}</dd></div>
          <div><dt>LON</dt><dd>{navigation.longitude}</dd></div>
        </dl>
      </div>
    </section>
  )
}
