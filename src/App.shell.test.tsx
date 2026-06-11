// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

/* maplibre needs WebGL; stub the surface so the Overview map mounts in jsdom */
vi.mock('maplibre-gl', () => {
  class FakeEvented {
    on() {
      return this
    }
    off() {
      return this
    }
    once() {
      return this
    }
  }
  class FakeMap extends FakeEvented {
    addControl() {}
    remove() {}
    resize() {}
    getCanvas() {
      return { style: {} }
    }
    getContainer() {
      return document.createElement('div')
    }
    setStyle() {}
    isStyleLoaded() {
      return false
    }
    jumpTo() {}
    easeTo() {}
    flyTo() {}
    getZoom() {
      return 14
    }
    setZoom() {}
    project() {
      return { x: 0, y: 0 }
    }
    unproject() {
      return { lat: 0, lng: 0 }
    }
    queryRenderedFeatures() {
      return []
    }
    addSource() {}
    getSource() {
      return undefined
    }
    addLayer() {}
    getLayer() {
      return undefined
    }
    removeLayer() {}
    removeSource() {}
    setCenter() {}
    getCenter() {
      return { lat: 0, lng: 0 }
    }
    fitBounds() {}
    dragRotate = { disable() {} }
    touchZoomRotate = { disableRotation() {} }
    keyboard = { disable() {} }
    doubleClickZoom = { disable() {} }
    boxZoom = { disable() {} }
  }
  class FakeMarker extends FakeEvented {
    setLngLat() {
      return this
    }
    addTo() {
      return this
    }
    remove() {}
    getElement() {
      return document.createElement('div')
    }
  }
  class FakeNavigationControl {}
  class FakeLngLatBounds {
    extend() {
      return this
    }
  }
  return {
    default: {
      Map: FakeMap,
      Marker: FakeMarker,
      NavigationControl: FakeNavigationControl,
      LngLatBounds: FakeLngLatBounds,
    },
    Map: FakeMap,
    Marker: FakeMarker,
    NavigationControl: FakeNavigationControl,
    LngLatBounds: FakeLngLatBounds,
  }
})

import App from './App'

afterEach(cleanup)

describe('unified app shell', () => {
  it('mounts rail, header, content and status bar on the Overview page', async () => {
    const { container } = render(<App />)

    expect(container.querySelector('.gs-shell')).toBeTruthy()
    expect(container.querySelector('.gs-rail')).toBeTruthy()
    expect(container.querySelector('.gs-header')).toBeTruthy()
    expect(container.querySelector('.gs-content.gs-content-flush')).toBeTruthy()
    expect(container.querySelector('.gs-statusbar')).toBeTruthy()

    // all nine pages reachable from the rail
    for (const page of [
      'Overview',
      'Mission',
      'Parameters',
      'Calibration',
      'RC / Actuator',
      'Console',
      'Diagnostics',
      'VTOL',
      'Settings',
    ]) {
      expect(screen.getByRole('button', { name: page })).toBeTruthy()
    }

    // header controls present
    expect(screen.getByLabelText('Flight mode')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Takeoff' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Land' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Hold' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Return' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Arm/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Connect/ })).toBeTruthy()
  })

  it('navigates to Diagnostics without the flush map container', async () => {
    const { container } = render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Diagnostics' }))
    expect(await screen.findByText('System Health')).toBeTruthy()
    expect(container.querySelector('.gs-content-flush')).toBeNull()
    expect(container.querySelector('.gs-statusbar')).toBeTruthy()
  })
})
