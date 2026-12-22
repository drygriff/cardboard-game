import Peer from 'peerjs'

const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const key = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (i) => letters[i % 32]).join('')
export const valid = (s) =>
  typeof s === 'string' && s.length === 6 && s.split('').every((c) => letters.includes(c))
const prefix = 'boardslop-v10-'
export class Room {
  constructor(joinCode, profile, hooks) {
    this.closed = false
    this.guest = !!joinCode
    this.code = joinCode || key()
    this.peers = new Map()
    this.hooks = hooks
    const peer = (this.peer = new Peer(prefix + (this.guest ? 'maker-' + key() + key() : this.code), {
      secure: true,
      debug: 0,
    }))
    this.timer = setTimeout(
      () => this.fail('No connection. Check the room code or try a different network.'),
      18000,
    )
    // Closing a browser tab can leave the remote data channel half-open.
    // Expire silent connections even if the browser never signals close.
    this.lastSeen = performance.now()
    this.watch = setInterval(() => {
      if (!this.ready || this.closed) return
      const now = performance.now()
      if (this.guest) {
        if (this.up?.open) this.up.send({ heartbeat: true })
        if (now - this.lastSeen > 18000) this.fail('The host stopped responding. Try rejoining the room.')
      } else {
        for (const [id, c] of this.peers)
          if (now - c.lastSeen > 14000) {
            this.peers.delete(id)
            c.close()
            hooks.leave(id)
          }
      }
    }, 2000)
    const ready = () => {
      clearTimeout(this.timer)
      this.ready = true
    }
    peer.on('open', () => {
      if (this.closed || this.ready) return
      if (!this.guest) {
        ready()
        hooks.host(this.code)
        return
      }
      const c = (this.up = peer.connect(prefix + this.code, {
        reliable: true,
        serialization: 'binary',
        metadata: { profile },
      }))
      c.on('data', (msg) => {
        if (this.closed) return
        this.lastSeen = performance.now()
        if (msg?.full) return this.fail('This room has four players already.')
        if (!this.ready && msg?.id) {
          ready()
          hooks.join(msg.id, this.code)
        }
        if (this.ready && !msg?.id) {
          try {
            hooks.sync(msg)
          } catch {
            this.fail('Could not read the room. Refresh both games and try again.')
          }
        }
      })
      c.on('close', () => this.fail('The host closed the room or the connection was lost.'))
      c.on('error', () => this.fail('Could not reach the host. Try rejoining.'))
    })
    peer.on('connection', (c) => {
      if (this.guest || this.closed) {
        c.close()
        return
      }
      c.on('open', () => {
        if (this.closed) return
        if (this.peers.size >= 3) {
          c.send({ full: true })
          setTimeout(() => c.close(), 300)
          return
        }
        const id = 'maker-' + key()
        c.lastSeen = performance.now()
        this.peers.set(id, c)
        hooks.add(id, c.metadata?.profile || {})
        c.send({ id })
        let count = 0,
          last = performance.now()
        c.on('data', (m) => {
          if (this.closed || !this.peers.has(id)) return
          c.lastSeen = performance.now()
          if (m?.heartbeat) return
          if (performance.now() - last > 1000) {
            last = performance.now()
            count = 0
          }
          if (++count <= 75 || m?.type === 'release') hooks.input(id, m)
        })
        const leave = () => {
          if (this.peers.delete(id) && !this.closed) hooks.leave(id)
        }
        c.on('close', leave)
        c.on('error', leave)
      })
    })
    peer.on('error', (e) => {
      if (this.closed) return
      if (this.ready && (!this.guest || this.up?.open)) {
        if (e.type === 'network' || e.type === 'server-error')
          hooks.warn('Room server offline. New connections may fail.')
        return
      }
      this.fail(
        e.type === 'peer-unavailable'
          ? 'Room not found. Check the code with your host.'
          : e.type === 'unavailable-id'
            ? 'Code already in use. Host again.'
            : 'Cannot reach the room server. Solo play works offline.',
      )
    })
    peer.on('disconnected', () => {
      if (!this.guest && this.ready && !this.closed && !peer.destroyed)
        setTimeout(() => {
          if (!this.closed && peer.disconnected && !peer.destroyed) peer.reconnect()
        }, 3000)
    })
  }
  input(m) {
    if (this.up?.open) this.up.send(m)
  }
  reply(id, msg) {
    const c = this.peers.get(id)
    if (c?.open) c.send(msg)
  }
  send(table, players, frame) {
    for (const [user, c] of this.peers) {
      if (!c.open || c.dataChannel.bufferedAmount > 100000) continue
      // Data channels are ordered. Ship each design once and keep frequent poses small.
      const added = [],
        current = new Set()
      if (c.rev !== table.revision) {
        for (const { id, d, source } of table.items.values()) {
          current.add(id)
          if (!c.known?.has(id)) added.push({ id, d: source ?? d })
        }
        c.known = current
        c.rev = table.revision
      }
      c.send({
        frame,
        players,
        added,
        canRestore: table.deleted.has(user),
        interactions: table.interactions(user),
      })
    }
  }
  fail(reason) {
    if (!this.closed) {
      this.close()
      this.hooks.fail(reason)
    }
  }
  close() {
    this.closed = true
    clearTimeout(this.timer)
    clearInterval(this.watch)
    this.peers.clear()
    this.peer.destroy()
  }
}
