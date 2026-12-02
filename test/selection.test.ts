import { describe, expect, it, vi } from 'vitest'

import { Channel, SelectionBus, byKey, linkBuses, linkChannels } from '@/author/selection'

describe('Channel', () => {
  it('starts empty and publishes changes', () => {
    const c = new Channel<number>()
    const seen: (number | null)[] = []
    c.on((v) => seen.push(v))
    expect(c.value).toBeNull()

    c.set(3)
    c.set(7)
    c.clear()
    expect(seen).toEqual([3, 7, null])
    expect(c.value).toBeNull()
  })

  it('drops a repeat, so a two-way link cannot ring', () => {
    const c = new Channel<number>()
    const listener = vi.fn()
    c.on(listener)
    c.set(3)
    c.set(3)
    c.clear()
    c.clear()
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('compares by key when the values are fresh records', () => {
    const c = new Channel<{ x: number; y: number }>({ same: byKey((p) => `${p.x},${p.y}`) })
    const listener = vi.fn()
    c.on(listener)
    c.set({ x: 1, y: 2 })
    c.set({ x: 1, y: 2 }) // equal, different object
    c.set({ x: 1, y: 3 })
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('passes the source through, so a view can ignore its own echo', () => {
    const c = new Channel<number>()
    const tag = Symbol('view')
    let heard: unknown = 'unset'
    c.on((_, source) => (heard = source))
    c.set(1, tag)
    expect(heard).toBe(tag)
    c.set(2)
    expect(heard).toBeNull()
  })

  it('fires immediately when asked, so a late subscriber is not stale', () => {
    const c = new Channel<number>()
    c.set(5)
    const listener = vi.fn()
    c.on(listener, { immediate: true })
    expect(listener).toHaveBeenCalledWith(5, null)
  })

  it('unsubscribes, and tolerates a listener unsubscribing mid-publish', () => {
    const c = new Channel<number>()
    const late = vi.fn()
    const off = c.on(() => off())
    c.on(late)
    expect(() => c.set(1)).not.toThrow()
    expect(late).toHaveBeenCalledTimes(1)
    c.set(2)
    expect(late).toHaveBeenCalledTimes(2)
  })
})

describe('linkChannels', () => {
  it('translates in both directions and stops after one hop', () => {
    const index = new Channel<number>()
    const name = new Channel<string>()
    const names = ['zero', 'one', 'two']
    const setsOnIndex = vi.fn()
    index.on(setsOnIndex)

    linkChannels(
      index,
      name,
      (i) => names[i] ?? null,
      (s) => {
        const i = names.indexOf(s)
        return i < 0 ? null : i
      },
    )

    index.set(2)
    expect(name.value).toBe('two')
    name.set('one')
    expect(index.value).toBe(1)
    // one from each explicit set, and none from the round trips
    expect(setsOnIndex).toHaveBeenCalledTimes(2)
  })

  it('seeds the far side from an already-populated channel', () => {
    const a = new Channel<number>()
    const b = new Channel<number>()
    a.set(4)
    linkChannels(
      a,
      b,
      (v) => v * 2,
      (v) => v / 2,
    )
    expect(b.value).toBe(8)
  })

  it('clears the far side when a value has no counterpart', () => {
    const a = new Channel<number>()
    const b = new Channel<number>()
    linkChannels(
      a,
      b,
      (v) => (v > 0 ? v : null),
      (v) => v,
    )
    a.set(5)
    expect(b.value).toBe(5)
    a.set(-1)
    expect(b.value).toBeNull()
  })

  it('terminates even when the round trip is not the identity', () => {
    // floor() forgets, so a value handed back and forth is not a fixed point;
    // only the re-entrancy guard ends this.
    const a = new Channel<number>()
    const b = new Channel<number>()
    linkChannels(
      a,
      b,
      (v) => Math.floor(v),
      (v) => v + 0.5,
    )
    expect(() => a.set(2.7)).not.toThrow()
    expect(b.value).toBe(2)
  })

  it('detaches on unsubscribe', () => {
    const a = new Channel<number>()
    const b = new Channel<number>()
    const off = linkChannels(
      a,
      b,
      (v) => v,
      (v) => v,
    )
    a.set(1)
    off()
    a.set(9)
    expect(b.value).toBe(1)
  })
})

describe('SelectionBus', () => {
  it('keeps hover and selection independent', () => {
    const bus = new SelectionBus<number>()
    bus.hover.set(2)
    expect(bus.selected.value).toBeNull()
    bus.selected.set(5)
    bus.hover.clear()
    expect(bus.selected.value).toBe(5)
  })

  it('links both channels of two buses at once', () => {
    const a = new SelectionBus<number>()
    const b = new SelectionBus<number>()
    linkBuses(
      a,
      b,
      (v) => v + 100,
      (v) => v - 100,
    )
    a.hover.set(1)
    a.selected.set(2)
    expect(b.hover.value).toBe(101)
    expect(b.selected.value).toBe(102)
    b.selected.set(107)
    expect(a.selected.value).toBe(7)
  })
})
