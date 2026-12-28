// The page's side of worker.js (#970): each call is a message, and its answer comes back by its number.

export class NoteWorker {
  #worker = new Worker('worker.js', { type: 'module' })
  #waiting = new Map()
  #last = 0

  /** Starts a worker over the compiled reader, which every note's worker shares. */
  constructor(module) {
    this.#worker.addEventListener('message', ({ data: { id, value, failure, check } }) => {
      const { resolve, reject } = this.#waiting.get(id)
      this.#waiting.delete(id)
      if (failure) reject(Object.assign(failed(failure), { check }))
      else resolve(value)
    })
    this.#worker.addEventListener('error', () => {
      for (const { reject } of this.#waiting.values()) reject(failed('stopped'))
      this.#waiting.clear()
    })
    // A failed start fails the first call too, which says so.
    this.call('start', module).catch(() => {})
  }

  call(call, ...args) {
    return new Promise((resolve, reject) => {
      this.#last += 1
      this.#waiting.set(this.#last, { resolve, reject })
      this.#worker.postMessage({ id: this.#last, call, args })
    })
  }

  end() {
    this.#worker.terminate()
  }
}

const failed = (kind) => Object.assign(new Error(`the reader failed: ${kind}`), { kind })
