/** Mulberry32 advances one independent, deterministic stream of unsigned 32-bit values. */
export function createRandom(seed: number, stream: number): () => number {
  let state = (seed ^ stream) >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let next = Math.imul(state ^ (state >>> 15), state | 1)
    next ^= next + Math.imul(next ^ (next >>> 7), next | 61)
    return ((next ^ (next >>> 14)) >>> 0) / 4_294_967_296
  }
}

export function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const shuffled = [...items]
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1))
    const current = shuffled[index]
    shuffled[index] = shuffled[swap]
    shuffled[swap] = current
  }
  return shuffled
}
