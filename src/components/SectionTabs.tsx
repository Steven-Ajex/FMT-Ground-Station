import { useId, useState, type ReactNode } from 'react'

interface SectionTab {
  id: string
  label: string
  content: ReactNode
}

/** Hidden panels stay mounted so field drafts survive section changes. */
export function SectionTabs({
  label,
  tabs,
}: {
  label: string
  tabs: SectionTab[]
}) {
  const [selected, setSelected] = useState(tabs[0].id)
  const prefix = useId()
  return (
    <div className="workspace-sections">
      <div role="tablist" aria-label={label} className="workspace-tabs">
        {tabs.map((tab, index) => (
          <button
            key={tab.id}
            role="tab"
            id={`${prefix}-${tab.id}-tab`}
            aria-selected={selected === tab.id}
            aria-controls={`${prefix}-${tab.id}-panel`}
            tabIndex={selected === tab.id ? 0 : -1}
            onClick={() => setSelected(tab.id)}
            onKeyDown={(event) => {
              const next =
                event.key === 'ArrowRight'
                  ? (index + 1) % tabs.length
                  : event.key === 'ArrowLeft'
                    ? (index - 1 + tabs.length) % tabs.length
                    : event.key === 'Home'
                      ? 0
                      : event.key === 'End'
                        ? tabs.length - 1
                        : null
              if (next === null) return
              event.preventDefault()
              setSelected(tabs[next].id)
              document.getElementById(`${prefix}-${tabs[next].id}-tab`)?.focus()
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {tabs.map((tab) => (
        <div
          key={tab.id}
          role="tabpanel"
          id={`${prefix}-${tab.id}-panel`}
          aria-labelledby={`${prefix}-${tab.id}-tab`}
          hidden={selected !== tab.id}
          className="workspace-tab-panel"
        >
          {tab.content}
        </div>
      ))}
    </div>
  )
}
