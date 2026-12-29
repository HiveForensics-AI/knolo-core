# Cancel Safety in `tokio::select!`

## Rule

Never place a non-cancel-safe future directly inside a `tokio::select!` branch that races against another branch inside a loop. When another branch resolves first, the losing future is dropped and any partially buffered state inside it is lost.

## Common Non-Cancel-Safe Calls

- `AsyncReadExt::read_exact` (drops already-read bytes on cancellation)
- `AsyncWriteExt::write_all` (leaves partial writes on the socket)
- `mpsc::Sender::send_timeout` or multi-step protocol parsers that hold internal state

## Cancel-Safe Alternatives

- `AsyncReadExt::read_buf` with a caller-owned `BytesMut` buffer
- `tokio::sync::mpsc::Receiver::recv`
- `tokio::net::TcpListener::accept`
- Move multi-step operations into a pinned future created outside the loop and polled with `&mut fut` inside `select!`.

## Review Checklist

1. Does every branch inside a looped `tokio::select!` document its cancel safety?
2. Are partial reads or writes persisted in caller-owned state rather than inside the dropped future?
3. Do tests cancel the losing branch mid-operation and verify no data loss or framing corruption?
