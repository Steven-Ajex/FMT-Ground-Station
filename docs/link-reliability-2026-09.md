# Link and protocol reliability

Verified 2026-09-13. This pass changes receive validation, session lifecycle and
mission confirmation. It does not establish flight readiness on real radios.

## Current guarantees in software

| Boundary | Behavior and evidence |
|---|---|
| Receive bytes | Rust and fallback TypeScript verify X.25 CRC + CRC_EXTRA before decoding. Corrupt candidates resynchronize without consuming the following valid frame. Chunking, concatenation, corrupt header/payload/checksum and MAVLink 2 zero truncation are covered. Unknown message schemas and unsupported incompatibility flags do not produce semantic events. |
| Field layout | SYS_STATUS battery percentage, BATTERY_STATUS cells/current, VFR_HUD altitude/climb/heading/throttle, NAV_CONTROLLER_OUTPUT guidance, POWER_STATUS flags and AUTOPILOT_VERSION offsets match independently generated C-library frames. Battery percentage -1 remains unknown. MAVLink 1 extension fields decode as zero. |
| Semantic authority | Native UDP/TCP/serial links consume Rust semantic events only. Raw events remain diagnostic; ACK packets cannot be processed twice or bypass Rust filtering. The packet-only fallback uses its own validated stream and vehicle-source selection. |
| Vehicle selection | First valid autopilot heartbeat pins system/component and UDP peer until close. Telemetry may come from other components of that system; heartbeat, parameter values and transaction replies require the pinned flight-controller component. Mission/command reply recipients and mission type are checked. |
| UDP fragmentation | Separate decoder buffers for at most eight candidate peers, expiring after five seconds; one pinned peer after discovery. Fragments from different senders cannot be combined. |
| Native lifecycle | Listeners exist before open. Generation checks suppress obsolete callbacks; queued open/close operations prevent a cancelled open from surviving disconnect or replacing a newer session. TCP connect attempts have a three-second budget after DNS resolution and writes have a 500 ms timeout; EOF stops the receiver and heartbeat workers. GCS heartbeats and requests share a sequence counter. |
| Liveness | Opening a socket does not establish healthy telemetry. A five-second first-heartbeat/lost-heartbeat watchdog marks the link degraded, closes the transport and cancels mission transfers. Retry budget resets only after a healthy heartbeat. Explicit stop clears timers and rejects stale callbacks. |
| Command routing | Commands require exactly one active transport with a discovered flight controller. A write error is returned on that route; it never silently retries on another link. |
| Mission upload | Upload reads a frozen snapshot. Every item must have been requested before success ACK is accepted. Final item remains pending until accepted ACK; a renewed final-item request resets its ACK deadline, including while resend is in flight. No ACK means unconfirmed/dirty, never success. Edits made during upload remain dirty after the snapshot is acknowledged. |
| Mission cancellation | Transfers have a ten-second inactivity deadline and a two-minute total deadline. Disconnect/stop invalidates the transfer and pending asynchronous continuations. Download cannot succeed while indexes are missing. |

Source/fixture provenance and regeneration commands are in
[tests/fixtures/README.md](../tests/fixtures/README.md). Protocol decisions follow
[MAVLink serialization](https://mavlink.io/en/guide/serialization.html),
[heartbeat](https://mavlink.io/en/services/heartbeat.html) and
[mission transfer](https://mavlink.io/en/services/mission.html).

## Validation and remaining work

Verification: `npm test` passes 340 tests in 41 files; `cargo test` passes 52 tests.
Changed communication files pass ESLint; the macOS application bundle builds.
Rust reports existing unused helper warnings.

Automated coverage includes native loopback UDP/TCP, peer isolation, CRC corruption
at every byte position of the checked frames, every split boundary, independent
wire fixtures, connect/disconnect races, heartbeat silence and mission ACK timing.

Packaged native smoke test: the locally installed app received fragmented MAVLink 2
frames on `127.0.0.1:5760`. It displayed 73% battery, 10.5 m/s ground speed,
123.5 m altitude and -2.5 m/s climb; a corrupt VFR packet did not change them.
Silencing heartbeats masked readings, triggered reconnect, and stopped at the
configured 3/3 limit. Restoring heartbeats reset the retry count to 0/3. The
fixture was stopped and the app returned to its disconnected Flight deck.
No real vehicle commands or hardware tests were performed.

Installed at `/Applications/FMT Ground Station.app`; prior bundle retained in
`~/Library/Application Support/FMT Ground Station/Install Backups/20260913-100818/`.
Installed executable SHA256: `151990bdc4daaff83e89b38c9c71acf13ded2bcaf498f188fc986266df0b3b87`.

Remaining release gates:

- Real serial hot-unplug/replug, wireless packet loss/jitter and long-duration soak
  tests on actual firmware. Five-second heartbeat and mission deadlines need
  field validation on the intended radio rates.
- Bounded per-step mission retransmission and read-back reconciliation after an
  uncertain upload. This pass accepts vehicle retries but does not blindly restart
  mission or control commands; timeouts report uncertainty.
- Native session IDs carried through every command/ACK and a coordinated parameter,
  calibration and vehicle-command transaction manager. Current routing prevents
  cross-link fallback but does not supply transaction IDs absent from MAVLink ACKs.
- Message-signing/key management and authentication. Signed MAVLink 2 envelopes
  receive CRC checking here; their signatures are not authenticated. CRC detects
  transmission errors, not hostile senders. Multi-vehicle selection is not implemented.
- Full dialect-generated semantic decoding and all-message reference coverage.
  The shared metadata covers currently supported receive messages; the remaining
  handwritten semantic decoders still require schema-specific review.
- Nonblocking DNS resolution and an explicitly asynchronous Tauri open/close boundary.
  DNS resolution remains OS-managed before the TCP connection-attempt deadline.
