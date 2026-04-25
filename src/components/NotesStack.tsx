interface NoteEntry {
  title: string
  body: string
}

interface NotesStackProps {
  notes: NoteEntry[]
}

export function NotesStack({ notes }: NotesStackProps) {
  return (
    <div className="notes-list">
      {notes.map((note) => (
        <div key={note.title} className="note-item">
          <strong>{note.title}</strong>
          <p>{note.body}</p>
        </div>
      ))}
    </div>
  )
}
