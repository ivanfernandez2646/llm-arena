# SSE and Checkpoints: Live Progress Flow

How a running benchmark streams its progress to the browser: checkpoints, domain events, the SSE hub and client reconciliation. This describes the behavior implemented in slice 005 (Phase 2). Related criteria: [../api.md](../api.md) §5, [../architecture.md](../architecture.md) §6, [../domain-model.md](../domain-model.md) §6.

## The whole flow in text (server side, left to right)

```text
[1] POST /api/benchmarks
      |  The server validates the selected models and persists EVERYTHING at once:
      |  benchmark + result A "pending" + result B "pending"
      |  <-- ONLY after that commit does it answer 202
      v
[2] Scheduler (max DISPATCH_CONCURRENCY in parallel, default 4)
      |  Gives a turn to each attempt. Extra models stay "pending" in queue.
      v
[3] Per attempt, the same cycle (independent, in parallel):
      |  request the provider response as a stream
      v
[4] At most once per second (CHECKPOINT_INTERVAL_MS), per attempt:
      |  accumulated text so far --> SAVE to SQLite
      |  (status "streaming", result revision +1)
      v
[5] ONLY after that save is confirmed:
      |  publish "result.updated" with the just-saved snapshot.
      |  Rule: an event never describes state that is not already on disk.
      v
[6] One attempt TERMINATES (success or failure):
      |  in ONE transaction: the terminal result (final text, TTFT, latency,
      |  tokens, estimated cost) AND the recomputed benchmark status
      |  (all succeeded -> succeeded; mix -> partial_failure; none -> failed)
      v
[7] ONLY after that commit:
      |  publish final "result.updated" + "benchmark.completed" (if it was
      |  the last one) or "benchmark.updated" (while others are still running).
      |  The hub then closes the benchmark stream cleanly.
```

## The bridge to the browser

```text
Events --> SsePublisher --> SseHub --> GET /api/benchmarks/:id/events

SseHub = the notebook of who is watching each benchmark:
  - every SSE_HEARTBEAT_MS (default 15s) sends a "heartbeat" (keepalive, no domain data)
  - if a browser connection cannot be written to, drop that one client;
    the other viewers keep watching and the provider attempts are untouched

Frame wire format:
  event: result.updated
  data: { id, status, responseText, metrics..., revision }
```

## Browser side (top to bottom)

```text
ALWAYS first: benchmark.snapshot
      --> paints the whole benchmark exactly as it is in the database
          at that moment

Then, every frame:
  result.updated (rev N)
      --> is N newer than the revision stored for that result card?
            NO  --> discard (stale or duplicate)
            YES --> update that card: partial text, status, metrics

  benchmark.updated
      --> apply only if it advances the benchmark revision

  benchmark.completed, or a snapshot that is already terminal
      --> paint the final status and CLOSE the connection from the client side

Frames arriving before the snapshot --> ignored (no base to merge into)
```

## The three tricks that make nothing get lost

1. **Disk first, announce second.** An event never describes state that is not already persisted. If you see it, it exists.
2. **Subscribe BEFORE reading the snapshot.** Between a client connecting and the server reading the snapshot, an attempt may finish. Because the client is already subscribed, that event is buffered and delivered right after the snapshot — the gap does not exist. Stale buffered frames are then discarded by revision on the client.
3. **Revision is the referee.** Arrival order does not matter: anything not strictly newer than the stored revision is ignored.

## If the connection drops

```text
browser --X-- server

- the browser does NOT auto-reconnect (explicit reconnect only; browser
  auto-reconnect is disabled so duplicate streams are impossible)
- cards freeze at the last received state + "Live stream lost" notice
- the provider attempts KEEP RUNNING on the server
- "Reconnect" button --> new connection --> fresh benchmark.snapshot first
  --> back to the present, no historical replay
```

## Mermaid version (nodes carry the plain-language explanation)

