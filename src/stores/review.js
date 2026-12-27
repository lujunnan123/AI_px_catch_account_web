import { defineStore } from 'pinia'
import { http } from '../lib/core.js'

export const useReviewStore = defineStore('review', {
  state: () => ({
    records: [], operators: [], source: '', error: '', loading: false, generation: 0
  }),
  actions: {
    async sync(force = false) {
      if (this.loading && !force) return
      const generation = ++this.generation
      this.loading = true
      try {
        const result = await http('GET', '/api/review')
        if (generation !== this.generation) return
        if (!Array.isArray(result.records)) throw new Error('核单数据格式错误')
        this.records = result.records
        this.operators = result.operators
        this.source = result.source
        this.error = ''
      } catch (e) {
        if (generation === this.generation) this.error = '同步失败：' + e.message
      } finally {
        if (generation === this.generation) this.loading = false
      }
    },
    async write(path, body) {
      try {
        const result = await http('POST', '/api/review/' + path, { source: this.source, ...body })
        if (result.ok) await this.sync(true)
        return result
      } catch (e) {
        return { ok: false, msg: e.message }
      }
    },
    addOperator(name) { return this.write('operators', { name }) },
    deleteOperator(name) { return this.write('operators/delete', { name }) }
  }
})
