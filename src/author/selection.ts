/**
 * The selection bus — one shared answer to "what is the user pointing at", so
 * several pictures of the same object light up together.
 *
 * The repo already draws one curve many ways: the Hopf torus, the flat domain,
 * the S² base picture, the F_p×F_p scatter. Each owns its own selection today
 * (`CurveScene._selected`, the pick readout), so pointing at a point in one
 * picture says nothing in the others. A bus is the smallest thing that fixes
 * that without any view importing another.
 *
 * TWO CHANNELS, because hovering and choosing are different acts: `hover` is
 * transient and follows the pointer, `selected` persists until it is replaced.
 * A view may honour one and ignore the other.
 *
 * WHAT TRAVELS ON IT. Nothing here says what a selection *is* — the channel is
 * generic. Views that speak the same language (an index into E.points(), say)
 * share a bus directly; views that do not are joined by `linkChannels` with an
 * explicit translation, which is the honest place for the fact that a point of
 * E(F_p) and a point of ℂ/Λ correspond only through a chosen isomorphism.
 *
 * THE SOURCE TAG exists because "who said so" changes what a view should do. A
 * 3D view that publishes a pick must not then re-frame its own camera on the
 * echo; a pad that publishes a hover must not fight the pointer by redrawing
 * from the round trip. Every publisher passes a tag, every listener sees it,
 * and `linkChannels` uses it to stop a two-way link from ringing.
 *
 * No DOM, no three.js, no math — testable in Node, usable from anywhere.
 */

export type Unsubscribe = () => void

/** Called on every change. `source` is whatever the publisher passed to `set`. */
export type Listener<T> = (value: T | null, source: unknown) => void

export interface ChannelOptions<T> {
  /**
   * When two values count as the same, so a repeat is not republished.
   * Default `Object.is` — right for indices and interned objects, wrong for
   * freshly built records like {x, y}. Use `byKey` for those.
   */
  same?: (a: T, b: T) => boolean
}

export interface ListenOptions {
  /** Fire the listener once immediately with the current value. Default false. */
  immediate?: boolean
}

/** One value that several parties watch. `null` means nothing is selected. */
export class Channel<T> {
  private current: T | null = null
  private readonly listeners = new Set<Listener<T>>()
  private readonly same: (a: T, b: T) => boolean

  constructor(opts: ChannelOptions<T> = {}) {
    this.same = opts.same ?? Object.is
  }

  get value(): T | null {
    return this.current
  }

  /** Publish. A value equal to the current one is dropped, so links terminate. */
  set(value: T | null, source: unknown = null): void {
    const prev = this.current
    if (value === null ? prev === null : prev !== null && this.same(prev, value)) return
    this.current = value
    // Copy first: a listener is allowed to subscribe or unsubscribe in response.
    for (const listener of [...this.listeners]) listener(value, source)
  }

  clear(source: unknown = null): void {
    this.set(null, source)
  }

  on(listener: Listener<T>, opts: ListenOptions = {}): Unsubscribe {
    this.listeners.add(listener)
    if (opts.immediate) listener(this.current, null)
    return () => {
      this.listeners.delete(listener)
    }
  }

  /** Drop every listener — for a view tearing down the whole bus. */
  offAll(): void {
    this.listeners.clear()
  }
}

/** Compare values by a string key: what {x, y} records need. */
export function byKey<T>(key: (value: T) => string): (a: T, b: T) => boolean {
  return (a, b) => key(a) === key(b)
}

/**
 * The pair of channels a set of linked views shares. `T` is whatever the views
 * agree to speak — most often an index into the array they all draw in parallel.
 */
export class SelectionBus<T> {
  readonly hover: Channel<T>
  readonly selected: Channel<T>

  constructor(opts: ChannelOptions<T> = {}) {
    this.hover = new Channel<T>(opts)
    this.selected = new Channel<T>(opts)
  }

  /** Nothing hovered, nothing selected. */
  clear(source: unknown = null): void {
    this.hover.clear(source)
    this.selected.clear(source)
  }

  dispose(): void {
    this.hover.offAll()
    this.selected.offAll()
  }
}

/**
 * Join two channels that speak different languages, in both directions.
 *
 * A translation returning `null` means "this value has no counterpart" and
 * clears the far side rather than inventing one — the right behaviour when the
 * pictures do not cover the same set (a point of E(F_p) with no lift, a torus
 * point off the affine patch).
 *
 * Re-entrancy is held off by a flag rather than by comparing values, because a
 * round trip need not be the identity: translating there and back can land on a
 * different representative, and two channels would then hand it to each other
 * forever. One flag ends it after one hop in each direction.
 */
export function linkChannels<A, B>(
  a: Channel<A>,
  b: Channel<B>,
  aToB: (value: A) => B | null,
  bToA: (value: B) => A | null,
): Unsubscribe {
  const tag = Symbol('link')
  let syncing = false

  const relay =
    <X, Y>(to: Channel<Y>, translate: (value: X) => Y | null): Listener<X> =>
    (value, source) => {
      if (syncing || source === tag) return
      syncing = true
      try {
        to.set(value === null ? null : translate(value), tag)
      } finally {
        syncing = false
      }
    }

  const offA = a.on(relay<A, B>(b, aToB))
  const offB = b.on(relay<B, A>(a, bToA))

  // Seed from `a`, so linking an already-populated view does not leave the
  // other side blank until the next pointer move.
  if (a.value !== null) b.set(aToB(a.value), tag)

  return () => {
    offA()
    offB()
  }
}

/** `linkChannels` on both channels of two buses. */
export function linkBuses<A, B>(
  a: SelectionBus<A>,
  b: SelectionBus<B>,
  aToB: (value: A) => B | null,
  bToA: (value: B) => A | null,
): Unsubscribe {
  const offHover = linkChannels(a.hover, b.hover, aToB, bToA)
  const offSelected = linkChannels(a.selected, b.selected, aToB, bToA)
  return () => {
    offHover()
    offSelected()
  }
}