```mermaid
flowchart TB
    subgraph S["🖥️ SERVIDOR — primero se guarda, después se avisa"]
        direction TB
        P1["1️⃣ Llegan el prompt y 2 modelos<br/>══════════════════════<br/>Se valida y se guarda TODO de una vez:<br/>benchmark + A 'pending' + B 'pending'<br/>Solo tras ese guardado se responde 202"]
        P2["2️⃣ Scheduler da turnos<br/>══════════════════════<br/>Máximo 4 modelos trabajando a la vez.<br/>Con 6, dos esperan en cola como 'pending'"]
        P3["3️⃣ Cada modelo pide su respuesta al proveedor<br/>══════════════════════<br/>Los dos a la vez, cada uno por su lado.<br/>El texto va llegando poco a poco (streaming)"]
        P4["4️⃣ CHECKPOINT: cada 1 segundo como máximo<br/>══════════════════════<br/>Se guarda en disco una foto del texto<br/>acumulado hasta ahora, con revisión +1.<br/>(No se guarda cada palabra: sería carísimo)"]
        P5["5️⃣ SOLO DESPUÉS de confirmar ese guardado…<br/>══════════════════════<br/>…se publica el aviso 'result.updated'<br/>con la foto que acaba de guardarse.<br/>Regla: un aviso nunca describe algo<br/>que no esté ya en disco"]
        P6["6️⃣ Un modelo TERMINA (bien o mal)<br/>══════════════════════<br/>En UNA sola operación se guarda:<br/>· su resultado final (texto, coste, tiempos)<br/>· el estado nuevo del benchmark entero<br/>(todos bien → succeeded, mezcla → partial_failure)"]
        P7["7️⃣ Tras confirmar ese guardado…<br/>══════════════════════<br/>…se publica 'result.updated' final<br/>y 'benchmark.completed' si era el último.<br/>Y el stream se cierra: se acabó la función"]
    end

    subgraph B["🌉 EL PUENTE — la libreta de espectadores"]
        direction TB
        HUB["SseHub = lista de quién mira cada benchmark<br/>══════════════════════<br/>· cada 15s manda un 'heartbeat': solo 'sigo vivo'<br/>· si a un navegador no se le puede escribir,<br/>lo tira de la lista sin tocar a los demás<br/>· los modelos ni se enteran de quién mira"]
        FRAME["Cada aviso se convierte en un sobre de texto:<br/>══════════════════════<br/>event: result.updated<br/>data: { id, estado, texto parcial, revisión }<br/>y viaja por la conexión abierta del navegador"]
    end

    subgraph N["🌐 NAVEGADOR — la revisión manda"]
        direction TB
        N1["Primero SIEMPRE llega el snapshot<br/>══════════════════════<br/>'benchmark.snapshot' = la foto completa y fiable<br/>desde la base de datos EN ESE MOMENTO.<br/>Con eso se pinta toda la pantalla"]
        N2["Después, cada 'result.updated'<br/>══════════════════════<br/>Se busca la tarjeta por su id y se pregunta:<br/>¿la revisión del frame es MÁS NUEVA<br/>que la que ya tengo?<br/>· NO → se tira (era viejo o duplicado)<br/>· SÍ → se actualiza texto, estado y métricas"]
        N3["'benchmark.completed' o snapshot ya terminado<br/>══════════════════════<br/>Se pinta el estado final y el NAVEGADOR<br/>cierra la conexión él mismo. Fin del stream"]
        N4["Si el corte es un ERROR de conexión<br/>══════════════════════<br/>Las tarjetas se congelan en lo último.<br/>Aparece 'Live stream lost' + botón Reconnect.<br/>NO se reintenta solo (evita streams duplicados)"]
        N5["Reconnect<br/>══════════════════════<br/>Nueva conexión → llega snapshot fresco<br/>primero → vuelves al presente,<br/>sin necesidad de repetir nada antiguo.<br/>Los modelos nunca dejaron de trabajar"]
    end

    P1 --> P2 --> P3 --> P4 --> P5
    P3 -- "cuando el proveedor termina" --> P6 --> P7
    P5 -- "avisos" --> HUB
    P7 -- "avisos finales" --> HUB
    HUB -- "sobres SSE" --> FRAME
    FRAME -- "conexión abierta" --> N1
    N1 -- "base pintada" --> N2 --> N3
    FRAME -. "si la conexión muere" .-> N4 -- "botón" --> N5
```

## One line per piece

- **Checkpoint** = a photo of the partial text, at most one per second, each bumping the result revision.
- **Event** = an announcement published only after the save is confirmed.
- **Snapshot** = the complete truth, always first.
- **Revision** = the referee: stale data is ignored, not applied.
- **Completion** = everything terminal → save, announce, close the stream.
